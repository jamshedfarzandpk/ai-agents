<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Services\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class OrganizationController extends Controller
{
    public function __construct(private AuditService $audit) {}

    public function index(Request $request): JsonResponse
    {
        $query = Organization::withCount(['users', 'jobs', 'candidates'])
            ->when($request->search, fn($q, $s) => $q->where('name', 'like', "%$s%"))
            ->latest();

        return response()->json($query->paginate($request->per_page ?? 15));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name'               => 'required|string|max:255',
            'slug'               => 'nullable|string|unique:organizations,slug',
            'plan'               => 'in:starter,professional,enterprise',
            'gdpr_dpo_email'     => 'nullable|email',
            'data_retention_days'=> 'nullable|integer|min:30',
            'billing_email'      => 'nullable|email',
        ]);

        $data['slug'] = $data['slug'] ?? Str::slug($data['name']);

        $org = Organization::create($data);
        $this->audit->log('organization.created', ['org_id' => $org->id], 'organization', $org->id);

        return response()->json($org, 201);
    }

    public function show(Organization $organization): JsonResponse
    {
        return response()->json($organization->loadCount(['users', 'jobs', 'candidates']));
    }

    public function update(Request $request, Organization $organization): JsonResponse
    {
        $data = $request->validate([
            'name'               => 'sometimes|string|max:255',
            'plan'               => 'sometimes|in:starter,professional,enterprise',
            'gdpr_dpo_email'     => 'nullable|email',
            'data_retention_days'=> 'nullable|integer|min:30',
            'billing_email'      => 'nullable|email',
            'status'             => 'sometimes|in:active,suspended',
        ]);

        $organization->update($data);
        $this->audit->log('organization.updated', ['org_id' => $organization->id], 'organization', $organization->id);

        return response()->json($organization);
    }

    public function destroy(Organization $organization): JsonResponse
    {
        $this->audit->log('organization.deleted', ['org_id' => $organization->id], 'organization', $organization->id);
        $organization->delete();
        return response()->json(['message' => 'Deleted']);
    }
}
