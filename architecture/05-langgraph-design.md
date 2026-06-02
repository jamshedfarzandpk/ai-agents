# 5. LangGraph Design

## 5.1 LangGraph Architecture Overview

LangGraph models each AI workflow as a **directed cyclic graph (DCG)** where state is typed, persistent, and resumable. This enables:

- **Stateful multi-step agents** with resumable checkpoints
- **Human-in-the-loop** via interrupt nodes
- **Conditional branching** based on state values
- **Parallel node execution** for batch operations
- **Retry loops** with state preservation

---

## 5.2 Shared Infrastructure

```python
# shared/langgraph/base.py
from langgraph.graph import StateGraph, END, START
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.checkpoint.redis.aio import AsyncRedisSaver

class BaseAgentGraph:
    """Base class for all agent graphs."""
    
    def __init__(
        self,
        db_checkpointer: AsyncPostgresSaver,
        redis_checkpointer: AsyncRedisSaver,
        llm_provider: LLMProvider,
        tools: list[BaseTool],
    ):
        self.db_cp = db_checkpointer      # Long-term: PostgreSQL
        self.redis_cp = redis_checkpointer # Short-term: Redis (fast access)
        self.llm = llm_provider
        self.tools = tools
        self.graph = self._build_graph()

    def _build_graph(self) -> CompiledGraph:
        raise NotImplementedError

    async def run(self, initial_state: dict, config: RunnableConfig) -> dict:
        return await self.graph.ainvoke(initial_state, config)

    async def resume(self, task_id: str, input: dict) -> dict:
        """Resume a paused graph (human approval checkpoint)."""
        config = {"configurable": {"thread_id": task_id}}
        return await self.graph.ainvoke(input, config)

    async def get_state(self, task_id: str) -> StateSnapshot:
        config = {"configurable": {"thread_id": task_id}}
        return await self.graph.aget_state(config)
```

---

## 5.3 State Management

```python
# State schemas are typed Pydantic models. LangGraph serializes them.

from typing import Annotated
from langgraph.graph.message import add_messages

class CVParseState(TypedDict):
    # Input
    task_id: str
    candidate_id: str
    org_id: str
    file_url: str
    file_type: str
    target_language: str
    
    # Processing
    raw_text: str | None
    detected_language: str | None
    translated_text: str | None
    
    # LLM extraction
    extracted_profile: dict | None
    extraction_attempts: int
    extraction_errors: list[str]
    
    # Validation
    confidence_score: float | None
    missing_fields: list[str]
    
    # Human review
    requires_human_review: bool
    human_decision: str | None  # "approved" | "rejected"
    reviewer_corrections: dict | None
    
    # Output
    embedding_id: str | None
    completed: bool
    error: str | None

class InterviewState(TypedDict):
    session_id: str
    candidate_id: str
    job_id: str
    org_id: str
    interview_type: str
    language: str
    max_questions: int
    
    # Conversation
    messages: Annotated[list[Message], add_messages]
    questions_asked: int
    current_topic: str
    topics_covered: list[str]
    
    # Scoring
    response_scores: list[ResponseScore]
    dimension_scores: dict[str, float]
    cv_consistency_flags: list[str]
    
    # Control
    completed: bool
    terminated_early: bool
    requires_human_review: bool
    
    # Output
    report: InterviewReport | None
```

---

## 5.4 CV Parsing Graph — Full Implementation

