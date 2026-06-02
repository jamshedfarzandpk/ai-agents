# 3. Laravel Backend Architecture

## 3.1 Laravel Module Overview (DDD Structure)

```
app/
├── Domain/
│   ├── Authentication/
│   │   ├── Models/
│   │   ├── Services/
│   │   ├── Repositories/
│   │   ├── Events/
│   │   └── Policies/
│   ├── Organizations/
│   ├── Recruiters/
│   ├── Candidates/
│   ├── Jobs/
│   ├── Applications/
│   ├── AITasks/
│   ├── AuditLogs/
│   ├── Billing/
│   └── Notifications/
├── Application/
│   ├── Commands/
│   ├── Queries/
│   ├── DTOs/
│   └── Handlers/
├── Infrastructure/
│   ├── Persistence/
│   │   ├── Eloquent/
│   │   └── QueryBuilders/
│   ├── Messaging/
│   │   └── RabbitMQ/
│   ├── Cache/
│   ├── Storage/
│   └── External/
│       ├── OpenAI/
│       └── Stripe/
└── Presentation/
    ├── Http/
    │   ├── Controllers/
    │   ├── Requests/
    │   ├── Resources/
    │   └── Middleware/
    └── Console/
```

---

## 3.2 Module Designs

### Authentication Module

```php
// Domain/Authentication/Services/AuthService.php
class AuthService
{
    public function __construct(
        private UserRepositoryInterface $userRepository,
        private TokenService $tokenService,
        private MfaService $mfaService,
        private AuditService $auditService,
    ) {}

    public function login(LoginDTO $dto): AuthResult
    {
        $user = $this->userRepository->findByEmail($dto->email);
        
        if (!$user || !Hash::check($dto->password, $user->password)) {
            $this->auditService->log('auth.login.failed', ['email' => $dto->email]);
            throw new AuthenticationException('Invalid credentials');
        }

        if ($user->mfa_enabled) {
            return $this->mfaService->initiateMfaChallenge($user);
        }

        $token = $this->tokenService->issue($user);
        $this->auditService->log('auth.login.success', ['user_id' => $user->id]);
        
        return new AuthResult($user, $token);
    }

    public function loginWithSso(SsoPayload $payload): AuthResult
    {
        $user = $this->userRepository->findOrCreateFromSso($payload);
        $token = $this->tokenService->issue($user);
        return new AuthResult($user, $token);
    }
}
```

**Features:**
- Sanctum token authentication
- OAuth2/SAML SSO (Microsoft Entra, Google Workspace)
- TOTP MFA via `pragmarx/google2fa`
- Session-based admin panel (Filament)
- Tenant context injection via middleware

---

### Organizations Module (Multi-Tenancy)

```php
// Domain/Organizations/Models/Organization.php
class Organization extends Model
{
    protected $fillable = [
        'name', 'slug', 'plan', 'settings',
        'gdpr_dpo_email', 'data_retention_days',
        'allowed_countries', 'billing_email',
    ];

    protected $casts = [
        'settings' => 'array',
        'allowed_countries' => 'array',
    ];

    // Relationships
    public function users(): HasMany { ... }
    public function jobs(): HasMany { ... }
    public function candidates(): HasMany { ... }
    public function subscription(): HasOne { ... }
}

// Infrastructure/Middleware/SetTenantContext.php
class SetTenantContext
{
    public function handle(Request $request, Closure $next): Response
    {
        $org = Organization::where('slug', $request->header('X-Org-Slug'))
            ->firstOrFail();

        // Bind tenant to container for scoped queries
        app()->instance('current_org', $org);
        
        // Scope all queries via global scope
        OrganizationScope::setCurrentOrg($org->id);
        
        return $next($request);
    }
}
```

**Multi-Tenancy Approach:**
- **Strategy**: Shared database, row-level tenant isolation
- **Scope**: Laravel global scopes on all tenant models
- **Enforcement**: Middleware + policy checks
- **Data isolation**: `org_id` foreign key on all entities
- **Tenant context**: Request header `X-Org-Slug` → resolved to org_id

