/**
 * Mock Glassboard service for local development and demo.
 * Accepts POST /api/slack/events (Slack event_callback format), returns 200 { ok: true },
 * then fires a signed callback to callback_url after a short delay.
 */
import express from 'express';
import crypto from 'crypto';
import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const PORT = parseInt(process.env.MOCK_DOWNSTREAM_PORT ?? '8081', 10);
const SIGNING_SECRET = process.env.DOWNSTREAM_SIGNING_SECRET ?? '';
const WEBHOOK_SECRET = process.env.DOWNSTREAM_WEBHOOK_SECRET ?? '';
const CALLBACK_DELAY_MS = parseInt(process.env.MOCK_CALLBACK_DELAY_MS ?? '3000', 10);

function verifySlackSignature(body: string, timestamp: string | undefined, signature: string | undefined): boolean {
  if (!SIGNING_SECRET) return true;
  if (!timestamp || !signature) return false;
  const signingPayload = `v0:${timestamp}:${body}`;
  const expected =
    'v0=' + crypto.createHmac('sha256', SIGNING_SECRET).update(signingPayload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

function signCallback(rawBody: string): { signature: string; timestamp: string } {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signingPayload = `v1:${timestamp}:${rawBody}`;
  const signature =
    'v1=' + crypto.createHmac('sha256', WEBHOOK_SECRET).update(signingPayload).digest('hex');
  return { signature, timestamp };
}

const mockApp = express();
mockApp.use(express.text({ type: 'application/json' }));

mockApp.post('/api/slack/events', (req, res) => {
  const rawBody = req.body as string;

  if (SIGNING_SECRET) {
    const ts = req.headers['x-slack-request-timestamp'] as string | undefined;
    const sig = req.headers['x-slack-signature'] as string | undefined;
    if (!verifySlackSignature(rawBody, ts, sig)) {
      console.error('[mock-downstream] Signature verification failed');
      res.status(401).json({ error: 'signature_invalid' });
      return;
    }
  }

  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    res.status(400).json({ error: 'invalid_json' });
    return;
  }

  const { event_id, callback_url, event: slackEvent } = parsed;
  console.log(`[mock-downstream] Received event: "${slackEvent?.text}"`);
  console.log(`[mock-downstream]   event_id=${event_id}`);
  console.log(`[mock-downstream]   channel=${slackEvent?.channel}  user=${slackEvent?.user}`);
  console.log(`[mock-downstream]   callback_url=${callback_url ?? '(none)'}`);

  res.status(200).json({ ok: true });

  if (callback_url && WEBHOOK_SECRET) {
    setTimeout(async () => {
      const payload = JSON.stringify({
        correlation_id: event_id,
        status: 'success',
        message: `Processed: "${slackEvent?.text}"`,
      });

      const { signature, timestamp } = signCallback(payload);

      try {
        await axios.post(callback_url, payload, {
          headers: {
            'Content-Type': 'application/json',
            'X-Signature': signature,
            'X-Timestamp': timestamp,
          },
        });
        console.log(`[mock-downstream] Callback sent for ${event_id}`);
      } catch (err) {
        console.error(`[mock-downstream] Callback failed:`, (err as Error).message);
      }
    }, CALLBACK_DELAY_MS);
  } else if (!callback_url) {
    console.log(`[mock-downstream] No callback_url — skipping callback`);
  } else {
    console.log(`[mock-downstream] No DOWNSTREAM_WEBHOOK_SECRET — skipping callback signing`);
  }
});

mockApp.get('/health', (_req, res) => {
  res.json({ ok: true, name: 'mock-downstream' });
});

mockApp.listen(PORT, () => {
  console.log(`[mock-downstream] Listening on port ${PORT}`);
  console.log(`[mock-downstream] Endpoint: POST http://localhost:${PORT}/api/slack/events`);
  console.log(`[mock-downstream] Callback delay: ${CALLBACK_DELAY_MS}ms`);
  if (WEBHOOK_SECRET) {
    console.log(`[mock-downstream] Callback signing: enabled`);
  } else {
    console.log(`[mock-downstream] Callback signing: disabled (no DOWNSTREAM_WEBHOOK_SECRET)`);
  }
});
