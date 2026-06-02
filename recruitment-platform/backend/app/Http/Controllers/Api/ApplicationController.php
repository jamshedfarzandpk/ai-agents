<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiTask;
use App\Models\Application;
use App\Models\Candidate;
use App\Models\Job;
use App\Services\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ApplicationController extends Controller
{
    public function __construct(private AuditService $audit) {}

    public function index(Request $request): JsonResponse
    {
        $orgId = $request->user()->org_id;

        $query = Application::where('org_id', $orgId)
            ->with(['job:id,title', 'candidate:id,first_name,last_name'])
            ->when($request->search, function ($q, $s) {
                $q->whereHas('candidate', fn($c) =>
                    $c->where('first_name', 'like', "%$s%")
                      ->orWhere('last_name', 'like', "%$s%")
                );
            })
            ->when($request->stage,  fn($q, $v) => $q->where('stage', $v))
            ->when($request->job_id, fn($q, $v) => $q->where('job_id', $v))
            ->latest();

        $paginated = $query->paginate($request->per_page ?? 15);

        $paginated->getCollection()->transform(fn($a) => $this->format($a));

        return response()->json($paginated);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'job_id'       => 'required|uuid|exists:jobs,id',
            'candidate_id' => 'required|uuid|exists:candidates,id',
            'source'       => 'nullable|string|max:50',
        ]);

        $orgId = $request->user()->org_id;

        // Scope check
        $job = Job::where('id', $data['job_id'])->where('org_id', $orgId)->firstOrFail();
        $candidate = Candidate::where('id', $data['candidate_id'])->where('org_id', $orgId)->firstOrFail();

        if (Application::where('job_id', $job->id)->where('candidate_id', $candidate->id)->exists()) {
            return response()->json(['message' => 'Application already exists for this candidate and job.'], 422);
        }

        $app = Application::create([
            'org_id'       => $orgId,
            'job_id'       => $job->id,
            'candidate_id' => $candidate->id,
            'source'       => $data['source'] ?? 'direct',
            'stage'        => 'applied',
            'status'       => 'new',
            'applied_at'   => now(),
        ]);

        $this->audit->log('application.created', ['application_id' => $app->id], 'application', $app->id);

        return response()->json($this->format($app->load(['job:id,title', 'candidate:id,first_name,last_name'])), 201);
    }

    public function show(Request $request, Application $application): JsonResponse
    {
        $this->authorise($request, $application);
        $application->load(['job:id,title', 'candidate:id,first_name,last_name,email']);
        return response()->json($this->format($application));
    }

    public function updateStage(Request $request, Application $application): JsonResponse
    {
        $this->authorise($request, $application);

        $request->validate([
            'stage' => 'required|in:applied,screening,phone_review,technical,interview,offer,hired,rejected',
        ]);

        $oldStage = $application->stage;
        $application->update(['stage' => $request->stage]);

        $this->audit->log('application.stage.changed',
            ['from' => $oldStage, 'to' => $request->stage, 'application_id' => $application->id],
            'application', $application->id
        );

        return response()->json($this->format($application));
    }

    public function updateNotes(Request $request, Application $application): JsonResponse
    {
        $this->authorise($request, $application);
        $request->validate(['notes' => 'nullable|string|max:5000']);
        $application->update(['recruiter_notes' => $request->notes]);
        return response()->json(['message' => 'Notes saved']);
    }

    public function rank(Request $request, Application $application): JsonResponse
    {
        $this->authorise($request, $application);

        $task = AiTask::create([
            'org_id'      => $application->org_id,
            'type'        => 'rank',
            'entity_type' => 'application',
            'entity_id'   => $application->id,
            'status'      => 'pending',
            'payload'     => [
                'application_id' => $application->id,
                'job_id'         => $application->job_id,
                'candidate_id'   => $application->candidate_id,
            ],
        ]);

        $this->audit->log('ai_task.created', ['type' => 'rank', 'task_id' => $task->id], 'ai_task', $task->id);

        return response()->json($task, 201);
    }

    public function destroy(Request $request, Application $application): JsonResponse
    {
        $this->authorise($request, $application);
        $this->audit->log('application.deleted', ['application_id' => $application->id], 'application', $application->id);
        $application->delete();
        return response()->json(['message' => 'Application deleted']);
    }

    private function format(Application $a): array
    {
        return [
            'id'               => $a->id,
            'job_id'           => $a->job_id,
            'job_title'        => $a->job?->title,
            'candidate_id'     => $a->candidate_id,
            'candidate_name'   => $a->candidate ? $a->candidate->first_name . ' ' . $a->candidate->last_name : '—',
            'stage'            => $a->stage,
            'status'           => $a->status,
            'ranking_score'    => $a->ranking_score,
            'ai_recommendation'=> $a->ai_recommendation,
            'ai_reasoning'     => $a->ai_reasoning,
            'recruiter_notes'  => $a->recruiter_notes,
            'source'           => $a->source,
            'applied_at'       => $a->applied_at?->toDateTimeString(),
            'created_at'       => $a->created_at?->toDateTimeString(),
            'updated_at'       => $a->updated_at?->toDateTimeString(),
        ];
    }

    private function authorise(Request $request, Application $application): void
    {
        if ($application->org_id !== $request->user()->org_id) {
            abort(403, 'Access denied');
        }
    }
}
