# 9. AI Engineering Best Practices

## 9.1 Prompt Versioning & Management

```
Prompts are first-class assets — versioned, tested, and deployed like code.
```

### Prompt Lifecycle

```mermaid
graph LR
    WRITE[Write Prompt<br/>in YAML/DB] --> EVAL[Evaluate<br/>against test set]
    EVAL -->|score >= threshold| STAGE[Deploy to Staging<br/>variant=experiment]
    STAGE --> ABTEST[A/B Test<br/>5% traffic]
    ABTEST -->|improvement confirmed| PROD[Promote to Production<br/>is_active=true]
    ABTEST -->|no improvement| ROLLBACK[Keep previous version]
    PROD --> MONITOR[Monitor in production<br/>via LangSmith]
    MONITOR -->|degradation detected| ROLLBACK
```

### Prompt Schema

```yaml
# prompts/cv_extraction/v2.yaml
name: cv_extraction
version: "2.0.0"
variant: default
model_hint: gpt-4o
temperature_hint: 0.1
max_tokens_hint: 3000

system_template: |
  You are an expert HR data extraction specialist with 10 years of experience.
  Extract structured information from the provided CV text.
  
  Rules:
  - Return ONLY valid JSON matching the exact schema provided
  - Do NOT invent or infer information not explicitly stated
  - Normalize dates to ISO 8601 (YYYY-MM-DD)
  - Normalize job titles to standard forms (e.g., "Sr. SWE" → "Senior Software Engineer")
  - If a field is absent, return null — never return placeholder text
  - Language context: {{ language }}

user_template: |
  Extract candidate information from the following CV:
  
  <cv_text>
  {{ cv_text }}
  </cv_text>
  
  Required output schema:
  <schema>
  {{ schema }}
  </schema>

evaluation_dataset: datasets/cv_extraction_eval_v2.jsonl
minimum_score: 0.85
```

---

## 9.2 Evaluation Pipelines

```python
# evals/cv_extraction_eval.py

class CVExtractionEvaluator:
    """
    Automated evaluation pipeline for CV extraction quality.
    Run before every prompt promotion.
    """
    
    def __init__(self, llm: LLMProvider, dataset_path: str):
        self.llm = llm
        self.dataset = self._load_dataset(dataset_path)
    
    async def evaluate(self, prompt_version: str) -> EvaluationResult:
        results = []
        
        for example in self.dataset:
            predicted = await self._run_extraction(
                cv_text=example["input"],
                prompt_version=prompt_version,
            )
            
            scores = {
                "field_recall":    self._field_recall(predicted, example["expected"]),
                "field_precision": self._field_precision(predicted, example["expected"]),
                "date_accuracy":   self._date_accuracy(predicted, example["expected"]),
                "no_hallucination": self._no_hallucination_score(predicted, example["input"]),
                "schema_validity":  self._schema_validity(predicted),
            }
            
            results.append(ExampleResult(
                example_id=example["id"],
                scores=scores,
                overall=mean(scores.values()),
            ))
        
        overall_score = mean([r.overall for r in results])
        
        return EvaluationResult(
            prompt_version=prompt_version,
            overall_score=overall_score,
            per_metric=self._aggregate_metrics(results),
            failed_examples=[r for r in results if r.overall < 0.7],
            passed=overall_score >= 0.85,
        )
    
    def _no_hallucination_score(self, predicted: dict, source_text: str) -> float:
        """
        Check if predicted values are grounded in source text.
        Uses fuzzy string matching rather than LLM to avoid circular dependency.
        """
        extracted_values = self._flatten_values(predicted)
        grounded_count = 0
        
        for value in extracted_values:
            if value and self._is_grounded(str(value), source_text):
                grounded_count += 1
        
        return grounded_count / len(extracted_values) if extracted_values else 1.0
```

---

## 9.3 Hallucination Prevention

### Structured Outputs (JSON Mode)

