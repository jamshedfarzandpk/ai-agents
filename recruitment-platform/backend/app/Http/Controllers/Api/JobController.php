<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Job;
use App\Services\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class JobController extends Controller
{
    public function __construct(private AuditService $audit) {}

    public function index(Request $request): JsonResponse
    {
        $orgId = $request->user()->org_id;

        $query = Job::where('org_id', $orgId)
            ->withCount('applications')
            ->with('creator:id,name')
            ->when($request->search, fn($q, $s) => $q->where('title', 'like', "%$s%")->orWhere('department', 'like', "%$s%"))
            ->when($request->status, fn($q, $v) => $q->where('status', $v))
            ->latest();

        return response()->json($query->paginate($request->per_page ?? 15));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title'               => 'required|string|max:255',
            'description'         => 'nullable|string',
            'requirements'        => 'nullable|string',
            'department'          => 'nullable|string|max:100',
            'seniority_level'     => 'nullable|string|max:50',
            'employment_type'     => 'nullable|in:full_time,part_time,contract,freelance',
            'location'            => 'nullable|string|max:255',
            'country_code'        => 'nullable|string|max:10',
            'remote_options'      => 'nullable|in:on_site,hybrid,remote',
            'salary_min'          => 'nullable|integer|min:0',
            'salary_max'          => 'nullable|integer|min:0',
            'salary_currency'     => 'nullable|string|max:10',
            'required_skills'     => 'nullable|array',
            'preferred_skills'    => 'nullable|array',
            'min_years_experience'=> 'nullable|integer|min:0',
            'education_level'     => 'nullable|string',
            'visa_sponsorship'    => 'boolean',
            'closes_at'           => 'nullable|date',
        ]);

        $data['org_id']     = $request->user()->org_id;
        $data['created_by'] = $request->user()->id;
        $data['status']     = 'draft';

        $job = Job::create($data);
        $this->audit->log('job.created', ['job_id' => $job->id], 'job', $job->id);

        return response()->json($job->load('organization:id,name'), 201);
    }

    public function show(Request $request, Job $job): JsonResponse
    {
        $this->authorise($request, $job);
        return response()->json($job->load('organization:id,name', 'creator:id,name')->loadCount('applications'));
    }

    public function update(Request $request, Job $job): JsonResponse
    {
        $this->authorise($request, $job);

        $data = $request->validate([
            'title'           => 'sometimes|string|max:255',
            'description'     => 'nullable|string',
            'requirements'    => 'nullable|string',
            'department'      => 'nullable|string|max:100',
            'employment_type' => 'nullable|in:full_time,part_time,contract,freelance',
            'location'        => 'nullable|string|max:255',
            'remote_options'  => 'nullable|in:on_site,hybrid,remote',
            'salary_min'      => 'nullable|integer',
            'salary_max'      => 'nullable|integer',
            'visa_sponsorship'=> 'boolean',
            'status'          => 'nullable|in:draft,paused,closed',
            'closes_at'       => 'nullable|date',
        ]);

        $job->update($data);
        $this->audit->log('job.updated', ['job_id' => $job->id], 'job', $job->id);

        return response()->json($job->load('organization:id,name'));
    }

    public function publish(Request $request, Job $job): JsonResponse
    {
        $this->authorise($request, $job);

        $job->update(['status' => 'published', 'published_at' => now()]);
        $this->audit->log('job.published', ['job_id' => $job->id], 'job', $job->id);

        return response()->json($job);
    }

    public function destroy(Request $request, Job $job): JsonResponse
    {
        $this->authorise($request, $job);
        $this->audit->log('job.deleted', ['job_id' => $job->id], 'job', $job->id);
        $job->delete();
        return response()->json(['message' => 'Job deleted']);
    }

    public function applications(Request $request, Job $job): JsonResponse
    {
        $this->authorise($request, $job);

        $apps = $job->applications()
            ->with('candidate:id,first_name,last_name')
            ->latest()
            ->get()
            ->map(fn($a) => [
                'id'             => $a->id,
                'candidate_id'   => $a->candidate_id,
                'candidate_name' => $a->candidate ? $a->candidate->first_name . ' ' . $a->candidate->last_name : '—',
                'stage'          => $a->stage,
                'ranking_score'  => $a->ranking_score,
                'applied_at'     => $a->applied_at?->toDateString(),
            ]);

        return response()->json(['data' => $apps]);
    }

    private function authorise(Request $request, Job $job): void
    {
        if ($job->org_id !== $request->user()->org_id) {
            abort(403, 'Access denied');
        }
    }
}
