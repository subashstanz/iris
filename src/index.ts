import express from 'express';
import { config } from './config';
import { logger } from './logger';
import { app, receiver } from './slack/app';
import { loadAllowedUsers, getAllowedUsersCount } from './auth/usergroup';
import { registerAppMentionHandler } from './slack/handlers/app-mention';
import { webhookRouter } from './webhook/handler';

// Register Slack event handlers
registerAppMentionHandler(app);

// Mount webhook endpoint with raw body parser (must come before any json parser)
receiver.router.use('/webhook/callback', express.raw({ type: 'application/json' }), webhookRouter);

// Health check
receiver.router.get('/health', (_req, res) => {
  res.json({
    ok: true,
    name: 'iris',
    version: '1',
    uptime_s: Math.floor(process.uptime()),
    allowed_users_count: getAllowedUsersCount(),
    dry_run: config.DRY_RUN,
  });
});

async function main(): Promise<void> {
  if (config.DRY_RUN) {
    logger.warn('Running in DRY_RUN mode — envelopes will be logged but not sent to downstream');
  }

  // Load allowed users BEFORE starting the server (fail-closed)
  await loadAllowedUsers();

  await app.start(config.PORT);

  logger.info(
    { port: config.PORT, public_url: config.PUBLIC_BASE_URL, dry_run: config.DRY_RUN },
    'Iris is running'
  );
  logger.info(`👉  Set Slack Event Subscriptions URL to: ${config.PUBLIC_BASE_URL}/slack/events`);
  logger.info(`👉  Health check: ${config.PUBLIC_BASE_URL}/health`);
}

main().catch((err) => {
  logger.fatal({ err }, 'Boot failed');
  process.exit(1);
});
