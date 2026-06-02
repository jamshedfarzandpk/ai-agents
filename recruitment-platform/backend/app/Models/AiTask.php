<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AiTask extends Model
{
    use HasUuids;

    protected $fillable = [
        'org_id', 'type', 'entity_type', 'entity_id',
        'payload', 'result', 'status', 'attempts', 'error',
        'requires_human_review', 'review_reason',
        'reviewed_by', 'reviewed_at', 'started_at', 'completed_at',
    ];

    protected $casts = [
        'payload'              => 'array',
        'result'               => 'array',
        'requires_human_review'=> 'boolean',
        'reviewed_at'          => 'datetime',
        'started_at'           => 'datetime',
        'completed_at'         => 'datetime',
    ];

    public function organization(): BelongsTo { return $this->belongsTo(Organization::class, 'org_id'); }
    public function reviewer(): BelongsTo { return $this->belongsTo(User::class, 'reviewed_by'); }
}
