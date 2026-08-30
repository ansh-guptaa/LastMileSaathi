import { PolicyAuthorizer } from '@hackathon-os/auth-policy';
import type { AuthorizationRequest } from '@hackathon-os/auth-policy';

/** Project composition of the verified Hackathon OS policy decision point. */
export const lastMileAuthorizer = new PolicyAuthorizer({
  permissions: [
    { id: 'shipment.manage', action: 'shipment.manage' }, { id: 'trip.operate', action: 'trip.operate' }, { id: 'fleet.manage', action: 'fleet.manage' }, { id: 'ops.manage', action: 'ops.manage' }, { id: 'commercial.manage', action: 'commercial.manage' }
  ],
  roles: [
    { id: 'shipper', permissionIds: ['shipment.manage', 'commercial.manage'] }, { id: 'driver', permissionIds: ['trip.operate'] }, { id: 'fleet', permissionIds: ['fleet.manage', 'commercial.manage'] }, { id: 'operations', permissionIds: ['ops.manage', 'commercial.manage'] }
  ],
  roleAssignments: [
    { id: 'shipper-a', principal: { id: 'shipper-a', kind: 'human' }, roleId: 'shipper', scope: { tenantId: 'lms-demo' } },
    { id: 'driver-a', principal: { id: 'driver-a', kind: 'human' }, roleId: 'driver', scope: { tenantId: 'lms-demo', resourceType: 'trip' } },
    { id: 'fleet-a', principal: { id: 'fleet-a', kind: 'human' }, roleId: 'fleet', scope: { tenantId: 'lms-demo' } },
    { id: 'ops-a', principal: { id: 'ops-a', kind: 'human' }, roleId: 'operations', scope: { tenantId: 'lms-demo' } }
  ],
  grants: []
});

export const can = (request: AuthorizationRequest) => lastMileAuthorizer.authorize(request);
