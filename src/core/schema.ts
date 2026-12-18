import { CLAUSE_CATEGORIES, SEVERITIES } from './types.js';

export const CLAUSE_ITEM_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['category', 'severity', 'quote', 'para_id', 'explanation_tr', 'confidence'],
  properties: {
    category: {
      type: 'string',
      enum: [...CLAUSE_CATEGORIES],
    },
    severity: {
      type: 'string',
      enum: [...SEVERITIES],
    },
    quote: {
      type: 'string',
      pattern: '\\S',
    },
    para_id: {
      type: 'string',
      pattern: '\\S',
    },
    explanation_tr: {
      type: 'string',
      pattern: '\\S',
    },
    confidence: {
      type: 'number',
      minimum: 0,
      maximum: 1,
    },
  },
} as const;

export const LLM_RESPONSE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['clauses', 'uncertainties', 'injection_suspected'],
  properties: {
    clauses: {
      type: 'array',
      items: CLAUSE_ITEM_JSON_SCHEMA,
    },
    uncertainties: {
      type: 'array',
      items: { type: 'string' },
    },
    injection_suspected: {
      type: 'boolean',
    },
  },
} as const;

/**
 * Gemini API `responseSchema` format (UPPERCASE OpenAPI types required by v1beta generateContent).
 */
export const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    clauses: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          category: { type: 'STRING', enum: [...CLAUSE_CATEGORIES] },
          severity: { type: 'STRING', enum: [...SEVERITIES] },
          quote: { type: 'STRING' },
          para_id: { type: 'STRING' },
          explanation_tr: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
        },
        required: ['category', 'severity', 'quote', 'para_id', 'explanation_tr', 'confidence'],
      },
    },
    uncertainties: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    injection_suspected: { type: 'BOOLEAN' },
  },
  required: ['clauses', 'uncertainties', 'injection_suspected'],
} as const;
