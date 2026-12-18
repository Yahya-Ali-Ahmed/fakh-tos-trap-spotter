const QUOTE_MAP: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': "'",
  '\u201B': "'",
  '\u2032': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u201F': '"',
  '\u2033': '"',
  '\u00AB': '"',
  '\u00BB': '"',
  '\u2010': '-',
  '\u2011': '-',
  '\u2012': '-',
  '\u2013': '-',
  '\u2014': '-',
  '\u2015': '-',
  '\u2212': '-',
  '\u00A0': ' ',
};

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\uFEFF\u0640]/g;

function mapChar(ch: string): string {
  const mapped = QUOTE_MAP[ch];
  if (mapped !== undefined) return mapped;
  if (/\s/.test(ch)) return ' ';
  return ch;
}

/**
 * Normalizes text for deterministic substring verification across Unicode forms,
 * smart punctuation, dashes, zero-width/kashida characters, and whitespace runs.
 */
export function normalizeText(input: string): string {
  return normalizeWithOffsetMap(input).normalized;
}

/**
 * Normalizes text while preserving a 1:1 map from normalized character index
 * back to the corresponding character index in the original input string.
 */
export function normalizeWithOffsetMap(input: string): {
  normalized: string;
  indexMap: number[];
} {
  const outChars: string[] = [];
  const indexMap: number[] = [];
  let prevWasSpace = true;

  for (let i = 0; i < input.length; i++) {
    const rawCh = input[i] ?? '';
    const cleaned = rawCh.replace(ZERO_WIDTH_RE, '');
    if (!cleaned) continue;

    const nfkc = cleaned.normalize('NFKC');
    for (const sub of nfkc) {
      const ch = mapChar(sub);
      if (ch === ' ') {
        if (!prevWasSpace) {
          outChars.push(' ');
          indexMap.push(i);
          prevWasSpace = true;
        }
      } else {
        outChars.push(ch);
        indexMap.push(i);
        prevWasSpace = false;
      }
    }
  }

  if (outChars.length > 0 && outChars[outChars.length - 1] === ' ') {
    outChars.pop();
    indexMap.pop();
  }

  return {
    normalized: outChars.join(''),
    indexMap,
  };
}
