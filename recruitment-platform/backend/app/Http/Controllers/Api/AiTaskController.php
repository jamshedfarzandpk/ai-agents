<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiTask;
use App\Services\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AiTaskController extends Controller
{
    public function __construct(private AuditService $audit) {}

    public function index(Request $request): JsonResponse
    {
        $orgId = $request->user()->org_id;

        $query = AiTask::where('org_id', $orgId)
            ->with('reviewer:id,name')
            ->when($request->status, fn($q, $v) => $q->where('status', $v))
            ->when($request->type,   fn($q, $v) => $q->where('type', $v))
            ->latest();

        return response()->json($query->paginate($request->per_page ?? 15));
    }

    public function show(Request $request, AiTask $aiTask): JsonResponse
    {
        if ($aiTask->org_id !== $request->user()->org_id) abort(403);
        return response()->json($aiTask->load('reviewer:id,name'));
    }

    public function review(Request $request, AiTask $aiTask): JsonResponse
    {
        if ($aiTask->org_id !== $request->user()->org_id) abort(403);

        $data = $request->validate([
            'approved' => 'required|boolean',
            'notes'    => 'nullable|string|max:1000',
        ]);

        $aiTask->update([
            'status'      => $data['approved'] ? 'approved' : 'rejected',
            'reviewed_by' => $request->user()->id,
            'reviewed_at' => now(),
            'result'      => array_merge($aiTask->result ?? [], ['review_notes' => $data['notes']]),
        ]);

        $this->audit->log(
            'ai_task.reviewed',
            ['task_id' => $aiTask->id, 'decision' => $data['approved'] ? 'approved' : 'rejected'],
            'ai_task', $aiTask->id
        );

        return response()->json($aiTask);
    }

    public function retry(Request $request, AiTask $aiTask): JsonResponse
    {
        if ($aiTask->org_id !== $request->user()->org_id) abort(403);

        $aiTask->update([
            'status'   => 'pending',
            'error'    => null,
            'attempts' => 0,
        ]);

        $this->audit->log('ai_task.retried', ['task_id' => $aiTask->id], 'ai_task', $aiTask->id);

        return response()->json($aiTask);
    }

    public function destroy(Request $request, AiTask $aiTask): JsonResponse
    {
        if ($aiTask->org_id !== $request->user()->org_id) abort(403);
        $aiTask->delete();
        return response()->json(['message' => 'Deleted']);
    }
}
