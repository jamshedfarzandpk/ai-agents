<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Organization extends Model
{
    use \Illuminate\Database\Eloquent\Concerns\HasUuids;

    protected $fillable = [
        'name', 'slug', 'plan', 'settings', 'gdpr_dpo_email',
        'data_retention_days', 'billing_email', 'status',
    ];

    protected $casts = [
        'settings' => 'array',
    ];

    protected static function boot(): void
    {
        parent::boot();
        static::creating(function ($model) {
            if (empty($model->slug)) {
                $model->slug = Str::slug($model->name);
            }
        });
    }

    public function users(): HasMany { return $this->hasMany(User::class, 'org_id'); }
    public function jobs(): HasMany { return $this->hasMany(Job::class, 'org_id'); }
    public function candidates(): HasMany { return $this->hasMany(Candidate::class, 'org_id'); }
    public function applications(): HasMany { return $this->hasMany(Application::class, 'org_id'); }
    public function aiTasks(): HasMany { return $this->hasMany(AiTask::class, 'org_id'); }
}
