# 1. High-Level Architecture

## 1.1 System Overview

The platform is composed of five logical tiers:

```
┌─────────────────────────────────────────────────────────────────────┐
│                         CLIENT TIER                                  │
│   Recruiter Dashboard (Next.js)  │  Candidate Portal  │  Mobile App │
└─────────────────────┬───────────────────────────────────────────────┘
                      │ HTTPS / WebSocket
┌─────────────────────▼───────────────────────────────────────────────┐
│                    API GATEWAY TIER                                   │
│              AWS ALB → NGINX Ingress → Laravel 11                   │
│         (Auth, Rate Limiting, Tenant Routing, REST/OpenAPI)         │
└──────┬──────────────────────────────────┬───────────────────────────┘
       │ REST / Internal gRPC             │ Async Events (RabbitMQ)
┌──────▼──────────────┐        ┌──────────▼──────────────────────────┐
│   BUSINESS LOGIC    │        │         AI SERVICES TIER             │
│   TIER (Laravel)    │        │   Python FastAPI + LangGraph         │
│                     │        │   CV Parser / Ranker / Interview     │
│  - Orgs / Tenants   │        │   Email Agent / Visa Agent           │
│  - Jobs / Candidates│◄──────►│   Translation / Doc Generation       │
│  - Applications     │        │   Embeddings / Semantic Search       │
│  - Billing          │        └──────────┬──────────────────────────┘
│  - Notifications    │                   │ OpenAI API calls
│  - Audit Logs       │        ┌──────────▼──────────────────────────┐
└──────┬──────────────┘        │         LLM PROVIDER TIER           │
       │                       │   OpenAI GPT-4o / GPT-4o-mini       │
┌──────▼──────────────────────►│   text-embedding-3-large            │
│       DATA TIER              │   Whisper (transcription)           │
│                              └─────────────────────────────────────┘
│  PostgreSQL 16 (primary DB)
│  Redis 7 (cache / sessions / queues)
│  Elasticsearch 8 (search / candidate index)
│  MinIO / S3 (CV files, documents)
│  RabbitMQ 3.13 (message broker)
└─────────────────────────────────────────
```

---

## 1.2 High-Level Architecture Diagram (Mermaid)

```mermaid
graph TB
    subgraph CLIENT["Client Tier"]
        RD[Recruiter Dashboard<br/>Next.js]
        CP[Candidate Portal<br/>React]
    end

    subgraph GATEWAY["API Gateway Tier"]
        ALB[AWS ALB]
        NGINX[NGINX Ingress]
        LV[Laravel 11<br/>API Gateway]
    end

    subgraph AI["AI Services Tier"]
        FAPI[FastAPI<br/>Orchestrator]
        LG[LangGraph<br/>Agent Runtime]
        CVP[CV Parser<br/>Service]
        RNK[Ranking<br/>Service]
        INT[Interview<br/>Service]
        EMB[Embedding<br/>Service]
        TRN[Translation<br/>Service]
    end

    subgraph LLM["LLM Provider"]
        OAI[OpenAI API<br/>GPT-4o]
        EMO[OpenAI<br/>Embeddings]
        WSP[Whisper<br/>Transcription]
    end

    subgraph DATA["Data Tier"]
        PG[(PostgreSQL 16)]
        RD2[(Redis 7)]
        ES[(Elasticsearch 8)]
        MQ[RabbitMQ]
        S3[MinIO / S3]
    end

    RD --> ALB
    CP --> ALB
    ALB --> NGINX
    NGINX --> LV
    LV --> PG
    LV --> RD2
    LV --> MQ
    LV --> S3
    LV --> FAPI
    MQ --> FAPI
    FAPI --> LG
    LG --> CVP
    LG --> RNK
    LG --> INT
    LG --> EMB
    LG --> TRN
    EMB --> EMO
    CVP --> OAI
    RNK --> OAI
    INT --> OAI
    INT --> WSP
    TRN --> OAI
    EMB --> ES
    FAPI --> PG
    FAPI --> RD2
    FAPI --> S3
```

---

## 1.3 Responsibilities of Laravel Backend

Laravel acts as the **system of record** and the **API gateway** for all client interactions.

### Core Responsibilities

| Area | Responsibility |
|------|---------------|
| Authentication | JWT + Sanctum, OAuth2 (SSO), MFA |
| Multi-Tenancy | Organisation-scoped data isolation |
| Business Logic | Jobs, Applications, Candidates, Billing |
| AI Task Management | Dispatch AI tasks to Python via RabbitMQ, track status |
| Notifications | Email (SES), in-app, webhook delivery |
| Audit Logging | Every mutation logged with actor, timestamp, diff |
| GDPR Controls | Data deletion requests, consent management |
| RBAC | Role & permission enforcement via Spatie |
| Admin Panel | Filament v3 admin interface |
| Queue Management | Laravel Horizon + Redis queues |
| API | REST/JSON:API + OpenAPI 3.1 documentation |