```python
# Always use response_format={"type": "json_object"} for extraction tasks
# Combined with strict schema validation

async def extract_with_validation(
    text: str,
    schema: type[BaseModel],
    max_retries: int = 3,
) -> BaseModel:
    
    for attempt in range(max_retries):
        response = await llm.complete(
            messages=[...],
            model="gpt-4o",
            response_format={"type": "json_object"},
            temperature=0.1,  # Low temperature for factual extraction
        )
        
        try:
            # Strict Pydantic validation
            result = schema.model_validate_json(response.content)
            
            # Grounding check: ensure values exist in source
            if not grounding_check(result, text):
                if attempt < max_retries - 1:
                    logger.warning("hallucination_detected_retrying", attempt=attempt)
                    continue
                else:
                    # Flag for human review
                    raise HallucinationError("Output not grounded in source")
            
            return result
            
        except ValidationError as e:
            if attempt == max_retries - 1:
                raise
            logger.warning("schema_validation_failed", error=str(e), attempt=attempt)
    
    raise ExtractionError("Max retries exceeded")
```

### Grounding Check

```python
def grounding_check(output: BaseModel, source_text: str) -> bool:
    """
    Verify that key extracted values appear in the source text.
    Uses fuzzy matching (fuzz ratio >= 80) to handle minor normalisations.
    """
    from rapidfuzz import fuzz
    
    critical_fields = ["work_experience", "education", "skills"]
    source_lower = source_text.lower()
    
    for field_name in critical_fields:
        value = getattr(output, field_name, None)
        if not value:
            continue
        
        # Check company names, school names, etc.
        for item in (value if isinstance(value, list) else [value]):
            name = getattr(item, "company", None) or getattr(item, "institution", None)
            if name and fuzz.partial_ratio(name.lower(), source_lower) < 80:
                return False
    
    return True
```

---

## 9.4 Caching Strategy

```python
# Three-tier caching for LLM outputs

class LLMCachingLayer:
    """
    L1: In-process cache (TTL 60s) — same process hits
    L2: Redis cache (TTL 24h) — cross-pod hits, same content
    L3: Semantic cache — similar prompts return cached result
    """
    
    def __init__(self, redis: Redis):
        self.local_cache = TTLCache(maxsize=1000, ttl=60)
        self.redis = redis

    def _compute_cache_key(self, messages: list, model: str, temperature: float) -> str:
        """Deterministic key for identical requests."""
        content = json.dumps({
            "messages": messages,
            "model": model,
            "temperature": temperature,
        }, sort_keys=True)
        return f"llm_cache:{hashlib.sha256(content.encode()).hexdigest()}"

    async def get_or_compute(
        self,
        messages: list,
        model: str,
        temperature: float,
        compute_fn: Callable,
        use_cache: bool = True,
    ) -> LLMResponse:
        
        # Only cache deterministic (low temperature) calls
        if not use_cache or temperature > 0.3:
            return await compute_fn()
        
        key = self._compute_cache_key(messages, model, temperature)
        
        # L1: local
        if key in self.local_cache:
            metrics.increment("llm_cache.l1_hit")
            return self.local_cache[key]
        
        # L2: Redis
        cached = await self.redis.get(key)
        if cached:
            metrics.increment("llm_cache.l2_hit")
            result = LLMResponse.model_validate_json(cached)
            self.local_cache[key] = result
            return result
        
        # Compute
        metrics.increment("llm_cache.miss")
        result = await compute_fn()
        
        # Store in both caches
        await self.redis.setex(key, 86400, result.model_dump_json())
        self.local_cache[key] = result
        
        return result
```

### Embedding Cache

```python
# Embeddings are expensive — cache aggressively
# Key: SHA-256(text) → 24h TTL

async def embed_with_cache(texts: list[str]) -> list[list[float]]:
    results = [None] * len(texts)
    uncached_indices = []
    
    for i, text in enumerate(texts):
        key = f"embed:{hashlib.sha256(text.encode()).hexdigest()}"
        cached = await redis.get(key)
        if cached:
            results[i] = json.loads(cached)
        else:
            uncached_indices.append(i)
    
    if uncached_indices:
        uncached_texts = [texts[i] for i in uncached_indices]
        new_embeddings = await openai_client.embeddings.create(
            model="text-embedding-3-large",
            input=uncached_texts,
            dimensions=3072,
        )
        
        for j, idx in enumerate(uncached_indices):
            embedding = new_embeddings.data[j].embedding
            results[idx] = embedding
            key = f"embed:{hashlib.sha256(uncached_texts[j].encode()).hexdigest()}"
            await redis.setex(key, 86400, json.dumps(embedding))
    
    return results
```

