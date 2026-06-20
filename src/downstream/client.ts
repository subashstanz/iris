import crypto from 'crypto';
import axios from 'axios';
import { config } from '../config';
import { logger } from '../logger';
import type { Envelope } from './envelope';

export class DownstreamError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown
  ) {
    super(message);
    this.name = 'DownstreamError';
  }
}

export async function postEnvelope(envelope: Envelope): Promise<void> {
  if (config.DRY_RUN) {
    logger.info({ payload: envelope.payload, mode: 'DRY_RUN' }, 'DRY_RUN: would POST event');
    return;
  }

  const body = JSON.stringify(envelope.payload);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (config.DOWNSTREAM_SIGNING_SECRET) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signingPayload = `v0:${timestamp}:${body}`;
    const signature =
      'v0=' +
      crypto
        .createHmac('sha256', config.DOWNSTREAM_SIGNING_SECRET)
        .update(signingPayload)
        .digest('hex');
    headers['x-slack-request-timestamp'] = timestamp;
    headers['x-slack-signature'] = signature;
  }

  let response;
  try {
    response = await axios.post(config.DOWNSTREAM_URL, body, {
      headers,
      timeout: config.DOWNSTREAM_TIMEOUT_MS,
      validateStatus: () => true,
    });
  } catch (err) {
    throw new DownstreamError(`Network error: ${(err as Error).message}`, 0, null);
  }

  if (response.status < 200 || response.status >= 300) {
    throw new DownstreamError(
      `Downstream returned ${response.status}`,
      response.status,
      response.data
    );
  }

  logger.info(
    { event_id: envelope.correlation_id, status: response.status },
    'Event accepted by downstream'
  );
}
