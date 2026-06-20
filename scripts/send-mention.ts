/**
 * CLI helper: sends a fake Slack app_mention event to Iris locally.
 * Useful for offline testing without Slack/ngrok.
 *
 * Usage:
 *   pnpm tsx scripts/send-mention.ts --user U12345 --channel C67890 --text "update TGID 1345 description = 'Eiffel Tower'"
 */
import crypto from 'crypto';
import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const args = process.argv.slice(2);
function getArg(name: string, fallback?: string): string {
  const idx = args.indexOf(`--${name}`);
  if (idx !== -1 && args[idx + 1]) return args[idx + 1];
  if (fallback !== undefined) return fallback;
  console.error(`Missing --${name}`);
  process.exit(1);
}

const userId = getArg('user', 'U_TEST_USER');
const channel = getArg('channel', 'C_TEST_CHANNEL');
const botId = getArg('bot', 'U_IRIS_BOT');
const text = getArg('text', `update TGID 1345 description = "Eiffel Tower at night"`);
const irisUrl = getArg('url', `http://localhost:${process.env.PORT ?? '8080'}`);
const signingSecret = process.env.SLACK_SIGNING_SECRET ?? '';

if (!signingSecret) {
  console.error('SLACK_SIGNING_SECRET is required in .env');
  process.exit(1);
}

const eventId = `Ev${Date.now()}`;
const ts = String(Math.floor(Date.now() / 1000));
const eventTs = `${ts}.000000`;

const payload = JSON.stringify({
  type: 'event_callback',
  event_id: eventId,
  event_time: parseInt(ts, 10),
  api_app_id: 'A_TEST_APP',
  token: 'fake',
  team_id: 'T_TEST',
  event: {
    type: 'app_mention',
    user: userId,
    text: `<@${botId}> ${text}`,
    ts: eventTs,
    channel,
    event_ts: eventTs,
  },
});

const signingPayload = `v0:${ts}:${payload}`;
const signature =
  'v0=' + crypto.createHmac('sha256', signingSecret).update(signingPayload).digest('hex');

console.log(`[send-mention] Sending app_mention to ${irisUrl}/slack/events`);
console.log(`[send-mention]   user=${userId} channel=${channel}`);
console.log(`[send-mention]   text="${text}"`);

axios
  .post(`${irisUrl}/slack/events`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'X-Slack-Request-Timestamp': ts,
      'X-Slack-Signature': signature,
    },
  })
  .then((r) => console.log(`[send-mention] Response: ${r.status}`, r.data))
  .catch((err) => console.error(`[send-mention] Error:`, err.message));
