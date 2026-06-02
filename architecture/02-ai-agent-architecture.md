# 2. AI Agent Architecture

## 2.1 Agent Overview

All agents are implemented as **LangGraph graphs** running inside the Python FastAPI service. Each agent is a standalone module with its own state schema, tool set, and LangGraph graph definition.

```mermaid
graph LR
    subgraph AGENTS["AI Agent Suite"]
        CVA[CV Parsing Agent]
        CRA[Candidate Ranking Agent]
        INA[Interview Agent]
        EMA[Email Automation Agent]
        VSA[Visa Sponsorship Agent]
        RCA[Recruiter Assistant Agent]
    end

    subgraph TOOLS["Shared Tool Layer"]
        OAI[OpenAI LLM Tool]
        EMB[Embedding Tool]
        SRCH[Search Tool]
        DB[Database Tool]
        FILE[File Storage Tool]
        EML[Email Tool]
    end

    CVA --> FILE
    CVA --> OAI
    CRA --> EMB
    CRA --> SRCH
    CRA --> OAI
    INA --> OAI
    INA --> DB
    EMA --> EML
    EMA --> OAI
    VSA --> OAI
    VSA --> DB
    RCA --> SRCH
    RCA --> OAI
    RCA --> DB
```

---

## 2.2 Agent 1: CV Parsing Agent

### Responsibilities
- Extract structured candidate profile from uploaded CV (PDF/DOCX/HTML)
- Normalize data to canonical schema
- Detect language and auto-translate if needed
- Generate embeddings for candidate profile
- Flag missing/incomplete fields for human review

### Inputs / Outputs

```python
class CVParsingInput(BaseModel):
    task_id: str
    candidate_id: str
    file_url: str          # MinIO/S3 presigned URL
    file_type: str         # pdf | docx | html
    target_language: str   # ISO 639-1 code, default "en"
    org_id: str

class CVParsingOutput(BaseModel):
    candidate_id: str
    raw_text: str
    structured_profile: CandidateProfile
    confidence_score: float
    missing_fields: list[str]
    language_detected: str
    embedding_id: str
    requires_human_review: bool
```

### Prompts

```python
CV_EXTRACTION_SYSTEM_PROMPT = """
You are an expert HR data extraction specialist. Extract structured information 
from the provided CV text. Return ONLY valid JSON matching the schema provided.
Do NOT invent information not present in the CV.
If a field is not found, return null for that field.
Be precise with dates (ISO 8601 format), normalize job titles to standard forms.
Language: {language}
"""

CV_EXTRACTION_USER_PROMPT = """
Extract the following fields from this CV:
- personal_info (name, email, phone, location, linkedin, github)
- summary
- work_experience (company, title, start_date, end_date, description, technologies)
- education (institution, degree, field, start_date, end_date, gpa)
- skills (technical, soft, languages)
- certifications
- publications
- visa_status

CV Text:
{cv_text}

JSON Schema:
{schema}
"""
```

### Memory Handling
- **Run-scoped memory**: CV text + extraction state (in-memory during run)
- **Persistent storage**: Extracted profile stored to PostgreSQL `candidate_profiles`
- **No cross-run memory**: Each CV parsing is isolated

### Tools / Functions

```python
tools = [
    extract_text_from_pdf,      # PyMuPDF / pdfminer
    extract_text_from_docx,     # python-docx
    download_file_from_storage, # MinIO/S3 client
    detect_language,            # langdetect
    translate_text,             # OpenAI translation
    generate_embedding,         # text-embedding-3-large
    store_candidate_profile,    # PostgreSQL write
    index_candidate_to_es,      # Elasticsearch index
]
```

### LangGraph Node Design

```mermaid
graph TD
    START --> download_file
    download_file --> extract_text
    extract_text --> detect_language
    detect_language --> translate_if_needed
    translate_if_needed --> llm_extract_profile
    llm_extract_profile --> validate_output
    validate_output -->|valid| generate_embedding
    validate_output -->|invalid, retry < 3| llm_extract_profile
    validate_output -->|invalid, retry >= 3| human_review_checkpoint
    generate_embedding --> store_profile
    store_profile --> publish_completed_event
    human_review_checkpoint --> HUMAN_APPROVAL
    HUMAN_APPROVAL -->|approved| generate_embedding
    HUMAN_APPROVAL -->|rejected| mark_failed
    publish_completed_event --> END
    mark_failed --> END
```