---

### Candidates Module

```php
// Domain/Candidates/Services/CandidateService.php
class CandidateService
{
    public function uploadAndParseCV(
        UploadCVDTO $dto,
        Organization $org
    ): Candidate {
        // Store file to MinIO/S3
        $filePath = $this->storageService->store(
            file: $dto->file,
            bucket: 'cvs',
            path: "org/{$org->id}/candidates/{$dto->candidate_id}"
        );

        // Create/update candidate record
        $candidate = $this->candidateRepository->upsert($dto, $org);

        // Dispatch AI parsing task (async via RabbitMQ)
        $task = $this->aiTaskRepository->create([
            'type' => 'cv_parse',
            'entity_type' => 'candidate',
            'entity_id' => $candidate->id,
            'org_id' => $org->id,
            'payload' => ['file_path' => $filePath, 'file_type' => $dto->fileType],
            'status' => AiTaskStatus::PENDING,
        ]);

        $this->messageBus->publish(
            exchange: 'recruitment.tasks',
            routingKey: 'cv.parse.requested',
            payload: new CvParseRequestedEvent($task, $candidate)
        );

        $this->auditService->log('candidate.cv.uploaded', [
            'candidate_id' => $candidate->id,
            'task_id' => $task->id,
        ]);

        return $candidate;
    }
}
```

---

### Jobs Module

```php
// Domain/Jobs/Models/Job.php
class Job extends Model
{
    protected $fillable = [
        'org_id', 'title', 'description', 'requirements',
        'location', 'employment_type', 'salary_min', 'salary_max',
        'visa_sponsorship', 'remote_options', 'status',
        'published_at', 'closes_at', 'required_skills',
        'preferred_skills', 'seniority_level', 'department',
    ];

    protected $casts = [
        'required_skills' => 'array',
        'preferred_skills' => 'array',
        'visa_sponsorship' => 'boolean',
        'remote_options' => JobRemoteOptions::class, // Enum
        'status' => JobStatus::class,                // Enum
    ];
}

// Domain/Jobs/Services/JobService.php
class JobService
{
    public function publishJob(Job $job): void
    {
        $this->authorize('publish', $job);
        
        DB::transaction(function () use ($job) {
            $job->update(['status' => JobStatus::PUBLISHED, 'published_at' => now()]);
            
            // Generate embeddings for job description (async)
            $this->messageBus->publish('recruitment.tasks', 'job.embedding.requested', [
                'job_id' => $job->id,
            ]);

            $this->auditService->log('job.published', ['job_id' => $job->id]);
            
            event(new JobPublished($job));
        });
    }
}
```

---

### Applications Module

```php
// Domain/Applications/Models/Application.php
class Application extends Model
{
    protected $fillable = [
        'org_id', 'job_id', 'candidate_id', 'status',
        'source', 'ranking_score', 'ai_recommendation',
        'recruiter_notes', 'stage', 'applied_at',
    ];
    
    protected $casts = [
        'status' => ApplicationStatus::class,
        'stage' => ApplicationStage::class,
        'ai_recommendation' => 'array',
    ];
    
    // State machine transitions
    public function advance(string $newStage, User $actor): void
    {
        $this->validateTransition($this->stage, $newStage);
        $oldStage = $this->stage;
        $this->update(['stage' => $newStage]);
        
        event(new ApplicationStageChanged($this, $oldStage, $newStage, $actor));
    }
}
```

---

### AITasks Module

