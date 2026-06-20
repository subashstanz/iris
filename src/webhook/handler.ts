import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { KnownBlock } from '@slack/bolt';
import { logger } from '../logger';
import { verifyWebhookSignature, SignatureError } from './verify';
import { getCorrelation, deleteCorrelation } from '../state/correlation-store';
import { app } from '../slack/app';
import { successBlock, failureBlock } from '../slack/messages';

const CallbackSchema = z.object({
  correlation_id: z.string().min(1),
  status: z.enum(['success', 'failure']),
  message: z.string().optional(),
  details: z.record(z.unknown()).optional(),
});

export const webhookRouter = Router();

webhookRouter.post('/', async (req: Request, res: Response): Promise<void> => {
  const rawBody: Buffer = req.body as Buffer;

  // 1. Verify HMAC signature
  try {
    verifyWebhookSignature(
      rawBody,
      req.headers['x-signature'] as string | undefined,
      req.headers['x-timestamp'] as string | undefined
    );
  } catch (err) {
    const msg = err instanceof SignatureError ? err.message : 'Unknown signature error';
    logger.warn({ err: msg }, 'Webhook signature verification failed');
    res.status(401).json({ error: 'signature_invalid', message: msg });
    return;
  }

  // 2. Parse body
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    res.status(400).json({ error: 'invalid_json' });
    return;
  }

  const parsed = CallbackSchema.safeParse(payload);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_payload', details: parsed.error.flatten() });
    return;
  }

  const { correlation_id, status, message, details } = parsed.data;

  // 3. Look up correlation
  const ctx = getCorrelation(correlation_id);
  if (!ctx) {
    logger.warn({ correlation_id }, 'Webhook arrived for unknown/expired correlation — ignoring');
    res.status(200).json({ ok: true });
    return;
  }

  // 4. Update Slack ack message
  try {
    const blocks =
      status === 'success'
        ? successBlock({ ctx, message })
        : failureBlock({ ctx, message, details });

    await app.client.chat.update({
      channel: ctx.channel,
      ts: ctx.ack_ts,
      text: status === 'success' ? '✅ Done' : '❌ Failed',
      blocks: blocks as unknown as KnownBlock[],
    });

    deleteCorrelation(correlation_id);
    logger.info({ correlation_id, status }, 'Webhook processed, Slack ack updated');
  } catch (err) {
    logger.error({ err, correlation_id }, 'Failed to update Slack ack message');
    // Return non-2xx so downstream retries
    res.status(500).json({ error: 'slack_update_failed' });
    return;
  }

  res.status(200).json({ ok: true });
});
