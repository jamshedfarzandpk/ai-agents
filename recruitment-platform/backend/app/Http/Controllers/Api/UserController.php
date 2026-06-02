<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;

class UserController extends Controller
{
    public function __construct(private AuditService $audit) {}

    public function index(Request $request): JsonResponse
    {
        $query = User::with('organization:id,name')
            ->when($request->search, fn($q, $s) =>
                $q->where('name', 'like', "%$s%")->orWhere('email', 'like', "%$s%")
            )
            ->when($request->org_id, fn($q, $v) => $q->where('org_id', $v))
            ->latest();

        $paginated = $query->paginate($request->per_page ?? 15);
        $paginated->getCollection()->transform(fn($u) => $this->format($u));

        return response()->json($paginated);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name'     => 'required|string|max:255',
            'email'    => 'required|email|unique:users,email',
            'password' => ['required', Password::min(8)],
            'role'     => 'required|in:super_admin,org_admin,recruiter,hiring_manager,read_only',
            'org_id'   => 'nullable|uuid|exists:organizations,id',
        ]);

        $user = User::create([
            'name'     => $data['name'],
            'email'    => $data['email'],
            'password' => Hash::make($data['password']),
            'role'     => $data['role'],
            'org_id'   => $data['org_id'] ?? null,
        ]);

        $this->audit->log('user.created', ['user_id' => $user->id], 'user', $user->id);

        return response()->json($this->format($user->load('organization:id,name')), 201);
    }

    public function show(Request $request, User $user): JsonResponse
    {
        return response()->json($this->format($user->load('organization:id,name')));
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $data = $request->validate([
            'name'     => 'sometimes|string|max:255',
            'email'    => "sometimes|email|unique:users,email,{$user->id}",
            'password' => ['nullable', Password::min(8)],
            'role'     => 'sometimes|in:super_admin,org_admin,recruiter,hiring_manager,read_only',
            'org_id'   => 'nullable|uuid|exists:organizations,id',
            'status'   => 'sometimes|in:active,inactive',
        ]);

        if (!empty($data['password'])) {
            $data['password'] = Hash::make($data['password']);
        } else {
            unset($data['password']);
        }

        $user->update($data);
        $this->audit->log('user.updated', ['user_id' => $user->id], 'user', $user->id);

        return response()->json($this->format($user->load('organization:id,name')));
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        if ($user->id === $request->user()->id) {
            return response()->json(['message' => 'Cannot delete your own account.'], 422);
        }
        $this->audit->log('user.deleted', ['user_id' => $user->id], 'user', $user->id);
        $user->delete();
        return response()->json(['message' => 'User deleted']);
    }

    private function format(User $u): array
    {
        return [
            'id'           => $u->id,
            'name'         => $u->name,
            'email'        => $u->email,
            'role'         => $u->role,
            'org_id'       => $u->org_id,
            'org_name'     => $u->organization?->name,
            'status'       => $u->status,
            'last_login_at'=> $u->last_login_at?->toDateTimeString(),
            'created_at'   => $u->created_at?->toDateTimeString(),
        ];
    }
}
