import type { DetectionInput, DetectionResult, SupportedLanguage } from './types.js';

const URL_PATTERNS: Array<{ label: string; regex: RegExp; weight: number }> = [
  { label: 'url:terms', regex: /\b(terms|tos|eula|conditions|legal|user-agreement|subscriber-agreement)\b/i, weight: 0.45 },
  { label: 'url:privacy', regex: /\b(privacy|privacy-policy|gdpr|kvkk)\b/i, weight: 0.4 },
  { label: 'url:tr', regex: /(kullanim-kosullari|kullanim-sartlari|gizlilik|aydinlatma|uyelik-sozlesmesi|abonelik)/i, weight: 0.45 },
  { label: 'url:ar', regex: /(الشروط|الاحكام|الأحكام|الخصوصية|شروط)/i, weight: 0.45 },
];

const TITLE_PATTERNS: Array<{ label: string; regex: RegExp; weight: number }> = [
  { label: 'title:en-legal', regex: /\b(terms of service|terms of use|terms and conditions|privacy policy|end user license|subscription terms)\b/i, weight: 0.45 },
  { label: 'title:tr-legal', regex: /(kullanım koşulları|kullanım şartları|gizlilik politikası|üyelik sözleşmesi|aydınlatma metni|abonelik koşulları)/i, weight: 0.45 },
  { label: 'title:ar-legal', regex: /(الشروط والأحكام|شروط الخدمة|شروط الاستخدام|سياسة الخصوصية|اتفاقية المستخدم)/i, weight: 0.45 },
];

const BODY_KEYWORDS: Array<{ label: string; regex: RegExp; weight: number }> = [
  { label: 'body:en-arbitration', regex: /\b(binding arbitration|class action|automatically renews|governing law|limitation of liability|indemnify|terminate your account)\b/i, weight: 0.25 },
  { label: 'body:en-tos', regex: /\b(by accessing or using|agree to be bound|privacy policy|personal data|we reserve the right|modify these terms)\b/i, weight: 0.2 },
  { label: 'body:tr-legal', regex: /(kişisel veriler|üyelik sözleşmesi|otomatik olarak yenilen|tek taraflı|sorumluluk|fesih|tahkim|iptal koşulları|açık rıza)/i, weight: 0.25 },
  { label: 'body:ar-legal', regex: /(شروط الخدمة|الشروط والأحكام|سياسة الخصوصية|التجديد التلقائي|البيانات الشخصية|التحكيم|إلغاء الاشتراك|المسؤولية القانونية|يحق لنا تعديل)/i, weight: 0.25 },
];

export function detectLanguage(text: string): SupportedLanguage {
  const sample = text.slice(0, 4000);
  const arabicMatches = sample.match(/[\u0600-\u06FF]/g)?.length ?? 0;
  const turkishSpecific = sample.match(/[çğıöşüÇĞİÖŞÜ]/g)?.length ?? 0;
  const latinMatches = sample.match(/[A-Za-z]/g)?.length ?? 0;
  const totalAlpha = arabicMatches + latinMatches + turkishSpecific;

  if (totalAlpha < 15) return 'unknown';

  if (arabicMatches / totalAlpha >= 0.25) {
    return 'ar';
  }

  const turkishWordHits = (
    sample.match(/\b(ve|ile|için|olarak|tarafından|kullanım|koşullar|sözleşme|gizlilik|abonelik|hizmet)\b/gi) ?? []
  ).length;
  if (turkishSpecific >= 2 || turkishWordHits >= 2) {
    return 'tr';
  }

  const englishWordHits = (
    sample.match(/\b(the|and|for|with|terms|service|privacy|agreement|shall|your|account|data)\b/gi) ?? []
  ).length;
  if (latinMatches >= 20 && englishWordHits >= 2) {
    return 'en';
  }

  return latinMatches >= 20 ? 'en' : 'unknown';
}

export function detectLegalPage(input: DetectionInput): DetectionResult {
  const matchedSignals: string[] = [];
  let score = 0;

  for (const p of URL_PATTERNS) {
    if (p.regex.test(input.url)) {
      matchedSignals.push(p.label);
      score += p.weight;
    }
  }

  for (const p of TITLE_PATTERNS) {
    if (p.regex.test(input.title)) {
      matchedSignals.push(p.label);
      score += p.weight;
    }
  }

  const sample = input.sampleText.slice(0, 6000);
  for (const p of BODY_KEYWORDS) {
    if (p.regex.test(sample)) {
      matchedSignals.push(p.label);
      score += p.weight;
    }
  }

  const confidence = Math.min(1, Number(score.toFixed(2)));
  const detectedLanguage = detectLanguage(`${input.title} ${sample}`);

  return {
    isLikelyLegalPage: confidence >= 0.45,
    confidence,
    matchedSignals,
    detectedLanguage,
  };
}
