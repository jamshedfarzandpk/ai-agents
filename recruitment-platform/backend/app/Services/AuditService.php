<?php

namespace App\Services;

use App\Models\AuditLog;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Request;

class AuditService
{
    public function log(
        string $action,
        array  $metadata = [],
        ?string $subjectType = null,
        ?string $subjectId = null,
        string $actorType = 'user'
    ): void {
        $user = Auth::user();

        AuditLog::create([
            'org_id'       => $user?->org_id,
            'actor_id'     => $user?->id,
            'actor_name'   => $user?->name,
            'actor_type'   => $actorType,
            'action'       => $action,
            'subject_type' => $subjectType,
            'subject_id'   => $subjectId,
            'metadata'     => $this->sanitise($metadata),
            'ip_address'   => Request::ip(),
            'user_agent'   => Request::userAgent(),
            'request_id'   => Request::header('X-Request-ID'),
            'occurred_at'  => now(),
        ]);
    }

    private function sanitise(array $data): array
    {
        // Strip PII keys from audit metadata
        $piiKeys = ['password', 'token', 'secret', 'email', 'phone', 'first_name', 'last_name'];
        return array_diff_key($data, array_flip($piiKeys));
    }
}
