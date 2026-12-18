import type {
  DetectionResult,
  InjectionDetectionResult,
  UncertaintyAssessment,
  UncertaintyCode,
  ValidationResult,
} from './types.js';

const MIN_RELIABLE_VISIBLE_CHARS = 350;
const LOW_CONFIDENCE_THRESHOLD = 0.6;
const HIGH_REJECTION_RATIO = 0.3;

export function assessUncertainty(params: {
  visibleText: string;
  truncated: boolean;
  detection: DetectionResult;
  validation: ValidationResult;
  injection: InjectionDetectionResult;
  llmInjectionSuspected: boolean;
  llmUncertainties: string[];
}): UncertaintyAssessment {
  const reasons: Array<{ code: UncertaintyCode; message_tr: string }> = [];
  const add = (code: UncertaintyCode, message_tr: string) => {
    if (!reasons.some((r) => r.code === code)) {
      reasons.push({ code, message_tr });
    }
  };

  if (params.visibleText.trim().length < MIN_RELIABLE_VISIBLE_CHARS) {
    add(
      'TEXT_TOO_SHORT',
      `Görünür metin çok kısa (${params.visibleText.trim().length} karakter < ${MIN_RELIABLE_VISIBLE_CHARS}). Eksik veya dinamik yüklenen bir sözleşme olabilir.`,
    );
  }

  if (params.truncated) {
    add(
      'TEXT_TRUNCATED',
      'Belge uzunluk sınırını aştığı için kısaltıldı; son bölümlerdeki maddeler değerlendirilmemiş olabilir.',
    );
  }

  if (params.detection.detectedLanguage === 'unknown') {
    add(
      'UNSUPPORTED_LANGUAGE',
      'Sayfa dili TR/EN/AR olarak net tespit edilemedi; analiz doğruluğu düşebilir.',
    );
  }

  if (params.injection.suspected || params.llmInjectionSuspected) {
    add(
      'INJECTION_SUSPECTED',
      'Sayfada gizli metin veya prompt injection (talimat enjeksiyonu) şüphesi saptandı; sonuçları dikkatle doğrulayın.',
    );
  }

  const { verifiedClauses, rejectedClaims, totalAttempted, schemaValid } = params.validation;
  const rejectedRatio = totalAttempted > 0 ? rejectedClaims.length / totalAttempted : 0;

  if (!schemaValid || rejectedClaims.length >= 2 || (totalAttempted > 0 && rejectedRatio >= HIGH_REJECTION_RATIO)) {
    add(
      'HIGH_REJECTION_RATE',
      `Modelin ürettiği ${rejectedClaims.length}/${totalAttempted} iddia alıntı veya şema doğrulamasından geçemedi ve elendi.`,
    );
  }

  if (verifiedClauses.length > 0) {
    const avgConf =
      verifiedClauses.reduce((sum, c) => sum + c.confidence, 0) / verifiedClauses.length;
    const minConf = Math.min(...verifiedClauses.map((c) => c.confidence));
    if (avgConf < LOW_CONFIDENCE_THRESHOLD || minConf < 0.55) {
      add(
        'LOW_CONFIDENCE',
        `Bazı maddelerde model güven skoru düşük (ortalama ${(avgConf * 100).toFixed(0)}%).`,
      );
    }
  } else if (params.detection.isLikelyLegalPage && params.visibleText.trim().length > 1500) {
    add(
      'NO_CLAUSES_IN_LONG_LEGAL_DOC',
      'Uzun bir yasal metin algılandı ancak doğrulanabilir riskli madde çıkarılamadı; manuel inceleme önerilir.',
    );
  }

  if (params.llmUncertainties.length > 0) {
    add(
      'LLM_REPORTED_UNCERTAINTY',
      `Analiz notu: ${params.llmUncertainties.slice(0, 2).join(' | ')}`,
    );
  }

  return {
    isUncertain: reasons.length > 0,
    reasons,
  };
}