```python
# apps/orchestrator/agents/cv_parser/graph.py

from langgraph.graph import StateGraph, END, START
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

class CVParserGraph(BaseAgentGraph):
    
    def _build_graph(self) -> CompiledGraph:
        workflow = StateGraph(CVParseState)
        
        # Register nodes
        workflow.add_node("download_file", self._download_file)
        workflow.add_node("extract_text", self._extract_text)
        workflow.add_node("detect_language", self._detect_language)
        workflow.add_node("translate_if_needed", self._translate_if_needed)
        workflow.add_node("llm_extract_profile", self._llm_extract_profile)
        workflow.add_node("validate_output", self._validate_output)
        workflow.add_node("generate_embedding", self._generate_embedding)
        workflow.add_node("store_profile", self._store_profile)
        workflow.add_node("human_review_checkpoint", self._human_review_checkpoint)
        workflow.add_node("publish_completed", self._publish_completed)
        workflow.add_node("handle_failure", self._handle_failure)
        
        # Entry point
        workflow.add_edge(START, "download_file")
        workflow.add_edge("download_file", "extract_text")
        workflow.add_edge("extract_text", "detect_language")
        workflow.add_edge("detect_language", "translate_if_needed")
        workflow.add_edge("translate_if_needed", "llm_extract_profile")
        
        # Conditional: validation result
        workflow.add_conditional_edges(
            "validate_output",
            self._route_after_validation,
            {
                "retry": "llm_extract_profile",
                "human_review": "human_review_checkpoint",
                "success": "generate_embedding",
            }
        )
        
        workflow.add_edge("llm_extract_profile", "validate_output")
        workflow.add_edge("generate_embedding", "store_profile")
        workflow.add_edge("store_profile", "publish_completed")
        workflow.add_edge("publish_completed", END)
        workflow.add_edge("handle_failure", END)
        
        # Human review resumes to generate_embedding after approval
        workflow.add_conditional_edges(
            "human_review_checkpoint",
            self._route_after_human_review,
            {
                "approved": "generate_embedding",
                "rejected": "handle_failure",
                "pending": END,  # Graph paused, waiting for human
            }
        )
        
        # Compile with PostgreSQL checkpointer for resumability
        return workflow.compile(
            checkpointer=self.db_cp,
            interrupt_before=["human_review_checkpoint"],
        )

    # --- Node Implementations ---

    async def _download_file(self, state: CVParseState) -> CVParseState:
        with tracer.start_as_current_span("cv_parser.download_file") as span:
            span.set_attribute("candidate_id", state["candidate_id"])
            file_content = await self.storage.download(state["file_url"])
            return {**state, "file_content": file_content}

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(min=1, max=8),
        retry=retry_if_exception_type((RateLimitError, APITimeoutError)),
    )
    async def _llm_extract_profile(self, state: CVParseState) -> CVParseState:
        text = state.get("translated_text") or state.get("raw_text", "")
        
        prompt = await self.prompt_registry.get("cv_extraction", version="latest")
        
        response = await self.llm.complete(
            messages=[
                {"role": "system", "content": self.prompt_registry.render(
                    prompt.system_template, 
                    {"language": state["target_language"]}
                )},
                {"role": "user", "content": self.prompt_registry.render(
                    prompt.user_template,
                    {"cv_text": text[:8000], "schema": CANDIDATE_PROFILE_SCHEMA}
                )},
            ],
            model="gpt-4o",
            temperature=0.1,
            response_format={"type": "json_object"},
        )
        
        attempts = state.get("extraction_attempts", 0) + 1
        
        try:
            profile = CandidateProfile.model_validate_json(response.content)
            return {
                **state,
                "extracted_profile": profile.model_dump(),
                "extraction_attempts": attempts,
            }
        except ValidationError as e:
            return {
                **state,
                "extraction_attempts": attempts,
                "extraction_errors": state.get("extraction_errors", []) + [str(e)],
            }

    def _route_after_validation(self, state: CVParseState) -> str:
        if state.get("requires_human_review"):
            return "human_review"
        if state.get("extracted_profile"):
            return "success"
        if state.get("extraction_attempts", 0) < 3:
            return "retry"
        return "human_review"  # Max retries → human review

    def _route_after_human_review(self, state: CVParseState) -> str:
        decision = state.get("human_decision")
        if decision == "approved":
            return "approved"
        elif decision == "rejected":
            return "rejected"
        return "pending"  # Not yet reviewed

    async def _human_review_checkpoint(self, state: CVParseState) -> CVParseState:
        """
        This node runs BEFORE the interrupt. It sets up the review context.
        Graph will pause here due to interrupt_before=["human_review_checkpoint"].
        Laravel is notified via RabbitMQ event.
        """
        await self.event_bus.publish("ai.human_review.requested", {
            "task_id": state["task_id"],
            "candidate_id": state["candidate_id"],
            "extracted_profile": state.get("extracted_profile"),
            "missing_fields": state.get("missing_fields", []),
            "confidence_score": state.get("confidence_score"),
            "reason": self._determine_review_reason(state),
        })
        return {**state, "requires_human_review": True}

    async def _generate_embedding(self, state: CVParseState) -> CVParseState:
        profile = state.get("reviewer_corrections") or state["extracted_profile"]
        embedding_id = await self.embedding_service.embed_and_store_candidate(
            state["candidate_id"],
            CandidateProfile(**profile),
        )
        return {**state, "embedding_id": embedding_id}
```

