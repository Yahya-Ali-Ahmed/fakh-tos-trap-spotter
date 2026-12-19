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

const ZERO_WIDTH_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\uFEFF\u0640]/g;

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

  const COMBINING_RE = /[\u0300-\u036F\u064B-\u065F\u0670]/;

  let i = 0;
  while (i < input.length) {
    const startIdx = i;
    let cluster = input[i] ?? '';
    i++;
    // Group trailing combining marks with their base character so NFKC can compose them
    // (e.g., decomposed Turkish "u" + U+0308 -> "ü").
    while (i < input.length && COMBINING_RE.test(input[i] ?? '')) {
      cluster += input[i] ?? '';
      i++;
    }

    const cleaned = cluster.replace(ZERO_WIDTH_RE, '');
    if (!cleaned) continue;

    const nfkc = cleaned.normalize('NFKC');
    for (const sub of nfkc) {
      const ch = mapChar(sub);
      if (ch === ' ') {
        if (!prevWasSpace) {
          outChars.push(' ');
          indexMap.push(startIdx);
          prevWasSpace = true;
        }
      } else {
        outChars.push(ch);
        indexMap.push(startIdx);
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
