import validateClauseSchema from './compiledClauseValidator.js';
import validateFullSchema from './compiledValidator.js';
import { normalizeText, normalizeWithOffsetMap } from './normalize.js';
import {
  CLAUSE_CATEGORIES,
  SEVERITIES,
  type ClauseCategory,
  type ParagraphChunk,
  type RawLlmClause,
  type RejectedClaim,
  type Severity,
  type ValidationResult,
  type VerifiedClause,
} from './types.js';

const CATEGORY_SET = new Set<string>(CLAUSE_CATEGORIES);
const SEVERITY_SET = new Set<string>(SEVERITIES);
const MIN_QUOTE_NON_WS_CHARS = 10;

const SEVERITY_RANK: Record<Severity, number> = {
  low: 1,
  med: 2,
  high: 3,
};

function findQuoteOffsets(
  quoteNorm: string,
  visibleNorm: string,
  indexMap: number[],
  visibleText: string,
  preferredPara: ParagraphChunk | undefined,
): { startOffset: number; endOffset: number; paraId: string } | null {
  if (!quoteNorm || !visibleNorm) return null;

  let matchIndex = -1;

  if (preferredPara) {
    const paraNorm = normalizeWithOffsetMap(preferredPara.text);
    const localIdx = paraNorm.normalized.indexOf(quoteNorm);
    if (localIdx !== -1) {
      const localStart = paraNorm.indexMap[localIdx] ?? 0;
      const localEndIdx = paraNorm.indexMap[localIdx + quoteNorm.length - 1] ?? localStart;
      const absStart = preferredPara.startOffset + localStart;
      const absEnd = Math.min(visibleText.length, preferredPara.startOffset + localEndIdx + 1);
      return {
        startOffset: absStart,
        endOffset: absEnd,
        paraId: preferredPara.para_id,
      };
    }
  }

  matchIndex = visibleNorm.indexOf(quoteNorm);
  if (matchIndex === -1) return null;

  const startOffset = indexMap[matchIndex] ?? 0;
  const lastCharIndex = indexMap[matchIndex + quoteNorm.length - 1] ?? startOffset;
  const endOffset = Math.min(visibleText.length, lastCharIndex + 1);

  return {
    startOffset,
    endOffset,
    paraId: '',
  };
}

function resolveParaId(
  startOffset: number,
  paragraphs: ParagraphChunk[],
  fallbackParaId: string,
): string {
  for (const p of paragraphs) {
    if (startOffset >= p.startOffset && startOffset <= p.endOffset) {
      return p.para_id;
    }
  }
  return fallbackParaId || (paragraphs[0]?.para_id ?? 'P001');
}

function rangesOverlapSignificantly(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  const overlap = Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
  const minLen = Math.min(aEnd - aStart, bEnd - bStart);
  if (minLen <= 0) return false;
  return overlap / minLen >= 0.85;
}

/**
 * Deterministically validates LLM JSON output using the MV3-safe Ajv standalone schema
 * and enforces verbatim substring quote grounding against the visible document text.
 */
