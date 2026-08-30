import type { AuthorizationPolicy, AuthorizationRequest, ContextCondition, DirectGrant, GrantScope, PrincipalSelector, RoleAssignment } from './types.js';

const identifier = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const contextKeys = new Set(['authenticationLevel', 'ip', 'now']);

function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && identifier.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validScope(scope: GrantScope): boolean {
  return isIdentifier(scope.tenantId)
    && (scope.resourceType === undefined || isIdentifier(scope.resourceType))
    && (scope.resourceId === undefined || isIdentifier(scope.resourceId));
}

function validSelector(selector: PrincipalSelector): boolean {
  return selector.kind === 'anonymous'
    ? selector.id === undefined
    : (selector.kind === 'human' || selector.kind === 'service') && isIdentifier(selector.id);
}

function validConditions(conditions: readonly ContextCondition[] | undefined): boolean {
  return conditions === undefined || conditions.every((condition) => contextKeys.has(condition.key)
    && ((condition.kind === 'equals' && typeof condition.value === 'string')
      || (condition.kind === 'one-of' && condition.values.length > 0 && condition.values.every((value) => typeof value === 'string'))));
}

function validGrant(grant: DirectGrant): boolean {
  return isIdentifier(grant.id) && validSelector(grant.principal) && validScope(grant.scope)
    && grant.permissionIds.length > 0 && grant.permissionIds.every(isIdentifier) && validConditions(grant.conditions);
}

function validAssignment(assignment: RoleAssignment): boolean {
  return isIdentifier(assignment.id) && (assignment.principal.kind === 'human' || assignment.principal.kind === 'service') && isIdentifier(assignment.principal.id) && validScope(assignment.scope)
    && isIdentifier(assignment.roleId) && validConditions(assignment.conditions);
}

export function assertValidPolicy(policy: AuthorizationPolicy): void {
  const permissionIds = new Set(policy.permissions.map((permission) => permission.id));
  const roleIds = new Set(policy.roles.map((role) => role.id));
  const allGrantIds = [...policy.grants.map((grant) => grant.id), ...policy.roleAssignments.map((assignment) => assignment.id)];
  const duplicateGrant = new Set(allGrantIds).size !== allGrantIds.length;
  if (new Set(policy.permissions.map((permission) => permission.id)).size !== policy.permissions.length
    || policy.permissions.some((permission) => !isIdentifier(permission.id) || !isIdentifier(permission.action))
    || new Set(policy.roles.map((role) => role.id)).size !== policy.roles.length
    || policy.roles.some((role) => !isIdentifier(role.id) || role.permissionIds.length === 0 || role.permissionIds.some((id) => !permissionIds.has(id)))
    || policy.grants.some((grant) => !validGrant(grant) || grant.permissionIds.some((id) => !permissionIds.has(id)))
    || policy.roleAssignments.some((assignment) => !validAssignment(assignment) || !roleIds.has(assignment.roleId))
    || duplicateGrant) {
    throw new Error('Invalid authorization policy.');
  }
}

export function requestFailure(request: AuthorizationRequest): 'invalid-request' | 'tenant-mismatch' | undefined {
  const candidate: unknown = request;
  if (!isRecord(candidate) || !isIdentifier(candidate.action) || !isRecord(candidate.resource) || !isRecord(candidate.principal)) {
    return 'invalid-request';
  }
  const resource = candidate.resource;
  const principal = candidate.principal;
  if (!isIdentifier(resource.id) || !isIdentifier(resource.type) || !isIdentifier(resource.tenantId)
    || (principal.kind !== 'anonymous' && principal.kind !== 'human' && principal.kind !== 'service')) {
    return 'invalid-request';
  }
  if (principal.kind !== 'anonymous' && (!isIdentifier(principal.id) || !isIdentifier(principal.tenantId))) {
    return 'invalid-request';
  }
  if (candidate.context !== undefined && (!isRecord(candidate.context) || Object.keys(candidate.context).some((key) => !contextKeys.has(key)))) {
    return 'invalid-request';
  }
  if (isRecord(candidate.context)
    && ((candidate.context.authenticationLevel !== undefined && candidate.context.authenticationLevel !== 'basic' && candidate.context.authenticationLevel !== 'mfa')
      || (candidate.context.ip !== undefined && typeof candidate.context.ip !== 'string')
      || (candidate.context.now !== undefined && typeof candidate.context.now !== 'string'))) {
    return 'invalid-request';
  }
  return principal.kind !== 'anonymous' && principal.tenantId !== resource.tenantId ? 'tenant-mismatch' : undefined;
}