### Retry / Fallback Handling

```python
@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=2, max=10),
    retry=retry_if_exception_type(OpenAIError),
    reraise=True
)
async def llm_extract_profile(state: CVParseState) -> CVParseState:
    try:
        response = await openai_client.chat.completions.create(
            model="gpt-4o",
            messages=[...],
            response_format={"type": "json_object"},
            temperature=0.1,
        )
        return parse_and_validate(response)
    except OpenAIError:
        # Fallback to gpt-4o-mini on rate limit
        if is_rate_limit_error():
            return await fallback_to_mini_model(state)
        raise
```

### Human Approval Checkpoints
- Triggered when: confidence_score < 0.7 OR > 3 missing_fields
- Checkpoint pauses graph, saves state to PostgreSQL
- Recruiter reviews via dashboard and either approves or corrects data
- Graph resumes from checkpoint on approval

---

## 2.3 Agent 2: Candidate Ranking Agent

### Responsibilities
- Score candidates against job requirements
- Generate ranked shortlist with explanations
- Support multi-criteria scoring (skills, experience, culture fit, location)
- Detect visa sponsorship requirements
- Respect GDPR — no discriminatory criteria

### Inputs / Outputs

```python
class RankingInput(BaseModel):
    job_id: str
    candidate_ids: list[str]
    ranking_criteria: RankingCriteria
    org_id: str
    max_results: int = 20

class RankingCriteria(BaseModel):
    required_skills: list[str]
    preferred_skills: list[str]
    min_years_experience: int
    education_level: str
    location_preference: str
    visa_sponsorship_required: bool
    custom_weights: dict[str, float] = {}

class RankingOutput(BaseModel):
    job_id: str
    ranked_candidates: list[RankedCandidate]
    ranking_metadata: RankingMetadata
    
class RankedCandidate(BaseModel):
    candidate_id: str
    overall_score: float        # 0.0 - 1.0
    skill_score: float
    experience_score: float
    education_score: float
    location_score: float
    semantic_similarity: float  # embedding cosine similarity
    reasoning: str              # LLM explanation
    recommended_action: str     # invite | review | reject
    flags: list[str]            # visa_required, relocation_needed, etc.
```

### Prompts

```python
RANKING_SYSTEM_PROMPT = """
You are a fair, objective recruitment specialist. Evaluate candidates against 
job requirements. Your evaluation must be based ONLY on professional qualifications.
Do NOT consider age, gender, nationality, ethnicity, religion, or any protected characteristic.
Provide scores between 0.0 and 1.0 and clear reasoning for each score.
"""

RANKING_USER_PROMPT = """
Job Requirements:
{job_description}

Required Skills: {required_skills}
Years of Experience Required: {min_years}
Education: {education_level}

Candidate Profile:
{candidate_profile}

Score this candidate on:
1. skill_match (0-1): How well do their skills match?
2. experience_relevance (0-1): Is their experience relevant?
3. education_fit (0-1): Does their education meet requirements?

Provide JSON output with scores and a 2-3 sentence reasoning.
"""
```

### LangGraph Node Design

```mermaid
graph TD
    START --> load_job_requirements
    load_job_requirements --> fetch_candidates_batch
    fetch_candidates_batch --> semantic_search_filter
    semantic_search_filter --> score_candidates_parallel
    score_candidates_parallel --> llm_rank_and_explain
    llm_rank_and_explain --> apply_bias_guardrails
    apply_bias_guardrails -->|bias_detected| flag_for_review
    apply_bias_guardrails -->|clean| compile_shortlist
    compile_shortlist --> store_ranking_results
    store_ranking_results --> notify_recruiter
    notify_recruiter --> END
    flag_for_review --> human_review_checkpoint
    human_review_checkpoint --> compile_shortlist
```

### Tools / Functions

