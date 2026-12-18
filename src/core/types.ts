export const CLAUSE_CATEGORIES = [
  'AUTO_RENEWAL',
  'CANCELLATION_DIFFICULTY',
  'UNILATERAL_CHANGE',
  'DATA_SHARING_SALE',
  'ARBITRATION_CLASS_WAIVER',
  'LIABILITY_LIMITATION',
  'CONTENT_LICENSE_TRANSFER',
  'ARBITRARY_TERMINATION',
  'FEES_PENALTIES',
  'JURISDICTION_LAW',
] as const;

export type ClauseCategory = (typeof CLAUSE_CATEGORIES)[number];

export const CATEGORY_LABELS_TR: Record<ClauseCategory, string> = {
  AUTO_RENEWAL: 'Otomatik Yenileme',
  CANCELLATION_DIFFICULTY: 'İptal Zorluğu',
  UNILATERAL_CHANGE: 'Tek Taraflı Değişiklik',
  DATA_SHARING_SALE: 'Veri Paylaşımı / Satışı',
  ARBITRATION_CLASS_WAIVER: 'Tahkim / Toplu Dava Feragati',
  LIABILITY_LIMITATION: 'Sorumluluk Sınırlama',
  CONTENT_LICENSE_TRANSFER: 'İçerik Lisansı Devri',
  ARBITRARY_TERMINATION: 'Hesap Kapatma Keyfiliği',
  FEES_PENALTIES: 'Ücret / Ceza',
  JURISDICTION_LAW: 'Yargı Yetkisi / Hukuk Seçimi',
};

export const SEVERITIES = ['low', 'med', 'high'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SEVERITY_LABELS_TR: Record<Severity, string> = {
  low: 'Düşük',
  med: 'Orta',
  high: 'Yüksek',
};

export type SupportedLanguage = 'tr' | 'en' | 'ar' | 'unknown';

export interface DetectionInput {
  url: string;
  title: string;
  sampleText: string;
}

export interface DetectionResult {
  isLikelyLegalPage: boolean;
  confidence: number;
  matchedSignals: string[];
  detectedLanguage: SupportedLanguage;
}

export type HiddenReason =
  | 'display_none'
  | 'visibility_hidden'
  | 'opacity_zero'
  | 'aria_hidden'
  | 'html_hidden_attr'
  | 'tiny_font'
  | 'same_color_bg'
  | 'offscreen_position'
  | 'clip_hidden'
  | 'template_tag'
  | 'html_comment'
  | 'zero_size_box';

export interface HiddenSnippet {
  id: string;
  reason: HiddenReason;
  tagName: string;
  snippet: string;
}

export interface ParagraphChunk {
  para_id: string;
  text: string;
  normalizedText: string;
  startOffset: number;
  endOffset: number;
}

export interface ExtractionResult {
  url: string;
  title: string;
  visibleText: string;
  paragraphs: ParagraphChunk[];
  hiddenSnippets: HiddenSnippet[];
  truncated: boolean;
  originalVisibleLength: number;
  extractedAt: string;
}

export interface PromptChunk {
  chunkId: string;
  paragraphs: ParagraphChunk[];
  formattedText: string;
  charCount: number;
}

export interface RawLlmClause {
  category: string;
  severity: string;
  quote: string;
  para_id: string;
  explanation_tr: string;
  confidence: number;
}

export interface RawLlmResponse {
  clauses: RawLlmClause[];
  uncertainties: string[];
  injection_suspected: boolean;
}

export interface VerifiedClause {
  id: string;
  category: ClauseCategory;
  severity: Severity;
  quote: string;
  para_id: string;
  startOffset: number;
  endOffset: number;
  explanation_tr: string;
  confidence: number;
  mergedCount: number;
}

export type RejectionReason =
  | 'SCHEMA_VALIDATION_FAILED'
  | 'INVALID_CATEGORY'
  | 'INVALID_SEVERITY'
  | 'QUOTE_TOO_SHORT'
  | 'QUOTE_NOT_FOUND'
  | 'INVALID_CONFIDENCE';

export interface RejectedClaim {
  rawQuote: string;
  rawCategory: string;
  rawParaId: string;
  reason: RejectionReason;
  detail: string;
}

export interface ValidationResult {
  schemaValid: boolean;
  schemaErrors: string[];
  verifiedClauses: VerifiedClause[];
  rejectedClaims: RejectedClaim[];
  deduplicatedCount: number;
  totalAttempted: number;
}

export type RiskLevel = 'low' | 'med' | 'high' | 'critical';

export interface CategoryScoreDetail {
  category: ClauseCategory;
  clauseCount: number;
  contribution: number;
}

export interface RiskScoreResult {
  score: number;
  level: RiskLevel;
  levelLabelTr: string;
  rawSum: number;
  breakdown: CategoryScoreDetail[];
}

export interface InjectionDetectionResult {
  suspected: boolean;
  signals: string[];
  hiddenChannelCount: number;
  visibleInjectionSignals: string[];
  hiddenInjectionSignals: string[];
}

export type UncertaintyCode =
  | 'TEXT_TOO_SHORT'
  | 'TEXT_TRUNCATED'
  | 'UNSUPPORTED_LANGUAGE'
  | 'LOW_CONFIDENCE'
  | 'HIGH_REJECTION_RATE'
  | 'INJECTION_SUSPECTED'
  | 'NO_CLAUSES_IN_LONG_LEGAL_DOC'
  | 'LLM_REPORTED_UNCERTAINTY';

export interface UncertaintyAssessment {
  isUncertain: boolean;
  reasons: Array<{
    code: UncertaintyCode;
    message_tr: string;
  }>;
}

export interface AnalysisReport {
  schemaVersion: '1.0.0';
  model: string;
  analyzedAt: string;
  url: string;
  title: string;
  detection: DetectionResult;
  extractionStats: {
    visibleChars: number;
    originalVisibleChars: number;
    paragraphCount: number;
    hiddenSnippetCount: number;
    truncated: boolean;
  };
  hiddenSnippets: HiddenSnippet[];
  injection: InjectionDetectionResult;
  validation: ValidationResult;
  risk: RiskScoreResult;
  uncertainty: UncertaintyAssessment;
  latencyMs: number;
}
