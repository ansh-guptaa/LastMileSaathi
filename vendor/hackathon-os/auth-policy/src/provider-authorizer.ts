import { requestFailure } from './validation.js';
import type { AuthorizationDecision, AuthorizationDecisionProvider, AuthorizationRequest, Authorizer } from './types.js';

const reasons = new Set(['allowed', 'explicit-deny', 'invalid-request', 'no-matching-grant', 'provider-unavailable', 'tenant-mismatch']);

function isDecision(value: unknown): value is AuthorizationDecision {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return typeof candidate.allowed === 'boolean'
    && typeof candidate.reason === 'string'
    && reasons.has(candidate.reason)
    && (candidate.matchedGrantId === undefined || typeof candidate.matchedGrantId === 'string')
    && (candidate.allowed ? candidate.reason === 'allowed' : candidate.reason !== 'allowed');
}

/** Wraps an external PDP so transport failures never become permits. */
export class ProviderAuthorizer implements Authorizer {
  constructor(private readonly provider: AuthorizationDecisionProvider) {}

  async authorize(request: AuthorizationRequest): Promise<AuthorizationDecision> {
    const failure = requestFailure(request);
    if (failure !== undefined) {
      return { allowed: false, reason: failure };
    }
    try {
      const decision = await this.provider.decide(request);
      return isDecision(decision) ? decision : { allowed: false, reason: 'provider-unavailable' };
    } catch {
      return { allowed: false, reason: 'provider-unavailable' };
    }
  }
}
