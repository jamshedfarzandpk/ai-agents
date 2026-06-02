<?php

use App\Http\Controllers\Api\AiTaskController;
use App\Http\Controllers\Api\ApplicationController;
use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CandidateController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\InterviewController;
use App\Http\Controllers\Api\JobController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\Route;

// ─── Public ───────────────────────────────────────────────────────────────────
Route::prefix('v1')->group(function () {

    // Auth
    Route::post('auth/login',  [AuthController::class, 'login']);

    // ─── Protected ─────────────────────────────────────────────────────────────
    Route::middleware('auth:sanctum')->group(function () {

        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('auth/me',      [AuthController::class, 'me']);

        // Dashboard
        Route::get('dashboard/stats', [DashboardController::class, 'stats']);

        // Candidates
        Route::get   ('candidates',                  [CandidateController::class, 'index']);
        Route::post  ('candidates',                  [CandidateController::class, 'store']);
        Route::get   ('candidates/{candidate}',      [CandidateController::class, 'show']);
        Route::put   ('candidates/{candidate}',      [CandidateController::class, 'update']);
        Route::delete('candidates/{candidate}',      [CandidateController::class, 'destroy']);
        Route::get   ('candidates/{candidate}/applications', [CandidateController::class, 'applications']);
        Route::post  ('candidates/{candidate}/ai-tasks',     [CandidateController::class, 'triggerAiTask']);

        // Jobs
        Route::get   ('jobs',               [JobController::class, 'index']);
        Route::post  ('jobs',               [JobController::class, 'store']);
        Route::get   ('jobs/{job}',         [JobController::class, 'show']);
        Route::put   ('jobs/{job}',         [JobController::class, 'update']);
        Route::delete('jobs/{job}',         [JobController::class, 'destroy']);
        Route::post  ('jobs/{job}/publish', [JobController::class, 'publish']);
        Route::get   ('jobs/{job}/applications', [JobController::class, 'applications']);

        // Applications
        Route::get   ('applications',                        [ApplicationController::class, 'index']);
        Route::post  ('applications',                        [ApplicationController::class, 'store']);
        Route::get   ('applications/{application}',          [ApplicationController::class, 'show']);
        Route::delete('applications/{application}',          [ApplicationController::class, 'destroy']);
        Route::patch ('applications/{application}/stage',    [ApplicationController::class, 'updateStage']);
        Route::patch ('applications/{application}/notes',    [ApplicationController::class, 'updateNotes']);
        Route::post  ('applications/{application}/rank',     [ApplicationController::class, 'rank']);

        // Interviews
        Route::get   ('interviews',                         [InterviewController::class, 'index']);
        Route::post  ('interviews',                         [InterviewController::class, 'store']);
        Route::get   ('interviews/{interviewSession}',      [InterviewController::class, 'show']);
        Route::delete('interviews/{interviewSession}',      [InterviewController::class, 'destroy']);

        // AI Tasks
        Route::get   ('ai-tasks',              [AiTaskController::class, 'index']);
        Route::get   ('ai-tasks/{aiTask}',     [AiTaskController::class, 'show']);
        Route::post  ('ai-tasks/{aiTask}/review', [AiTaskController::class, 'review']);
        Route::post  ('ai-tasks/{aiTask}/retry',  [AiTaskController::class, 'retry']);
        Route::delete('ai-tasks/{aiTask}',     [AiTaskController::class, 'destroy']);

        // Organizations
        Route::get   ('organizations',                    [OrganizationController::class, 'index']);
        Route::post  ('organizations',                    [OrganizationController::class, 'store']);
        Route::get   ('organizations/{organization}',     [OrganizationController::class, 'show']);
        Route::put   ('organizations/{organization}',     [OrganizationController::class, 'update']);
        Route::delete('organizations/{organization}',     [OrganizationController::class, 'destroy']);

        // Users
        Route::get   ('users',          [UserController::class, 'index']);
        Route::post  ('users',          [UserController::class, 'store']);
        Route::get   ('users/{user}',   [UserController::class, 'show']);
        Route::put   ('users/{user}',   [UserController::class, 'update']);
        Route::delete('users/{user}',   [UserController::class, 'destroy']);

        // Audit Logs
        Route::get('audit-logs', [AuditLogController::class, 'index']);
    });
});
