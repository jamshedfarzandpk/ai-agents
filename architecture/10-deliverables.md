# 10. Deliverables, Diagrams & Recommendations

## 10.1 Complete Service Interaction Diagram

```mermaid
graph TB
    subgraph CLIENTS["Clients"]
        WEB[Web Dashboard<br/>Next.js]
        MOB[Mobile App]
        API_CONSUMER[External API<br/>Consumers]
    end

    subgraph GATEWAY["API Gateway Layer"]
        CF[CloudFront + WAF]
        ALB[AWS ALB]
        NGINX[NGINX Ingress]
    end

    subgraph LARAVEL["Laravel Backend (Namespace: app)"]
        LV_API[API Controllers]
        LV_SVC[Service Layer]
        LV_REPO[Repository Layer]
        LV_QUEUE[Horizon Queue Workers]
        LV_SCHED[Scheduler<br/>Retention / GDPR cleanup]
        LV_WS[WebSocket Server<br/>Laravel Reverb]
    end

    subgraph AI_SERVICES["AI Services (Namespace: ai)"]
        ORCH[LangGraph Orchestrator<br/>FastAPI]
        EMB[Embedding Service<br/>FastAPI]
        SRCH[Search Service<br/>FastAPI]
        DOC[Document Generator<br/>FastAPI]
    end

    subgraph DATA["Data Layer"]
        PG[(PostgreSQL 16<br/>Primary Business Data)]
        REDIS[(Redis 7<br/>Cache + Sessions)]
        ES[(Elasticsearch 8<br/>Search + Vectors)]
        MQ[RabbitMQ 3.13<br/>Message Broker]
        S3[MinIO / AWS S3<br/>Files + Documents]
    end

    subgraph LLM["LLM APIs"]
        OAI_CHAT[OpenAI GPT-4o<br/>Chat Completions]
        OAI_EMB[OpenAI<br/>Embeddings]
        OAI_WSP[OpenAI Whisper<br/>Audio → Text]
    end

    subgraph OBS["Observability"]
        PROM[Prometheus]
        LOKI[Loki]
        JAEGER[Jaeger]
        GRAFANA[Grafana]
        LANGSMITH[LangSmith]
    end

    WEB --> CF
    MOB --> CF
    API_CONSUMER --> CF
    CF --> ALB
    ALB --> NGINX
    NGINX --> LV_API
    
    LV_API --> LV_SVC
    LV_SVC --> LV_REPO
    LV_REPO --> PG
    LV_SVC --> REDIS
    LV_SVC --> MQ
    LV_SVC --> S3
    LV_SVC --> ORCH
    LV_QUEUE --> PG
    LV_QUEUE --> REDIS
    LV_WS --> REDIS

    MQ --> ORCH
    ORCH --> EMB
    ORCH --> SRCH
    ORCH --> DOC
    ORCH --> PG
    ORCH --> REDIS
    ORCH --> S3
    ORCH --> MQ

    EMB --> OAI_EMB
    EMB --> ES
    SRCH --> ES
    ORCH --> OAI_CHAT
    ORCH --> OAI_WSP
    DOC --> OAI_CHAT

    LV_API --> PROM
    LV_API --> LOKI
    ORCH --> PROM
    ORCH --> LOKI
    ORCH --> JAEGER
    ORCH --> LANGSMITH
    PROM --> GRAFANA
    LOKI --> GRAFANA
    JAEGER --> GRAFANA
```

---

## 10.2 Full API Flow: CV Upload → Ranking → Interview Invite