---

## 9.5 Token Optimisation

```python
# Token budget management per task type

TOKEN_BUDGETS = {
    "cv_extraction":   {"max_input": 6000, "max_output": 2000},
    "ranking":         {"max_input": 3000, "max_output": 500},
    "interview_turn":  {"max_input": 4000, "max_output": 300},
    "email_generation":{"max_input": 1000, "max_output": 400},
    "assistant_chat":  {"max_input": 8000, "max_output": 1000},
}

class TokenOptimiser:
    
    def truncate_cv_text(self, text: str, max_tokens: int = 6000) -> str:
        """
        Intelligently truncate CV text to fit token budget.
        Prioritises: Personal Info > Work Experience > Education > Other
        """
        encoder = tiktoken.encoding_for_model("gpt-4o")
        
        if len(encoder.encode(text)) <= max_tokens:
            return text
        
        # Extract sections by priority
        sections = self._parse_cv_sections(text)
        result = []
        remaining_tokens = max_tokens
        
        for priority_section in ["personal", "experience", "education", "skills", "other"]:
            section_text = sections.get(priority_section, "")
            section_tokens = len(encoder.encode(section_text))
            
            if section_tokens <= remaining_tokens:
                result.append(section_text)
                remaining_tokens -= section_tokens
            else:
                # Truncate this section
                tokens = encoder.encode(section_text)[:remaining_tokens]
                result.append(encoder.decode(tokens))
                break
        
        return "\n\n".join(result)
    
    def select_model_by_complexity(self, task_type: str, complexity: float) -> str:
        """
        Use cheaper models for simple tasks.
        GPT-4o-mini is ~15x cheaper than GPT-4o.
        """
        if task_type == "email_generation" and complexity < 0.5:
            return "gpt-4o-mini"
        if task_type == "ranking" and complexity < 0.6:
            return "gpt-4o-mini"
        if task_type == "translation":
            return "gpt-4o-mini"  # Mini handles translation well
        return "gpt-4o"
```

---

## 9.6 Fallback Models

```python
# Model fallback chain
FALLBACK_CHAIN = {
    "gpt-4o": ["gpt-4o-mini", "gpt-3.5-turbo"],
    "text-embedding-3-large": ["text-embedding-3-small"],
}

# Circuit breaker for OpenAI
class OpenAICircuitBreaker:
    def __init__(self):
        self.failure_count = 0
        self.last_failure_time: datetime | None = None
        self.state = "closed"  # closed | open | half-open
        self.failure_threshold = 5
        self.recovery_timeout = 60  # seconds
    
    def record_failure(self):
        self.failure_count += 1
        self.last_failure_time = datetime.utcnow()
        if self.failure_count >= self.failure_threshold:
            self.state = "open"
            logger.error("openai_circuit_breaker_opened",
                        failure_count=self.failure_count)
    
    def can_attempt(self) -> bool:
        if self.state == "closed":
            return True
        if self.state == "open":
            elapsed = (datetime.utcnow() - self.last_failure_time).seconds
            if elapsed >= self.recovery_timeout:
                self.state = "half-open"
                return True
            return False
        return True  # half-open: allow one attempt
```

---

## 9.7 AI Observability with LangSmith

