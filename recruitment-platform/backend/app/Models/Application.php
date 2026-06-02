<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Application extends Model
{
    use HasUuids;

    protected $fillable = [
        'org_id', 'job_id', 'candidate_id', 'status', 'stage',
        'ranking_score', 'ai_recommendation', 'ai_reasoning',
        'recruiter_notes', 'rejection_reason', 'source', 'applied_at',
    ];

    protected $casts = [
        'applied_at'    => 'datetime',
        'ranking_score' => 'decimal:3',
    ];

    public function organization(): BelongsTo { return $this->belongsTo(Organization::class, 'org_id'); }
    public function job(): BelongsTo { return $this->belongsTo(Job::class); }
    public function candidate(): BelongsTo { return $this->belongsTo(Candidate::class); }
    public function interviews(): HasMany { return $this->hasMany(InterviewSession::class); }
    public function aiTasks(): HasMany { return $this->hasMany(AiTask::class, 'entity_id')->where('entity_type', 'application'); }
}
