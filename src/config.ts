import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const schema = z.object({
  SLACK_BOT_TOKEN: z.string().min(1, 'SLACK_BOT_TOKEN is required'),
  SLACK_SIGNING_SECRET: z.string().min(1, 'SLACK_SIGNING_SECRET is required'),
  OPENAI_API_KEY: z.string().min(1, 'OPENAI_API_KEY is required'),
  OPENAI_MODEL: z.string().default('gpt-4o'),
  DOWNSTREAM_URL: z.string().url().default('http://localhost:8081/api/slack/events'),
  DOWNSTREAM_SIGNING_SECRET: z.string().optional(),
  DOWNSTREAM_WEBHOOK_SECRET: z.string().optional(),
  ALLOWED_USER_GROUP_ID: z.string().default(''),
  DEV_ALLOWED_USER_IDS: z.string().optional(),
  DRY_RUN: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  PORT: z.string().default('8080').transform(Number),
  PUBLIC_BASE_URL: z.string().url('PUBLIC_BASE_URL must be a valid URL'),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
    .default('info'),
  LLM_TIMEOUT_MS: z.string().default('15000').transform(Number),
  DOWNSTREAM_TIMEOUT_MS: z.string().default('10000').transform(Number),
});

const result = schema.safeParse(process.env);

if (!result.success) {
  console.error('\n[iris] ❌ Invalid environment variables:');
  const errors = result.error.flatten().fieldErrors;
  for (const [field, msgs] of Object.entries(errors)) {
    console.error(`  ${field}: ${msgs?.join(', ')}`);
  }
  console.error('\nCopy .env.example to .env and fill in the required values.\n');
  process.exit(1);
}

export const config = result.data;
export type Config = typeof config;
