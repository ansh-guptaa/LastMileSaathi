export type PrincipalKind = 'anonymous' | 'human' | 'service';

export interface AnonymousPrincipal {
  readonly kind: 'anonymous';
}

export interface AuthenticatedPrincipal {
  readonly kind: 'human' | 'service';
  readonly id: string;
  readonly tenantId: string;
}

export type Principal = AnonymousPrincipal | AuthenticatedPrincipal;

export interface AuthorizationResource {
  readonly id: string;
  readonly tenantId: string;
  readonly type: string;
}

export interface AuthorizationContext {
  readonly authenticationLevel?: 'basic' | 'mfa';
  readonly ip?: string;
  readonly now?: string;
}

export interface AuthorizationRequest {
  readonly action: string;
  readonly context?: AuthorizationContext;
  readonly principal: Principal;
  readonly resource: AuthorizationResource;
}

export type ContextKey = keyof AuthorizationContext;

export type ContextCondition =
  | { readonly key: ContextKey; readonly kind: 'equals'; readonly value: string }
  | { readonly key: ContextKey; readonly kind: 'one-of'; readonly values: readonly string[] };

export interface Permission {
  readonly action: string;
  readonly id: string;
}

export interface Role {
  readonly id: string;
  readonly permissionIds: readonly string[];
}

export interface GrantScope {
  readonly resourceId?: string;
  readonly resourceType?: string;
  readonly tenantId: string;
}

export interface PrincipalSelector {
  readonly id?: string;
  readonly kind: PrincipalKind;
}

export interface AuthenticatedPrincipalSelector {
  readonly id: string;
  readonly kind: 'human' | 'service';
}

export interface RoleAssignment {
  readonly conditions?: readonly ContextCondition[];
  readonly id: string;
  readonly principal: AuthenticatedPrincipalSelector;
  readonly roleId: string;
  readonly scope: GrantScope;
}

export interface DirectGrant {
  readonly conditions?: readonly ContextCondition[];
  readonly effect: 'allow' | 'deny';
  readonly id: string;
  readonly permissionIds: readonly string[];
  readonly principal: PrincipalSelector;
  readonly scope: GrantScope;
}

export interface AuthorizationPolicy {
  readonly grants: readonly DirectGrant[];
  readonly permissions: readonly Permission[];
  readonly roleAssignments: readonly RoleAssignment[];
  readonly roles: readonly Role[];
}

export type AuthorizationReason =
  | 'allowed'
  | 'explicit-deny'
  | 'invalid-request'
  | 'no-matching-grant'
  | 'provider-unavailable'
  | 'tenant-mismatch';

export interface AuthorizationDecision {
  readonly allowed: boolean;
  readonly matchedGrantId?: string;
  readonly reason: AuthorizationReason;
}

/** Narrow port for an OPA, OpenFGA, Cedar, or internal policy-service adapter. */
export interface AuthorizationDecisionProvider {
  decide(request: AuthorizationRequest): Promise<AuthorizationDecision>;
}

export interface Authorizer {
  authorize(request: AuthorizationRequest): Promise<AuthorizationDecision>;
}
