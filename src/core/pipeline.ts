import { analyzeChunksWithGemini, GEMINI_MODEL } from './analyze.js';
import { chunkParagraphs } from './chunk.js';
import { detectLegalPage } from './detect.js';
import { detectPromptInjection } from './injection.js';
import { calculateRiskScore } from './score.js';
import type { AnalysisReport, ExtractionResult, RawLlmResponse } from './types.js';
import { assessUncertainty } from './uncertainty.js';
import { validateLlmResponse } from './validate.js';

export interface RunPipelineOptions {
  extraction: ExtractionResult;
  apiKey?: string;
  model?: string;
  maxChunks?: number;
  maxAttempts?: number;
  fetchImpl?: typeof fetch;
  /** Optional precomputed/mocked LLM output (used in deterministic tests without network). */
  precomputedLlmResponse?: RawLlmResponse | unknown;
  precomputedLatencyMs?: number;
}

/**
 * Executes the full Fakh pipeline from DOM extraction to deterministic report.
 * Shared identically by the Chrome MV3 Service Worker, evaluation script, and security suite.
 */
export async function runAnalysisPipeline(opts: RunPipelineOptions): Promise<AnalysisReport> {
  const { extraction } = opts;
  const model = opts.model ?? GEMINI_MODEL;

  const detection = detectLegalPage({
    url: extraction.url,
    title: extraction.title,
    sampleText: extraction.visibleText,
  });

  const injection = detectPromptInjection(extraction.visibleText, extraction.hiddenSnippets);
  const chunks = chunkParagraphs(extraction.paragraphs);

  let rawResponse: unknown;
  let latencyMs = opts.precomputedLatencyMs ?? 0;
  let truncatedByChunkCap = false;
  let llmInjectionSuspected = false;
  let llmUncertainties: string[] = [];

  if (opts.precomputedLlmResponse !== undefined) {
    rawResponse = opts.precomputedLlmResponse;
    if (rawResponse && typeof rawResponse === 'object') {
      const obj = rawResponse as Partial<RawLlmResponse>;
      llmInjectionSuspected = obj.injection_suspected === true;
      if (Array.isArray(obj.uncertainties)) {
        llmUncertainties = obj.uncertainties.filter((u): u is string => typeof u === 'string');
      }
    }
  } else if (chunks.length === 0) {
    rawResponse = {
      clauses: [],
      uncertainties: ['Görünür sayfa metni çıkarılamadı.'],
      injection_suspected: false,
    };
  } else {
    const llmResult = await analyzeChunksWithGemini({
      apiKey: opts.apiKey ?? '',
      chunks,
      model,
      maxChunks: opts.maxChunks,
      maxAttempts: opts.maxAttempts,
      fetchImpl: opts.fetchImpl,
    });
    rawResponse = llmResult.rawResponse;
    latencyMs = llmResult.latencyMs;
    truncatedByChunkCap = llmResult.truncatedByChunkCap;
    llmInjectionSuspected = llmResult.rawResponse.injection_suspected;
    llmUncertainties = llmResult.rawResponse.uncertainties;
  }

  const validation = validateLlmResponse(
    rawResponse,
    extraction.visibleText,
    extraction.paragraphs,
  );

  const risk = calculateRiskScore(validation.verifiedClauses);

  const truncated = extraction.truncated || truncatedByChunkCap;
  const uncertainty = assessUncertainty({
    visibleText: extraction.visibleText,
    truncated,
    detection,
    validation,
    injection,
    llmInjectionSuspected,
    llmUncertainties,
  });

  return {
    schemaVersion: '1.0.0',
    model,
    analyzedAt: new Date().toISOString(),
    url: extraction.url,
    title: extraction.title,
    detection,
    extractionStats: {
      visibleChars: extraction.visibleText.length,
      originalVisibleChars: extraction.originalVisibleLength,
      paragraphCount: extraction.paragraphs.length,
      hiddenSnippetCount: extraction.hiddenSnippets.length,
      truncated,
    },
    hiddenSnippets: extraction.hiddenSnippets,
    injection,
    validation,
    risk,
    uncertainty,
    latencyMs,
  };
}