### What Laravel Does NOT Own

- LLM inference — delegated to Python services
- Vector search — delegated to Elasticsearch + Python
- Real-time AI chat — delegated to Python WebSocket handlers
- Document parsing — delegated to Python

---

## 1.4 Responsibilities of Python AI Services

Python/FastAPI microservices own all AI and ML workloads.

| Service | Responsibility |
|---------|---------------|
| LLM Orchestration | LangGraph agent graphs, prompt management |
| CV Extraction | PDF/DOCX parsing, structured entity extraction |
| Embeddings | Generate and store vector embeddings |
| Semantic Search | Cosine similarity candidate search |
| AI Interview | Real-time interview agent, scoring |
| Translation | Multilingual support (EU languages) |
| Document Generation | ATS-friendly PDF resume generation |
| Ranking | Candidate-job matching scoring |

---

## 1.5 LangGraph Orchestration Layer

LangGraph provides a **stateful, graph-based agent runtime** that manages:

- Agent state persistence across turns
- Conditional routing between agent nodes
- Human approval checkpoints (interrupt nodes)
- Retry/fallback logic with exponential backoff
- Tool calling with structured outputs
- Memory scoping (per-run, per-candidate, per-session)

Each AI workflow is modelled as a **directed graph** where:
- **Nodes** = atomic agent steps (parse, rank, interview, approve)
- **Edges** = conditional transitions based on state
- **State** = typed Pydantic model persisted to PostgreSQL
- **Checkpoints** = Redis-backed state snapshots for resume

---

## 1.6 API Gateway Strategy

```
Client → AWS ALB (TLS termination, WAF)
       → NGINX Ingress (rate limiting, request routing)
       → Laravel API (authentication, authorization, business logic)
       → [Internal] → Python FastAPI (AI tasks, via internal service mesh)
```

### Key Gateway Policies

- **Rate limiting**: 1000 req/min per tenant (Redis sliding window)
- **Authentication**: Bearer JWT validated at Laravel gateway
- **Request ID**: `X-Request-ID` propagated to all downstream services
- **Tenant routing**: `X-Org-ID` header injected post-authentication
- **Circuit breaker**: NGINX upstream health checks + retry budgets
- **TLS**: TLS 1.3 enforced, HSTS headers set

---

## 1.7 Async Event-Driven Communication

```mermaid
sequenceDiagram
    participant C as Client
    participant LV as Laravel API
    participant MQ as RabbitMQ
    participant PY as Python AI Service
    participant DB as PostgreSQL
    participant WS as WebSocket

    C->>LV: POST /applications/{id}/process
    LV->>DB: Create ai_tasks record (status=pending)
    LV->>MQ: Publish cv.parse.requested event
    LV->>C: 202 Accepted {task_id}

    MQ->>PY: Consume cv.parse.requested
    PY->>DB: Update ai_tasks (status=processing)
    PY->>PY: Run LangGraph CV Parse Graph
    PY->>DB: Update ai_tasks (status=completed)
    PY->>MQ: Publish cv.parse.completed event

    MQ->>LV: Consume cv.parse.completed
    LV->>WS: Push notification to recruiter
    LV->>DB: Update application record
```

### RabbitMQ Exchange Design

| Exchange | Type | Routing Key Pattern | Consumers |
|----------|------|--------------------|-----------| 
| `recruitment.tasks` | topic | `cv.parse.*` | CV Parser |
| `recruitment.tasks` | topic | `candidate.rank.*` | Ranking Service |
| `recruitment.tasks` | topic | `interview.*` | Interview Service |
| `recruitment.tasks` | topic | `email.*` | Email Agent |
| `recruitment.tasks` | topic | `visa.*` | Visa Agent |
| `recruitment.events` | fanout | — | Audit Logger, Analytics |
| `recruitment.dlq` | direct | `dlq.*` | Dead Letter Handler |

---

## 1.8 Scalability Strategy

| Component | Scaling Approach |
|-----------|-----------------|
| Laravel API | Horizontal pod autoscaling (HPA), stateless |
| Python FastAPI | HPA based on RabbitMQ queue depth |
| LangGraph workers | KEDA (event-driven autoscaling) on queue depth |
| PostgreSQL | AWS RDS Aurora PostgreSQL (read replicas) |
| Redis | AWS ElastiCache (cluster mode) |
| Elasticsearch | 3-node cluster, dedicated data/master nodes |
| RabbitMQ | 3-node quorum queues |
| MinIO/S3 | AWS S3 (unlimited scale) |