---

## 5.5 Interview Agent Graph

```python
# apps/orchestrator/agents/interview/graph.py

class InterviewGraph(BaseAgentGraph):
    
    def _build_graph(self) -> CompiledGraph:
        workflow = StateGraph(InterviewState)
        
        workflow.add_node("initialize", self._initialize)
        workflow.add_node("generate_question", self._generate_question)
        workflow.add_node("wait_for_response", self._wait_for_response)
        workflow.add_node("transcribe_audio", self._transcribe_audio)
        workflow.add_node("score_response", self._score_response)
        workflow.add_node("check_consistency", self._check_consistency)
        workflow.add_node("decide_next", self._decide_next)
        workflow.add_node("generate_follow_up", self._generate_follow_up)
        workflow.add_node("generate_closing", self._generate_closing)
        workflow.add_node("compile_report", self._compile_report)
        workflow.add_node("human_review_report", self._human_review_report)
        workflow.add_node("store_and_notify", self._store_and_notify)
        
        workflow.add_edge(START, "initialize")
        workflow.add_edge("initialize", "generate_question")
        workflow.add_edge("generate_question", "wait_for_response")
        
        workflow.add_conditional_edges(
            "wait_for_response",
            lambda s: "transcribe" if s["interview_type"] == "voice" else "score",
            {"transcribe": "transcribe_audio", "score": "score_response"}
        )
        
        workflow.add_edge("transcribe_audio", "score_response")
        workflow.add_edge("score_response", "check_consistency")
        workflow.add_edge("check_consistency", "decide_next")
        
        workflow.add_conditional_edges(
            "decide_next",
            self._routing_decision,
            {
                "follow_up": "generate_follow_up",
                "next_question": "generate_question",
                "closing": "generate_closing",
            }
        )
        
        workflow.add_edge("generate_follow_up", "wait_for_response")
        workflow.add_edge("generate_closing", "compile_report")
        workflow.add_edge("compile_report", "human_review_report")
        
        workflow.add_conditional_edges(
            "human_review_report",
            lambda s: "store" if s.get("human_decision") == "approved" else "pending",
            {"store": "store_and_notify", "pending": END}
        )
        
        workflow.add_edge("store_and_notify", END)
        
        return workflow.compile(
            checkpointer=self.redis_cp,   # Redis for live session state
            interrupt_before=["human_review_report"],
        )

    def _routing_decision(self, state: InterviewState) -> str:
        if state["questions_asked"] >= state["max_questions"]:
            return "closing"
        
        last_score = state["response_scores"][-1] if state["response_scores"] else None
        if last_score and last_score.follow_up_needed:
            return "follow_up"
        
        return "next_question"

    async def _generate_question(self, state: InterviewState) -> InterviewState:
        # Determine next topic based on coverage
        uncovered = set(INTERVIEW_TOPICS) - set(state.get("topics_covered", []))
        next_topic = self._select_next_topic(uncovered, state)
        
        response = await self.llm.complete(
            messages=[
                {"role": "system", "content": INTERVIEW_SYSTEM_PROMPT.format(
                    interview_template=state["interview_type"],
                    job_title=state["job_title"],
                    language=state["language"],
                )},
                *state["messages"],
                {"role": "user", "content": f"Generate next question for topic: {next_topic}. "
                    f"Questions asked so far: {state['questions_asked']}/{state['max_questions']}"}
            ],
            model="gpt-4o",
            temperature=0.7,
            stream=True,  # Stream to client for real-time UX
        )
        
        new_message = Message(role="assistant", content=response.content)
        
        return {
            **state,
            "messages": [new_message],
            "questions_asked": state.get("questions_asked", 0) + 1,
            "current_topic": next_topic,
        }
```

