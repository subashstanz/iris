import pino from 'pino';
import { config } from './config';

const isDev = process.env.NODE_ENV !== 'production';

export const logger = pino({
  level: config.LOG_LEVEL,
  transport: isDev
    ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:standard' } }
    : undefined,
  redact: {
    paths: [
      '*.authorization',
      '*.Authorization',
      '*.token',
      '*.secret',
      '*.key',
      '*.password',
      'headers.authorization',
    ],
    censor: '[REDACTED]',
  },
});