```mermaid
sequenceDiagram
    participant R as Recruiter (Browser)
    participant LV as Laravel API
    participant S3 as MinIO/S3
    participant MQ as RabbitMQ
    participant LG as LangGraph
    participant CV as CV Parser Agent
    participant RK as Ranking Agent
    participant EM as Email Agent
    participant OAI as OpenAI
    participant ES as Elasticsearch
    participant PG as PostgreSQL
    participant WS as WebSocket

    Note over R,WS: Phase 1 — Upload CV
    R->>LV: POST /api/v1/candidates/{id}/cv (multipart)
    LV->>LV: Validate MIME, size, ClamAV scan
    LV->>S3: Store encrypted file
    LV->>PG: Create ai_tasks (status=pending)
    LV->>MQ: Publish cv.parse.requested
    LV->>R: 202 Accepted {task_id}

    Note over MQ,ES: Phase 2 — CV Parsing (Async)
    MQ->>LG: Consume cv.parse.requested
    LG->>CV: Start CVParserGraph
    CV->>S3: Download file
    CV->>CV: Extract text (PyMuPDF)
    CV->>OAI: GPT-4o extraction (JSON mode)
    OAI->>CV: Structured profile
    CV->>CV: Validate + guardrails
    CV->>ES: Index candidate + store embedding
    CV->>PG: Update candidate_profiles
    CV->>MQ: Publish cv.parse.completed
    MQ->>LV: Consume cv.parse.completed
    LV->>WS: Push "CV parsed" to recruiter
    WS->>R: Real-time notification

    Note over LG,OAI: Phase 3 — Auto Ranking (if auto-match enabled)
    MQ->>LG: Consume candidate.rank.requested
    LG->>RK: Start RankingGraph
    RK->>ES: kNN search (top 50 similar)
    RK->>OAI: GPT-4o scoring + reasoning
    OAI->>RK: Scores + recommendation
    RK->>RK: Apply bias guardrails
    RK->>PG: Store ranking_results
    RK->>MQ: Publish candidate.ranked
    MQ->>LV: Update application ranking_score
    LV->>WS: Push ranking result to recruiter
    WS->>R: Shortlist updated notification

    Note over R,EM: Phase 4 — Recruiter Reviews + Invites
    R->>LV: POST /api/v1/applications/{id}/advance (stage=interview)
    LV->>PG: Update application stage
    LV->>MQ: Publish email.send.requested
    MQ->>LG: Consume email.send.requested
    LG->>EM: Start EmailGraph
    EM->>PG: Check GDPR consent
    EM->>OAI: Generate personalised email
    EM->>EM: Validate content guardrails
    EM->>EM: Send via AWS SES
    EM->>PG: Log email_sent event
    EM->>MQ: Publish email.sent
    LV->>R: Application stage updated
```

---

## 10.3 Deployment Architecture Diagram

```mermaid
graph TB
    subgraph VPC["AWS VPC — eu-west-1"]
        subgraph PUBLIC["Public Subnets (3 AZs)"]
            IGW[Internet Gateway]
            ALB[Application Load Balancer]
            NAT[NAT Gateways x3]
        end

        subgraph PRIVATE_APP["Private Subnets — App Tier"]
            subgraph AZ1["AZ eu-west-1a"]
                NODE_APP_1[EKS Node<br/>m6i.xlarge]
                NODE_AI_1[EKS Node<br/>c6i.2xlarge]
            end
            subgraph AZ2["AZ eu-west-1b"]
                NODE_APP_2[EKS Node<br/>m6i.xlarge]
                NODE_AI_2[EKS Node<br/>c6i.2xlarge]
            end
            subgraph AZ3["AZ eu-west-1c"]
                NODE_APP_3[EKS Node<br/>m6i.xlarge]
                NODE_AI_3[EKS Node<br/>c6i.2xlarge]
            end
        end

        subgraph PRIVATE_DATA["Private Subnets — Data Tier"]
            subgraph RDS_CLUSTER["RDS Aurora Cluster"]
                PG_W[Writer<br/>r6g.xlarge]
                PG_R1[Reader 1]
                PG_R2[Reader 2]
            end
            REDIS_CLUSTER[ElastiCache Redis<br/>r6g.large x2]
            ES_CLUSTER[Elasticsearch<br/>r6g.large x3]
            MQ_CLUSTER[RabbitMQ<br/>mq.m5.large x3]
        end

        subgraph STORAGE["Storage"]
            S3_BUCKET[S3 Buckets<br/>SSE-KMS]
            KMS_KEY[AWS KMS<br/>CMK]
        end
    end

    subgraph EXTERNAL["External Services"]
        SECRETS[AWS Secrets Manager]
        ECR[Amazon ECR]
        ROUTE53[Route 53]
        CF_CDN[CloudFront]
        SES[Amazon SES]
        OPENAI[OpenAI API<br/>EU endpoints]
    end

    subgraph DR["DR Region — eu-central-1"]
        RDS_DR[Aurora Global DB<br/>Secondary]
        S3_DR[S3 Replication]
        EKS_DR[EKS Standby]
    end

    ROUTE53 --> CF_CDN
    CF_CDN --> ALB
    ALB --> NODE_APP_1
    ALB --> NODE_APP_2
    ALB --> NODE_APP_3
    NODE_APP_1 --> PG_W
    NODE_AI_1 --> ES_CLUSTER
    PG_W --> RDS_DR
    S3_BUCKET --> S3_DR
```

