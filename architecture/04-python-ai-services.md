# 4. Python AI Services Architecture

## 4.1 Service Boundaries & Folder Structure

```
ai-services/
├── apps/
│   ├── orchestrator/          # Main FastAPI app (LangGraph runner)
│   │   ├── main.py
│   │   ├── api/
│   │   │   ├── v1/
│   │   │   │   ├── tasks.py
│   │   │   │   ├── interviews.py
│   │   │   │   ├── search.py
│   │   │   │   └── health.py
│   │   ├── agents/
│   │   │   ├── cv_parser/
│   │   │   ├── ranker/
│   │   │   ├── interview/
│   │   │   ├── email/
│   │   │   ├── visa/
│   │   │   └── assistant/
│   │   ├── workers/
│   │   │   ├── rabbitmq_consumer.py
│   │   │   └── task_dispatcher.py
│   │   └── core/
│   │       ├── config.py
│   │       ├── dependencies.py
│   │       └── exceptions.py
│   │
│   ├── embeddings/            # Embedding microservice
│   │   ├── main.py
│   │   ├── api/
│   │   ├── services/
│   │   └── models/
│   │
│   ├── search/                # Semantic search microservice
│   │   ├── main.py
│   │   ├── api/
│   │   └── services/
│   │
│   └── documents/             # Document generation microservice
│       ├── main.py
│       ├── api/
│       └── generators/
│
├── shared/
│   ├── llm/
│   │   ├── providers/
│   │   │   ├── base.py
│   │   │   ├── openai_provider.py
│   │   │   └── fallback_provider.py
│   │   ├── prompts/
│   │   │   ├── registry.py
│   │   │   └── versions/
│   │   │       ├── v1/
│   │   │       └── v2/
│   │   └── models.py
│   ├── database/
│   │   ├── session.py
│   │   ├── models.py
│   │   └── repositories/
│   ├── messaging/
│   │   ├── rabbitmq.py
│   │   └── events.py
│   ├── storage/
│   │   └── minio_client.py
│   ├── observability/
│   │   ├── logging.py
│   │   ├── tracing.py
│   │   └── metrics.py
│   └── schemas/
│       ├── candidates.py
│       ├── jobs.py
│       └── tasks.py
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── docker/
│   ├── Dockerfile.orchestrator
│   ├── Dockerfile.embeddings
│   └── Dockerfile.documents
│
├── pyproject.toml
└── docker-compose.yml
```

---

## 4.2 FastAPI Main Application

```python
# apps/orchestrator/main.py
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from shared.observability.tracing import setup_tracing
from shared.observability.logging import setup_logging
from shared.messaging.rabbitmq import RabbitMQConsumer
from apps.orchestrator.api.v1 import tasks, interviews, search, health

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    setup_tracing(app)
    setup_logging()
    consumer = RabbitMQConsumer()
    await consumer.start()
    app.state.rabbitmq_consumer = consumer
    yield
    # Shutdown
    await consumer.stop()

app = FastAPI(
    title="AI Recruitment Orchestrator",
    version="1.0.0",
    docs_url="/docs" if settings.DEBUG else None,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Internal auth middleware
app.add_middleware(InternalServiceAuthMiddleware)

# Request ID propagation
app.add_middleware(RequestIdMiddleware)

app.include_router(health.router, prefix="/health", tags=["health"])
app.include_router(tasks.router, prefix="/api/v1/tasks", tags=["tasks"])
app.include_router(interviews.router, prefix="/api/v1/interviews", tags=["interviews"])
app.include_router(search.router, prefix="/api/v1/search", tags=["search"])
```

---

## 4.3 OpenAI Provider Abstraction

