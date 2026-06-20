import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { isDuplicate, _reset } from '../../src/slack/event-dedup';

beforeEach(() => { _reset(); });
afterEach(() => { vi.useRealTimers(); });

describe('isDuplicate', () => {
  it('returns false for a new event', () => {
    expect(isDuplicate('ev1')).toBe(false);
  });

  it('returns true for the same event seen again within TTL', () => {
    isDuplicate('ev1');
    expect(isDuplicate('ev1')).toBe(true);
  });

  it('returns false for the same event seen after TTL expires', () => {
    vi.useFakeTimers();
    isDuplicate('ev1');
    vi.advanceTimersByTime(5 * 60 * 1000 + 1); // 5 min + 1ms
    expect(isDuplicate('ev1')).toBe(false);
  });

  it('returns false for different event IDs', () => {
    isDuplicate('ev1');
    expect(isDuplicate('ev2')).toBe(false);
  });

  it('handles many events without errors (size cap)', () => {
    for (let i = 0; i < 2100; i++) {
      isDuplicate(`ev-${i}`);
    }
    // Should not throw and should still track recently seen
    isDuplicate('ev-new');
    expect(isDuplicate('ev-new')).toBe(true);
  });
});
