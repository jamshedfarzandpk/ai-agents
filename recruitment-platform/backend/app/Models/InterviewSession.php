<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InterviewSession extends Model
{
    use HasUuids;

    protected $fillable = [
        'org_id', 'application_id', 'ai_task_id', 'type', 'template',
        'language', 'overall_score', 'dimension_scores', 'recommendation',
        'transcript', 'strengths', 'concerns', 'cv_flags',
        'max_questions', 'status', 'scheduled_at', 'started_at', 'completed_at',
    ];

    protected $casts = [
        'dimension_scores' => 'array',
        'strengths'        => 'array',
        'concerns'         => 'array',
        'cv_flags'         => 'array',
        'overall_score'    => 'decimal:3',
        'scheduled_at'     => 'datetime',
        'started_at'       => 'datetime',
        'completed_at'     => 'datetime',
    ];

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
    public function organization(): BelongsTo { return $this->belongsTo(Organization::class, 'org_id'); }
}
