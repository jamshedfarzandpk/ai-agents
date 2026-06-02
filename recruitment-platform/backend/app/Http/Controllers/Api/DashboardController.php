<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiTask;
use App\Models\Application;
use App\Models\Candidate;
use App\Models\InterviewSession;
use App\Models\Job;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    public function stats(Request $request): JsonResponse
    {
        $orgId = $request->user()->org_id;

        $totalCandidates   = Candidate::where('org_id', $orgId)->count();
        $activeJobs        = Job::where('org_id', $orgId)->where('status', 'published')->count();
        $totalApplications = Application::where('org_id', $orgId)->count();
        $aiTasksToday      = AiTask::where('org_id', $orgId)->whereDate('created_at', today())->count();
        $pendingReviews    = AiTask::where('org_id', $orgId)->where('status', 'awaiting_review')->count();
        $interviewsScheduled = InterviewSession::where('org_id', $orgId)->where('status', 'scheduled')->count();
        $hiredThisMonth    = Application::where('org_id', $orgId)->where('stage', 'hired')
            ->whereMonth('updated_at', now()->month)->count();

        // Applications by stage
        $appsByStage = Application::where('org_id', $orgId)
            ->select('stage', DB::raw('count(*) as count'))
            ->groupBy('stage')
            ->orderBy('count', 'desc')
            ->get()
            ->map(fn($r) => ['stage' => $r->stage, 'count' => $r->count]);

        // Candidates by month (last 6 months)
        $candidatesByMonth = Candidate::where('org_id', $orgId)
            ->where('created_at', '>=', now()->subMonths(6))
            ->select(DB::raw("DATE_FORMAT(created_at, '%b') as month"), DB::raw('count(*) as count'))
            ->groupBy(DB::raw("DATE_FORMAT(created_at, '%b %Y')"), DB::raw("DATE_FORMAT(created_at, '%b')"))
            ->orderBy(DB::raw("MIN(created_at)"))
            ->get()
            ->map(fn($r) => ['month' => $r->month, 'count' => $r->count]);

        // AI tasks by type
        $tasksByType = AiTask::where('org_id', $orgId)
            ->select('type', DB::raw('count(*) as count'))
            ->groupBy('type')
            ->get()
            ->map(fn($r) => ['type' => $r->type, 'count' => $r->count]);

        return response()->json([
            'total_candidates'    => $totalCandidates,
            'active_jobs'         => $activeJobs,
            'total_applications'  => $totalApplications,
            'ai_tasks_today'      => $aiTasksToday,
            'pending_reviews'     => $pendingReviews,
            'interviews_scheduled'=> $interviewsScheduled,
            'hired_this_month'    => $hiredThisMonth,
            'applications_by_stage' => $appsByStage,
            'candidates_by_month'   => $candidatesByMonth,
            'tasks_by_type'         => $tasksByType,
        ]);
    }
}
