<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('interview_sessions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('org_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignUuid('application_id')->constrained('applications')->cascadeOnDelete();
            $table->foreignUuid('ai_task_id')->nullable()->constrained('ai_tasks')->nullOnDelete();
            $table->string('type')->default('ai_first_round');
            $table->string('template')->default('mixed');
            $table->string('language', 20)->default('en');
            $table->decimal('overall_score', 4, 3)->nullable();
            $table->json('dimension_scores')->nullable();
            $table->string('recommendation')->nullable();
            $table->longText('transcript')->nullable();
            $table->json('strengths')->nullable();
            $table->json('concerns')->nullable();
            $table->json('cv_flags')->nullable();
            $table->integer('max_questions')->default(10);
            $table->string('status')->default('scheduled');
            $table->timestamp('scheduled_at')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('interview_sessions');
    }
};
