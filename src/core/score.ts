import type {
  CategoryScoreDetail,
  ClauseCategory,
  RiskLevel,
  RiskScoreResult,
  Severity,
  VerifiedClause,
} from './types.js';

export const CATEGORY_WEIGHTS: Record<ClauseCategory, number> = {
  ARBITRATION_CLASS_WAIVER: 10,
  UNILATERAL_CHANGE: 9,
  DATA_SHARING_SALE: 9,
  AUTO_RENEWAL: 8,
  CANCELLATION_DIFFICULTY: 8,
  LIABILITY_LIMITATION: 7,
  ARBITRARY_TERMINATION: 7,
  CONTENT_LICENSE_TRANSFER: 6,
  FEES_PENALTIES: 6,
  JURISDICTION_LAW: 4,
};

export const SEVERITY_MULTIPLIERS: Record<Severity, number> = {
  low: 0.4,
  med: 0.7,
  high: 1.0,
};

const SCORE_SCALE_FACTOR = 2.0;

/**
 * Computes a deterministic 0–100 risk score from verified clauses only.
 * Per category, clauses are sorted descending and summed with 0.5^i decay
 * to prevent repetition spam while rewarding breadth and severity.
 */
export function calculateRiskScore(
  clauses: ReadonlyArray<Pick<VerifiedClause, 'category' | 'severity'>>,
): RiskScoreResult {
  if (clauses.length === 0) {
    return {
      score: 0,
      level: 'low',
      levelLabelTr: 'Düşük Risk',
      rawSum: 0,
      breakdown: [],
    };
  }

  const grouped = new Map<ClauseCategory, number[]>();
  for (const clause of clauses) {
    const base = CATEGORY_WEIGHTS[clause.category] * SEVERITY_MULTIPLIERS[clause.severity];
    const list = grouped.get(clause.category) ?? [];
    list.push(base);
    grouped.set(clause.category, list);
  }

  const breakdown: CategoryScoreDetail[] = [];
  let rawSum = 0;

  for (const [category, weights] of grouped.entries()) {
    weights.sort((a, b) => b - a);
    let catContribution = 0;
    for (let i = 0; i < weights.length; i++) {
      catContribution += (weights[i] ?? 0) * Math.pow(0.5, i);
    }
    const roundedContribution = Number(catContribution.toFixed(2));
    rawSum += catContribution;
    breakdown.push({
      category,
      clauseCount: weights.length,
      contribution: roundedContribution,
    });
  }

  breakdown.sort((a, b) => b.contribution - a.contribution);

  const score = Math.min(100, Math.max(0, Math.round(rawSum * SCORE_SCALE_FACTOR)));

  let level: RiskLevel = 'low';
  let levelLabelTr = 'Düşük Risk';
  if (score >= 75) {
    level = 'critical';
    levelLabelTr = 'Kritik Risk';
  } else if (score >= 50) {
    level = 'high';
    levelLabelTr = 'Yüksek Risk';
  } else if (score >= 25) {
    level = 'med';
    levelLabelTr = 'Orta Risk';
  }

  return {
    score,
    level,
    levelLabelTr,
    rawSum: Number(rawSum.toFixed(2)),
    breakdown,
  };
}
