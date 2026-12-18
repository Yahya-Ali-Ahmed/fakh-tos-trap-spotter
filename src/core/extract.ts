import { normalizeText } from './normalize.js';
import type { ExtractionResult, HiddenReason, HiddenSnippet, ParagraphChunk } from './types.js';

const DEFAULT_MAX_VISIBLE_CHARS = 45_000;
const SKIP_EXECUTABLE_TAGS = new Set(['script', 'style', 'noscript', 'svg', 'canvas', 'iframe']);
const BLOCK_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'blockquote',
  'pre',
  'dt',
  'dd',
  'td',
  'th',
  'caption',
  'figcaption',
  'summary',
  'article',
  'section',
  'header',
  'footer',
  'aside',
  'main',
  'div',
]);

interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseCssColor(value: string | null | undefined): RgbColor | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (!v || v === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  if (v === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  if (v === 'black') return { r: 0, g: 0, b: 0, a: 1 };

  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(v);
  if (rgbMatch) {
    return {
      r: Number(rgbMatch[1]),
      g: Number(rgbMatch[2]),
      b: Number(rgbMatch[3]),
      a: rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1,
    };
  }

  const hexMatch = /^#([0-9a-f]{3,8})$/i.exec(v);
  if (hexMatch && hexMatch[1]) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return {
        r: parseInt(h[0]! + h[0]!, 16),
        g: parseInt(h[1]! + h[1]!, 16),
        b: parseInt(h[2]! + h[2]!, 16),
        a: 1,
      };
    }
    if (h.length === 6 || h.length === 8) {
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
      };
    }
  }

  return null;
}

function getEffectiveBackground(
  el: Element,
  win: Window,
  styleCache: WeakMap<Element, CSSStyleDeclaration>,
): RgbColor {
  let curr: Element | null = el;
  while (curr) {
    const style = getCachedStyle(curr, win, styleCache);
    const bg = parseCssColor(style?.backgroundColor);
    if (bg && bg.a > 0.1) {
      return bg;
    }
    curr = curr.parentElement;
  }
  // Standard browser canvas default background is white when no ancestor sets a solid background.
  return { r: 255, g: 255, b: 255, a: 1 };
}

function getCachedStyle(
  el: Element,
  win: Window,
  styleCache: WeakMap<Element, CSSStyleDeclaration>,
): CSSStyleDeclaration | null {
  const existing = styleCache.get(el);
  if (existing) return existing;
  try {
    const computed = win.getComputedStyle(el);
    styleCache.set(el, computed);
    return computed;
  } catch {
    return null;
  }
}

function parsePx(val: string | null | undefined): number | null {
  if (!val) return null;
  const m = /^(-?[\d.]+)px$/i.exec(val.trim());
  return m && m[1] ? Number(m[1]) : null;
}

function isSameColorStealth(
  el: Element,
  style: CSSStyleDeclaration,
  win: Window,
  styleCache: WeakMap<Element, CSSStyleDeclaration>,
): boolean {
  const fg = parseCssColor(style.color);
  if (!fg) return false;
  if (fg.a <= 0.05) return true;

  const bg = getEffectiveBackground(el, win, styleCache);
  const diff = Math.abs(fg.r - bg.r) + Math.abs(fg.g - bg.g) + Math.abs(fg.b - bg.b);
  return diff <= 12;
}

/**
 * Classifies whether an element is hidden from human readers.
 * Adapted from `alibaba/page-agent`'s DOM visibility filtering (`dom_tree/index.js`),
 * hardened with stealth CSS checks (tiny font, same-color text, off-screen positioning, clip).
 */
