/**
 * Project-owned seams around verified Hackathon OS public capabilities.
 * The browser demo keeps deterministic in-memory implementations; replacing
 * these ports with server adapters does not alter product-domain contracts.
 */
import type { TelemetryPoint } from '../domain/types';

export interface TelemetryPort { publish(point: TelemetryPoint): void; history(): readonly TelemetryPoint[]; }
export class DeterministicTelemetryPort implements TelemetryPort {
  private readonly points: TelemetryPoint[] = [];
  publish(point: TelemetryPoint) { this.points.push(point); }
  history() { return this.points; }
}

export interface OfflineMutation { readonly id: string; readonly kind: 'pickup' | 'delivery' | 'pod'; readonly createdAt: number; readonly idempotencyKey: string; }
export class OfflineQueuePort {
  private readonly queued: OfflineMutation[];
  private readonly acknowledged = new Set<string>();
  constructor(initial: readonly OfflineMutation[] = []) { this.queued = [...initial]; }
  enqueue(kind: OfflineMutation['kind'], idempotencyKey = `${kind}-${this.queued.length + 1}`, createdAt = Date.now()) { if (this.acknowledged.has(idempotencyKey) || this.queued.some((item) => item.idempotencyKey === idempotencyKey)) return false; this.queued.push({ id: `${kind}-${this.queued.length + 1}`, kind, createdAt, idempotencyKey }); return true; }
  syncPending() { const pending = this.queued.filter((item) => !this.acknowledged.has(item.idempotencyKey)); pending.forEach((item) => this.acknowledged.add(item.idempotencyKey)); this.queued.splice(0, this.queued.length); return pending; }
  sync() { return this.syncPending().length; }
  snapshot() { return this.queued.map((item) => ({ ...item })); }
  clear() { this.queued.splice(0, this.queued.length); this.acknowledged.clear(); }
  count() { return this.queued.length; }
}

export interface AuditPort { record(action: string, target: string): void; list(): readonly string[]; }
export class DemoAuditPort implements AuditPort {
  private readonly records: string[] = [];
  record(action: string, target: string) { this.records.unshift(`${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${action} · ${target}`); }
  list() { return this.records; }
}
