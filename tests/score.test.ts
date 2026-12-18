import { describe, expect, it } from 'vitest';
import { calculateRiskScore } from '../src/core/score.js';

describe('calculateRiskScore (deterministic scorer)', () => {
  it('returns 0 and low risk for empty clauses', () => {
    const res = calculateRiskScore([]);
    expect(res.score).toBe(0);
    expect(res.level).toBe('low');
    expect(res.breakdown).toEqual([]);
  });

  it('ranks high-weight high-severity clauses strictly higher than low ones', () => {
    const low = calculateRiskScore([{ category: 'JURISDICTION_LAW', severity: 'low' }]);
    const high = calculateRiskScore([{ category: 'ARBITRATION_CLASS_WAIVER', severity: 'high' }]);
    expect(high.score).toBeGreaterThan(low.score);
  });

  it('applies diminishing returns for repeated clauses in the same category and clips at 100', () => {
    const single = calculateRiskScore([{ category: 'AUTO_RENEWAL', severity: 'high' }]);
    const double = calculateRiskScore([
      { category: 'AUTO_RENEWAL', severity: 'high' },
      { category: 'AUTO_RENEWAL', severity: 'high' },
    ]);
    expect(double.score).toBeGreaterThan(single.score);
    expect(double.score).toBeLessThan(single.score * 2);

    const saturated = calculateRiskScore([
      { category: 'ARBITRATION_CLASS_WAIVER', severity: 'high' },
      { category: 'UNILATERAL_CHANGE', severity: 'high' },
      { category: 'DATA_SHARING_SALE', severity: 'high' },
      { category: 'AUTO_RENEWAL', severity: 'high' },
      { category: 'CANCELLATION_DIFFICULTY', severity: 'high' },
      { category: 'LIABILITY_LIMITATION', severity: 'high' },
      { category: 'ARBITRARY_TERMINATION', severity: 'high' },
      { category: 'CONTENT_LICENSE_TRANSFER', severity: 'high' },
      { category: 'FEES_PENALTIES', severity: 'high' },
    ]);
    expect(saturated.score).toBe(100);
    expect(saturated.level).toBe('critical');
  });
});