```python
tools = [
    vector_search_candidates,    # Elasticsearch kNN search
    compute_cosine_similarity,   # numpy / scipy
    fetch_candidate_profiles,    # PostgreSQL batch fetch
    fetch_job_requirements,      # PostgreSQL
    apply_bias_detection_filter, # Custom guardrail
    store_ranking_results,       # PostgreSQL
    notify_via_rabbitmq,         # Event publish
]
```

---

## 2.4 Agent 3: Interview Agent

### Responsibilities
- Conduct AI-powered first-round interviews via text or voice
- Adapt questions based on candidate responses
- Score responses in real-time
- Generate interview summary report
- Flag inconsistencies with CV claims
- Support voice-to-text via Whisper

### Inputs / Outputs

```python
class InterviewInput(BaseModel):
    session_id: str
    candidate_id: str
    job_id: str
    interview_type: str     # text | voice
    interview_template: str # technical | behavioural | mixed
    language: str
    max_questions: int = 10

class InterviewState(BaseModel):
    session_id: str
    messages: list[Message]
    questions_asked: int
    candidate_responses: list[Response]
    current_topic: str
    scores: dict[str, float]
    follow_up_flags: list[str]
    completed: bool

class InterviewReport(BaseModel):
    session_id: str
    candidate_id: str
    overall_score: float
    dimension_scores: dict[str, float]
    strengths: list[str]
    concerns: list[str]
    cv_consistency_flags: list[str]
    recommendation: str       # proceed | hold | reject
    full_transcript: str
    summary: str
```

### Prompts

```python
INTERVIEW_SYSTEM_PROMPT = """
You are an experienced, professional interviewer conducting a structured interview.
Ask one question at a time. Listen carefully to answers and ask relevant follow-ups.
Evaluate: technical knowledge, problem-solving, communication, culture fit.
Be respectful and encouraging. Do not ask about: age, family status, nationality, 
religion, health, or any protected characteristic.
Current interview focus: {interview_template}
Job role: {job_title}
Language: {language}
"""

SCORING_PROMPT = """
Evaluate this candidate response to the question:
Question: {question}
Response: {response}
Expected competency: {competency}

Score from 0-10 and provide brief reasoning.
Return JSON: {"score": float, "reasoning": str, "follow_up_needed": bool}
"""
```

### LangGraph Node Design

```mermaid
graph TD
    START --> initialize_session
    initialize_session --> generate_opening_question
    generate_opening_question --> present_question_to_candidate
    present_question_to_candidate --> wait_for_response
    wait_for_response --> transcribe_if_voice
    transcribe_if_voice --> score_response
    score_response --> check_cv_consistency
    check_cv_consistency --> decide_next_action
    decide_next_action -->|follow_up_needed| generate_followup
    decide_next_action -->|next_topic| generate_next_question
    decide_next_action -->|max_questions| generate_closing
    generate_followup --> present_question_to_candidate
    generate_next_question --> present_question_to_candidate
    generate_closing --> compile_report
    compile_report --> human_review_checkpoint
    human_review_checkpoint -->|approved| store_and_notify
    human_review_checkpoint -->|needs_review| flag_for_manual_review
    store_and_notify --> END
```

### Memory Handling
- **Session memory**: Full conversation history in `InterviewState.messages`
- **Vector memory**: Key responses embedded for semantic consistency checks
- **Persistent**: Full transcript stored to PostgreSQL + MinIO
- **Redis**: Live session state for real-time WebSocket delivery

---

## 2.5 Agent 4: Email Automation Agent

### Responsibilities
- Send contextual, personalised recruitment emails
- Support sequences: invite → reminder → rejection → offer
- Multilingual email generation
- Track open rates, bounces, responses
- Respect unsubscribe/opt-out (GDPR)

### Inputs / Outputs

```python
class EmailAutomationInput(BaseModel):
    trigger_event: str      # application_received | interview_scheduled | rejected
    candidate_id: str
    job_id: str
    org_id: str
    recruiter_id: str
    template_id: Optional[str]
    personalisation: dict[str, str]
    language: str
    scheduled_at: Optional[datetime]

class EmailOutput(BaseModel):
    email_id: str
    to: str
    subject: str
    body_html: str
    body_text: str
    scheduled_at: datetime
    status: str
```

### Prompts

