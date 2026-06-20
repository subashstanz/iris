const TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_SIZE = 2000;

// event_id → timestamp when first seen
const seen = new Map<string, number>();

export function isDuplicate(eventId: string): boolean {
  const now = Date.now();
  const ts = seen.get(eventId);

  if (ts !== undefined) {
    if (now - ts < TTL_MS) return true;
    // TTL expired — treat as new and refresh
    seen.delete(eventId);
  }

  // Prune a random expired entry on write to keep map bounded
  if (seen.size >= MAX_SIZE) {
    for (const [id, t] of seen) {
      if (now - t >= TTL_MS) {
        seen.delete(id);
        break;
      }
    }
    // If no expired entries exist, evict oldest
    if (seen.size >= MAX_SIZE) {
      const firstKey = seen.keys().next().value;
      if (firstKey) seen.delete(firstKey);
    }
  }

  seen.set(eventId, now);
  return false;
}

// Exported for tests only
export function _reset(): void {
  seen.clear();
}
