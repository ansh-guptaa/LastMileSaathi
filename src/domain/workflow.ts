import type { LoadStatus } from './types';

const allowed: Readonly<Record<LoadStatus, readonly LoadStatus[]>> = {
  open: ['quoted', 'proposed', 'cancelled'],
  quoted: ['accepted', 'released', 'cancelled'],
  proposed: ['accepted', 'released', 'cancelled'],
  accepted: ['planned', 'picked_up', 'cancelled'],
  planned: ['picked_up', 'cancelled'],
  picked_up: ['delivered'],
  delivered: [],
  released: ['quoted', 'proposed', 'cancelled'],
  cancelled: [],
};

/** Local state-machine facade; future durable composition maps this contract to workflow-engine. */
export function transitionLoad(from: LoadStatus, to: LoadStatus): LoadStatus {
  if (!allowed[from].includes(to)) throw new Error(`INVALID_LOAD_TRANSITION:${from}->${to}`);
  return to;
}
