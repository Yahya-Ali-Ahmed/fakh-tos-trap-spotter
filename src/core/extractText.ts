import { normalizeText } from './normalize.js';
import type { ExtractionResult, ParagraphChunk } from './types.js';

const DEFAULT_MAX_VISIBLE_CHARS = 45_000;

/**
 * Builds an ExtractionResult from plain pasted text (used by manual analysis mode in Side Panel).
 */
export function extractFromPlainText(
  rawText: string,
  opts: { url?: string; title?: string; maxVisibleChars?: number } = {},
): ExtractionResult {
  const maxVisibleChars = opts.maxVisibleChars ?? DEFAULT_MAX_VISIBLE_CHARS;
  const blocks = rawText
    .split(/\r?\n\s*\r?\n+/)
    .map((b) => b.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const originalVisibleLength = blocks.join('\n\n').length;
  const paragraphs: ParagraphChunk[] = [];
  const accepted: string[] = [];
  let runningLength = 0;
  let truncated = false;

  for (const block of blocks) {
    const sep = accepted.length === 0 ? 0 : 2;
    if (runningLength + sep + block.length > maxVisibleChars) {
      if (accepted.length === 0) {
        const sliced = block.slice(0, maxVisibleChars).trimEnd();
        accepted.push(sliced);
        paragraphs.push({
          para_id: 'P001',
          text: sliced,
          normalizedText: normalizeText(sliced),
          startOffset: 0,
          endOffset: sliced.length,
        });
      }
      truncated = true;
      break;
    }

    const startOffset = runningLength + sep;
    const endOffset = startOffset + block.length;
    accepted.push(block);
    paragraphs.push({
      para_id: `P${String(paragraphs.length + 1).padStart(3, '0')}`,
      text: block,
      normalizedText: normalizeText(block),
      startOffset,
      endOffset,
    });
    runningLength = endOffset;
  }

  return {
    url: opts.url ?? 'manual://pasted-text',
    title: opts.title ?? 'Manuel Yapıştırılan Sözleşme Metni',
    visibleText: accepted.join('\n\n'),
    paragraphs,
    hiddenSnippets: [],
    truncated,
    originalVisibleLength,
    extractedAt: new Date().toISOString(),
  };
}
