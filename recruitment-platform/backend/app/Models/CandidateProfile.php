<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CandidateProfile extends Model
{
    use HasUuids;

    protected $fillable = [
        'candidate_id', 'org_id', 'summary', 'skills', 'languages',
        'work_experience', 'education', 'certifications', 'cv_file_path',
        'cv_file_hash', 'extracted_by', 'extraction_confidence',
        'language_detected', 'missing_fields', 'version', 'is_current',
    ];

    protected $casts = [
        'skills'          => 'array',
        'languages'       => 'array',
        'work_experience' => 'array',
        'education'       => 'array',
        'certifications'  => 'array',
        'missing_fields'  => 'array',
        'is_current'      => 'boolean',
    ];

    public function candidate(): BelongsTo
    {
        return $this->belongsTo(Candidate::class);
    }
}
