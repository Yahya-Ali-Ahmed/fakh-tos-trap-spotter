import { JSDOM, VirtualConsole } from 'jsdom';
import { extractVisibleAndHiddenFromDocument } from './extract.js';
import type { ExtractionResult } from './types.js';

/**
 * Node/Vitest/eval HTML helper backed by JSDOM.
 * Kept separate from `extract.ts` so JSDOM is never bundled into the browser extension.
 */
export function extractFromHtml(
  html: string,
  opts: { url?: string; title?: string; maxVisibleChars?: number } = {},
): ExtractionResult {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err: Error) => {
    if (err.message?.includes('Could not parse CSS stylesheet')) return;
    console.error(err.message);
  });

  const dom = new JSDOM(html, {
    url: opts.url ?? 'https://example.com/terms',
    virtualConsole,
  });
  return extractVisibleAndHiddenFromDocument(dom.window.document, dom.window as unknown as Window, opts);
}
