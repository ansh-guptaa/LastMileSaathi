import { describe, expect, it } from 'vitest';
import { demoLoads, plannedReturnTruck } from './fixtures';
import { optimizeBackhaulWithGateway, reoptimizeWithGateway, type BundleSelectionGateway } from './optimizer';
import type { Bundle } from './types';

class CapturingGateway implements BundleSelectionGateway {
  candidates: readonly Bundle[] = [];
  async select(candidates: readonly Bundle[]) { this.candidates = candidates; return candidates.at(-1)?.id; }
}

describe('runtime optimizer composition', () => {
  it('uses the gateway returned id as the authoritative selection', async () => {
    const gateway = new CapturingGateway(); const result = await optimizeBackhaulWithGateway(demoLoads, plannedReturnTruck, gateway);
    expect(gateway.candidates.length).toBeGreaterThan(1);
    expect(result.selected?.id).toBe(gateway.candidates.at(-1)?.id);
  });
  it('preserves locked accepted assignments during affected-trip reoptimization', async () => {
    const gateway = new CapturingGateway();
    const initial = await optimizeBackhaulWithGateway(demoLoads, plannedReturnTruck, gateway);
    const locked = initial.selected!.loadIds.filter((id) => id !== 'load-packaging');
    const { result } = await reoptimizeWithGateway(demoLoads, plannedReturnTruck, { kind: 'cancellation', loadId: 'load-packaging' }, gateway, locked);
    expect(locked.every((id) => result.selected?.loadIds.includes(id))).toBe(true);
    expect(result.selected?.loadIds).not.toContain('load-packaging');
  });
});
