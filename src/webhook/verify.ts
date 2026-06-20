import crypto from 'crypto';
import { config } from '../config';

const MAX_AGE_SECONDS = 300; // 5 minutes

export class SignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SignatureError';
  }
}

// Signs: v1:<timestamp>:<rawBody>
// Header format: X-Signature: v1=<hex>
export function verifyWebhookSignature(
  rawBody: Buffer,
  signature: string | undefined,
  timestamp: string | undefined
): void {
  if (!config.DOWNSTREAM_WEBHOOK_SECRET) {
    throw new SignatureError('Webhook verification not configured (DOWNSTREAM_WEBHOOK_SECRET is unset)');
  }

  if (!signature || !timestamp) {
    throw new SignatureError('Missing X-Signature or X-Timestamp header');
  }

  if (!signature.startsWith('v1=')) {
    throw new SignatureError('Signature must start with v1=');
  }

  const ts = parseInt(timestamp, 10);
  if (isNaN(ts)) throw new SignatureError('Invalid X-Timestamp');

  const ageSeconds = Math.abs(Date.now() / 1000 - ts);
  if (ageSeconds > MAX_AGE_SECONDS) {
    throw new SignatureError(`Timestamp too old: ${Math.round(ageSeconds)}s`);
  }

  const signingPayload = `v1:${timestamp}:${rawBody.toString()}`;
  const expected =
    'v1=' +
    crypto
      .createHmac('sha256', config.DOWNSTREAM_WEBHOOK_SECRET)
      .update(signingPayload)
      .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signature, 'utf8');

  if (expectedBuf.length !== actualBuf.length) {
    throw new SignatureError('Signature mismatch');
  }
  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    throw new SignatureError('Signature mismatch');
  }
}
