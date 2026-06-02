<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'org_id', 'actor_id', 'actor_name', 'actor_type',
        'action', 'subject_type', 'subject_id',
        'metadata', 'ip_address', 'user_agent', 'request_id', 'occurred_at',
    ];

    protected $casts = [
        'metadata'    => 'array',
        'occurred_at' => 'datetime',
    ];

    // Immutable — block updates and deletes
    public static function boot(): void
    {
        parent::boot();
        static::updating(fn() => false);
        static::deleting(fn() => false);
    }
}