---

## 10.4 LangGraph Pseudocode — Ranking Agent Full Example

```python
"""
Complete Candidate Ranking Agent — LangGraph Implementation
"""

from typing import TypedDict, Annotated
from langgraph.graph import StateGraph, END, START
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver


# ─── State Definition ────────────────────────────────────────────────────────

class RankingState(TypedDict):
    # Inputs
    task_id: str
    org_id: str
    job_id: str
    candidate_ids: list[str]
    ranking_criteria: dict

    # Processing
    job_requirements: dict | None
    candidate_profiles: list[dict]
    semantic_scores: dict[str, float]    # candidate_id → score
    llm_scores: dict[str, dict]          # candidate_id → {scores + reasoning}

    # Guardrails
    guardrail_violations: list[str]
    requires_human_review: bool
    human_decision: str | None

    # Output
    ranked_results: list[dict]
    completed: bool
    error: str | None


# ─── Node Functions ───────────────────────────────────────────────────────────

async def load_job_requirements(state: RankingState) -> RankingState:
    """Load and validate job requirements from PostgreSQL."""
    job = await job_repo.get_with_requirements(state["job_id"])
    return {**state, "job_requirements": job.to_ranking_dict()}


async def semantic_filter(state: RankingState) -> RankingState:
    """
    Use Elasticsearch kNN to pre-filter candidates by semantic similarity.
    Reduces LLM calls by filtering to top-50 semantically similar candidates.
    """
    job_text = format_job_for_embedding(state["job_requirements"])
    query_vector = await embedding_service.embed([job_text])

    results = await es_service.search_candidates(
        query_vector=query_vector[0],
        candidate_ids=state["candidate_ids"],
        org_id=state["org_id"],
        top_k=min(50, len(state["candidate_ids"])),
    )

    semantic_scores = {r.candidate_id: r.score for r in results}
    filtered_ids = list(semantic_scores.keys())

    profiles = await candidate_repo.get_batch(filtered_ids)

    return {
        **state,
        "candidate_profiles": [p.to_dict() for p in profiles],
        "semantic_scores": semantic_scores,
    }


async def llm_score_candidates(state: RankingState) -> RankingState:
    """
    Use GPT-4o to score each candidate against job requirements.
    Processes in batches of 5 to manage token budget.
    """
    llm_scores = {}
    batch_size = 5
    profiles = state["candidate_profiles"]

    for i in range(0, len(profiles), batch_size):
        batch = profiles[i : i + batch_size]

        response = await llm_provider.complete(
            messages=[
                {"role": "system", "content": RANKING_SYSTEM_PROMPT},
                {"role": "user", "content": RANKING_USER_PROMPT.format(
                    job_requirements=json.dumps(state["job_requirements"]),
                    candidates=json.dumps(batch),
                )},
            ],
            model="gpt-4o",
            temperature=0.2,
            response_format={"type": "json_object"},
            max_tokens=2000,
        )

        batch_scores = json.loads(response.content)["scores"]
        llm_scores.update({s["candidate_id"]: s for s in batch_scores})

    return {**state, "llm_scores": llm_scores}


async def apply_bias_guardrails(state: RankingState) -> RankingState:
    """Check LLM scoring output for discriminatory patterns."""
    violations = []

    for candidate_id, score_data in state["llm_scores"].items():
        result = await guardrails.check_ranking_output(score_data)
        if not result.passed:
            violations.extend(result.violations)

    return {
        **state,
        "guardrail_violations": violations,
        "requires_human_review": len(violations) > 0,
    }


async def compile_final_ranking(state: RankingState) -> RankingState:
    """Merge semantic + LLM scores into final weighted ranking."""
    ranked = []

    for candidate_id, llm_data in state["llm_scores"].items():
        semantic = state["semantic_scores"].get(candidate_id, 0.0)

        # Weighted combination
        overall = (
            semantic * 0.3 +                           # Semantic similarity
            llm_data["skill_score"] * 0.35 +           # Skill match
            llm_data["experience_score"] * 0.25 +      # Experience relevance
            llm_data["education_score"] * 0.10         # Education fit
        )

        ranked.append({
            "candidate_id": candidate_id,
            "overall_score": round(overall, 3),
            "semantic_similarity": round(semantic, 3),
            "skill_score": llm_data["skill_score"],
            "experience_score": llm_data["experience_score"],
            "education_score": llm_data["education_score"],
            "reasoning": llm_data["reasoning"],
            "recommended_action": (
                "invite" if overall >= 0.75 else
                "review" if overall >= 0.50 else
                "reject"
            ),
        })

    ranked.sort(key=lambda x: x["overall_score"], reverse=True)

    return {**state, "ranked_results": ranked[:20], "completed": True}


async def store_results(state: RankingState) -> RankingState:
    """Persist ranking results and trigger downstream events."""
    await ranking_repo.store_batch(state["task_id"], state["ranked_results"])

    await event_bus.publish("candidate.ranked", {
        "task_id": state["task_id"],
        "job_id": state["job_id"],
        "org_id": state["org_id"],
        "top_candidates": state["ranked_results"][:5],
    })

    return state


async def human_review_node(state: RankingState) -> RankingState:
    """Pause and request human review due to guardrail violations."""
    await event_bus.publish("ai.human_review.requested", {
        "task_id": state["task_id"],
        "reason": "guardrail_violations",
        "violations": state["guardrail_violations"],
        "partial_results": state.get("ranked_results"),
    })
    return state


# ─── Routing Functions ────────────────────────────────────────────────────────

def route_after_guardrails(state: RankingState) -> str:
    if state["requires_human_review"]:
        return "human_review"
    return "compile"


def route_after_human_review(state: RankingState) -> str:
    decision = state.get("human_decision")
    if decision == "approved":
        return "compile"
    if decision == "rejected":
        return "end"
    return "wait"  # Still pending


# ─── Graph Assembly ───────────────────────────────────────────────────────────

def build_ranking_graph(checkpointer: AsyncPostgresSaver) -> CompiledGraph:
    workflow = StateGraph(RankingState)

    workflow.add_node("load_job",         load_job_requirements)
    workflow.add_node("semantic_filter",  semantic_filter)
    workflow.add_node("llm_score",        llm_score_candidates)
    workflow.add_node("guardrails",       apply_bias_guardrails)
    workflow.add_node("compile",          compile_final_ranking)
    workflow.add_node("store",            store_results)
    workflow.add_node("human_review",     human_review_node)

    workflow.add_edge(START,              "load_job")
    workflow.add_edge("load_job",         "semantic_filter")
    workflow.add_edge("semantic_filter",  "llm_score")
    workflow.add_edge("llm_score",        "guardrails")

    workflow.add_conditional_edges("guardrails", route_after_guardrails, {
        "human_review": "human_review",
        "compile":      "compile",
    })

    workflow.add_conditional_edges("human_review", route_after_human_review, {
        "compile": "compile",
        "end":     END,
        "wait":    END,  # Checkpoint saved; resumed on human decision
    })

    workflow.add_edge("compile", "store")
    workflow.add_edge("store",   END)

    return workflow.compile(
        checkpointer=checkpointer,
        interrupt_before=["human_review"],
    )
```

