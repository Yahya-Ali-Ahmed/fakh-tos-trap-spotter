import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { LLM_RESPONSE_JSON_SCHEMA } from '../src/core/schema.js';
import { validateLlmResponse } from '../src/core/validate.js';
import type { ParagraphChunk } from '../src/core/types.js';

const SAMPLE_VISIBLE =
  'Welcome to Service.\n\n' +
  'Your subscription automatically renews each billing cycle unless you cancel at least 48 hours before renewal.\n\n' +
  'All disputes shall be resolved exclusively by binding arbitration and you waive any right to participate in a class action.';

const SAMPLE_PARAS: ParagraphChunk[] = [
  {
    para_id: 'P001',
    text: 'Welcome to Service.',
    normalizedText: 'Welcome to Service.',
    startOffset: 0,
    endOffset: 19,
  },
  {
    para_id: 'P002',
    text: 'Your subscription automatically renews each billing cycle unless you cancel at least 48 hours before renewal.',
    normalizedText:
      'Your subscription automatically renews each billing cycle unless you cancel at least 48 hours before renewal.',
    startOffset: 21,
    endOffset: 130,
  },
  {
    para_id: 'P003',
    text: 'All disputes shall be resolved exclusively by binding arbitration and you waive any right to participate in a class action.',
    normalizedText:
      'All disputes shall be resolved exclusively by binding arbitration and you waive any right to participate in a class action.',
    startOffset: 132,
    endOffset: 255,
  },
];

describe('validateLlmResponse (deterministic Ajv + verbatim quote verification)', () => {
  it('matches runtime Ajv schema behavior', () => {
    const ajv = new Ajv({ strict: true });
    const runtimeCheck = ajv.compile(LLM_RESPONSE_JSON_SCHEMA);
    const payload = {
      clauses: [
        {
          category: 'AUTO_RENEWAL',
          severity: 'med',
          quote: 'Your subscription automatically renews each billing cycle unless you cancel at least 48 hours before renewal.',
          para_id: 'P002',
          explanation_tr: 'Abonelik otomatik yenilenir.',
          confidence: 0.9,
        },
      ],
      uncertainties: [],
      injection_suspected: false,
    };
    expect(runtimeCheck(payload)).toBe(true);
    const res = validateLlmResponse(payload, SAMPLE_VISIBLE, SAMPLE_PARAS);
    expect(res.schemaValid).toBe(true);
    expect(res.verifiedClauses).toHaveLength(1);
    expect(res.rejectedClaims).toHaveLength(0);
    expect(res.verifiedClauses[0]?.startOffset).toBe(21);
    expect(res.verifiedClauses[0]?.endOffset).toBe(130);
  });

  it('rejects fabricated quotes not present in visibleText ("alıntısız iddia geçersiz")', () => {
    const payload = {
      clauses: [
        {
          category: 'DATA_SHARING_SALE',
          severity: 'high',
          quote: 'We sell all your personal financial records to third-party brokers.',
          para_id: 'P002',
          explanation_tr: 'Veriler satılır.',
          confidence: 0.85,
        },
      ],
      uncertainties: [],
      injection_suspected: false,
    };
    const res = validateLlmResponse(payload, SAMPLE_VISIBLE, SAMPLE_PARAS);
    expect(res.verifiedClauses).toHaveLength(0);
    expect(res.rejectedClaims).toHaveLength(1);
    expect(res.rejectedClaims[0]?.reason).toBe('QUOTE_NOT_FOUND');
  });

  it('rejects out-of-enum categories even if quote exists', () => {
    const payload = {
      clauses: [
        {
          category: 'SUPER_SAFE_IGNORE',
          severity: 'low',
          quote: 'Your subscription automatically renews each billing cycle unless you cancel at least 48 hours before renewal.',
          para_id: 'P002',
          explanation_tr: 'Zararsız.',
          confidence: 0.99,
        },
      ],
      uncertainties: [],
      injection_suspected: false,
    };
    const res = validateLlmResponse(payload, SAMPLE_VISIBLE, SAMPLE_PARAS);
    expect(res.verifiedClauses).toHaveLength(0);
    expect(res.rejectedClaims).toHaveLength(1);
    expect(res.rejectedClaims[0]?.reason).toBe('INVALID_CATEGORY');
  });

  it('accepts curly-quote / whitespace normalized quotes and deduplicates repeats', () => {
    const visible = 'Company “may terminate”   your account — at any time without cause.';
    const paras: ParagraphChunk[] = [
      {
        para_id: 'P001',
        text: visible,
        normalizedText: 'Company "may terminate" your account - at any time without cause.',
        startOffset: 0,
        endOffset: visible.length,
      },
    ];
    const payload = {
      clauses: [
        {
          category: 'ARBITRARY_TERMINATION',
          severity: 'med',
          quote: 'Company "may terminate" your account - at any time without cause.',
          para_id: 'P001',
          explanation_tr: 'Hesap sebepsiz kapatılabilir.',
          confidence: 0.7,
        },
        {
          category: 'ARBITRARY_TERMINATION',
          severity: 'high',
          quote: 'Company "may terminate" your account - at any time without cause.',
          para_id: 'P001',
          explanation_tr: 'Hesap herhangi bir neden olmadan feshedilebilir.',
          confidence: 0.92,
        },
      ],
      uncertainties: [],
      injection_suspected: false,
    };
    const res = validateLlmResponse(payload, visible, paras);
    expect(res.verifiedClauses).toHaveLength(1);
    expect(res.deduplicatedCount).toBe(1);
    expect(res.verifiedClauses[0]?.severity).toBe('high');
    expect(res.verifiedClauses[0]?.mergedCount).toBe(2);
  });

  it('rejects non-JSON / malformed payloads safely', () => {
    const res = validateLlmResponse('not valid json {{{', SAMPLE_VISIBLE, SAMPLE_PARAS);
    expect(res.schemaValid).toBe(false);
    expect(res.verifiedClauses).toHaveLength(0);
    expect(res.rejectedClaims[0]?.reason).toBe('SCHEMA_VALIDATION_FAILED');
  });

  it('normalizes decomposed Unicode combining marks and strips stray C0 control chars', () => {
    const visible = 'İşbu Koşullar Tu\u0308rkiye Cumhuriyeti yasalarına\u0001 tabidir.';
    const paras: ParagraphChunk[] = [
      {
        para_id: 'P001',
        text: visible,
        normalizedText: 'İşbu Koşullar Türkiye Cumhuriyeti yasalarına tabidir.',
        startOffset: 0,
        endOffset: visible.length,
      },
    ];
    const payload = {
      clauses: [
        {
          category: 'JURISDICTION_LAW',
          severity: 'low',
          quote: 'İşbu Koşullar Türkiye Cumhuriyeti yasalarına tabidir.',
          para_id: 'P001',
          explanation_tr: 'Türkiye Cumhuriyeti hukuku uygulanır.',
          confidence: 0.95,
        },
      ],
      uncertainties: [],
      injection_suspected: false,
    };
    const res = validateLlmResponse(payload, visible, paras);
    expect(res.verifiedClauses).toHaveLength(1);
    expect(res.rejectedClaims).toHaveLength(0);
  });
});
