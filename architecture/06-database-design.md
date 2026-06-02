# 6. Database Design

## 6.1 PostgreSQL Schema (Core Tables)

```sql
-- ============================================================
-- ORGANISATIONS (Multi-Tenancy Root)
-- ============================================================
CREATE TABLE organizations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(255) NOT NULL,
    slug            VARCHAR(100) NOT NULL UNIQUE,
    plan            VARCHAR(50) NOT NULL DEFAULT 'starter',
    settings        JSONB DEFAULT '{}',
    gdpr_dpo_email  VARCHAR(255),
    data_retention_days INTEGER DEFAULT 730,
    allowed_countries   TEXT[] DEFAULT '{}',
    billing_email   VARCHAR(255),
    status          VARCHAR(50) DEFAULT 'active',
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- USERS (Recruiters, Admins, Hiring Managers)
-- ============================================================
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email           VARCHAR(255) NOT NULL,
    email_verified_at TIMESTAMPTZ,
    -- PII encrypted at column level using pgcrypto
    first_name      BYTEA NOT NULL,   -- encrypted
    last_name       BYTEA NOT NULL,   -- encrypted
    password_hash   VARCHAR(255),
    mfa_enabled     BOOLEAN DEFAULT FALSE,
    mfa_secret      BYTEA,            -- encrypted
    sso_provider    VARCHAR(50),
    sso_subject     VARCHAR(255),
    last_login_at   TIMESTAMPTZ,
    status          VARCHAR(50) DEFAULT 'active',
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (org_id, email)
);

-- ============================================================
-- CANDIDATES
-- ============================================================
CREATE TABLE candidates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    
    -- PII - encrypted at rest
    first_name      BYTEA,
    last_name       BYTEA,
    email           BYTEA NOT NULL,
    phone           BYTEA,
    
    -- Non-PII fields (plaintext, searchable)
    slug            VARCHAR(100) UNIQUE,
    seniority_level VARCHAR(50),
    experience_years INTEGER,
    current_location VARCHAR(255),
    desired_location VARCHAR(255),
    willing_to_relocate BOOLEAN DEFAULT FALSE,
    remote_preference VARCHAR(50),
    
    -- Visa
    nationality     VARCHAR(100),
    current_visa_status VARCHAR(100),
    requires_sponsorship BOOLEAN DEFAULT FALSE,
    
    -- GDPR
    gdpr_consent_given  BOOLEAN DEFAULT FALSE,
    gdpr_consent_date   TIMESTAMPTZ,
    gdpr_consent_version VARCHAR(20),
    data_retention_until TIMESTAMPTZ,
    anonymised_at   TIMESTAMPTZ,
    
    -- AI
    ai_parse_status VARCHAR(50) DEFAULT 'pending',
    embedding_updated_at TIMESTAMPTZ,
    
    -- Metadata
    source          VARCHAR(100),
    source_ref      VARCHAR(255),
    status          VARCHAR(50) DEFAULT 'active',
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_candidates_org ON candidates(org_id);
CREATE INDEX idx_candidates_status ON candidates(org_id, status);
CREATE INDEX idx_candidates_location ON candidates(current_location);

-- ============================================================
-- CANDIDATE PROFILES (Structured AI-extracted data)
-- ============================================================
CREATE TABLE candidate_profiles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id    UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    org_id          UUID NOT NULL REFERENCES organizations(id),
    
    -- Extracted data (non-PII)
    summary         TEXT,
    skills          JSONB DEFAULT '[]',     -- [{name, level, years}]
    languages       JSONB DEFAULT '[]',     -- [{language, proficiency}]
    work_experience JSONB DEFAULT '[]',     -- [{company, title, dates, description}]
    education       JSONB DEFAULT '[]',     -- [{institution, degree, dates}]
    certifications  JSONB DEFAULT '[]',
    publications    JSONB DEFAULT '[]',
    
    -- AI metadata
    extracted_by    VARCHAR(50) DEFAULT 'gpt-4o',
    extraction_confidence DECIMAL(3,2),
    language_detected VARCHAR(20),
    missing_fields  TEXT[] DEFAULT '{}',
    
    -- CV file
    cv_file_path    VARCHAR(500),
    cv_file_hash    VARCHAR(64),   -- SHA-256 for dedup
    
    -- Version tracking
    version         INTEGER DEFAULT 1,
    is_current      BOOLEAN DEFAULT TRUE,
    
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (candidate_id, is_current) -- Only one current profile per candidate
);

-- ============================================================
-- JOBS
-- ============================================================
CREATE TABLE jobs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    created_by      UUID NOT NULL REFERENCES users(id),
    
    title           VARCHAR(255) NOT NULL,
    description     TEXT,
    requirements    TEXT,
    department      VARCHAR(100),
    seniority_level VARCHAR(50),
    employment_type VARCHAR(50),  -- full_time | part_time | contract | freelance
    
    -- Location
    location        VARCHAR(255),
    country_code    VARCHAR(10),
    remote_options  VARCHAR(50),  -- on_site | hybrid | remote
    
    -- Compensation
    salary_min      INTEGER,      -- in EUR cents
    salary_max      INTEGER,
    salary_currency VARCHAR(10) DEFAULT 'EUR',
    
    -- Requirements
    required_skills     TEXT[] DEFAULT '{}',
    preferred_skills    TEXT[] DEFAULT '{}',
    required_languages  TEXT[] DEFAULT '{}',
    min_years_experience INTEGER DEFAULT 0,
    education_level VARCHAR(50),
    
    -- Visa
    visa_sponsorship BOOLEAN DEFAULT FALSE,
    
    -- AI
    embedding_updated_at TIMESTAMPTZ,
    
    -- Status
    status          VARCHAR(50) DEFAULT 'draft', -- draft|published|paused|closed
    published_at    TIMESTAMPTZ,
    closes_at       TIMESTAMPTZ,
    
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_jobs_org_status ON jobs(org_id, status);
CREATE INDEX idx_jobs_published ON jobs(org_id, published_at) WHERE status = 'published';

-- ============================================================
-- APPLICATIONS
-- ============================================================
CREATE TABLE applications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    job_id          UUID NOT NULL REFERENCES jobs(id),
    candidate_id    UUID NOT NULL REFERENCES candidates(id),
    
    -- Pipeline
    status          VARCHAR(50) DEFAULT 'new',
    stage           VARCHAR(50) DEFAULT 'applied',
    -- Stages: applied > screening > phone_review > technical > interview > offer > hired | rejected
    
    -- AI outputs
    ranking_score   DECIMAL(4,3),
    ai_recommendation VARCHAR(50),   -- invite | review | reject
    ai_reasoning    TEXT,
    
    -- Manual
    recruiter_notes TEXT,
    rejection_reason VARCHAR(100),
    
    -- Sourcing
    source          VARCHAR(100),
    
    applied_at      TIMESTAMPTZ DEFAULT NOW(),
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE (job_id, candidate_id)  -- One application per job per candidate
);

CREATE INDEX idx_applications_org_job ON applications(org_id, job_id);
CREATE INDEX idx_applications_stage ON applications(org_id, stage);

-- ============================================================
-- AI TASKS
-- ============================================================
CREATE TABLE ai_tasks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id),
    
    type            VARCHAR(100) NOT NULL,  -- cv_parse | rank | interview | email | visa
    entity_type     VARCHAR(100),           -- candidate | application | job
    entity_id       UUID,
    
    -- Payload encrypted (contains potential PII)
    payload         BYTEA,   -- encrypted JSON
    result          BYTEA,   -- encrypted JSON
    
    status          VARCHAR(50) DEFAULT 'pending',
    -- Status: pending > processing > completed | failed | awaiting_review | approved | rejected
    
    attempts        INTEGER DEFAULT 0,
    error           TEXT,
    
    -- Human review
    requires_human_review BOOLEAN DEFAULT FALSE,
    review_reason   VARCHAR(255),
    reviewed_by     UUID REFERENCES users(id),
    reviewed_at     TIMESTAMPTZ,
    
    -- Timing
    started_at      TIMESTAMPTZ,
    completed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_ai_tasks_org_status ON ai_tasks(org_id, status);
CREATE INDEX idx_ai_tasks_review ON ai_tasks(org_id, requires_human_review) 
    WHERE requires_human_review = TRUE AND status = 'awaiting_review';

-- ============================================================
-- INTERVIEW SESSIONS
-- ============================================================
CREATE TABLE interview_sessions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id),
    application_id  UUID NOT NULL REFERENCES applications(id),
    ai_task_id      UUID REFERENCES ai_tasks(id),
    
    type            VARCHAR(50),    -- ai_first_round | human | panel
    template        VARCHAR(100),   -- technical | behavioural | mixed
    language        VARCHAR(20) DEFAULT 'en',
    
    -- Scores
    overall_score   DECIMAL(4,3),
    dimension_scores JSONB DEFAULT '{}',
    recommendation  VARCHAR(50),
    
    -- Transcript (encrypted - contains PII/sensitive content)
    transcript      BYTEA,
    
    -- Summary (non-PII)
    strengths       TEXT[] DEFAULT '{}',
    concerns        TEXT[] DEFAULT '{}',
    cv_flags        TEXT[] DEFAULT '{}',
    
    status          VARCHAR(50) DEFAULT 'scheduled',
    scheduled_at    TIMESTAMPTZ,
    started_at      TIMESTAMPTZ,
    completed_at    TIMESTAMPTZ,
    
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- AUDIT LOGS (append-only, never update/delete)
-- ============================================================
CREATE TABLE audit_logs (
    id              BIGSERIAL PRIMARY KEY,
    org_id          UUID REFERENCES organizations(id),
    
    actor_id        UUID,
    actor_type      VARCHAR(50),   -- user | system | ai_agent
    
    action          VARCHAR(200) NOT NULL,  -- e.g., candidate.cv.uploaded
    subject_type    VARCHAR(100),
    subject_id      UUID,
    
    metadata        JSONB DEFAULT '{}',    -- sanitised, no PII
    
    ip_address      INET,
    user_agent      TEXT,
    request_id      VARCHAR(100),
    
    occurred_at     TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (occurred_at);

-- Quarterly partitions
CREATE TABLE audit_logs_2026_q2 PARTITION OF audit_logs
    FOR VALUES FROM ('2026-04-01') TO ('2026-07-01');
CREATE TABLE audit_logs_2026_q3 PARTITION OF audit_logs
    FOR VALUES FROM ('2026-07-01') TO ('2026-10-01');

CREATE INDEX idx_audit_org_action ON audit_logs(org_id, action, occurred_at DESC);
CREATE INDEX idx_audit_subject ON audit_logs(subject_type, subject_id);

-- ============================================================
-- GDPR REQUESTS
-- ============================================================
CREATE TABLE gdpr_requests (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID NOT NULL REFERENCES organizations(id),
    candidate_id    UUID REFERENCES candidates(id),
    
    type            VARCHAR(50) NOT NULL,  -- erasure | access | portability | rectification
    requester_email VARCHAR(255) NOT NULL,
    
    status          VARCHAR(50) DEFAULT 'pending',
    processed_by    UUID REFERENCES users(id),
    processed_at    TIMESTAMPTZ,
    
    notes           TEXT,
    
    -- GDPR requires response within 30 days
    deadline_at     TIMESTAMPTZ GENERATED ALWAYS AS (created_at + INTERVAL '30 days') STORED,
    
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- PROMPT VERSIONS
-- ============================================================
CREATE TABLE prompt_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(200) NOT NULL,
    version         VARCHAR(50) NOT NULL,
    variant         VARCHAR(50) DEFAULT 'default',
    
    system_template TEXT NOT NULL,
    user_template   TEXT NOT NULL,
    
    model_hint      VARCHAR(100),
    max_tokens_hint INTEGER,
    temperature_hint DECIMAL(3,2),
    
    is_active       BOOLEAN DEFAULT FALSE,
    evaluation_score DECIMAL(4,3),
    evaluation_notes TEXT,
    
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    created_by      UUID REFERENCES users(id),
    
    UNIQUE (name, version, variant)
);

-- ============================================================
-- LangGraph Checkpoint Tables (managed by LangGraph library)
-- ============================================================
-- langgraph_checkpoints (auto-created by AsyncPostgresSaver)
-- langgraph_writes      (auto-created by AsyncPostgresSaver)
```