---

## 10.5 Folder Structures

### Laravel Project Structure

```
laravel/
├── app/
│   ├── Domain/
│   │   ├── Authentication/
│   │   │   ├── Models/User.php
│   │   │   ├── Services/AuthService.php
│   │   │   ├── Services/MfaService.php
│   │   │   ├── Repositories/UserRepositoryInterface.php
│   │   │   ├── Events/UserLoggedIn.php
│   │   │   └── DTOs/LoginDTO.php
│   │   ├── Organizations/
│   │   ├── Candidates/
│   │   ├── Jobs/
│   │   ├── Applications/
│   │   ├── AITasks/
│   │   ├── AuditLogs/
│   │   ├── Billing/
│   │   ├── Notifications/
│   │   └── GDPR/
│   ├── Application/
│   │   ├── Commands/
│   │   ├── Queries/
│   │   └── Handlers/
│   ├── Infrastructure/
│   │   ├── Persistence/Eloquent/
│   │   ├── Messaging/RabbitMQ/
│   │   ├── Cache/
│   │   ├── Storage/
│   │   └── External/
│   └── Presentation/
│       ├── Http/Controllers/Api/V1/
│       ├── Http/Requests/
│       ├── Http/Resources/
│       ├── Http/Middleware/
│       └── Console/Commands/
├── config/
├── database/migrations/
├── routes/api.php
├── tests/
│   ├── Unit/
│   ├── Feature/
│   └── Architecture/  # PHPArkitect tests
└── docker/
```

