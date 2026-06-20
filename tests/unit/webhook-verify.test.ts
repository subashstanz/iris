import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

vi.mock('../../src/config', () => ({
  config: {
    DOWNSTREAM_WEBHOOK_SECRET: 'test-secret-32-bytes-minimum-ok!',
    LOG_LEVEL: 'silent',
  },
}));

import { verifyWebhookSignature, SignatureError } from '../../src/webhook/verify';

const SECRET = 'test-secret-32-bytes-minimum-ok!';

function makeSignature(rawBody: string, timestampSeconds?: number): { sig: string; ts: string } {
  const ts = String(timestampSeconds ?? Math.floor(Date.now() / 1000));
  const signingPayload = `v1:${ts}:${rawBody}`;
  const sig = 'v1=' + crypto.createHmac('sha256', SECRET).update(signingPayload).digest('hex');
  return { sig, ts };
}

describe('verifyWebhookSignature', () => {
  beforeEach(() => { vi.useRealTimers(); });

  it('accepts a valid signature', () => {
    const body = Buffer.from('{"test":1}');
    const { sig, ts } = makeSignature(body.toString());
    expect(() => verifyWebhookSignature(body, sig, ts)).not.toThrow();
  });

  it('throws on missing signature header', () => {
    const body = Buffer.from('{"test":1}');
    const { ts } = makeSignature(body.toString());
    expect(() => verifyWebhookSignature(body, undefined, ts)).toThrow(SignatureError);
  });

  it('throws on missing timestamp header', () => {
    const body = Buffer.from('{"test":1}');
    const { sig } = makeSignature(body.toString());
    expect(() => verifyWebhookSignature(body, sig, undefined)).toThrow(SignatureError);
  });

  it('throws when signature does not start with v1=', () => {
    const body = Buffer.from('{"test":1}');
    const { ts } = makeSignature(body.toString());
    expect(() => verifyWebhookSignature(body, 'sha256=bad', ts)).toThrow(SignatureError);
  });

  it('throws on tampered body', () => {
    const originalBody = Buffer.from('{"test":1}');
    const { sig, ts } = makeSignature(originalBody.toString());
    const tamperedBody = Buffer.from('{"test":2}');
    expect(() => verifyWebhookSignature(tamperedBody, sig, ts)).toThrow(SignatureError);
  });

  it('throws when timestamp is more than 5 minutes old', () => {
    const body = Buffer.from('{"test":1}');
    const oldTs = Math.floor(Date.now() / 1000) - 310;
    const { sig, ts } = makeSignature(body.toString(), oldTs);
    expect(() => verifyWebhookSignature(body, sig, ts)).toThrow(SignatureError);
  });

  it('throws on invalid timestamp format', () => {
    const body = Buffer.from('{"test":1}');
    const { sig } = makeSignature(body.toString());
    expect(() => verifyWebhookSignature(body, sig, 'not-a-number')).toThrow(SignatureError);
  });

  it('rejects a wrong secret', () => {
    const body = Buffer.from('{"test":1}');
    const ts = String(Math.floor(Date.now() / 1000));
    const wrongSig = 'v1=' + crypto.createHmac('sha256', 'wrong-secret').update(`v1:${ts}:${body}`).digest('hex');
    expect(() => verifyWebhookSignature(body, wrongSig, ts)).toThrow(SignatureError);
  });
});

describe('verifyWebhookSignature (no secret configured)', () => {
  it('throws when DOWNSTREAM_WEBHOOK_SECRET is unset', async () => {
    vi.doMock('../../src/config', () => ({
      config: { DOWNSTREAM_WEBHOOK_SECRET: undefined, LOG_LEVEL: 'silent' },
    }));
    const { verifyWebhookSignature: verify, SignatureError: SigErr } =
      await import('../../src/webhook/verify');
    const body = Buffer.from('{"test":1}');
    expect(() => verify(body, 'v1=abc', '12345')).toThrow(SigErr);
  });
});
