<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiTask;
use App\Models\Application;
use App\Models\Candidate;
use App\Services\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CandidateController extends Controller
{
    public function __construct(private AuditService $audit) {}

    public function index(Request $request): JsonResponse
    {
        $orgId = $request->user()->org_id;

        $query = Candidate::where('org_id', $orgId)
            ->with('profile')
            ->when($request->search, function ($q, $s) {
                $q->where(function ($q2) use ($s) {
                    $q2->where('first_name', 'like', "%$s%")
                       ->orWhere('last_name', 'like', "%$s%")
                       ->orWhere('email', 'like', "%$s%")
                       ->orWhere('current_location', 'like', "%$s%");
                });
            })
            ->when($request->seniority, fn($q, $v) => $q->where('seniority_level', $v))
            ->when($request->visa, fn($q, $v) => $q->where('requires_sponsorship', $v === 'true'))
            ->latest();

        $paginated = $query->paginate($request->per_page ?? 15);

        // Flatten profile into each candidate for table display
        $paginated->getCollection()->transform(function ($c) {
            $c->append([]);
            return $c;
        });

        return response()->json($paginated);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'first_name'          => 'required|string|max:100',
            'last_name'           => 'required|string|max:100',
            'email'               => 'required|email',
            'phone'               => 'nullable|string|max:30',
            'current_location'    => 'nullable|string|max:255',
            'nationality'         => 'nullable|string|max:100',
            'current_visa_status' => 'nullable|string|max:100',
            'seniority_level'     => 'nullable|in:junior,mid,senior,lead,principal,executive',
            'experience_years'    => 'nullable|integer|min:0|max:50',
            'requires_sponsorship'=> 'boolean',
            'source'              => 'nullable|string|max:50',
        ]);

        $data['org_id'] = $request->user()->org_id;

        // Check uniqueness within org
        if (Candidate::where('org_id', $data['org_id'])->where('email', $data['email'])->exists()) {
            return response()->json(['message' => 'A candidate with this email already exists.'], 422);
        }

        $candidate = Candidate::create($data);
        $this->audit->log('candidate.created', ['candidate_id' => $candidate->id], 'candidate', $candidate->id);

        return response()->json($candidate->load('profile'), 201);
    }

    public function show(Request $request, Candidate $candidate): JsonResponse
    {
        $this->authorise($request, $candidate);
        return response()->json($candidate->load('profile'));
    }

    public function update(Request $request, Candidate $candidate): JsonResponse
    {
        $this->authorise($request, $candidate);

        $data = $request->validate([
            'first_name'          => 'sometimes|string|max:100',
            'last_name'           => 'sometimes|string|max:100',
            'email'               => 'sometimes|email',
            'phone'               => 'nullable|string|max:30',
            'current_location'    => 'nullable|string|max:255',
            'nationality'         => 'nullable|string|max:100',
            'current_visa_status' => 'nullable|string|max:100',
            'seniority_level'     => 'nullable|in:junior,mid,senior,lead,principal,executive',
            'experience_years'    => 'nullable|integer|min:0|max:50',
            'requires_sponsorship'=> 'boolean',
        ]);

        $candidate->update($data);
        $this->audit->log('candidate.updated', ['candidate_id' => $candidate->id], 'candidate', $candidate->id);

        return response()->json($candidate->load('profile'));
    }

    public function destroy(Request $request, Candidate $candidate): JsonResponse
    {
        $this->authorise($request, $candidate);
        $this->audit->log('candidate.deleted', ['candidate_id' => $candidate->id], 'candidate', $candidate->id);
        $candidate->delete();
        return response()->json(['message' => 'Candidate deleted']);
    }

    public function applications(Request $request, Candidate $candidate): JsonResponse
    {
        $this->authorise($request, $candidate);

        $apps = $candidate->applications()
            ->with('job:id,title')
            ->latest()
            ->get()
            ->map(fn($a) => [
                'id'        => $a->id,
                'job_id'    => $a->job_id,
                'job_title' => $a->job?->title,
                'stage'     => $a->stage,
                'status'    => $a->status,
                'applied_at'=> $a->applied_at?->toDateString(),
            ]);

        return response()->json(['data' => $apps]);
    }

    public function triggerAiTask(Request $request, Candidate $candidate): JsonResponse
    {
        $this->authorise($request, $candidate);

        $request->validate(['type' => 'required|in:cv_parse,rank,visa_assess']);

        $task = AiTask::create([
            'org_id'      => $candidate->org_id,
            'type'        => $request->type,
            'entity_type' => 'candidate',
            'entity_id'   => $candidate->id,
            'status'      => 'pending',
            'payload'     => ['candidate_id' => $candidate->id],
        ]);

        $this->audit->log('ai_task.created', ['task_id' => $task->id, 'type' => $request->type], 'ai_task', $task->id);

        return response()->json($task, 201);
    }

    private function authorise(Request $request, Candidate $candidate): void
    {
        if ($candidate->org_id !== $request->user()->org_id) {
            abort(403, 'Access denied');
        }
    }
}
