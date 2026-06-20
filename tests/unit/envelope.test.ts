import { describe, it, expect, vi } from 'vitest';

vi.mock('../../src/config', () => ({
  config: {
    PUBLIC_BASE_URL: 'https://test.ngrok-free.app',
    LOG_LEVEL: 'silent',
  },
}));

import { buildEnvelope } from '../../src/downstream/envelope';

const text = "update TGID 1345 description = 'Eiffel Tower at night'";

const slack = {
  channel: 'C_TEST',
  thread_ts: '1718800000.000100',
  message_ts: '1718800001.000100',
  user: 'U_TEST',
};

describe('buildEnvelope', () => {
  it('produces a Slack event_callback payload with the raw text', () => {
    const env = buildEnvelope(text, slack);

    expect(env.payload.type).toBe('event_callback');
    expect(env.payload.event.type).toBe('app_mention');
    expect(env.payload.event.text).toBe(text);
    expect(env.payload.event.user).toBe('U_TEST');
    expect(env.payload.event.channel).toBe('C_TEST');
    expect(env.payload.event.ts).toBe('1718800001.000100');
    expect(env.payload.event.channel_type).toBe('channel');
  });

  it('generates a correlation_id matching the event_id', () => {
    const env = buildEnvelope(text, slack);
    expect(env.correlation_id).toMatch(/^Ev_[0-9A-Z]{26}$/);
    expect(env.payload.event_id).toBe(env.correlation_id);
  });

  it('generates unique ids on each call', () => {
    const e1 = buildEnvelope(text, slack);
    const e2 = buildEnvelope(text, slack);
    expect(e1.correlation_id).not.toBe(e2.correlation_id);
  });

  it('sets event_time as a recent unix timestamp', () => {
    const env = buildEnvelope(text, slack);
    const now = Math.floor(Date.now() / 1000);
    expect(env.payload.event_time).toBeGreaterThan(now - 5);
    expect(env.payload.event_time).toBeLessThanOrEqual(now + 1);
  });

  it('includes the callback_url pointing to the webhook endpoint', () => {
    const env = buildEnvelope(text, slack);
    expect(env.payload.callback_url).toBe('https://test.ngrok-free.app/webhook/callback');
  });
});
