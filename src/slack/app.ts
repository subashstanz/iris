import { App, ExpressReceiver } from '@slack/bolt';
import { config } from '../config';

export const receiver = new ExpressReceiver({
  signingSecret: config.SLACK_SIGNING_SECRET,
  // processBeforeResponse=true: handlers must complete before Bolt sends 200.
  // We keep it false (default) so Bolt acks the Events API immediately
  // and handlers run async. This prevents Slack 3s timeout on long LLM calls.
  processBeforeResponse: false,
});

export const app = new App({
  token: config.SLACK_BOT_TOKEN,
  receiver,
});
