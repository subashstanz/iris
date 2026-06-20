import { z } from 'zod';

export const LlmResponseSchema = z.object({
  // Nullable so the LLM can emit null when a field is genuinely missing.
  // Validated post-parse for action-specific rules (e.g. value optional for delete).
  action: z.enum(['update']).nullable(),
  entity_type: z.string().nullable(),
  entity_id: z.string().nullable(),
  field: z.string().nullable(),
  value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  confidence: z.number().min(0).max(1),
  missing_fields: z.array(z.string()),
});

export type LlmExtraction = z.infer<typeof LlmResponseSchema>;

// Raw JSON Schema object sent to OpenAI structured outputs.
// Uses anyOf for nullable fields (strict:true requires this form).
export const OPENAI_JSON_SCHEMA = {
  name: 'content_extraction',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      action: {
        anyOf: [{ type: 'string', enum: ['update'] }, { type: 'null' }],
        description: 'Always "update". All content operations are updates. null only if the message is completely unrelated.',
      },
      entity_type: {
        anyOf: [{ type: 'string' }, { type: 'null' }],
        description: 'Entity type, e.g. TGID, CE_ID, VID. null if not found.',
      },
      entity_id: {
        anyOf: [{ type: 'string' }, { type: 'null' }],
        description: 'The entity identifier. null if not found.',
      },
      field: {
        anyOf: [{ type: 'string' }, { type: 'null' }],
        description: 'The field/attribute to act on. null if not found.',
      },
      value: {
        anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }],
        description: 'The new value. null for delete actions or if not provided.',
      },
      confidence: {
        type: 'number',
        description: 'Extraction confidence 0-1.',
      },
      missing_fields: {
        type: 'array',
        items: { type: 'string' },
        description: 'Names of fields that could not be extracted.',
      },
    },
    required: ['action', 'entity_type', 'entity_id', 'field', 'value', 'confidence', 'missing_fields'],
    additionalProperties: false,
  },
} as const;
