import { describe, expect, it } from 'vitest';
import { OfflineQueuePort } from '../adapters/hackos';
import { can } from './auth';
import { eWayBillGateway, sampleEWayDraft } from './eway';
import { transitionLoad } from './workflow';

describe('platform contracts', () => {
  it('uses auth-policy for tenant/role-scoped decisions', async () => {
    await expect(can({ action: 'shipment.manage', principal: { kind: 'human', id: 'shipper-a', tenantId: 'lms-demo' }, resource: { id: 'shipment-a', type: 'shipment', tenantId: 'lms-demo' } })).resolves.toMatchObject({ allowed: true });
    await expect(can({ action: 'trip.operate', principal: { kind: 'human', id: 'shipper-a', tenantId: 'lms-demo' }, resource: { id: 'trip-a', type: 'trip', tenantId: 'lms-demo' } })).resolves.toMatchObject({ allowed: false });
    await expect(can({ action: 'trip.operate', principal: { kind: 'human', id: 'driver-b', tenantId: 'lms-demo' }, resource: { id: 'trip-a', type: 'trip', tenantId: 'lms-demo' } })).resolves.toMatchObject({ allowed: false });
    await expect(can({ action: 'fleet.manage', principal: { kind: 'human', id: 'fleet-a', tenantId: 'lms-demo' }, resource: { id: 'vehicle-a', type: 'vehicle', tenantId: 'lms-demo' } })).resolves.toMatchObject({ allowed: true });
    await expect(can({ action: 'ops.manage', principal: { kind: 'human', id: 'ops-a', tenantId: 'lms-demo' }, resource: { id: 'trip-a', type: 'trip', tenantId: 'lms-demo' } })).resolves.toMatchObject({ allowed: true });
  });
  it('rejects invalid workflow transitions', () => {
    expect(transitionLoad('open', 'proposed')).toBe('proposed');
    expect(() => transitionLoad('delivered', 'picked_up')).toThrow('INVALID_LOAD_TRANSITION');
  });
  it('queues, de-duplicates and eventually synchronizes offline POD mutations', () => {
    const queue = new OfflineQueuePort();
    expect(queue.enqueue('pod', 'pod-1')).toBe(true); expect(queue.enqueue('pod', 'pod-1')).toBe(false);
    expect(queue.count()).toBe(1); expect(queue.sync()).toBe(1); expect(queue.sync()).toBe(0); expect(queue.count()).toBe(0);
  });
  it('validates e-way drafts, renders payloads and never returns an official result', () => {
    expect(eWayBillGateway.validateDraft(sampleEWayDraft)).toEqual([]);
    expect(eWayBillGateway.validateDraft({ ...sampleEWayDraft, fromGstin: 'bad', distanceKm: 5000 })).toEqual(expect.arrayContaining(['FROM_GSTIN_INVALID', 'DISTANCE_INVALID']));
    expect(eWayBillGateway.renderOfficialPayload(sampleEWayDraft)).toMatchObject({ vehicleNo: sampleEWayDraft.vehicleNumber });
    expect(() => eWayBillGateway.submit()).toThrow('OFFICIAL_SUBMIT_UNAVAILABLE');
  });
});