```php
// Domain/AITasks/Models/AiTask.php
class AiTask extends Model
{
    protected $fillable = [
        'org_id', 'type', 'entity_type', 'entity_id',
        'status', 'payload', 'result', 'error',
        'attempts', 'started_at', 'completed_at',
        'requires_human_review', 'reviewed_by', 'reviewed_at',
    ];

    protected $casts = [
        'payload' => 'encrypted:array',  // Encrypt PII in task payloads
        'result' => 'encrypted:array',
        'status' => AiTaskStatus::class,
    ];
}

// Domain/AITasks/Services/AiTaskService.php
class AiTaskService
{
    // Called by Python service via webhook when human review needed
    public function requestHumanReview(string $taskId, array $reviewData): void
    {
        $task = $this->aiTaskRepository->findOrFail($taskId);
        $task->update([
            'status' => AiTaskStatus::AWAITING_REVIEW,
            'requires_human_review' => true,
        ]);

        // Notify assigned recruiter
        $recruiter = $this->resolveResponsibleRecruiter($task);
        $recruiter->notify(new AiTaskRequiresReview($task, $reviewData));
    }

    // Called when recruiter approves/rejects AI output
    public function processHumanDecision(
        AiTask $task,
        HumanDecisionDTO $decision,
        User $reviewer
    ): void {
        $task->update([
            'status' => $decision->approved 
                ? AiTaskStatus::APPROVED 
                : AiTaskStatus::REJECTED,
            'reviewed_by' => $reviewer->id,
            'reviewed_at' => now(),
        ]);

        // Resume LangGraph checkpoint
        $this->messageBus->publish('recruitment.tasks', 'human.decision.made', [
            'task_id' => $task->id,
            'decision' => $decision->toArray(),
        ]);

        $this->auditService->log('ai_task.reviewed', [
            'task_id' => $task->id,
            'decision' => $decision->approved ? 'approved' : 'rejected',
            'reviewer_id' => $reviewer->id,
        ]);
    }
}
```

---

### Audit Logs Module

```php
// Domain/AuditLogs/Services/AuditService.php
class AuditService
{
    public function log(
        string $action,
        array $metadata = [],
        ?Model $subject = null,
        ?User $actor = null
    ): void {
        AuditLog::create([
            'org_id' => app('current_org')?->id,
            'actor_id' => $actor?->id ?? auth()->id(),
            'actor_type' => $actor?->getMorphClass() ?? 'user',
            'action' => $action,
            'subject_type' => $subject?->getMorphClass(),
            'subject_id' => $subject?->id,
            'metadata' => $this->sanitiseMetadata($metadata), // Remove PII
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
            'occurred_at' => now(),
        ]);
    }
}
```

---

## 3.3 Repository Pattern

```php
// Domain/Candidates/Repositories/CandidateRepositoryInterface.php
interface CandidateRepositoryInterface
{
    public function findById(string $id): ?Candidate;
    public function findByEmail(string $email, string $orgId): ?Candidate;
    public function upsert(UploadCVDTO $dto, Organization $org): Candidate;
    public function paginate(CandidateFilters $filters): LengthAwarePaginator;
    public function delete(string $id): void;
    public function anonymise(string $id): void; // GDPR erasure
}

// Infrastructure/Persistence/Eloquent/EloquentCandidateRepository.php
class EloquentCandidateRepository implements CandidateRepositoryInterface
{
    public function anonymise(string $id): void
    {
        Candidate::where('id', $id)->update([
            'first_name' => 'ANONYMISED',
            'last_name' => 'ANONYMISED',
            'email' => "anonymised_{$id}@deleted.local",
            'phone' => null,
            'linkedin_url' => null,
            'github_url' => null,
            'location' => null,
            'anonymised_at' => now(),
        ]);
    }
}
```

---

## 3.4 Events & Listeners

```php
// Events registered in EventServiceProvider
protected $listen = [
    ApplicationStageChanged::class => [
        TriggerEmailNotification::class,
        UpdateAtsIntegration::class,
        LogApplicationEvent::class,
        TriggerInterviewIfAdvanced::class,
    ],
    JobPublished::class => [
        GenerateJobEmbeddings::class,
        IndexJobToElasticsearch::class,
        NotifyMatchingCandidates::class,
    ],
    CvParseCompleted::class => [
        UpdateCandidateProfile::class,
        TriggerRankingIfAutoMatch::class,
        NotifyRecruiter::class,
    ],
    GdprErasureRequested::class => [
        AnonymiseCandidateData::class,
        DeleteFileFromStorage::class,
        RemoveFromElasticsearch::class,
        LogGdprAction::class,
    ],
];
```

