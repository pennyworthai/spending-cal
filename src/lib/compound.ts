import { round2 } from './format';

export interface ProjectionPoint {
  year: number;
  totalContributed: number;
  totalValue: number;
  gains: number;
}

export interface ProjectionOptions {
  monthlyContribution: number;
  annualReturnPercent: number;
  years: number;
  annualStepUpPercent?: number;
  startingCorpus?: number;
}

/**
 * Simulates monthly compounding with optional annual step-up percentage.
 */
export function calculateCompoundProjection(options: ProjectionOptions): ProjectionPoint[] {
  const years = Math.max(1, Math.min(40, Math.round(options.years)));
  const monthlyRate = Math.max(0, options.annualReturnPercent) / 100 / 12;
  const stepUpRate = Math.max(0, options.annualStepUpPercent ?? 0) / 100;
  let balance = Math.max(0, round2(options.startingCorpus ?? 0));
  let contributed = balance;
  let currentMonthlySip = Math.max(0, options.monthlyContribution);

  const points: ProjectionPoint[] = [
    {
      year: 0,
      totalContributed: round2(contributed),
      totalValue: round2(balance),
      gains: 0,
    },
  ];

  for (let yr = 1; yr <= years; yr++) {
    for (let m = 1; m <= 12; m++) {
      balance = (balance + currentMonthlySip) * (1 + monthlyRate);
      contributed += currentMonthlySip;
    }
    const roundedBalance = round2(balance);
    const roundedContributed = round2(contributed);
    points.push({
      year: yr,
      totalContributed: roundedContributed,
      totalValue: roundedBalance,
      gains: round2(roundedBalance - roundedContributed),
    });
    currentMonthlySip = currentMonthlySip * (1 + stepUpRate);
  }

  return points;
}
