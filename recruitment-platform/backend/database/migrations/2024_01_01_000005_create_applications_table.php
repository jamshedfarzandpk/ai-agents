<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('applications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('org_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignUuid('job_id')->constrained('jobs')->cascadeOnDelete();
            $table->foreignUuid('candidate_id')->constrained('candidates')->cascadeOnDelete();
            $table->string('status')->default('new');
            $table->string('stage')->default('applied');
            $table->decimal('ranking_score', 4, 3)->nullable();
            $table->string('ai_recommendation')->nullable();
            $table->text('ai_reasoning')->nullable();
            $table->text('recruiter_notes')->nullable();
            $table->string('rejection_reason')->nullable();
            $table->string('source')->nullable();
            $table->timestamp('applied_at')->useCurrent();
            $table->unique(['job_id', 'candidate_id']);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('applications');
    }
};