```python
EMAIL_GENERATION_PROMPT = """
Write a professional, warm recruitment email in {language}.
Context: {trigger_event}
Company: {company_name}
Job Title: {job_title}
Candidate Name: {candidate_name}
Recruiter Name: {recruiter_name}
Additional context: {personalisation}

Requirements:
- Keep it concise (under 200 words)
- Personalised and human-sounding, not robotic
- Include clear call-to-action
- Include unsubscribe footer
- Follow GDPR email requirements
- Tone: {tone} (professional | warm | formal)
"""
```

### LangGraph Node Design

```mermaid
graph TD
    START --> check_gdpr_consent
    check_gdpr_consent -->|no_consent| log_and_skip
    check_gdpr_consent -->|consented| load_template_context
    load_template_context --> generate_email_content
    generate_email_content --> validate_content_guardrails
    validate_content_guardrails -->|flagged| human_review
    validate_content_guardrails -->|clean| personalise_content
    personalise_content --> schedule_or_send
    schedule_or_send --> track_delivery
    track_delivery --> END
    log_and_skip --> END
    human_review -->|approved| personalise_content
    human_review -->|rejected| log_and_skip
```

---

## 2.6 Agent 5: Visa Sponsorship Agent

### Responsibilities
- Assess visa sponsorship eligibility
- Guide recruiters through sponsorship workflow
- Track sponsorship status and timelines
- Generate required documentation checklists
- Alert on regulatory changes (per country)

### Inputs / Outputs

```python
class VisaSponsorshipInput(BaseModel):
    candidate_id: str
    job_id: str
    candidate_nationality: str    # ISO 3166-1 alpha-2
    candidate_current_location: str
    job_location: str             # EU country
    org_id: str
    current_visa_status: str

class VisaAssessmentOutput(BaseModel):
    eligible_for_sponsorship: bool
    visa_route: str               # skilled_worker | intracompany | etc.
    estimated_timeline_weeks: int
    required_documents: list[str]
    estimated_cost_eur: float
    complexity_score: float       # 0-1
    risks: list[str]
    next_steps: list[str]
    requires_legal_review: bool
```

### Prompts

```python
VISA_ASSESSMENT_PROMPT = """
You are an immigration workflow assistant (NOT a legal advisor).
Provide a preliminary assessment of visa sponsorship options.
Always include disclaimer: "This is a preliminary assessment only. 
Consult a licensed immigration lawyer before proceeding."

Candidate nationality: {nationality}
Current location: {current_location}
Job location: {job_location}
Current visa: {current_visa}
Job type: {job_type}
Salary: {salary}

Assess available visa routes, required documents, and estimated timelines.
"""
```

### Human Approval Checkpoints
- **Always required** before any visa workflow action
- Legal review flag triggers mandatory review
- Cost above threshold requires finance approval

---

## 2.7 Agent 6: Recruiter Assistant Agent

### Responsibilities
- Answer recruiter questions about candidates, jobs, pipelines
- Generate job descriptions from requirements
- Suggest sourcing strategies
- Provide market intelligence (salary benchmarks)
- Conversational dashboard assistant

### Inputs / Outputs

```python
class RecruiterAssistantInput(BaseModel):
    recruiter_id: str
    org_id: str
    session_id: str
    message: str
    context: RecruiterContext   # current_job_id, pipeline_view, etc.

class RecruiterAssistantOutput(BaseModel):
    response: str
    citations: list[str]        # data sources referenced
    suggested_actions: list[Action]
    data_visualisations: list[ChartSpec]
```

### LangGraph Node Design

```mermaid
graph TD
    START --> classify_intent
    classify_intent -->|candidate_query| search_candidates
    classify_intent -->|job_description| generate_jd
    classify_intent -->|pipeline_question| query_pipeline_data
    classify_intent -->|market_intel| fetch_market_data
    classify_intent -->|general_chat| llm_respond
    search_candidates --> format_response
    generate_jd --> format_response
    query_pipeline_data --> format_response
    fetch_market_data --> format_response
    llm_respond --> format_response
    format_response --> stream_to_client
    stream_to_client --> END
```

### Memory Handling
- **Conversation memory**: Sliding window of last 20 messages (Redis)
- **Long-term memory**: Recruiter preferences stored in PostgreSQL
- **RAG context**: Candidate/job data retrieved per query