### Python AI Services Structure

```
ai-services/
├── apps/
│   ├── orchestrator/
│   │   ├── main.py
│   │   ├── api/v1/
│   │   ├── agents/
│   │   │   ├── cv_parser/
│   │   │   │   ├── graph.py
│   │   │   │   ├── state.py
│   │   │   │   ├── nodes.py
│   │   │   │   └── tools.py
│   │   │   ├── ranker/
│   │   │   ├── interview/
│   │   │   ├── email/
│   │   │   ├── visa/
│   │   │   └── assistant/
│   │   └── workers/
│   ├── embeddings/
│   ├── search/
│   └── documents/
├── shared/
│   ├── llm/
│   │   ├── providers/
│   │   └── prompts/
│   ├── database/
│   ├── messaging/
│   ├── storage/
│   ├── observability/
│   └── schemas/
├── evals/
│   ├── datasets/
│   └── runners/
├── tests/
├── k8s/
├── docker/
└── pyproject.toml
```

---

## 10.6 Scaling Recommendations

### Tier 1: Startup (0–1,000 candidates/month)
```
- EKS: 3 nodes (m6i.large)
- RDS: db.t4g.medium single instance
- Redis: cache.t4g.medium
- Elasticsearch: single node
- Cost: ~€800/month
```

### Tier 2: Growth (1,000–10,000 candidates/month)
```
- EKS: 6-10 nodes (m6i.xlarge)
- RDS: db.r6g.large writer + 1 reader
- Redis: cache.r6g.large cluster
- Elasticsearch: 3-node cluster
- Cost: ~€2,500/month
```

### Tier 3: Scale (10,000+ candidates/month)
```
- EKS: 15-30 nodes, autoscaling with KEDA
- RDS: Aurora Serverless v2 (auto-scales 2-64 ACUs)
- Redis: ElastiCache cluster mode (3 shards)
- Elasticsearch: 6-node cluster (dedicated master)
- Multi-region active-passive
- Cost: ~€6,000–€15,000/month (depends on AI usage)
```

---

## 10.7 Architecture Tradeoffs

### Shared DB Multi-Tenancy vs. Separate DB per Tenant

| Approach | Pros | Cons | Recommendation |
|----------|------|------|---------------|
| Shared DB + row isolation | Simple ops, cost-effective | Noisy neighbour risk | ✅ Use for Tier 1-2 |
| Schema per tenant | Better isolation, easy backup | Schema explosion at scale | Consider at 500+ orgs |
| DB per tenant | Full isolation, easy GDPR | Very expensive to operate | Only for enterprise contracts |

**Decision**: Row-level isolation with PostgreSQL RLS + application-layer scopes. Migrate high-volume enterprise tenants to dedicated schemas on request.

### RabbitMQ vs. AWS SQS/SNS

| | RabbitMQ | SQS/SNS |
|--|----------|---------|
| Routing flexibility | High (exchanges, routing keys) | Moderate |
| Operational overhead | Medium (you manage cluster) | None (managed) |
| Cost | Fixed (EC2) | Pay per message |
| Dead-letter queues | Native | Native |
| Priority queues | Yes | No |

