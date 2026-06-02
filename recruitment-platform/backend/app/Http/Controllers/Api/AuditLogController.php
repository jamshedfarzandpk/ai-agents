<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuditLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $orgId = $request->user()->org_id;

        $query = AuditLog::where('org_id', $orgId)
            ->when($request->search, fn($q, $s) =>
                $q->where('action', 'like', "%$s%")->orWhere('actor_name', 'like', "%$s%")
            )
            ->when($request->action, fn($q, $v) => $q->where('action', $v))
            ->when($request->actor_type, fn($q, $v) => $q->where('actor_type', $v))
            ->orderBy('occurred_at', 'desc');

        return response()->json($query->paginate($request->per_page ?? 20));
    }
}
