# 8. Security & GDPR Architecture

## 8.1 GDPR Compliance Framework

```mermaid
graph TB
    subgraph GDPR["GDPR Compliance Pillars"]
        LB[Lawful Basis<br/>Art. 6 & 9]
        DS[Data Minimisation<br/>Art. 5]
        RT[Retention Limits<br/>Art. 5(1)(e)]
        DR[Data Subject Rights<br/>Art. 15-22]
        DPO[DPO & Records<br/>Art. 37-39]
        BR[Breach Notification<br/>Art. 33-34]
        DP[Data Protection<br/>by Design Art. 25]
        TF[Third Country<br/>Transfers Art. 44]
    end

    subgraph TECH["Technical Controls"]
        ENC[Column Encryption<br/>PII at rest]
        ANON[Anonymisation<br/>on retention expiry]
        RBAC[RBAC<br/>Data access controls]
        AUDIT[Audit Logs<br/>All data access]
        CONSENT[Consent Management<br/>Explicit opt-in]
        ERASURE[Right to Erasure<br/>Automated workflow]
        PORTABILITY[Data Portability<br/>JSON/CSV export]
        DPIA[DPIA Registry<br/>AI processing]
    end

    LB --> CONSENT
    DS --> ENC
    RT --> ANON
    DR --> ERASURE
    DR --> PORTABILITY
    DP --> RBAC
    DP --> AUDIT
```

---

## 8.2 PII Handling & Encryption

### Encryption Strategy

```
┌─────────────────────────────────────────────────────────┐
│                  ENCRYPTION LAYERS                       │
├─────────────────────────────────────────────────────────┤
│ Layer 1: Transit     → TLS 1.3 everywhere               │
│ Layer 2: Storage     → AWS S3 SSE-KMS (AES-256)         │
│ Layer 3: Database    → Column-level encryption (pgcrypto)│
│ Layer 4: Application → Laravel encrypt() for payloads   │
│ Layer 5: Secrets     → AWS KMS + Secrets Manager        │
└─────────────────────────────────────────────────────────┘
```

### Column-Level Encryption (PostgreSQL)

```sql
-- Enable pgcrypto
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Encryption key managed via AWS KMS
-- Key loaded at startup via Secrets Manager

-- Write encrypted PII
INSERT INTO candidates (email, first_name, last_name, ...)
VALUES (
    pgp_sym_encrypt('john@example.com', current_setting('app.encryption_key')),
    pgp_sym_encrypt('John', current_setting('app.encryption_key')),
    pgp_sym_encrypt('Doe', current_setting('app.encryption_key')),
    ...
);

-- Read decrypted PII (authorised users only)
SELECT
    pgp_sym_decrypt(email::bytea, current_setting('app.encryption_key')) as email,
    pgp_sym_decrypt(first_name::bytea, current_setting('app.encryption_key')) as first_name
FROM candidates
WHERE id = $1;
```

### Laravel Model Encryption

```php
// Domain/Candidates/Models/Candidate.php
class Candidate extends Model
{
    // Automatic column encryption via Laravel's encrypted cast
    // Uses AES-256-CBC with APP_KEY
    protected $casts = [
        'email'      => 'encrypted',
        'first_name' => 'encrypted',
        'last_name'  => 'encrypted',
        'phone'      => 'encrypted',
        'mfa_secret' => 'encrypted',
    ];

    // PII accessor — policy-gated
    public function getEmailAttribute(): string
    {
        if (!auth()->user()?->can('view-pii', $this)) {
            return '***@***.***';
        }
        return $this->attributes['email'];
    }
}
```

### AI Task Payload Encryption

```php
// AI task payloads may contain PII (CV text, candidate data)
// Encrypted before storage, decrypted only by Python service

class AiTask extends Model
{
    protected $casts = [
        'payload' => 'encrypted:array',  // AES-256 encrypted JSON
        'result'  => 'encrypted:array',
    ];
}

// Python service decrypts using shared secret (from Secrets Manager)
class TaskPayloadDecryptor:
    def decrypt(self, encrypted_payload: bytes, key: str) -> dict:
        # Matches Laravel's AES-256-CBC encryption scheme
        fernet = Fernet(base64.urlsafe_b64encode(
            PBKDF2HMAC(
                algorithm=hashes.SHA256(),
                length=32,
                salt=b"laravel_salt",
                iterations=100000,
            ).derive(key.encode())
        ))
        return json.loads(fernet.decrypt(encrypted_payload))
```

---

## 8.3 Data Subject Rights Implementation