**Decision**: Self-hosted RabbitMQ on EKS for full routing flexibility and EU data residency control. Acceptable operational overhead at this scale.

### LangGraph vs. Custom Orchestration

| | LangGraph | Custom State Machine |
|--|-----------|---------------------|
| Human-in-the-loop | Built-in interrupt | Custom impl needed |
| Checkpointing | Built-in (Redis/PG) | Custom impl needed |
| Debugging/observability | LangSmith native | Custom |
| Learning curve | Moderate | Low |
| Production maturity | Proven (2024+) | Depends on impl |

**Decision**: LangGraph is the right choice here. The built-in checkpointing and HITL are exactly what this system needs. The main risk is version lock-in — mitigate by abstracting graph construction behind interfaces.

---

## 10.8 Security Architecture Summary

```mermaid
graph TD
    subgraph PERIMETER["Perimeter Security"]
        WAF[AWS WAF<br/>SQL injection, XSS, rate limits]
        TLS[TLS 1.3<br/>All traffic encrypted]
        DDOS[AWS Shield Standard<br/>DDoS protection]
    end

    subgraph APP_SEC["Application Security"]
        AUTH[JWT + Sanctum Auth]
        RBAC[Spatie RBAC<br/>Role + Permission]
        TENANT[Tenant Isolation<br/>Global Scope + RLS]
        CSRF[CSRF Protection]
        HEADERS[Security Headers<br/>HSTS, CSP, X-Frame]
    end

    subgraph DATA_SEC["Data Security"]
        COL_ENC[Column Encryption<br/>pgcrypto AES-256]
        S3_ENC[S3 SSE-KMS<br/>File encryption]
        SECRET_MGR[AWS Secrets Manager<br/>Key rotation]
        AUDIT[Immutable Audit Logs<br/>Append-only + partitioned]
    end

    subgraph AI_SEC["AI Safety"]
        GUARDRAILS[Bias Guardrails<br/>Discriminatory content filter]
        HITL[Human-in-the-loop<br/>Low confidence → human review]
        STRUCT_OUT[Structured Outputs<br/>Pydantic validation]
        GDPR_FILTER[PII Filter<br/>No PII in LangSmith]
    end
```

---

## 10.9 Production Readiness Checklist

```
Infrastructure:
✅ EKS cluster with node groups for app and AI workloads
✅ Aurora PostgreSQL with read replicas
✅ ElastiCache Redis in cluster mode
✅ Elasticsearch 3-node cluster
✅ RabbitMQ quorum queues (3-node)
✅ S3 with cross-region replication
✅ AWS KMS for encryption key management
✅ AWS Secrets Manager with rotation
✅ WAF rules active
✅ TLS 1.3 enforced

Application:
✅ Health check endpoints (/health, /health/ready)
✅ Graceful shutdown (SIGTERM handling)
✅ Zero-downtime deployments (rolling + blue-green)
✅ Circuit breakers for external APIs
✅ Rate limiting per tenant + per endpoint
✅ Request ID propagation
✅ Structured logging (JSON)
✅ OpenTelemetry tracing
✅ Prometheus metrics exported

GDPR:
✅ Consent management implemented
✅ Right to erasure automated
✅ Data portability export
✅ Retention policies automated
✅ DPA signed with all sub-processors
✅ DPIA completed for AI processing
✅ Data residency enforced (EU-only)
✅ DPO designated and registered

AI:
✅ Prompt versions in database
✅ Evaluation pipeline automated
✅ Guardrails active
✅ Human review checkpoints
✅ Hallucination detection
✅ Token budget enforced
✅ LangSmith tracing active
✅ Fallback models configured
✅ Cost alerts configured

Operations:
✅ ArgoCD GitOps configured
✅ Grafana dashboards for all services
✅ PagerDuty alerting
✅ Runbooks documented
✅ DR tested (quarterly)
✅ Backup restore tested
✅ Penetration test completed annually
✅ Dependency vulnerability scanning (Snyk)
```
