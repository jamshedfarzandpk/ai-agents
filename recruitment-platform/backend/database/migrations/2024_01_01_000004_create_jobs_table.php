<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('jobs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('org_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignUuid('created_by')->constrained('users');
            $table->string('title');
            $table->text('description')->nullable();
            $table->text('requirements')->nullable();
            $table->string('department')->nullable();
            $table->string('seniority_level')->nullable();
            $table->string('employment_type')->default('full_time');
            $table->string('location')->nullable();
            $table->string('country_code', 10)->nullable();
            $table->string('remote_options')->default('hybrid');
            $table->bigInteger('salary_min')->nullable();
            $table->bigInteger('salary_max')->nullable();
            $table->string('salary_currency', 10)->default('EUR');
            $table->json('required_skills')->nullable();
            $table->json('preferred_skills')->nullable();
            $table->json('required_languages')->nullable();
            $table->integer('min_years_experience')->default(0);
            $table->string('education_level')->nullable();
            $table->boolean('visa_sponsorship')->default(false);
            $table->timestamp('embedding_updated_at')->nullable();
            $table->string('status')->default('draft');
            $table->timestamp('published_at')->nullable();
            $table->timestamp('closes_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('jobs');
    }
};