```php
// Domain/GDPR/Services/GdprService.php
class GdprService
{
    /**
     * Art. 17: Right to Erasure
     * Must be completed within 30 days.
     */
    public function processErasureRequest(GdprRequest $request): void
    {
        DB::transaction(function () use ($request) {
            $candidate = $this->candidateRepo->findByEmail($request->requester_email);
            
            if (!$candidate) {
                $request->update(['status' => 'completed', 'notes' => 'No data found']);
                return;
            }

            // 1. Anonymise candidate record
            $this->candidateRepo->anonymise($candidate->id);

            // 2. Delete CV and documents from S3
            $this->storageService->deleteAllForCandidate($candidate->id);

            // 3. Remove from Elasticsearch
            $this->searchService->deleteCandidate($candidate->id);

            // 4. Remove interview transcripts (encrypted deletion)
            $this->interviewRepo->deleteTranscriptsForCandidate($candidate->id);

            // 5. Pseudonymise audit logs (keep structure, anonymise identity)
            $this->auditService->pseudonymiseActor($candidate->id);

            // 6. Notify Python AI services to purge conversation history
            $this->messageBus->publish('gdpr.erasure.requested', [
                'candidate_id' => $candidate->id,
            ]);

            // 7. Log the erasure itself
            $this->auditService->log('gdpr.erasure.completed', [
                'request_id' => $request->id,
                'candidate_id' => $candidate->id,
            ]);

            $request->update([
                'status' => 'completed',
                'processed_at' => now(),
                'processed_by' => auth()->id(),
            ]);
        });
    }

    /**
     * Art. 20: Right to Data Portability
     */
    public function exportCandidateData(string $candidateId): array
    {
        $candidate = $this->candidateRepo->findById($candidateId);
        $profile = $this->profileRepo->findCurrentForCandidate($candidateId);
        $applications = $this->applicationRepo->findForCandidate($candidateId);
        $interviewScores = $this->interviewRepo->getScoresSummaryForCandidate($candidateId);

        return [
            'export_date' => now()->toIso8601String(),
            'data_controller' => 'Your Recruitment Platform Ltd',
            'candidate' => [
                'email' => $candidate->email,
                'first_name' => $candidate->first_name,
                'last_name' => $candidate->last_name,
                'phone' => $candidate->phone,
                'location' => $candidate->current_location,
                'gdpr_consent_date' => $candidate->gdpr_consent_date,
            ],
            'profile' => $profile?->toPortabilityArray(),
            'applications' => $applications->map->toPortabilityArray(),
            'interview_scores' => $interviewScores,
        ];
    }
}
```

---

## 8.4 RBAC Implementation

```mermaid
graph TD
    USER[User] --> ROLE[Role Assignment<br/>per Organisation]
    ROLE --> SUPER_ADMIN[super_admin]
    ROLE --> ORG_ADMIN[org_admin]
    ROLE --> RECRUITER[recruiter]
    ROLE --> HIRING_MGR[hiring_manager]
    ROLE --> READ_ONLY[read_only]

    SUPER_ADMIN --> ALL_PERMS[All Permissions]
    ORG_ADMIN --> ORG_PERMS[Org Management<br/>+ All Recruiter Perms]
    RECRUITER --> REC_PERMS[Jobs CRUD<br/>Candidates View+Edit<br/>Applications Manage<br/>AI Tasks Trigger]
    HIRING_MGR --> HM_PERMS[Jobs View<br/>Candidates View<br/>Interview Results View]
    READ_ONLY --> RO_PERMS[Jobs View<br/>Candidates View<br/>No PII]
```

```php
// RBAC seeder
class RolesAndPermissionsSeeder extends Seeder
{
    public function run(): void
    {
        $permissions = [
            // Jobs
            'jobs.view', 'jobs.create', 'jobs.edit', 'jobs.delete', 'jobs.publish',
            // Candidates
            'candidates.view', 'candidates.view-pii', 'candidates.create',
            'candidates.edit', 'candidates.delete', 'candidates.export',
            // Applications
            'applications.view', 'applications.manage', 'applications.advance-stage',
            // AI
            'ai-tasks.view', 'ai-tasks.approve', 'ai-tasks.reject',
            // GDPR
            'gdpr.process-requests', 'gdpr.export-data',
            // Admin
            'org.manage', 'users.manage', 'billing.manage',
            'audit-logs.view',
        ];

        foreach ($permissions as $perm) {
            Permission::firstOrCreate(['name' => $perm, 'guard_name' => 'api']);
        }

        $roles = [
            'super_admin'     => $permissions,
            'org_admin'       => array_filter($permissions, fn($p) => !str_starts_with($p, 'super')),
            'recruiter'       => ['jobs.*', 'candidates.view', 'candidates.view-pii',
                                  'candidates.edit', 'applications.*', 'ai-tasks.*'],
            'hiring_manager'  => ['jobs.view', 'candidates.view', 'applications.view',
                                  'ai-tasks.view'],
            'read_only'       => ['jobs.view', 'candidates.view'],
        ];

        foreach ($roles as $name => $perms) {
            $role = Role::firstOrCreate(['name' => $name]);
            $role->syncPermissions($perms);
        }
    }
}
```