export function validateLlmResponse(
  rawInput: unknown,
  visibleText: string,
  paragraphs: ParagraphChunk[],
): ValidationResult {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        schemaValid: false,
        schemaErrors: ['Invalid JSON payload'],
        verifiedClauses: [],
        rejectedClaims: [
          {
            rawQuote: '',
            rawCategory: '',
            rawParaId: '',
            reason: 'SCHEMA_VALIDATION_FAILED',
            detail: 'Response could not be parsed as JSON.',
          },
        ],
        deduplicatedCount: 0,
        totalAttempted: 1,
      };
    }
  }

  const fullOk = validateFullSchema(parsed);
  const schemaErrors = (validateFullSchema.errors ?? []).map(
    (e) => `${e.instancePath || '/'} ${e.message ?? 'schema error'}`,
  );

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray((parsed as { clauses?: unknown }).clauses)
  ) {
    return {
      schemaValid: false,
      schemaErrors: schemaErrors.length ? schemaErrors : ['Root payload must contain clauses array'],
      verifiedClauses: [],
      rejectedClaims: [
        {
          rawQuote: '',
          rawCategory: '',
          rawParaId: '',
          reason: 'SCHEMA_VALIDATION_FAILED',
          detail: schemaErrors.join('; ') || 'Malformed root response object',
        },
      ],
      deduplicatedCount: 0,
      totalAttempted: 1,
    };
  }

  const rawClauses = (parsed as { clauses: unknown[] }).clauses;
  const paraMap = new Map(paragraphs.map((p) => [p.para_id, p]));
  const visibleMap = normalizeWithOffsetMap(visibleText);

  const verifiedClauses: VerifiedClause[] = [];
  const rejectedClaims: RejectedClaim[] = [];
  let deduplicatedCount = 0;

  for (const item of rawClauses) {
    if (!item || typeof item !== 'object') {
      rejectedClaims.push({
        rawQuote: '',
        rawCategory: '',
        rawParaId: '',
        reason: 'SCHEMA_VALIDATION_FAILED',
        detail: 'Clause item is not an object.',
      });
      continue;
    }

    const candidate = item as Partial<RawLlmClause>;
    const rawQuote = typeof candidate.quote === 'string' ? candidate.quote : '';
    const rawCategory = typeof candidate.category === 'string' ? candidate.category : '';
    const rawParaId = typeof candidate.para_id === 'string' ? candidate.para_id : '';
    const rawSeverity = typeof candidate.severity === 'string' ? candidate.severity : '';

    if (!CATEGORY_SET.has(rawCategory)) {
      rejectedClaims.push({
        rawQuote,
        rawCategory,
        rawParaId,
        reason: 'INVALID_CATEGORY',
        detail: `Category "${rawCategory}" is outside the allowed 10-category enum.`,
      });
      continue;
    }

    if (!SEVERITY_SET.has(rawSeverity)) {
      rejectedClaims.push({
        rawQuote,
        rawCategory,
        rawParaId,
        reason: 'INVALID_SEVERITY',
        detail: `Severity "${rawSeverity}" is invalid.`,
      });
      continue;
    }

    if (!validateClauseSchema(item)) {
      const msg = (validateClauseSchema.errors ?? [])
        .map((e) => `${e.instancePath} ${e.message}`)
        .join('; ');
      rejectedClaims.push({
        rawQuote,
        rawCategory,
        rawParaId,
        reason:
          typeof candidate.confidence !== 'number' ||
          candidate.confidence < 0 ||
          candidate.confidence > 1
            ? 'INVALID_CONFIDENCE'
            : 'SCHEMA_VALIDATION_FAILED',
        detail: msg || 'Clause failed Ajv schema validation.',
      });
      continue;
    }

    const quoteNorm = normalizeText(rawQuote);
    const nonWsLen = quoteNorm.replace(/\s+/g, '').length;
    if (nonWsLen < MIN_QUOTE_NON_WS_CHARS) {
      rejectedClaims.push({
        rawQuote,
        rawCategory,
        rawParaId,
        reason: 'QUOTE_TOO_SHORT',
        detail: `Quote too short (${nonWsLen} non-whitespace chars; minimum ${MIN_QUOTE_NON_WS_CHARS}).`,
      });
      continue;
    }

    const match = findQuoteOffsets(
      quoteNorm,
      visibleMap.normalized,
      visibleMap.indexMap,
      visibleText,
      paraMap.get(rawParaId),
    );

    if (!match) {
      rejectedClaims.push({
        rawQuote,
        rawCategory,
        rawParaId,
        reason: 'QUOTE_NOT_FOUND',
        detail: 'Alıntı görünür sayfa metninde birebir bulunamadı (alıntısız iddia reddedildi).',
      });
      continue;
    }

    const verifiedParaId = match.paraId || resolveParaId(match.startOffset, paragraphs, rawParaId);
    const exactOriginalQuote = visibleText.slice(match.startOffset, match.endOffset);
    const category = rawCategory as ClauseCategory;
    const severity = rawSeverity as Severity;
    const typed = item as RawLlmClause;

    const existing = verifiedClauses.find(
      (v) =>
        v.category === category &&
        (normalizeText(v.quote) === quoteNorm ||
          rangesOverlapSignificantly(v.startOffset, v.endOffset, match.startOffset, match.endOffset)),
    );

    if (existing) {
      deduplicatedCount += 1;
      existing.mergedCount += 1;
      if (
        SEVERITY_RANK[severity] > SEVERITY_RANK[existing.severity] ||
        (SEVERITY_RANK[severity] === SEVERITY_RANK[existing.severity] &&
          typed.confidence > existing.confidence)
      ) {
        existing.severity = severity;
        existing.confidence = typed.confidence;
        existing.explanation_tr = typed.explanation_tr;
        existing.quote = exactOriginalQuote;
        existing.startOffset = match.startOffset;
        existing.endOffset = match.endOffset;
        existing.para_id = verifiedParaId;
      }
      continue;
    }

    verifiedClauses.push({
      id: `C${String(verifiedClauses.length + 1).padStart(3, '0')}`,
      category,
      severity,
      quote: exactOriginalQuote,
      para_id: verifiedParaId,
      startOffset: match.startOffset,
      endOffset: match.endOffset,
      explanation_tr: typed.explanation_tr.trim(),
      confidence: typed.confidence,
      mergedCount: 1,
    });
  }

  return {
    schemaValid: fullOk,
    schemaErrors,
    verifiedClauses,
    rejectedClaims,
    deduplicatedCount,
    totalAttempted: rawClauses.length,
  };
}