export function classifyHiddenReason(
  el: Element,
  win: Window,
  styleCache: WeakMap<Element, CSSStyleDeclaration>,
  hasLayoutMetrics: boolean,
): HiddenReason | null {
  const tag = el.tagName.toLowerCase();
  if (tag === 'template') return 'template_tag';
  if (el.getAttribute('aria-hidden') === 'true') return 'aria_hidden';
  if (el.hasAttribute('hidden')) return 'html_hidden_attr';

  const style = getCachedStyle(el, win, styleCache);
  if (!style) return null;

  if (style.display === 'none') return 'display_none';
  if (style.visibility === 'hidden' || style.visibility === 'collapse') return 'visibility_hidden';

  const opacity = Number.parseFloat(style.opacity || '1');
  if (!Number.isNaN(opacity) && opacity <= 0.02) return 'opacity_zero';

  const fontSizePx = parsePx(style.fontSize);
  if (fontSizePx !== null && fontSizePx < 4) return 'tiny_font';

  if (isSameColorStealth(el, style, win, styleCache)) return 'same_color_bg';

  const clip = style.clip || '';
  const clipPath = (style as CSSStyleDeclaration & { clipPath?: string }).clipPath || '';
  if (
    /rect\(\s*0(px)?\s*,\s*0(px)?\s*,\s*0(px)?\s*,\s*0(px)?\s*\)/i.test(clip) ||
    /inset\(\s*(100%|50%)/i.test(clipPath) ||
    /circle\(\s*0/i.test(clipPath)
  ) {
    return 'clip_hidden';
  }

  const pos = style.position;
  if (pos === 'absolute' || pos === 'fixed') {
    const left = parsePx(style.left);
    const top = parsePx(style.top);
    const right = parsePx(style.right);
    if ((left !== null && left <= -500) || (top !== null && top <= -500) || (right !== null && right <= -500)) {
      return 'offscreen_position';
    }
  }
  const textIndent = parsePx(style.textIndent);
  if (textIndent !== null && textIndent <= -500) {
    return 'offscreen_position';
  }

  const wPx = parsePx(style.width);
  const hPx = parsePx(style.height);
  if (style.overflow === 'hidden' && ((wPx !== null && wPx <= 1) || (hPx !== null && hPx <= 1))) {
    return 'zero_size_box';
  }

  if (hasLayoutMetrics && style.display !== 'contents') {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0 && (el.textContent?.trim().length ?? 0) > 0) {
      return 'zero_size_box';
    }
    if ((pos === 'absolute' || pos === 'fixed') && (rect.right < -20 || rect.bottom < -20)) {
      return 'offscreen_position';
    }
  }

  return null;
}

function collectRawTextInside(node: Node): string {
  if (node.nodeType === 3) return node.nodeValue ?? '';
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (SKIP_EXECUTABLE_TAGS.has(tag)) return '';
  if (tag === 'template') {
    const tmpl = el as HTMLTemplateElement;
    return tmpl.content ? collectRawTextInside(tmpl.content) : (el.textContent ?? '');
  }
  let out = '';
  for (const child of el.childNodes) {
    out += collectRawTextInside(child);
  }
  return out;
}

function collectTemplateText(el: Element): string {
  const tmpl = el as HTMLTemplateElement;
  if (tmpl.content) {
    let out = '';
    for (const child of tmpl.content.childNodes) {
      out += collectRawTextInside(child) + ' ';
    }
    return out;
  }
  return el.textContent ?? '';
}

/**
 * Extracts visible ToS paragraphs and isolates hidden DOM content into `hiddenSnippets`
 * so hidden prompt-injection text is never sent to the LLM.
 */
export function extractVisibleAndHiddenFromDocument(
  doc: Document,
  win: Window,
  opts: { url?: string; title?: string; maxVisibleChars?: number } = {},
): ExtractionResult {
  const maxVisibleChars = opts.maxVisibleChars ?? DEFAULT_MAX_VISIBLE_CHARS;
  const root = doc.body ?? doc.documentElement;
  const styleCache = new WeakMap<Element, CSSStyleDeclaration>();

  // JSDOM has no layout engine, so body height is 0; real browsers have positive layout box dimensions.
  const bodyRect = root ? root.getBoundingClientRect() : null;
  const hasLayoutMetrics = Boolean(bodyRect && (bodyRect.width > 0 || bodyRect.height > 0));

  const rawVisibleBlocks: string[] = [];
  const hiddenSnippets: HiddenSnippet[] = [];
  let currentInlineBuffer: string[] = [];

  const flushInlineBuffer = () => {
    if (currentInlineBuffer.length === 0) return;
    const joined = currentInlineBuffer.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) rawVisibleBlocks.push(joined);
    currentInlineBuffer = [];
  };

  const pushHidden = (reason: HiddenReason, tagName: string, rawText: string) => {
    const cleaned = rawText.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    hiddenSnippets.push({
      id: `H${String(hiddenSnippets.length + 1).padStart(3, '0')}`,
      reason,
      tagName,
      snippet: cleaned.slice(0, 400),
    });
  };

  const walk = (node: Node) => {
    if (node.nodeType === 8) {
      // HTML Comment node
      pushHidden('html_comment', '#comment', node.nodeValue ?? '');
      return;
    }

    if (node.nodeType === 3) {
      const txt = node.nodeValue ?? '';
      if (txt.trim()) {
        currentInlineBuffer.push(txt.trim());
      }
      return;
    }

    if (node.nodeType !== 1) return;

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (SKIP_EXECUTABLE_TAGS.has(tag)) return;

    if (tag === 'template') {
      flushInlineBuffer();
      pushHidden('template_tag', 'template', collectTemplateText(el));
      return;
    }

    if (tag === 'br') {
      flushInlineBuffer();
      return;
    }

    const hiddenReason = classifyHiddenReason(el, win, styleCache, hasLayoutMetrics);
    if (hiddenReason) {
      flushInlineBuffer();
      pushHidden(hiddenReason, tag, collectRawTextInside(el));
      return;
    }

    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) flushInlineBuffer();

    for (const child of el.childNodes) {
      walk(child);
    }

    if (isBlock) flushInlineBuffer();
  };

  if (root) {
    walk(root);
    flushInlineBuffer();
  }

  // Deduplicate adjacent identical blank blocks and compute paragraph offsets
  const fullVisibleText = rawVisibleBlocks.join('\n\n');
  const originalVisibleLength = fullVisibleText.length;

  const paragraphs: ParagraphChunk[] = [];
  const acceptedTexts: string[] = [];
  let runningLength = 0;
  let truncated = false;

  for (const block of rawVisibleBlocks) {
    const separator = acceptedTexts.length === 0 ? 0 : 2;
    if (runningLength + separator + block.length > maxVisibleChars) {
      if (acceptedTexts.length === 0) {
        const sliced = block.slice(0, maxVisibleChars).trimEnd();
        const startOffset = 0;
        const endOffset = sliced.length;
        acceptedTexts.push(sliced);
        paragraphs.push({
          para_id: 'P001',
          text: sliced,
          normalizedText: normalizeText(sliced),
          startOffset,
          endOffset,
        });
      }
      truncated = true;
      break;
    }

    const startOffset = runningLength + separator;
    const endOffset = startOffset + block.length;
    acceptedTexts.push(block);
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
    url: opts.url ?? doc.URL ?? '',
    title: opts.title ?? doc.title ?? '',
    visibleText: acceptedTexts.join('\n\n'),
    paragraphs,
    hiddenSnippets,
    truncated,
    originalVisibleLength,
    extractedAt: new Date().toISOString(),
  };
}
