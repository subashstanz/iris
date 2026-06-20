import type { LlmExtraction } from '../llm/schema';

export interface CorrelationCtx {
  correlation_id: string;
  channel: string;
  thread_ts: string;
  ack_ts: string;
  user: string;
  extraction: LlmExtraction;
  entity_type: string;
  entity_id: string;
}

const MAX = 10_000;
const TTL_MS = 24 * 60 * 60 * 1000;

interface Entry {
  ctx: CorrelationCtx;
  expiresAt: number;
}

const store = new Map<string, Entry>();

export function setCorrelation(id: string, ctx: CorrelationCtx): void {
  if (store.size >= MAX) {
    const firstKey = store.keys().next().value;
    if (firstKey) store.delete(firstKey);
  }
  store.set(id, { ctx, expiresAt: Date.now() + TTL_MS });
}

export function getCorrelation(id: string): CorrelationCtx | undefined {
  const entry = store.get(id);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    store.delete(id);
    return undefined;
  }
  return entry.ctx;
}

export function deleteCorrelation(id: string): void {
  store.delete(id);
}

export function correlationStoreSize(): number {
  return store.size;
}

export function _resetStore(): void {
  store.clear();
}
