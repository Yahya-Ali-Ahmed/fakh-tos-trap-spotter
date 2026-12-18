import { describe, expect, it } from 'vitest';
import { chunkParagraphs } from '../src/core/chunk.js';
import type { ParagraphChunk } from '../src/core/types.js';

describe('chunkParagraphs', () => {
  it('groups paragraphs into bounded chunks preserving para_id boundaries', () => {
    const paras: ParagraphChunk[] = Array.from({ length: 6 }, (_, i) => {
      const text = `Paragraph ${i + 1}: ` + 'word '.repeat(25).trim();
      const startOffset = i * 200;
      return {
        para_id: `P${String(i + 1).padStart(3, '0')}`,
        text,
        normalizedText: text,
        startOffset,
        endOffset: startOffset + text.length,
      };
    });

    const chunks = chunkParagraphs(paras, 350);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.paragraphs.length).toBeGreaterThanOrEqual(1);
      for (const p of chunk.paragraphs) {
        expect(chunk.formattedText).toContain(`[${p.para_id}]`);
      }
    }
    const flattenedIds = chunks.flatMap((c) => c.paragraphs.map((p) => p.para_id));
    expect(flattenedIds).toEqual(['P001', 'P002', 'P003', 'P004', 'P005', 'P006']);
  });
});
