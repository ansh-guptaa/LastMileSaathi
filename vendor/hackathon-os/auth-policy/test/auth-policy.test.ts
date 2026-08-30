import { describe, expect, it } from 'vitest';
import { PolicyAuthorizer, ProviderAuthorizer, type AuthorizationDecision, type AuthorizationPolicy, type AuthorizationRequest } from '../src/index.js';

const policy: AuthorizationPolicy = {
  permissions: [
    { id: 'project-read', action: 'project.read' },
    { id: 'project-write', action: 'project.write' }
  ],
  roles: [{ id: 'viewer', permissionIds: ['project-read'] }],
  roleAssignments: [{
    id: 'viewer-a',
    principal: { kind: 'human', id: 'alice' },
    roleId: 'viewer',
    scope: { tenantId: 'tenant-a', resourceType: 'project' }
  }],
  grants: [
    {
      id: 'alice-write-a',
      effect: 'allow',
      principal: { kind: 'human', id: 'alice' },
      permissionIds: ['project-write'],
      scope: { tenantId: 'tenant-a', resourceType: 'project' },
      conditions: [{ kind: 'equals', key: 'authenticationLevel', value: 'mfa' }]
    },
    {
      id: 'deny-sensitive-a',
      effect: 'deny',
      principal: { kind: 'human', id: 'alice' },
      permissionIds: ['project-read'],
      scope: { tenantId: 'tenant-a', resourceId: 'sensitive', resourceType: 'project' }
    }
  ]
};

function request(overrides: Partial<AuthorizationRequest> = {}): AuthorizationRequest {
  return {
    action: 'project.read',
    principal: { kind: 'human', id: 'alice', tenantId: 'tenant-a' },
    resource: { id: 'normal', tenantId: 'tenant-a', type: 'project' },
    ...overrides
  };
}

describe('PolicyAuthorizer', () => {
  const authorizer = new PolicyAuthorizer(policy);

  it('allows a tenant-scoped role permission and explains the matching grant', async () => {
    await expect(authorizer.authorize(request())).resolves.toEqual({ allowed: true, matchedGrantId: 'viewer-a', reason: 'allowed' });
  });

  it('denies a cross-tenant request before evaluating any broad grant', async () => {
    await expect(authorizer.authorize(request({ resource: { id: 'normal', tenantId: 'tenant-b', type: 'project' } }))).resolves.toEqual({
      allowed: false,
      reason: 'tenant-mismatch'
    });
  });

  it('gives an explicit resource denial precedence over an inherited role permit', async () => {
    await expect(authorizer.authorize(request({ resource: { id: 'sensitive', tenantId: 'tenant-a', type: 'project' } }))).resolves.toEqual({
      allowed: false,
      matchedGrantId: 'deny-sensitive-a',
      reason: 'explicit-deny'
    });
  });

  it('fails closed for anonymous requests with no explicit anonymous grant', async () => {
    await expect(authorizer.authorize(request({ principal: { kind: 'anonymous' } }))).resolves.toEqual({
      allowed: false,
      reason: 'no-matching-grant'
    });
  });

  it('denies missing and forged context rather than treating it as an administrator override', async () => {
    await expect(authorizer.authorize(request({ action: 'project.write' }))).resolves.toEqual({
      allowed: false,
      reason: 'no-matching-grant'
    });
    await expect(authorizer.authorize(request({
      action: 'project.write',
      context: { authenticationLevel: 'mfa', isAdmin: 'true' } as unknown as AuthorizationRequest['context']
    }))).resolves.toEqual({ allowed: false, reason: 'invalid-request' });
    await expect(authorizer.authorize({ action: 'project.read', principal: { kind: 'human', id: 'alice', tenantId: 'tenant-a' } } as AuthorizationRequest)).resolves.toEqual({
      allowed: false,
      reason: 'invalid-request'
    });
  });

  it('rejects invalid policy references before the policy can grant access', () => {
    expect(() => new PolicyAuthorizer({ ...policy, roles: [{ id: 'bad-role', permissionIds: ['missing'] }] })).toThrow('Invalid authorization policy');
  });
});

describe('ProviderAuthorizer', () => {
  it('fails closed when an external provider is unavailable', async () => {
    const authorizer = new ProviderAuthorizer({
      decide: async () => Promise.reject(new Error('network unavailable'))
    });
    await expect(authorizer.authorize(request())).resolves.toEqual({ allowed: false, reason: 'provider-unavailable' });
  });

  it('fails closed when an adapter returns a malformed external decision', async () => {
    const authorizer = new ProviderAuthorizer({
      decide: async () => ({ allowed: true, reason: 'no-matching-grant' }) as unknown as AuthorizationDecision
    });
    await expect(authorizer.authorize(request())).resolves.toEqual({ allowed: false, reason: 'provider-unavailable' });
  });
});