```python
# shared/llm/providers/base.py
from abc import ABC, abstractmethod
from typing import AsyncIterator

class LLMProvider(ABC):
    @abstractmethod
    async def complete(
        self,
        messages: list[dict],
        model: str,
        temperature: float = 0.7,
        max_tokens: int = 2000,
        response_format: dict | None = None,
        stream: bool = False,
    ) -> LLMResponse | AsyncIterator[str]:
        pass

    @abstractmethod
    async def embed(
        self, texts: list[str], model: str = "text-embedding-3-large"
    ) -> list[list[float]]:
        pass

# shared/llm/providers/openai_provider.py
class OpenAIProvider(LLMProvider):
    def __init__(self, api_key: str, org_id: str | None = None):
        self.client = AsyncOpenAI(
            api_key=api_key,
            organization=org_id,
            timeout=httpx.Timeout(30.0, connect=5.0),
            max_retries=0,  # We handle retries ourselves
        )
        self.metrics = LLMMetrics()

    async def complete(self, messages, model, temperature=0.7, 
                       max_tokens=2000, response_format=None, stream=False):
        start_time = time.monotonic()
        try:
            response = await self.client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
                response_format=response_format,
                stream=stream,
            )
            
            latency = time.monotonic() - start_time
            self.metrics.record_completion(
                model=model,
                prompt_tokens=response.usage.prompt_tokens,
                completion_tokens=response.usage.completion_tokens,
                latency=latency,
            )
            
            return LLMResponse(
                content=response.choices[0].message.content,
                model=model,
                usage=response.usage,
                latency=latency,
            )
        except RateLimitError:
            self.metrics.record_rate_limit(model)
            raise
        except APIError as e:
            logger.error("openai_api_error", model=model, error=str(e))
            raise

# shared/llm/providers/fallback_provider.py
class FallbackLLMProvider(LLMProvider):
    """Routes to primary, falls back to secondary on rate limits or errors."""
    
    def __init__(
        self,
        primary: LLMProvider,
        fallback: LLMProvider,
        fallback_model_map: dict[str, str],
    ):
        self.primary = primary
        self.fallback = fallback
        self.fallback_model_map = fallback_model_map  # e.g., {"gpt-4o": "gpt-4o-mini"}

    async def complete(self, messages, model, **kwargs):
        try:
            return await self.primary.complete(messages, model, **kwargs)
        except (RateLimitError, ServiceUnavailableError) as e:
            fallback_model = self.fallback_model_map.get(model, "gpt-4o-mini")
            logger.warning("llm_fallback", original_model=model, fallback_model=fallback_model)
            return await self.fallback.complete(messages, fallback_model, **kwargs)
```

---

## 4.4 Prompt Management

```python
# shared/llm/prompts/registry.py
class PromptRegistry:
    """Version-controlled prompt management with A/B testing support."""
    
    def __init__(self, db: AsyncSession):
        self.db = db
        self._cache: dict[str, Prompt] = {}

    async def get(
        self,
        name: str,
        version: str = "latest",
        variant: str = "default",
    ) -> Prompt:
        cache_key = f"{name}:{version}:{variant}"
        
        if cache_key in self._cache:
            return self._cache[cache_key]
        
        prompt = await self.db.execute(
            select(PromptVersion)
            .where(PromptVersion.name == name)
            .where(PromptVersion.version == version if version != "latest" 
                   else PromptVersion.is_active == True)
            .where(PromptVersion.variant == variant)
        )
        
        result = prompt.scalar_one_or_none()
        if not result:
            raise PromptNotFoundError(f"Prompt {name}:{version}:{variant} not found")
        
        self._cache[cache_key] = result
        return result

    def render(self, prompt: Prompt, variables: dict) -> str:
        return jinja2.Template(prompt.template).render(**variables)

# Database model for prompt versioning
class PromptVersion(Base):
    __tablename__ = "prompt_versions"
    
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(index=True)
    version: Mapped[str]
    variant: Mapped[str] = mapped_column(default="default")
    template: Mapped[str]  # Jinja2 template
    is_active: Mapped[bool] = mapped_column(default=False)
    model_hint: Mapped[str | None]
    max_tokens_hint: Mapped[int | None]
    temperature_hint: Mapped[float | None]
    created_at: Mapped[datetime]
    created_by: Mapped[str]
    evaluation_score: Mapped[float | None]
```

---

## 4.5 RabbitMQ Worker Architecture

```python
# apps/orchestrator/workers/rabbitmq_consumer.py
class RabbitMQConsumer:
    def __init__(self):
        self.connection: aio_pika.Connection | None = None
        self.channel: aio_pika.Channel | None = None
        self.handlers: dict[str, MessageHandler] = {
            "cv.parse.requested": CVParseHandler(),
            "candidate.rank.requested": RankingHandler(),
            "interview.start.requested": InterviewHandler(),
            "email.send.requested": EmailHandler(),
            "visa.assess.requested": VisaHandler(),
            "human.decision.made": HumanDecisionHandler(),
        }

    async def start(self):
        self.connection = await aio_pika.connect_robust(
            settings.RABBITMQ_URL,
            reconnect_interval=5,
        )
        self.channel = await self.connection.channel()
        await self.channel.set_qos(prefetch_count=10)

        exchange = await self.channel.get_exchange("recruitment.tasks")

        # Bind queues for each handler
        for routing_key in self.handlers:
            queue = await self.channel.declare_queue(
                f"ai.{routing_key.replace('.', '_')}",
                durable=True,
                arguments={
                    "x-dead-letter-exchange": "recruitment.dlq",
                    "x-message-ttl": 3600000,  # 1 hour TTL
                }
            )
            await queue.bind(exchange, routing_key=routing_key)
            await queue.consume(self._process_message(routing_key))

    async def _process_message(self, routing_key: str):
        async def handler(message: aio_pika.IncomingMessage):
            async with message.process(requeue=False):
                handler = self.handlers[routing_key]
                try:
                    payload = json.loads(message.body)
                    await handler.handle(payload)
                except Exception as e:
                    logger.error(
                        "message_processing_failed",
                        routing_key=routing_key,
                        error=str(e),
                        message_id=message.message_id,
                    )
                    # Route to DLQ after max attempts
                    if message.headers.get("x-death", [{}])[0].get("count", 0) >= 3:
                        await self._send_to_dlq(message, str(e))
                    else:
                        raise  # Trigger requeue with delay
        return handler
```