---

## 8.5 Tenant Isolation

```php
// Global scope applied to ALL tenant models automatically
class OrganizationScope implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        if ($orgId = app('current_org_id')) {
            $builder->where($model->getTable() . '.org_id', $orgId);
        }
    }
}

// Policy double-checks org membership
class CandidatePolicy
{
    public function view(User $user, Candidate $candidate): bool
    {
        // Even if global scope is bypassed, policy enforces org boundary
        return $user->org_id === $candidate->org_id
            && $user->hasPermission('candidates.view');
    }
}

// PostgreSQL Row Level Security (additional DB-layer isolation)
-- Enable RLS on sensitive tables
ALTER TABLE candidates ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON candidates
    USING (org_id = current_setting('app.current_org_id')::uuid);

-- Set org context on connection
SET app.current_org_id = 'ORG_UUID';
```

---

## 8.6 Secure File Uploads

```php
// Presentation/Http/Requests/UploadCVRequest.php
class UploadCVRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'file' => [
                'required',
                'file',
                'max:10240',                         // 10MB max
                'mimes:pdf,docx,doc,txt,rtf',        // Whitelist MIME types
                new NoMaliciousContent(),            // Custom rule: ClamAV scan
                new FileHashUnique('cvs'),           // Prevent duplicate uploads
            ],
        ];
    }
}

// Infrastructure/Storage/SecureStorageService.php
class SecureStorageService
{
    public function store(UploadedFile $file, string $bucket, string $path): string
    {
        // 1. Validate MIME type by reading file header (not just extension)
        $mimeType = $this->detectMimeFromContent($file->getRealPath());
        $this->assertAllowedMime($mimeType);

        // 2. Scan with ClamAV
        $this->virusScanner->scan($file->getRealPath());

        // 3. Generate non-guessable storage path
        $storageKey = sprintf(
            '%s/%s/%s.%s',
            $path,
            now()->format('Y/m'),
            Str::uuid(),
            $file->getClientOriginalExtension()
        );

        // 4. Upload with server-side encryption
        $this->s3->putObject([
            'Bucket'               => $bucket,
            'Key'                  => $storageKey,
            'Body'                 => fopen($file->getRealPath(), 'r'),
            'ServerSideEncryption' => 'aws:kms',
            'SSEKMSKeyId'          => config('filesystems.kms_key_id'),
            'ContentType'          => $mimeType,
            'Metadata'             => [
                'org_id'       => app('current_org')->id,
                'uploaded_by'  => auth()->id(),
                'uploaded_at'  => now()->toIso8601String(),
            ],
        ]);

        return $storageKey;
    }

    public function presignedUrl(string $key, int $expirySeconds = 300): string
    {
        // Short-lived presigned URLs (5 minutes default)
        $command = $this->s3->getCommand('GetObject', [
            'Bucket' => config('filesystems.cvs_bucket'),
            'Key'    => $key,
        ]);
        return (string) $this->s3->createPresignedRequest($command, "+{$expirySeconds} seconds")->getUri();
    }
}
```

---

## 8.7 Rate Limiting

```php
// config/rate-limiting.php
RateLimiter::for('api', function (Request $request) {
    return [
        Limit::perMinute(300)->by($request->user()?->id ?: $request->ip()),
        Limit::perHour(5000)->by($request->user()?->org_id ?: $request->ip()),
    ];
});

RateLimiter::for('ai-tasks', function (Request $request) {
    $org = app('current_org');
    $limit = match($org->plan) {
        'enterprise' => 100,
        'professional' => 50,
        default => 20,
    };
    return Limit::perMinute($limit)->by($org->id);
});

RateLimiter::for('uploads', function (Request $request) {
    return Limit::perHour(100)->by($request->user()?->id ?: $request->ip());
});
```

---

## 8.8 AI Safety Controls

