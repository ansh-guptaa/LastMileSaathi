# auth-policy

Deterministic, deny-by-default authorization decisions for Hackathon OS.

This package is a policy decision point, not an identity system. It accepts an
already-established principal and a server-resolved tenant-scoped resource; it does
not parse OAuth/OIDC tokens, validate JWTs, manage sessions, store passwords, or
persist policy configuration.

## What it evaluates

- `human`, `service`, and `anonymous` principals;
- mandatory tenant-scoped resource/action requests;
- role-to-permission assignments and direct, resource-scoped grants;
- fixed contextual conditions (`authenticationLevel`, `ip`, `now`);
- explicit deny precedence, with an explainable stable reason code.

`PolicyAuthorizer` never executes a caller-authored expression. A malformed request,
tenant mismatch, missing grant, unknown context key, or unavailable external provider
denies. A protected operation must still resolve its resource and tenant from an
authoritative server-side source and call `authorize` immediately before the action.

```ts
import { PolicyAuthorizer } from '@hackathon-os/auth-policy';

const authorizer = new PolicyAuthorizer(policy);
const decision = await authorizer.authorize({
  action: 'project.read',
  principal: { kind: 'human', id: 'user-42', tenantId: 'tenant-7' },
  resource: { type: 'project', id: 'project-5', tenantId: 'tenant-7' }
});

if (!decision.allowed) throw new Error(`Denied: ${decision.reason}`);
```

`ProviderAuthorizer` is a narrow seam for an OPA, OpenFGA, Cedar, or internal PDP
adapter. It is an alternative evaluator, not a merged permission source; provider
errors become `provider-unavailable` denies. See the component research in
[`docs/research/wave-3a/auth-policy`](../../docs/research/wave-3a/auth-policy).
