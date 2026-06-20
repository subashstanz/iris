import type { LlmExtraction } from '../llm/schema';
import type { CorrelationCtx } from '../state/correlation-store';

// Intentionally loose type — Slack API accepts any JSON object here.
// Using `unknown[]` avoids a naming conflict with @slack/bolt's own `Block` type.
export type Blk = Record<string, unknown>;

function section(text: string): Blk {
  return { type: 'section', text: { type: 'mrkdwn', text } };
}

function divider(): Blk {
  return { type: 'divider' };
}

function context(text: string): Blk {
  return { type: 'context', elements: [{ type: 'mrkdwn', text }] };
}

export function ackMessage(extraction: LlmExtraction, correlationId: string): Blk[] {
  const entityLabel = `${extraction.entity_type} \`${extraction.entity_id}\``;
  const valueStr =
    extraction.value === null ? '_none_' : `\`${JSON.stringify(extraction.value)}\``;

  return [
    section(
      `⏳ *On it.* Forwarded for processing.\n\n` +
        `*Action:* \`${extraction.action}\`  •  *Entity:* ${entityLabel}\n` +
        `*Field:* \`${extraction.field}\`  •  *Value:* ${valueStr}`
    ),
    context(`_tracking:_ \`${correlationId}\`  •  _I'll update this message when done._`),
  ];
}

export function missingFieldsMessage(
  missing: string[],
  extraction?: { action?: string | null; entity_type?: string | null; entity_id?: string | null; field?: string | null }
): Blk[] {
  const missingSet = new Set(missing);
  const hasNothing = missingSet.has('action') || (missingSet.has('entity_type') && missingSet.has('entity_id') && missingSet.has('field') && missingSet.has('value'));

  if (hasNothing) {
    return [
      section(
        `Hey! I can help you update content, but I need a few details:\n\n` +
          `• *Which entity?* — e.g. TGID 1345, CE 9912, VID 7\n` +
          `• *What field to change?* — e.g. description, title, price\n` +
          `• *What's the new value?*`
      ),
      context(`Try something like: \`@iris update TGID 1345 description = "Eiffel Tower at night"\``),
    ];
  }

  const gotParts: string[] = [];
  if (extraction?.entity_type && extraction?.entity_id) {
    gotParts.push(`${extraction.entity_type} ${extraction.entity_id}`);
  }
  if (extraction?.field) {
    gotParts.push(`field: ${extraction.field}`);
  }

  const gotStr = gotParts.length > 0 ? `I got *${gotParts.join('*, *')}*. ` : '';

  const questions: string[] = [];
  if (missingSet.has('entity_type') || missingSet.has('entity_id')) {
    questions.push('• *Which entity?* — e.g. TGID 1345, CE 9912');
  }
  if (missingSet.has('field')) {
    questions.push('• *What field would you like to change?* — e.g. description, title, price');
  }
  if (missingSet.has('value')) {
    questions.push('• *What should the new value be?*');
  }

  return [
    section(`Almost there! ${gotStr}Just need a bit more:\n\n${questions.join('\n')}`),
    context(`Reply in this thread with the missing info, or try: \`@iris update TGID 1345 description = "Eiffel Tower at night"\``),
  ];
}

export function parseErrorMessage(): Blk[] {
  return [
    section(
      `Hmm, I didn't quite catch that. Could you rephrase your request?\n\n` +
        `I need to know *which entity* to update, *what field* to change, and *what the new value* should be.`
    ),
    context(`For example: \`@iris update TGID 1345 description = "Eiffel Tower at night"\``),
  ];
}

export function successBlock({
  ctx,
  message,
}: {
  ctx: CorrelationCtx;
  message?: string;
}): Blk[] {
  const entityLabel = `${ctx.entity_type} \`${ctx.entity_id}\``;
  return [
    section(`✅ *Done!* ${entityLabel} has been updated.`),
    message ? section(message) : divider(),
    context(
      `_correlation:_ \`${ctx.correlation_id}\`  •  _requested by <@${ctx.user}>_`
    ),
  ];
}

export function failureBlock({
  ctx,
  message,
  details,
}: {
  ctx: CorrelationCtx;
  message?: string;
  details?: Record<string, unknown>;
}): Blk[] {
  const entityLabel = `${ctx.entity_type} \`${ctx.entity_id}\``;
  const detailStr = details ? `\n\`\`\`${JSON.stringify(details, null, 2)}\`\`\`` : '';
  return [
    section(`❌ *Failed* to update ${entityLabel}.`),
    section(`${message ?? 'Downstream returned an error.'}${detailStr}`),
    context(`Re-mention \`@iris\` to retry.  _correlation:_ \`${ctx.correlation_id}\``),
  ];
}

export function permissionDeniedText(): string {
  return '🔒 Sorry, Iris is restricted to the *@content-team* group. Ask the team to add you.';
}