```python
# Guardrails applied to ALL LLM outputs before storage/use

class AIOutputGuardrails:
    """
    Multi-layer guardrails for AI-generated content.
    """
    
    DISCRIMINATORY_PATTERNS = [
        r'\b(age|years old|born in|generation)\b',
        r'\b(gender|male|female|he|she)\b',
        r'\b(nationality|citizen|immigrant|foreign)\b',
        r'\b(religion|faith|church|mosque|temple)\b',
        r'\b(disability|disabled|handicap)\b',
        r'\b(pregnancy|pregnant|maternity)\b',
    ]
    
    async def check_ranking_output(self, output: RankingOutput) -> GuardrailResult:
        """Ensure AI ranking is not using discriminatory criteria."""
        
        reasoning_text = " ".join([c.reasoning for c in output.ranked_candidates])
        
        violations = []
        for pattern in self.DISCRIMINATORY_PATTERNS:
            if re.search(pattern, reasoning_text, re.IGNORECASE):
                violations.append(f"Potential discriminatory language: {pattern}")
        
        if violations:
            logger.warning("guardrail_violation_detected", 
                          violations=violations, 
                          job_id=output.job_id)
            # Flag entire ranking batch for human review
            return GuardrailResult(
                passed=False,
                violations=violations,
                action="flag_for_human_review",
            )
        
        return GuardrailResult(passed=True)

    async def check_interview_question(self, question: str) -> GuardrailResult:
        """Ensure AI-generated interview questions are legally compliant."""
        
        PROHIBITED_TOPICS = [
            "family", "children", "married", "partner", "nationality",
            "religion", "age", "disability", "health", "pregnancy",
        ]
        
        question_lower = question.lower()
        for topic in PROHIBITED_TOPICS:
            if topic in question_lower:
                # Regenerate with explicit instruction
                return GuardrailResult(
                    passed=False,
                    violations=[f"Question touches prohibited topic: {topic}"],
                    action="regenerate_question",
                )
        
        return GuardrailResult(passed=True)

    async def check_email_content(self, email_body: str) -> GuardrailResult:
        """Ensure generated emails are professional and GDPR-compliant."""
        
        checks = [
            self._check_pii_exposure(email_body),
            self._check_unsubscribe_link(email_body),
            self._check_data_controller_info(email_body),
            self._check_professional_tone(email_body),
        ]
        
        results = await asyncio.gather(*checks)
        violations = [r.violation for r in results if not r.passed]
        
        return GuardrailResult(
            passed=len(violations) == 0,
            violations=violations,
        )
```

---

## 8.9 Audit Trail Architecture

```
Every data mutation generates an audit record:
- Actor: who (user_id + role) or which AI agent
- Action: what (structured event name)
- Subject: which entity (type + id)
- Metadata: sanitised context (no PII)
- Timing: occurred_at (immutable)
- Network: IP + User-Agent

Audit logs are:
- Append-only (no UPDATE/DELETE allowed at DB level)
- Partitioned quarterly for performance
- Retained for minimum 7 years (EU legal requirement)
- Shipped to S3 Glacier after 1 year for cold storage
- Protected by separate IAM policy (not accessible via app credentials)
```

```sql
-- Protect audit logs from application writes
-- Application user only has INSERT, never UPDATE/DELETE
REVOKE UPDATE, DELETE ON audit_logs FROM recruitment_app_user;
GRANT INSERT, SELECT ON audit_logs TO recruitment_app_user;

-- PostgreSQL trigger to prevent updates
CREATE OR REPLACE FUNCTION prevent_audit_modification()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Audit logs are immutable';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_immutability
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_modification();
```

---

## 8.10 Data Residency (EU-Only)

```
All infrastructure deployed in:
- Primary:  AWS eu-west-1 (Ireland)
- DR:       AWS eu-central-1 (Frankfurt)

No data leaves the EU:
- OpenAI API calls: Use Azure OpenAI Service (EU deployment) OR
                    OpenAI with EU data processing addendum
- All S3 buckets: eu-west-1 with region lock
- RDS: eu-west-1 only
- CloudFront: Restrict to EU PoPs only

Contractual:
- OpenAI Data Processing Agreement (DPA) signed
- AWS Data Processing Addendum active
- Sub-processor register maintained and published
```

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "DenyNonEURegions",
    "Effect": "Deny",
    "Principal": "*",
    "Action": "s3:*",
    "Resource": "*",
    "Condition": {
      "StringNotEquals": {
        "aws:RequestedRegion": ["eu-west-1", "eu-central-1"]
      }
    }
  }]
}
```