---

## 5.6 Checkpointing Strategy

```python
# Dual checkpointer: Redis for speed, PostgreSQL for durability

# Short-running sessions (< 1 hour): Redis
redis_checkpointer = AsyncRedisSaver.from_conn_string(
    settings.REDIS_URL,
    ttl={"default": 3600},  # 1-hour TTL
)

# Long-running tasks / human-review pause: PostgreSQL
pg_checkpointer = AsyncPostgresSaver.from_conn_string(
    settings.DATABASE_URL,
)

# Graph config per task type
def get_graph_config(task_type: str, thread_id: str) -> RunnableConfig:
    checkpointer = redis_checkpointer if task_type == "interview" else pg_checkpointer
    return {
        "configurable": {
            "thread_id": thread_id,
            "checkpointer": checkpointer,
        },
        "recursion_limit": 50,
        "tags": [task_type],
    }
```

---

## 5.7 Retry & Fallback Logic

```python
# Retry decorator for LLM nodes
from tenacity import (
    retry, stop_after_attempt, wait_exponential,
    retry_if_exception_type, before_sleep_log
)

LLM_RETRY_CONFIG = dict(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=2, max=30),
    retry=retry_if_exception_type((
        openai.RateLimitError,
        openai.APITimeoutError,
        openai.InternalServerError,
    )),
    before_sleep=before_sleep_log(logger, logging.WARNING),
    reraise=True,
)

# Node-level error handling pattern
async def _safe_node(self, node_fn, state, error_key="error"):
    try:
        return await node_fn(state)
    except Exception as e:
        logger.error(f"node_failed", node=node_fn.__name__, error=str(e), 
                     task_id=state.get("task_id"))
        
        # Route to human review on persistent failure
        return {
            **state,
            error_key: str(e),
            "requires_human_review": True,
            "human_review_reason": "automated_failure",
        }
```

---

## 5.8 Human Approval Node Pattern

```python
# The pattern for HITL (Human in the Loop) in LangGraph:
# 1. Graph runs normally until it hits interrupt_before=["checkpoint_node"]
# 2. LangGraph saves state to checkpointer and returns None
# 3. We publish event to Laravel via RabbitMQ
# 4. Laravel notifies recruiter via WebSocket
# 5. Recruiter acts in dashboard
# 6. Laravel publishes "human.decision.made" event
# 7. Python consumer resumes graph with the decision

class HumanDecisionHandler:
    """Handles incoming human decisions and resumes paused graphs."""

    def __init__(self, graph_registry: GraphRegistry):
        self.graphs = graph_registry

    async def handle(self, payload: dict) -> None:
        task_id = payload["task_id"]
        decision = payload["decision"]  # {approved: bool, corrections: dict}
        
        # Get the paused graph
        task = await self.task_repo.get(task_id)
        graph = self.graphs.get(task.type)
        
        # Update state with human decision
        config = get_graph_config(task.type, task_id)
        
        # Resume graph execution from checkpoint
        final_state = await graph.ainvoke(
            input={
                "human_decision": "approved" if decision["approved"] else "rejected",
                "reviewer_corrections": decision.get("corrections"),
            },
            config=config,
        )
        
        logger.info("graph_resumed_after_human_approval",
                    task_id=task_id, decision=decision["approved"])
```

