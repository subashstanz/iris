import { config } from '../config';
import { logger } from '../logger';
import { getOpenAIClient } from './openai-client';
import { LlmResponseSchema, OPENAI_JSON_SCHEMA, type LlmExtraction } from './schema';
import { SYSTEM_PROMPT } from './prompt';

export class LlmParseError extends Error {
  constructor(
    message: string,
    public readonly raw?: string
  ) {
    super(message);
    this.name = 'LlmParseError';
  }
}

async function callOpenAI(userText: string, temperature: number): Promise<string> {
  const client = getOpenAIClient();
  const response = await client.chat.completions.create(
    {
      model: config.OPENAI_MODEL,
      temperature,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userText },
      ],
      response_format: {
        type: 'json_schema',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        json_schema: OPENAI_JSON_SCHEMA as any,
      },
    },
    { timeout: config.LLM_TIMEOUT_MS }
  );

  const usage = response.usage;
  logger.debug(
    { prompt_tokens: usage?.prompt_tokens, completion_tokens: usage?.completion_tokens },
    'OpenAI token usage'
  );

  const content = response.choices[0]?.message?.content;
  if (!content) throw new LlmParseError('OpenAI returned empty content');
  return content;
}

export async function parse(userText: string): Promise<LlmExtraction> {
  let raw: string;

  try {
    raw = await callOpenAI(userText, 0);
  } catch (err) {
    throw new LlmParseError(`OpenAI call failed: ${(err as Error).message}`);
  }

  const parsed = (() => {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  })();

  if (!parsed) {
    // Retry once with slight temperature
    logger.warn({ raw }, 'LLM returned non-JSON, retrying');
    try {
      const raw2 = await callOpenAI(userText, 0.1);
      const parsed2 = JSON.parse(raw2);
      const result = LlmResponseSchema.safeParse(parsed2);
      if (!result.success) throw new LlmParseError('Schema validation failed after retry', raw2);
      return result.data;
    } catch (err) {
      if (err instanceof LlmParseError) throw err;
      throw new LlmParseError('Retry also failed', raw);
    }
  }

  const result = LlmResponseSchema.safeParse(parsed);
  if (!result.success) {
    logger.warn({ errors: result.error.flatten(), raw }, 'LLM response failed schema validation');
    throw new LlmParseError('Schema validation failed', raw);
  }

  return result.data;
}