---

## 4.6 Async Processing & Task Lifecycle

```python
# apps/orchestrator/api/v1/tasks.py
router = APIRouter()

@router.post("/{task_id}/execute", status_code=202)
async def execute_task(
    task_id: str,
    background_tasks: BackgroundTasks,
    task_service: TaskService = Depends(get_task_service),
    _: dict = Depends(verify_internal_token),
):
    """Synchronous kick-off for direct API invocation (alternative to RabbitMQ)."""
    task = await task_service.get_task(task_id)
    background_tasks.add_task(task_service.execute_async, task)
    return {"task_id": task_id, "status": "accepted"}

@router.get("/{task_id}/status")
async def get_task_status(
    task_id: str,
    task_service: TaskService = Depends(get_task_service),
):
    task = await task_service.get_task(task_id)
    return TaskStatusResponse(
        task_id=task.id,
        status=task.status,
        progress=task.progress_pct,
        result=task.result if task.status == "completed" else None,
        requires_review=task.requires_human_review,
    )
```

---

## 4.7 Observability & Logging

```python
# shared/observability/logging.py
import structlog

def setup_logging():
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.StackInfoRenderer(),
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.INFO),
        context_class=dict,
        logger_factory=structlog.PrintLoggerFactory(),
    )

# Every log emits structured JSON:
# {
#   "event": "cv_parse_completed",
#   "task_id": "...",
#   "candidate_id": "...",
#   "duration_ms": 1234,
#   "model": "gpt-4o",
#   "tokens_used": 2100,
#   "timestamp": "2026-06-02T10:00:00Z",
#   "trace_id": "...",
#   "span_id": "..."
# }

# shared/observability/tracing.py
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor

def setup_tracing(app: FastAPI):
    provider = TracerProvider()
    exporter = OTLPSpanExporter(endpoint=settings.OTEL_EXPORTER_OTLP_ENDPOINT)
    provider.add_span_processor(BatchSpanProcessor(exporter))
    trace.set_tracer_provider(provider)
    
    FastAPIInstrumentor.instrument_app(app)
    HTTPXClientInstrumentor().instrument()
    SQLAlchemyInstrumentor().instrument()
```

---

## 4.8 Embedding Service

```python
# apps/embeddings/services/embedding_service.py
class EmbeddingService:
    def __init__(self, llm_provider: LLMProvider, es_client: AsyncElasticsearch):
        self.llm = llm_provider
        self.es = es_client

    async def embed_and_store_candidate(
        self, candidate_id: str, profile: CandidateProfile
    ) -> str:
        # Create rich text representation for embedding
        text = self._profile_to_embedding_text(profile)
        
        # Generate embedding
        embeddings = await self.llm.embed([text])
        vector = embeddings[0]
        
        # Store in Elasticsearch (dense_vector field)
        await self.es.index(
            index="candidates",
            id=candidate_id,
            body={
                "candidate_id": candidate_id,
                "profile_text": text,
                "embedding": vector,
                "skills": profile.skills,
                "experience_years": profile.total_experience_years,
                "location": profile.location,
                "languages": profile.languages,
                "updated_at": datetime.utcnow().isoformat(),
            }
        )
        return candidate_id

    async def semantic_search(
        self,
        query_text: str,
        filters: SearchFilters,
        top_k: int = 50,
    ) -> list[SearchResult]:
        query_embedding = (await self.llm.embed([query_text]))[0]
        
        response = await self.es.search(
            index="candidates",
            body={
                "knn": {
                    "field": "embedding",
                    "query_vector": query_embedding,
                    "k": top_k,
                    "num_candidates": top_k * 5,
                    "filter": self._build_es_filter(filters),
                },
                "_source": ["candidate_id", "skills", "experience_years", "location"],
            }
        )
        
        return [
            SearchResult(
                candidate_id=hit["_source"]["candidate_id"],
                score=hit["_score"],
                metadata=hit["_source"],
            )
            for hit in response["hits"]["hits"]
        ]
```
