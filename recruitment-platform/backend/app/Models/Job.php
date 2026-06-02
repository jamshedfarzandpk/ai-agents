<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Job extends Model
{
    use HasUuids;

    protected $table = 'jobs';

    protected $fillable = [
        'org_id', 'created_by', 'title', 'description', 'requirements',
        'department', 'seniority_level', 'employment_type', 'location',
        'country_code', 'remote_options', 'salary_min', 'salary_max',
        'salary_currency', 'required_skills', 'preferred_skills',
        'required_languages', 'min_years_experience', 'education_level',
        'visa_sponsorship', 'status', 'published_at', 'closes_at',
    ];

    protected $casts = [
        'required_skills'   => 'array',
        'preferred_skills'  => 'array',
        'required_languages'=> 'array',
        'visa_sponsorship'  => 'boolean',
        'published_at'      => 'datetime',
        'closes_at'         => 'datetime',
        'embedding_updated_at' => 'datetime',
    ];

    public function organization(): BelongsTo { return $this->belongsTo(Organization::class, 'org_id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
    public function applications(): HasMany { return $this->hasMany(Application::class); }
}