---

## 5.9 Agent Supervision Pattern

```python
# Supervisor agent that orchestrates multi-agent workflows

class RecruitmentSupervisorGraph(BaseAgentGraph):
    """
    Top-level supervisor that coordinates the full recruitment pipeline.
    Routes work to sub-graphs based on workflow stage.
    """
    
    def _build_graph(self) -> CompiledGraph:
        workflow = StateGraph(SupervisorState)
        
        workflow.add_node("route", self._route_to_agent)
        workflow.add_node("cv_parser", self._run_cv_parser_subgraph)
        workflow.add_node("ranker", self._run_ranker_subgraph)
        workflow.add_node("interviewer", self._run_interview_subgraph)
        workflow.add_node("email_agent", self._run_email_subgraph)
        workflow.add_node("aggregator", self._aggregate_results)
        
        workflow.add_edge(START, "route")
        
        workflow.add_conditional_edges(
            "route",
            self._supervisor_routing,
            {
                "parse_cv": "cv_parser",
                "rank_candidates": "ranker",
                "conduct_interview": "interviewer",
                "send_email": "email_agent",
                "done": "aggregator",
            }
        )
        
        # All sub-agents report back to aggregator
        for node in ["cv_parser", "ranker", "interviewer", "email_agent"]:
            workflow.add_edge(node, "aggregator")
        
        workflow.add_conditional_edges(
            "aggregator",
            lambda s: "route" if s["pending_tasks"] else END,
            {"route": "route", END: END}
        )
        
        return workflow.compile(checkpointer=self.db_cp)

    async def _supervisor_routing(self, state: SupervisorState) -> str:
        """LLM-driven routing based on workflow stage."""
        response = await self.llm.complete(
            messages=[{
                "role": "system", 
                "content": SUPERVISOR_ROUTING_PROMPT
            }, {
                "role": "user",
                "content": f"Current stage: {state['stage']}\n"
                          f"Completed tasks: {state['completed_tasks']}\n"
                          f"Pending tasks: {state['pending_tasks']}\n"
                          "What should happen next?"
            }],
            model="gpt-4o-mini",
            response_format={"type": "json_object"},
        )
        return json.loads(response.content)["next_action"]
```

---

## 5.10 Example: Full Recruitment Workflow

```mermaid
sequenceDiagram
    participant R as Recruiter
    participant LV as Laravel
    participant MQ as RabbitMQ
    participant LG as LangGraph Supervisor
    participant CV as CV Parser Agent
    participant RK as Ranking Agent
    participant EM as Email Agent
    participant HU as Human (Recruiter)

    R->>LV: Upload CV + create application
    LV->>MQ: Publish cv.parse.requested
    MQ->>LG: Consume event
    LG->>CV: Run CV Parse subgraph
    CV->>CV: Download → Extract → LLM Parse → Validate
    
    alt Confidence < 0.7
        CV->>MQ: Publish ai.human_review.requested
        MQ->>LV: Consume
        LV->>HU: WebSocket notification
        HU->>LV: Approve/correct via dashboard
        LV->>MQ: Publish human.decision.made
        MQ->>LG: Resume graph
    end
    
    CV->>LG: Return parsed profile + embedding
    LG->>RK: Run Ranking subgraph
    RK->>RK: Semantic search + LLM scoring
    RK->>LG: Return ranked score + recommendation
    
    LG->>EM: Run Email subgraph (if score > 0.7)
    EM->>EM: Check GDPR consent → Generate email → Send
    
    LG->>MQ: Publish recruitment.workflow.completed
    MQ->>LV: Update application record
    LV->>R: Dashboard notification
```
