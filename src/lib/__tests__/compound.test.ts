import { describe, expect, it } from 'vitest';
import { calculateCompoundProjection } from '../compound';

describe('calculateCompoundProjection', () => {
  it('computes linear contributions accurately when return is 0%', () => {
    const points = calculateCompoundProjection({
      monthlyContribution: 10000,
      annualReturnPercent: 0,
      years: 5,
      annualStepUpPercent: 0,
      startingCorpus: 50000,
    });
    const last = points[points.length - 1];
    expect(last.year).toBe(5);
    expect(last.totalContributed).toBe(50000 + 10000 * 60);
    expect(last.totalValue).toBe(650000);
    expect(last.gains).toBe(0);
  });

  it('compounds positive returns with annual step-up', () => {
    const points = calculateCompoundProjection({
      monthlyContribution: 25000,
      annualReturnPercent: 12,
      years: 10,
      annualStepUpPercent: 10,
      startingCorpus: 100000,
    });
    expect(points).toHaveLength(11);
    const last = points[10];
    expect(last.totalValue).toBeGreaterThan(last.totalContributed);
    expect(Number((last.totalValue - last.totalContributed).toFixed(2))).toBe(last.gains);
  });
});
