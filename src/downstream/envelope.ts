import { ulid } from 'ulid';
import { config } from '../config';

export interface SlackEventPayload {
  type: 'event_callback';
  event_id: string;
  event_time: number;
  callback_url: string;
  event: {
    type: 'app_mention';
    user: string;
    text: string;
    ts: string;
    channel: string;
    channel_type: string;
    event_ts: string;
  };
}

export interface Envelope {
  correlation_id: string;
  payload: SlackEventPayload;
}

export interface SlackSource {
  channel: string;
  thread_ts: string;
  message_ts: string;
  user: string;
}

export function buildEnvelope(text: string, slack: SlackSource): Envelope {
  const eventId = `Ev_${ulid()}`;
  return {
    correlation_id: eventId,
    payload: {
      type: 'event_callback',
      event_id: eventId,
      event_time: Math.floor(Date.now() / 1000),
      callback_url: `${config.PUBLIC_BASE_URL}/webhook/callback`,
      event: {
        type: 'app_mention',
        user: slack.user,
        text,
        ts: slack.message_ts,
        channel: slack.channel,
        channel_type: 'channel',
        event_ts: slack.message_ts,
      },
    },
  };
}
