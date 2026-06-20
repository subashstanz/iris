import { type App, type KnownBlock } from '@slack/bolt';
import { logger } from '../../logger';
import { isDuplicate } from '../event-dedup';
import { isAllowed } from '../../auth/usergroup';
import { parse, LlmParseError } from '../../llm/parse';
import { buildEnvelope } from '../../downstream/envelope';
import { postEnvelope, DownstreamError } from '../../downstream/client';
import { setCorrelation, deleteCorrelation } from '../../state/correlation-store';
import {
  ackMessage,
  missingFieldsMessage,
  parseErrorMessage,
  permissionDeniedText,
} from '../messages';
import { config } from '../../config';

export function registerAppMentionHandler(appInstance: App): void {
  appInstance.event('app_mention', async ({ event, client, body }) => {
    const userId = event.user;

    // Ignore bot messages to prevent self-loops
    if (!userId) return;
    if ((body as Record<string, unknown>)['bot_id']) return;

    const eventId = (body as Record<string, unknown>)['event_id'] as string | undefined;

    // 1. Dedup
    if (eventId && isDuplicate(eventId)) {
      logger.debug({ event_id: eventId }, 'Duplicate event dropped');
      return;
    }

    const log = logger.child({
      event_id: eventId,
      user_id: userId,
      channel: event.channel,
    });

    // 2. Auth guard
    if (!isAllowed(userId)) {
      log.info({ group: config.ALLOWED_USER_GROUP_ID }, 'Auth denied');
      await client.chat.postEphemeral({
        channel: event.channel,
        user: userId,
        text: permissionDeniedText(),
      });
      return;
    }

    // Strip bot mention tokens (e.g. "<@U12345>") from text
    const text = (event.text ?? '').replace(/<@[A-Z0-9]+>/gi, '').trim();
    const threadTs = event.thread_ts ?? event.ts;

    // 3. LLM parse
    let extraction;
    try {
      extraction = await parse(text);
      log.debug({ extraction }, 'LLM parse result');
    } catch (err) {
      log.warn({ err }, 'LLM parse error');
      if (err instanceof LlmParseError) {
        await client.chat.postMessage({
          channel: event.channel,
          thread_ts: threadTs,
          blocks: parseErrorMessage() as unknown as KnownBlock[],
          text: "Couldn't understand that request.",
        });
      }
      return;
    }

    // 4. Missing fields → helpful follow-up, no downstream call
    if (extraction.missing_fields.length > 0) {
      log.info({ missing: extraction.missing_fields }, 'Missing fields, posting follow-up');
      await client.chat.postMessage({
        channel: event.channel,
        thread_ts: threadTs,
        blocks: missingFieldsMessage(extraction.missing_fields, extraction) as unknown as KnownBlock[],
        text: `I need a bit more info to process your request.`,
      });
      return;
    }

    // 5. Build Slack event payload for downstream + post ack message
    const envelope = buildEnvelope(text, {
      channel: event.channel,
      thread_ts: threadTs,
      message_ts: event.ts,
      user: userId,
    });

    const ackResult = await client.chat.postMessage({
      channel: event.channel,
      thread_ts: threadTs,
      blocks: ackMessage(extraction, envelope.correlation_id) as unknown as KnownBlock[],
      text: `On it — ${extraction.action} ${extraction.entity_type} ${extraction.entity_id}`,
    });

    const ackTs = ackResult.ts as string;

    // 6. Store correlation BEFORE posting to downstream (to handle immediate callbacks)
    setCorrelation(envelope.correlation_id, {
      correlation_id: envelope.correlation_id,
      channel: event.channel,
      thread_ts: threadTs,
      ack_ts: ackTs,
      user: userId,
      extraction,
      entity_type: extraction.entity_type!,
      entity_id: extraction.entity_id!,
    });

    log.info(
      {
        correlation_id: envelope.correlation_id,
        entity_type: extraction.entity_type,
        entity_id: extraction.entity_id,
      },
      'Posting to downstream'
    );

    // 7. POST to downstream — single attempt, fail loud on error
    try {
      await postEnvelope(envelope);
    } catch (err) {
      log.error({ err, correlation_id: envelope.correlation_id }, 'Downstream POST failed');

      const errMsg =
        err instanceof DownstreamError
          ? `Downstream error ${err.status}: ${JSON.stringify(err.body)}`
          : (err as Error).message;

      await client.chat.update({
        channel: event.channel,
        ts: ackTs,
        text: '❌ Failed to send to downstream',
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `❌ *Failed to send to downstream.*\n\`${errMsg}\`\n\nRe-mention \`@iris\` to retry.`,
            },
          },
        ],
      });

      deleteCorrelation(envelope.correlation_id);
    }
  });
}