---

## 3.5 Queue Architecture

```php
// config/queue.php
'connections' => [
    'redis' => [
        'driver' => 'redis',
        'connection' => 'default',
        'queue' => env('REDIS_QUEUE', 'default'),
        'retry_after' => 90,
        'block_for' => null,
        'after_commit' => true,
    ],
],

// Queue priorities
'queues' => [
    'critical',     // auth, billing webhooks
    'high',         // notifications, stage changes
    'default',      // general tasks
    'ai-tasks',     // AI task status updates
    'low',          // analytics, reporting
],
```

Laravel Horizon manages queue workers:

```php
// config/horizon.php
'environments' => [
    'production' => [
        'supervisor-critical' => [
            'connection' => 'redis',
            'queue' => ['critical'],
            'balance' => 'auto',
            'minProcesses' => 2,
            'maxProcesses' => 10,
        ],
        'supervisor-ai' => [
            'connection' => 'redis',
            'queue' => ['ai-tasks'],
            'balance' => 'auto',
            'minProcesses' => 2,
            'maxProcesses' => 20,
        ],
    ],
],
```

---

## 3.6 API Resources & Response Structure

```php
// Presentation/Http/Resources/CandidateResource.php
class CandidateResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => 'candidate',
            'attributes' => [
                'full_name' => $this->full_name,
                'email' => $this->when(
                    $request->user()->can('view-pii', $this->resource),
                    $this->email
                ),
                'profile' => [
                    'summary' => $this->summary,
                    'skills' => $this->skills,
                    'experience_years' => $this->experience_years,
                    'seniority' => $this->seniority_level,
                ],
                'ai_data' => [
                    'parse_status' => $this->latestAiTask?->status,
                    'ranking_score' => $this->ranking_score,
                    'recommendation' => $this->ai_recommendation,
                ],
                'gdpr' => [
                    'consent_given' => $this->consent_given,
                    'consent_date' => $this->consent_given_at,
                    'data_retention_until' => $this->data_retention_until,
                ],
            ],
            'relationships' => [
                'applications' => ApplicationResource::collection(
                    $this->whenLoaded('applications')
                ),
            ],
            'meta' => [
                'created_at' => $this->created_at->toIso8601String(),
                'updated_at' => $this->updated_at->toIso8601String(),
            ],
        ];
    }
}
```

---

## 3.7 Policies & RBAC

```php
// Using Spatie Laravel Permission
// Roles: super_admin | org_admin | recruiter | hiring_manager | read_only

class JobPolicy
{
    public function publish(User $user, Job $job): bool
    {
        return $user->belongsToOrg($job->org_id)
            && $user->hasAnyPermission(['jobs.publish', 'jobs.manage'])
            && $job->org_id === $user->org_id;
    }

    public function viewPii(User $user, Candidate $candidate): bool
    {
        return $user->hasPermission('candidates.view-pii')
            && $user->belongsToOrg($candidate->org_id);
    }
}

// Permissions matrix
PERMISSIONS = {
    super_admin:      ALL,
    org_admin:        [jobs.*, candidates.*, recruiters.*, billing.*, settings.*],
    recruiter:        [jobs.view, jobs.create, candidates.*, applications.*],
    hiring_manager:   [jobs.view, candidates.view, applications.view, interviews.view],
    read_only:        [jobs.view, candidates.view],
}
```

---

## 3.8 Admin Panel (Filament v3)

```php
// Admin panel resources
app/Filament/Resources/
├── OrganizationResource.php
├── UserResource.php
├── JobResource.php
├── CandidateResource.php
├── ApplicationResource.php
├── AiTaskResource.php
├── AuditLogResource.php
└── BillingResource.php

// Admin dashboard with metrics
app/Filament/Pages/
├── Dashboard.php          // Platform overview
├── AiMetrics.php          // Agent performance
└── GdprCompliance.php     // Data requests tracker
```
