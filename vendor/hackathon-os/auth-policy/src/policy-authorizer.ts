import { assertValidPolicy, requestFailure } from './validation.js';
import type { AuthorizationDecision, AuthorizationPolicy, AuthorizationRequest, Authorizer, ContextCondition, DirectGrant, GrantScope, RoleAssignment } from './types.js';

interface CandidateGrant {
  readonly conditions?: readonly ContextCondition[];
  readonly effect: 'allow' | 'deny';
  readonly id: string;
  readonly permissionIds: readonly string[];
  readonly scope: GrantScope;
}

function selectorMatches(grant: DirectGrant, request: AuthorizationRequest): boolean {
  return grant.principal.kind === request.principal.kind
    && (grant.principal.id === undefined || (request.principal.kind !== 'anonymous' && grant.principal.id === request.principal.id));
}

function scopeMatches(scope: GrantScope, request: AuthorizationRequest): boolean {
  return scope.tenantId === request.resource.tenantId
    && (scope.resourceType === undefined || scope.resourceType === request.resource.type)
    && (scope.resourceId === undefined || scope.resourceId === request.resource.id);
}

function conditionsMatch(conditions: readonly ContextCondition[] | undefined, request: AuthorizationRequest): boolean {
  return conditions === undefined || conditions.every((condition) => {
    const value = request.context?.[condition.key];
    return condition.kind === 'equals' ? value === condition.value : value !== undefined && condition.values.includes(value);
  });
}

function assignmentMatches(assignment: RoleAssignment, request: AuthorizationRequest): boolean {
  return request.principal.kind !== 'anonymous'
    && assignment.principal.kind === request.principal.kind
    && assignment.principal.id === request.principal.id
    && scopeMatches(assignment.scope, request)
    && conditionsMatch(assignment.conditions, request);
}

export class PolicyAuthorizer implements Authorizer {
  private readonly actionsByPermission: ReadonlyMap<string, string>;
  private readonly policy: AuthorizationPolicy;
  private readonly rolesById: ReadonlyMap<string, readonly string[]>;

  constructor(policy: AuthorizationPolicy) {
    assertValidPolicy(policy);
    this.policy = policy;
    this.actionsByPermission = new Map(policy.permissions.map((permission) => [permission.id, permission.action]));
    this.rolesById = new Map(policy.roles.map((role) => [role.id, role.permissionIds]));
  }

  async authorize(request: AuthorizationRequest): Promise<AuthorizationDecision> {
    const failure = requestFailure(request);
    if (failure !== undefined) {
      return { allowed: false, reason: failure };
    }
    const candidates = this.candidates(request).filter((candidate) => candidate.permissionIds.some((id) => this.actionsByPermission.get(id) === request.action));
    const denied = candidates.find((candidate) => candidate.effect === 'deny');
    if (denied !== undefined) {
      return { allowed: false, matchedGrantId: denied.id, reason: 'explicit-deny' };
    }
    const allowed = candidates.find((candidate) => candidate.effect === 'allow');
    return allowed === undefined
      ? { allowed: false, reason: 'no-matching-grant' }
      : { allowed: true, matchedGrantId: allowed.id, reason: 'allowed' };
  }

  private candidates(request: AuthorizationRequest): readonly CandidateGrant[] {
    const direct = this.policy.grants
      .filter((grant) => selectorMatches(grant, request) && scopeMatches(grant.scope, request) && conditionsMatch(grant.conditions, request));
    const roleCandidates = this.policy.roleAssignments
      .filter((assignment) => assignmentMatches(assignment, request))
      .map((assignment) => ({ effect: 'allow' as const, id: assignment.id, permissionIds: this.rolesById.get(assignment.roleId) ?? [], scope: assignment.scope }));
    return [...direct, ...roleCandidates];
  }
}
