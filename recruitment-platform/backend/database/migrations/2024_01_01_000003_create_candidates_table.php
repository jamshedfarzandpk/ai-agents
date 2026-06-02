<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('candidates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('org_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('first_name');
            $table->string('last_name');
            $table->string('email');
            $table->string('phone')->nullable();
            $table->string('current_location')->nullable();
            $table->string('desired_location')->nullable();
            $table->boolean('willing_to_relocate')->default(false);
            $table->string('remote_preference')->nullable();
            $table->string('seniority_level')->nullable();
            $table->integer('experience_years')->nullable();
            $table->string('nationality')->nullable();
            $table->string('current_visa_status')->nullable();
            $table->boolean('requires_sponsorship')->default(false);
            $table->boolean('gdpr_consent_given')->default(false);
            $table->timestamp('gdpr_consent_date')->nullable();
            $table->string('gdpr_consent_version')->nullable();
            $table->timestamp('data_retention_until')->nullable();
            $table->timestamp('anonymised_at')->nullable();
            $table->string('ai_parse_status')->default('pending');
            $table->timestamp('embedding_updated_at')->nullable();
            $table->decimal('ranking_score', 4, 3)->nullable();
            $table->string('source')->nullable();
            $table->string('status')->default('active');
            $table->unique(['org_id', 'email']);
            $table->timestamps();
        });

        Schema::create('candidate_profiles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('candidate_id')->constrained('candidates')->cascadeOnDelete();
            $table->foreignUuid('org_id')->constrained('organizations');
            $table->text('summary')->nullable();
            $table->json('skills')->nullable();
            $table->json('languages')->nullable();
            $table->json('work_experience')->nullable();
            $table->json('education')->nullable();
            $table->json('certifications')->nullable();
            $table->string('cv_file_path')->nullable();
            $table->string('cv_file_hash', 64)->nullable();
            $table->string('extracted_by')->nullable();
            $table->decimal('extraction_confidence', 3, 2)->nullable();
            $table->string('language_detected', 20)->nullable();
            $table->json('missing_fields')->nullable();
            $table->integer('version')->default(1);
            $table->boolean('is_current')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('candidate_profiles');
        Schema::dropIfExists('candidates');
    }
};