---

## 6.2 PostgreSQL ERD (Mermaid)

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ USERS : "has"
    ORGANIZATIONS ||--o{ CANDIDATES : "has"
    ORGANIZATIONS ||--o{ JOBS : "has"
    ORGANIZATIONS ||--o{ APPLICATIONS : "scoped_to"
    ORGANIZATIONS ||--o{ AI_TASKS : "scoped_to"
    ORGANIZATIONS ||--o{ AUDIT_LOGS : "generates"
    
    USERS ||--o{ JOBS : "creates"
    USERS ||--o{ AI_TASKS : "reviews"
    
    CANDIDATES ||--o{ CANDIDATE_PROFILES : "has"
    CANDIDATES ||--o{ APPLICATIONS : "submits"
    
    JOBS ||--o{ APPLICATIONS : "receives"
    
    APPLICATIONS ||--o{ AI_TASKS : "triggers"
    APPLICATIONS ||--o{ INTERVIEW_SESSIONS : "has"
    
    AI_TASKS ||--o{ INTERVIEW_SESSIONS : "backs"

    ORGANIZATIONS {
        uuid id PK
        string name
        string slug UK
        string plan
        jsonb settings
        string gdpr_dpo_email
        int data_retention_days
    }
    
    CANDIDATES {
        uuid id PK
        uuid org_id FK
        bytea email
        bytea first_name
        string seniority_level
        boolean gdpr_consent_given
        timestamptz anonymised_at
    }
    
    JOBS {
        uuid id PK
        uuid org_id FK
        string title
        string status
        boolean visa_sponsorship
        text required_skills
    }
    
    APPLICATIONS {
        uuid id PK
        uuid job_id FK
        uuid candidate_id FK
        string stage
        decimal ranking_score
        string ai_recommendation
    }
    
    AI_TASKS {
        uuid id PK
        uuid org_id FK
        string type
        string status
        boolean requires_human_review
        uuid reviewed_by FK
    }
```

---

## 6.3 Elasticsearch Index Strategy

### Candidate Index

```json
{
  "mappings": {
    "properties": {
      "candidate_id":       { "type": "keyword" },
      "org_id":             { "type": "keyword" },
      "profile_text":       { "type": "text", "analyzer": "multilingual" },
      "skills":             { "type": "keyword" },
      "experience_years":   { "type": "integer" },
      "seniority_level":    { "type": "keyword" },
      "location":           { "type": "keyword" },
      "country_code":       { "type": "keyword" },
      "languages":          { "type": "keyword" },
      "requires_sponsorship": { "type": "boolean" },
      "embedding": {
        "type": "dense_vector",
        "dims": 3072,
        "index": true,
        "similarity": "cosine",
        "index_options": {
          "type": "hnsw",
          "m": 16,
          "ef_construction": 100
        }
      },
      "updated_at": { "type": "date" }
    }
  },
  "settings": {
    "number_of_shards": 3,
    "number_of_replicas": 1,
    "analysis": {
      "analyzer": {
        "multilingual": {
          "type": "custom",
          "tokenizer": "standard",
          "filter": ["lowercase", "asciifolding", "stop"]
        }
      }
    }
  }
}
```

### Job Index

```json
{
  "mappings": {
    "properties": {
      "job_id":             { "type": "keyword" },
      "org_id":             { "type": "keyword" },
      "title":              { "type": "text" },
      "description":        { "type": "text" },
      "required_skills":    { "type": "keyword" },
      "location":           { "type": "keyword" },
      "status":             { "type": "keyword" },
      "visa_sponsorship":   { "type": "boolean" },
      "embedding": {
        "type": "dense_vector",
        "dims": 3072,
        "index": true,
        "similarity": "cosine"
      }
    }
  }
}
```

### Search Query Example (Hybrid: BM25 + kNN)

```python
async def hybrid_candidate_search(
    query: str, 
    query_vector: list[float],
    filters: SearchFilters,
    org_id: str,
) -> list[SearchResult]:
    
    return await es.search(
        index="candidates",
        body={
            "query": {
                "bool": {
                    "must": [
                        {"term": {"org_id": org_id}},
                    ],
                    "filter": [
                        {"terms": {"skills": filters.required_skills}} 
                            if filters.required_skills else {},
                        {"term": {"requires_sponsorship": False}} 
                            if not filters.visa_sponsorship else {},
                        {"range": {"experience_years": {"gte": filters.min_years}}}
                            if filters.min_years else {},
                    ],
                    "should": [
                        {"match": {"profile_text": {"query": query, "boost": 1.0}}}
                    ]
                }
            },
            "knn": {
                "field": "embedding",
                "query_vector": query_vector,
                "k": 50,
                "num_candidates": 200,
                "boost": 2.0,
                "filter": {"term": {"org_id": org_id}}
            },
            "rank": {
                "rrf": {"window_size": 100, "rank_constant": 60}
            },
            "size": 20,
        }
    )
```

---

## 6.4 Redis Usage Strategy

| Key Pattern | Value | TTL | Purpose |
|------------|-------|-----|---------|
| `session:{token}` | User session JSON | 24h | Auth sessions |
| `ratelimit:{org}:{endpoint}` | Counter | 60s | Rate limiting |
| `chat:{session_id}` | Message list | 2h | Interview live state |
| `checkpoint:{task_id}` | LangGraph state | 1h | Short-term checkpoints |
| `embed_cache:{hash}` | Vector JSON | 24h | Embedding dedup cache |
| `jd_draft:{job_id}` | Draft text | 1h | JD generation cache |
| `org_settings:{org_id}` | Settings JSON | 5m | Settings cache |
| `queue:ai-tasks` | Task queue | — | Horizon queue |

---

## 6.5 AI Conversation History Schema

```sql
CREATE TABLE ai_conversation_messages (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id      UUID NOT NULL,   -- interview_sessions.id or assistant_sessions.id
    org_id          UUID NOT NULL REFERENCES organizations(id),
    
    role            VARCHAR(20) NOT NULL,  -- system | user | assistant | tool
    content         BYTEA NOT NULL,        -- encrypted message content
    
    -- LLM metadata
    model           VARCHAR(100),
    tokens_used     INTEGER,
    latency_ms      INTEGER,
    
    -- Tool calls
    tool_name       VARCHAR(100),
    tool_input      JSONB,
    tool_output     JSONB,
    
    sequence_num    INTEGER NOT NULL,
    created_at      TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (created_at);
```

---

## 6.6 Data Retention & GDPR Erasure Strategy

```sql
-- Automated retention cleanup (run nightly)
-- Step 1: Identify expired candidates
UPDATE candidates
SET status = 'pending_deletion'
WHERE data_retention_until < NOW()
  AND anonymised_at IS NULL;

-- Step 2: Anonymise (soft delete PII, preserve analytics)
UPDATE candidates
SET
    first_name = pgp_sym_encrypt('ANONYMISED', current_setting('app.encryption_key')),
    last_name  = pgp_sym_encrypt('ANONYMISED', current_setting('app.encryption_key')),
    email      = pgp_sym_encrypt(
        concat('anon_', id, '@deleted.local'),
        current_setting('app.encryption_key')
    ),
    phone      = NULL,
    anonymised_at = NOW(),
    status = 'anonymised'
WHERE status = 'pending_deletion';

-- Step 3: Delete CV files (trigger → MinIO delete)
-- Step 4: Remove from Elasticsearch
-- Step 5: Log GDPR action in audit_logs
```
