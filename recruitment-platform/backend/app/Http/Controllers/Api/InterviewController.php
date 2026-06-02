<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\InterviewSession;
use App\Services\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class InterviewController extends Controller
{
    public function __construct(private AuditService $audit) {}

    public function index(Request $request): JsonResponse
    {
        $orgId = $request->user()->org_id;

        $query = InterviewSession::where('org_id', $orgId)
            ->with(['application.candidate:id,first_name,last_name', 'application.job:id,title'])
            ->when($request->search, function ($q, $s) {
                $q->whereHas('application.candidate', fn($c) =>
                    $c->where('first_name', 'like', "%$s%")->orWhere('last_name', 'like', "%$s%")
                );
            })
            ->when($request->status, fn($q, $v) => $q->where('status', $v))
            ->latest();

        $paginated = $query->paginate($request->per_page ?? 15);

        $paginated->getCollection()->transform(fn($i) => $this->format($i));

        return response()->json($paginated);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'application_id' => 'required|uuid|exists:applications,id',
            'type'           => 'required|in:ai_first_round,human,panel',
            'template'       => 'required|in:technical,behavioural,mixed',
            'language'       => 'nullable|string|max:10',
            'max_questions'  => 'nullable|integer|min:5|max:30',
        ]);

        $orgId = $request->user()->org_id;
        $app = Application::where('id', $data['application_id'])->where('org_id', $orgId)->firstOrFail();

        $interview = InterviewSession::create([
            'org_id'         => $orgId,
            'application_id' => $app->id,
            'type'           => $data['type'],
            'template'       => $data['template'],
            'language'       => $data['language'] ?? 'en',
            'max_questions'  => $data['max_questions'] ?? 10,
            'status'         => 'scheduled',
            'scheduled_at'   => now(),
        ]);

        $this->audit->log('interview.created', ['interview_id' => $interview->id], 'interview_session', $interview->id);

        return response()->json($this->format($interview->load(['application.candidate', 'application.job'])), 201);
    }

    public function show(Request $request, InterviewSession $interviewSession): JsonResponse
    {
        if ($interviewSession->org_id !== $request->user()->org_id) abort(403);
        return response()->json($this->format($interviewSession->load(['application.candidate', 'application.job'])));
    }

    public function destroy(Request $request, InterviewSession $interviewSession): JsonResponse
    {
        if ($interviewSession->org_id !== $request->user()->org_id) abort(403);
        $interviewSession->delete();
        return response()->json(['message' => 'Deleted']);
    }

    private function format(InterviewSession $i): array
    {
        return [
            'id'              => $i->id,
            'application_id'  => $i->application_id,
            'candidate_name'  => $i->application?->candidate
                ? $i->application->candidate->first_name . ' ' . $i->application->candidate->last_name
                : '—',
            'job_title'       => $i->application?->job?->title,
            'type'            => $i->type,
            'template'        => $i->template,
            'language'        => $i->language,
            'overall_score'   => $i->overall_score,
            'recommendation'  => $i->recommendation,
            'status'          => $i->status,
            'scheduled_at'    => $i->scheduled_at?->toDateTimeString(),
            'completed_at'    => $i->completed_at?->toDateTimeString(),
        ];
    }
}