```python
# Configure LangSmith tracing for all LangGraph runs
import langsmith

os.environ["LANGCHAIN_TRACING_V2"] = "true"
os.environ["LANGCHAIN_ENDPOINT"] = "https://eu.api.smith.langchain.com"
os.environ["LANGCHAIN_API_KEY"] = settings.LANGSMITH_API_KEY
os.environ["LANGCHAIN_PROJECT"] = f"recruitment-platform-{settings.ENV}"

# Each agent run tagged with metadata for filtering
config = {
    "configurable": {"thread_id": task_id},
    "tags": [task_type, org_id, f"model:{model}"],
    "metadata": {
        "org_id": org_id,
        "task_type": task_type,
        "candidate_id": candidate_id,  # For trace filtering (no PII in tags)
    }
}

# Custom metrics tracked per run:
# - total_tokens, prompt_tokens, completion_tokens
# - latency_ms per node
# - retry_count
# - human_review_required (bool)
# - guardrail_violations (list)
# - final_confidence_score
```

---

## 9.8 Cost Optimisation Strategy

| Strategy | Expected Saving | Implementation |
|----------|----------------|----------------|
| Route simple tasks to GPT-4o-mini | 60-70% | Complexity classifier |
| Cache repeated embeddings | 40-50% | Redis SHA-256 key cache |
| Cache deterministic LLM calls | 20-30% | Redis prompt cache |
| Truncate inputs to token budget | 15-20% | Smart truncation |
| Batch embedding requests | 10-15% | Batch API calls |
| Skip re-ranking unchanged candidates | 30% | Change detection hash |
| Use streaming to reduce timeout retries | 5-10% | Streaming responses |

### Monthly Token Budget Allocation

```python
TOKEN_BUDGET_CONFIG = {
    "cv_parsing":     {"monthly_limit": 10_000_000, "alert_threshold": 0.8},
    "ranking":        {"monthly_limit": 5_000_000,  "alert_threshold": 0.8},
    "interviews":     {"monthly_limit": 20_000_000, "alert_threshold": 0.75},
    "email_gen":      {"monthly_limit": 2_000_000,  "alert_threshold": 0.9},
    "assistant":      {"monthly_limit": 8_000_000,  "alert_threshold": 0.8},
    "embeddings":     {"monthly_limit": 50_000_000, "alert_threshold": 0.85},
}
```

---

## 9.9 Structured Output Patterns

```python
# All LLM outputs are typed Pydantic models — never raw strings in business logic

class CandidateProfile(BaseModel):
    model_config = ConfigDict(strict=True)
    
    personal_info: PersonalInfo
    summary: str | None = None
    work_experience: list[WorkExperience] = Field(default_factory=list)
    education: list[Education] = Field(default_factory=list)
    skills: Skills = Field(default_factory=Skills)
    certifications: list[Certification] = Field(default_factory=list)
    languages: list[Language] = Field(default_factory=list)
    
    @field_validator("work_experience")
    @classmethod
    def validate_experience(cls, v: list[WorkExperience]) -> list[WorkExperience]:
        for exp in v:
            if exp.end_date and exp.start_date and exp.end_date < exp.start_date:
                raise ValueError(f"End date before start date for {exp.company}")
        return v

# Use TypeAdapter for partial validation
adapter = TypeAdapter(CandidateProfile)
try:
    profile = adapter.validate_json(llm_response)
except ValidationError as e:
    # Log validation failures for prompt improvement
    evaluation_logger.log_failure(
        prompt_version=prompt.version,
        error=str(e),
        raw_output=llm_response,
    )
    raise
```

---

## 9.10 Production AI Checklist

```
Pre-deployment:
✅ Prompt evaluated on test set (score >= 0.85)
✅ Output schema validated with strict Pydantic
✅ Grounding check implemented
✅ Guardrails for discriminatory content active
✅ Retry logic with exponential backoff
✅ Fallback model configured
✅ Human review checkpoint for low-confidence outputs
✅ Token budget enforced
✅ LangSmith tracing enabled
✅ Cost alert thresholds set
✅ GDPR: No PII in LangSmith tags
✅ Response caching for deterministic tasks

Post-deployment monitoring:
✅ P50/P95/P99 latency per agent
✅ Success rate per agent (target >= 95%)
✅ Human review rate (alert if > 20%)
✅ Token cost per task type
✅ Guardrail violation rate (alert if > 0.1%)
✅ Hallucination detection score (rolling average)
✅ Model fallback activation rate
✅ LangGraph checkpoint failure rate
```
