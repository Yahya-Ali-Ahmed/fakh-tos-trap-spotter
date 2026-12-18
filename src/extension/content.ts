import { detectLegalPage } from '../core/detect.js';
import { extractVisibleAndHiddenFromDocument } from '../core/extract.js';
import { normalizeWithOffsetMap } from '../core/normalize.js';

const HIGHLIGHT_CLASS = 'fakh-highlight-mark';
const HIGHLIGHT_BLOCK_CLASS = 'fakh-highlight-block';
const STYLE_ELEMENT_ID = 'fakh-highlight-styles';

function ensureHighlightStyles(doc: Document = document): void {
  if (doc.getElementById(STYLE_ELEMENT_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .${HIGHLIGHT_CLASS} {
      background-color: #fde047 !important;
      color: #0f172a !important;
      padding: 1px 3px;
      border-radius: 3px;
      box-shadow: 0 0 0 2px #f59e0b;
    }
    .${HIGHLIGHT_BLOCK_CLASS} {
      outline: 3px solid #f59e0b !important;
      background-color: rgba(253, 224, 71, 0.25) !important;
      border-radius: 4px;
      transition: background-color 0.2s ease;
    }
  `;
  (doc.head ?? doc.documentElement).appendChild(style);
}

export function clearHighlights(doc: Document = document): void {
  for (const mark of Array.from(doc.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`))) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
  for (const el of Array.from(doc.querySelectorAll(`.${HIGHLIGHT_BLOCK_CLASS}`))) {
    el.classList.remove(HIGHLIGHT_BLOCK_CLASS);
  }
}

export function highlightQuoteInDocument(quote: string, doc: Document = document): boolean {
  clearHighlights(doc);
  ensureHighlightStyles(doc);

  const targetNorm = normalizeWithOffsetMap(quote).normalized;
  if (!targetNorm || !doc.body) return false;

  const SHOW_TEXT = 4;
  const walker = doc.createTreeWalker(doc.body, SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null = walker.nextNode();
  while (node) {
    if (node.nodeType === 3 && (node.nodeValue?.trim().length ?? 0) > 0) {
      const parentEl = (node as Text).parentElement;
      if (parentEl) {
        const tag = parentEl.tagName.toLowerCase();
        if (tag !== 'script' && tag !== 'style' && tag !== 'noscript') {
          textNodes.push(node as Text);
        }
      }
    }
    node = walker.nextNode();
  }

  // 1. Try direct single-text-node match for exact inline <mark> wrapping
  for (const tn of textNodes) {
    const raw = tn.nodeValue ?? '';
    const normMap = normalizeWithOffsetMap(raw);
    const idx = normMap.normalized.indexOf(targetNorm);
    if (idx !== -1) {
      const start = normMap.indexMap[idx] ?? 0;
      const end = (normMap.indexMap[idx + targetNorm.length - 1] ?? start) + 1;
      const range = doc.createRange();
      range.setStart(tn, start);
      range.setEnd(tn, Math.min(raw.length, end));
      const mark = doc.createElement('mark');
      mark.className = HIGHLIGHT_CLASS;
      range.surroundContents(mark);
      mark.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      return true;
    }
  }

  // 2. Fallback: match inside nearest block container (spans multiple inline elements like <b>/<a>)
  const blockCandidates = Array.from(
    doc.body.querySelectorAll('p, li, div, section, article, blockquote, td, dd'),
  );
  let bestEl: Element | null = null;
  let bestLen = Number.POSITIVE_INFINITY;

  for (const el of blockCandidates) {
    const txt = el.textContent ?? '';
    if (txt.length < quote.length * 0.8) continue;
    const norm = normalizeWithOffsetMap(txt).normalized;
    if (norm.includes(targetNorm) && txt.length < bestLen) {
      bestEl = el;
      bestLen = txt.length;
    }
  }

  if (bestEl) {
    bestEl.classList.add(HIGHLIGHT_BLOCK_CLASS);
    bestEl.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    return true;
  }

  return false;
}

declare global {
  interface Window {
    __FAKH_CONTENT_LOADED__?: boolean;
  }
}

if (typeof window !== 'undefined' && !window.__FAKH_CONTENT_LOADED__) {
  window.__FAKH_CONTENT_LOADED__ = true;

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || typeof message !== 'object') return false;

      if (message.type === 'FAKH_EXTRACT_DOM') {
        const extraction = extractVisibleAndHiddenFromDocument(document, window, {
          url: window.location.href,
          title: document.title,
        });
        const detection = detectLegalPage({
          url: extraction.url,
          title: extraction.title,
          sampleText: extraction.visibleText,
        });
        sendResponse({ ok: true, extraction, detection });
        return true;
      }

      if (message.type === 'FAKH_HIGHLIGHT_QUOTE') {
        const quote = typeof message.quote === 'string' ? message.quote : '';
        const matched = highlightQuoteInDocument(quote, document);
        sendResponse({ ok: true, matched });
        return true;
      }

      return false;
    });
  }
}
