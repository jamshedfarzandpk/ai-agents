<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Candidate extends Model
{
    use HasUuids;

    protected $fillable = [
        'org_id', 'first_name', 'last_name', 'email', 'phone',
        'current_location', 'desired_location', 'willing_to_relocate',
        'remote_preference', 'seniority_level', 'experience_years',
        'nationality', 'current_visa_status', 'requires_sponsorship',
        'gdpr_consent_given', 'gdpr_consent_date', 'gdpr_consent_version',
        'data_retention_until', 'ai_parse_status', 'ranking_score',
        'source', 'status',
    ];

    protected $casts = [
        'willing_to_relocate'    => 'boolean',
        'requires_sponsorship'   => 'boolean',
        'gdpr_consent_given'     => 'boolean',
        'gdpr_consent_date'      => 'datetime',
        'data_retention_until'   => 'datetime',
        'anonymised_at'          => 'datetime',
        'embedding_updated_at'   => 'datetime',
        'ranking_score'          => 'decimal:3',
    ];

    public function organization(): BelongsTo { return $this->belongsTo(Organization::class, 'org_id'); }
    public function profile(): HasOne { return $this->hasOne(CandidateProfile::class)->where('is_current', true)->latestOfMany(); }
    public function profiles(): HasMany { return $this->hasMany(CandidateProfile::class); }
    public function applications(): HasMany { return $this->hasMany(Application::class); }
    public function aiTasks(): HasMany { return $this->hasMany(AiTask::class, 'entity_id')->where('entity_type', 'candidate'); }
}
