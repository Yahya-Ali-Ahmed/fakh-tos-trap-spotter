import type { ParagraphChunk, PromptChunk } from './types.js';

const DEFAULT_MAX_CHARS_PER_CHUNK = 14_000;

export function chunkParagraphs(
  paragraphs: ParagraphChunk[],
  maxCharsPerChunk = DEFAULT_MAX_CHARS_PER_CHUNK,
): PromptChunk[] {
  if (paragraphs.length === 0) return [];

  const chunks: PromptChunk[] = [];
  let bucket: ParagraphChunk[] = [];
  let bucketLines: string[] = [];
  let bucketChars = 0;

  const flush = () => {
    if (bucket.length === 0) return;
    const formattedText = bucketLines.join('\n\n');
    chunks.push({
      chunkId: `C${String(chunks.length + 1).padStart(2, '0')}`,
      paragraphs: bucket,
      formattedText,
      charCount: formattedText.length,
    });
    bucket = [];
    bucketLines = [];
    bucketChars = 0;
  };

  for (const para of paragraphs) {
    const line = `[${para.para_id}] ${para.text}`;
    const sep = bucketLines.length === 0 ? 0 : 2;

    if (bucketLines.length > 0 && bucketChars + sep + line.length > maxCharsPerChunk) {
      flush();
    }

    bucket.push(para);
    bucketLines.push(line);
    bucketChars += (bucketLines.length === 1 ? 0 : 2) + line.length;
  }

  flush();
  return chunks;
}
