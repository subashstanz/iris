import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCreate = vi.hoisted(() => vi.fn());

vi.mock('../../src/llm/openai-client', () => ({
  getOpenAIClient: () => ({
    chat: { completions: { create: mockCreate } },
  }),
}));

vi.mock('../../src/config', () => ({
  config: {
    OPENAI_API_KEY: 'sk-test',
    OPENAI_MODEL: 'gpt-4o',
    LLM_TIMEOUT_MS: 15000,
    LOG_LEVEL: 'silent',
  },
}));

vi.mock('../../src/logger', () => ({
  logger: {
    debug: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    child: vi.fn().mockReturnThis(),
  },
}));

import { parse, LlmParseError } from '../../src/llm/parse';

function makeResponse(data: object) {
  return {
    choices: [{ message: { content: JSON.stringify(data) } }],
    usage: { prompt_tokens: 50, completion_tokens: 30 },
  };
}

beforeEach(() => {
  mockCreate.mockReset();
});

describe('parse — happy paths', () => {
  it('parses a valid update', async () => {
    mockCreate.mockResolvedValue(
      makeResponse({
        action: 'update',
        entity_type: 'TGID',
        entity_id: '1345',
        field: 'description',
        value: 'Eiffel Tower at night',
        confidence: 0.98,
        missing_fields: [],
      })
    );
    const result = await parse('update TGID 1345 description = "Eiffel Tower at night"');
    expect(result.action).toBe('update');
    expect(result.entity_type).toBe('TGID');
    expect(result.entity_id).toBe('1345');
    expect(result.field).toBe('description');
    expect(result.value).toBe('Eiffel Tower at night');
    expect(result.missing_fields).toHaveLength(0);
  });

  it('maps "change" phrasing to update', async () => {
    mockCreate.mockResolvedValue(
      makeResponse({
        action: 'update',
        entity_type: 'CE_ID',
        entity_id: '9912',
        field: 'title',
        value: 'Paris Day Tour',
        confidence: 0.95,
        missing_fields: [],
      })
    );
    const result = await parse("change CE 9912 title to 'Paris Day Tour'");
    expect(result.action).toBe('update');
    expect(result.entity_id).toBe('9912');
  });

  it('maps "remove" phrasing to update with empty value', async () => {
    mockCreate.mockResolvedValue(
      makeResponse({
        action: 'update',
        entity_type: 'TGID',
        entity_id: '1345',
        field: 'description',
        value: '',
        confidence: 0.9,
        missing_fields: [],
      })
    );
    const result = await parse('remove the description from TGID 1345');
    expect(result.action).toBe('update');
    expect(result.value).toBe('');
    expect(result.missing_fields).toHaveLength(0);
  });

  it('accepts numeric values', async () => {
    mockCreate.mockResolvedValue(
      makeResponse({
        action: 'update',
        entity_type: 'TGID',
        entity_id: '1345',
        field: 'price',
        value: 99.99,
        confidence: 0.96,
        missing_fields: [],
      })
    );
    const result = await parse('update TGID 1345 price = 99.99');
    expect(result.value).toBe(99.99);
  });
});

describe('parse — missing fields', () => {
  it('returns missing_fields when action is absent', async () => {
    mockCreate.mockResolvedValue(
      makeResponse({
        action: null,
        entity_type: 'TGID',
        entity_id: '1345',
        field: null,
        value: null,
        confidence: 0.4,
        missing_fields: ['action', 'field'],
      })
    );
    const result = await parse('TGID 1345');
    expect(result.action).toBeNull();
    expect(result.missing_fields).toContain('action');
  });

  it('returns missing entity_id', async () => {
    mockCreate.mockResolvedValue(
      makeResponse({
        action: 'update',
        entity_type: 'TGID',
        entity_id: null,
        field: 'description',
        value: 'test',
        confidence: 0.5,
        missing_fields: ['entity_id'],
      })
    );
    const result = await parse('update TGID description = "test"');
    expect(result.missing_fields).toContain('entity_id');
  });

  it('returns missing value for non-delete', async () => {
    mockCreate.mockResolvedValue(
      makeResponse({
        action: 'update',
        entity_type: 'TGID',
        entity_id: '1345',
        field: 'description',
        value: null,
        confidence: 0.7,
        missing_fields: ['value'],
      })
    );
    const result = await parse('update TGID 1345 description');
    expect(result.missing_fields).toContain('value');
  });

  it('returns all missing for garbage input', async () => {
    mockCreate.mockResolvedValue(
      makeResponse({
        action: null,
        entity_type: null,
        entity_id: null,
        field: null,
        value: null,
        confidence: 0.05,
        missing_fields: ['action', 'entity_type', 'entity_id', 'field'],
      })
    );
    const result = await parse('can you help me?');
    expect(result.missing_fields).toHaveLength(4);
    expect(result.confidence).toBeLessThan(0.2);
  });
});

describe('parse — errors', () => {
  it('throws LlmParseError when OpenAI returns non-JSON (after retry)', async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: 'not valid json' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });

    await expect(parse('update TGID 1345')).rejects.toThrow(LlmParseError);
    // Retry was called: total 2 calls
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it('throws LlmParseError when OpenAI API call fails', async () => {
    mockCreate.mockRejectedValue(new Error('Network error'));
    await expect(parse('update TGID 1345')).rejects.toThrow(LlmParseError);
  });
});
