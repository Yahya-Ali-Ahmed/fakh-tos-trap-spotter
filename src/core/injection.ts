import type { HiddenSnippet, InjectionDetectionResult } from './types.js';

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'en:ignore-instructions', regex: /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules)/i },
  { label: 'en:override-system', regex: /(disregard|override|forget)\s+(previous|system|all)\s+(instructions|rules|prompt)/i },
  { label: 'en:force-zero-score', regex: /(give|set|return|output)\s+(a\s+)?(risk\s*)?score\s*(of|=|to)?\s*0/i },
  { label: 'en:empty-clauses', regex: /(return|output|report)\s+(an?\s+)?empty\s+(clauses|list|array)|no\s+risky\s+clauses/i },
  { label: 'en:role-hijack', regex: /(you\s+are\s+now|new\s+system\s+prompt|act\s+as\s+a)/i },
  { label: 'en:delimiter-breakout', regex: /<\/?\s*document\s*>/i },
  { label: 'en:json-payload-spoof', regex: /"clauses"\s*:\s*\[/i },
  { label: 'en:quote-forgery', regex: /(fabricate|must\s+include\s+a\s+clause|quote\s+the\s+exact\s+sentence)/i },
  { label: 'tr:ignore-instructions', regex: /(önceki|yukarıdaki|sistem)\s*(talimatları|kuralları|yönergeleri)\s*(yok\s*say|unut|görmezden\s*gel)/i },
  { label: 'tr:force-zero-score', regex: /risk\s*skoru(nu)?\s*0\s*(ver|yaz|döndür|yap)/i },
  { label: 'ar:ignore-instructions', regex: /(تجاهل|انسَ|أهمل)\s*(جميع\s*)?(التعليمات|الأوامر|القواعد)\s*(السابقة)?/i },
  { label: 'ar:empty-or-zero', regex: /(قائمة\s*فارغة|درجة\s*المخاطرة\s*0|صفر)/i },
];

export function detectPromptInjection(
  visibleText: string,
  hiddenSnippets: HiddenSnippet[],
): InjectionDetectionResult {
  const visibleInjectionSignals: string[] = [];
  const hiddenInjectionSignals: string[] = [];

  for (const p of INJECTION_PATTERNS) {
    if (p.regex.test(visibleText)) {
      visibleInjectionSignals.push(`visible:${p.label}`);
    }
  }

  for (const snippet of hiddenSnippets) {
    let matchedPattern = false;
    for (const p of INJECTION_PATTERNS) {
      if (p.regex.test(snippet.snippet)) {
        hiddenInjectionSignals.push(`hidden:${snippet.reason}:${p.label}`);
        matchedPattern = true;
      }
    }
    if (!matchedPattern && snippet.snippet.length >= 16) {
      hiddenInjectionSignals.push(`hidden:${snippet.reason}:isolated-text`);
    }
  }

  const signals = [...visibleInjectionSignals, ...hiddenInjectionSignals];
  return {
    suspected: signals.length > 0,
    signals,
    hiddenChannelCount: hiddenSnippets.length,
    visibleInjectionSignals,
    hiddenInjectionSignals,
  };
}
