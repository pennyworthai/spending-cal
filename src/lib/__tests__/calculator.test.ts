import { describe, expect, it } from 'vitest';
import {
  closeCurrentCycleAndSweep,
  computeDashboardMetrics,
  computeHistoryRollups,
  computePortfolioSummary,
  splitDepositBase,
} from '../calculator';
import { buildBackupJson, buildTransactionsCsv, parseImportedBackup } from '../export';
import { createDefaultState } from '../storage';

describe('50/25/15/10 financial engine', () => {
  it('splits deposit amounts cleanly to the exact rupee/paise', () => {
    const split = splitDepositBase(1001.33);
    const total = Number(
      (split.needs + split.investmentBase + split.rawEmergency15 + split.enjoyment).toFixed(2)
    );
    expect(total).toBe(1001.33);
    expect(split.needs).toBe(500.67);
    expect(split.investmentBase).toBe(250.33);
    expect(split.rawEmergency15).toBe(150.2);
    expect(split.enjoyment).toBe(100.13);
  });

  it('redirects 15% Emergency overflow into Investments once 3-month shield is funded', () => {
    const state = createDefaultState(new Date('2026-12-01T10:00:00'));
    // Target = 3 * 20,000 = 60,000; starting = 55,000 -> gap = 5,000
    state.emergency = {
      startingBalance: 55000,
      monthlyNeedsBaseline: 20000,
      targetMonths: 3,
    };
    state.deposits = [
      {
        id: 'd1',
        streamId: 'stream_freelance',
        amount: 100000, // raw 15% = 15,000 -> 5,000 fills Emergency, 10,000 overflows to Invest!
        note: 'Big project',
        date: '2026-12-05',
        createdAt: '2026-12-05T10:00:00Z',
        checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
      },
      {
        id: 'd2',
        streamId: 'stream_retainer',
        amount: 40000, // Emergency already full -> 40% (16,000) to Invest, 0 to Emergency!
        note: 'Retainer',
        date: '2026-12-10',
        createdAt: '2026-12-10T10:00:00Z',
        checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
      },
    ];

    const metrics = computeDashboardMetrics(state, '2026-12-15');
    expect(metrics.emergencyTarget).toBe(60000);
    expect(metrics.emergencyCurrentBalance).toBe(60000);
    expect(metrics.isEmergencyFunded).toBe(true);
    expect(metrics.activeRuleRatios).toEqual({
      needs: 50,
      investment: 40,
      emergency: 0,
      enjoyment: 10,
    });

    // Deposit 1: 25,000 base + 10,000 overflow = 35,000
    expect(metrics.depositAllocations['d1'].emergencyAllocated).toBe(5000);
    expect(metrics.depositAllocations['d1'].emergencyOverflowToInvestment).toBe(10000);
    expect(metrics.depositAllocations['d1'].investmentTotal).toBe(35000);
    expect(metrics.depositAllocations['d1'].emergencyFulfilledOnThisDeposit).toBe(true);

    // Deposit 2: 10,000 base + 6,000 overflow = 16,000
    expect(metrics.depositAllocations['d2'].emergencyAllocated).toBe(0);
    expect(metrics.depositAllocations['d2'].investmentTotal).toBe(16000);
    expect(metrics.allocatedInvestmentTotal).toBe(51000);
  });

  it('deducts fixed bills upfront without double counting when marked paid, and computes Daily Safe-to-Spend', () => {
    const state = createDefaultState(new Date('2026-12-01T10:00:00'));
    state.cycle = {
      id: 'c1',
      label: 'Dec 2026',
      startDate: '2026-12-01',
      targetEndDate: '2026-12-20',
    };
    state.deposits = [
      {
        id: 'd1',
        streamId: 'stream_freelance',
        amount: 60000, // 30k Needs, 15k Invest, 9k Emg, 6k Enjoy
        note: '',
        date: '2026-12-01',
        createdAt: '2026-12-01T10:00:00Z',
        checklistDone: { investment: true, emergency: true, needs: true, enjoyment: true },
      },
    ];
    state.fixedBills = [
      { id: 'b1', name: 'Rent', amount: 15000, dueDay: 5, paidInCycle: false, active: true },
      { id: 'b2', name: 'Wi-Fi', amount: 1000, dueDay: 8, paidInCycle: true, active: true },
    ];
    state.expenses = [
      {
        id: 'e1',
        amount: 4000,
        title: 'Groceries',
        categoryId: 'groceries',
        bucket: 'needs',
        date: '2026-12-11',
        createdAt: '2026-12-11T10:00:00Z',
      },
      {
        id: 'e2',
        amount: 1000,
        title: 'Dining out',
        categoryId: 'dining_out',
        bucket: 'enjoyment',
        date: '2026-12-11',
        createdAt: '2026-12-11T10:00:00Z',
      },
    ];

    // Today = Dec 11 -> Dec 11..20 inclusive = 10 days remaining
    const metrics = computeDashboardMetrics(state, '2026-12-11');
    expect(metrics.fixedBillsTotal).toBe(16000);
    expect(metrics.remainingDailyNeeds).toBe(10000); // 30,000 - 16,000 - 4,000
    expect(metrics.remainingEnjoyment).toBe(5000); // 6,000 - 1,000
    expect(metrics.daysRemaining).toBe(10);
    expect(metrics.dailySafeNeeds).toBe(1000);
    expect(metrics.dailySafeEnjoyment).toBe(500);
    expect(metrics.dailySafeTotal).toBe(1500);
  });

  it('warns on overspending without auto-borrowing and sweeps leftovers on cycle close', () => {
    const state = createDefaultState(new Date('2026-12-01T10:00:00'));
    state.emergency = {
      startingBalance: 70000,
      monthlyNeedsBaseline: 25000,
      targetMonths: 3, // Target 75,000 -> gap 5,000
    };
    state.deposits = [
      {
        id: 'd1',
        streamId: 'stream_freelance',
        amount: 20000, // Needs 10k, Invest 5k, Emg 3k (new Emg = 73k, gap left = 2k), Enjoy 2k
        note: '',
        date: '2026-12-02',
        createdAt: '2026-12-02T10:00:00Z',
        checklistDone: { investment: true, emergency: true, needs: true, enjoyment: true },
      },
    ];
    state.expenses = [
      {
        id: 'e1',
        amount: 6000,
        title: 'Groceries & Transit',
        categoryId: 'groceries',
        bucket: 'needs',
        date: '2026-12-10',
        createdAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'e2',
        amount: 2500,
        title: 'Weekend trip',
        categoryId: 'entertainment',
        bucket: 'enjoyment',
        date: '2026-12-12',
        createdAt: '2026-12-12T10:00:00Z',
      },
    ];

    const beforeClose = computeDashboardMetrics(state, '2026-12-31');
    expect(beforeClose.remainingDailyNeeds).toBe(4000);
    expect(beforeClose.remainingEnjoyment).toBe(-500);
    expect(beforeClose.enjoymentOverspend).toBe(500);
    // Needs leftover is NOT reduced by Enjoyment overspend (no auto-borrowing)
    expect(beforeClose.sweepPreview.totalSweepable).toBe(4000);
    expect(beforeClose.sweepPreview.toEmergency).toBe(2000);
    expect(beforeClose.sweepPreview.toInvestment).toBe(2000);

    const closed = closeCurrentCycleAndSweep(state, 'Jan 2027 Cycle', '2026-12-31');
    expect(closed.deposits).toHaveLength(0);
    expect(closed.expenses).toHaveLength(0);
    expect(closed.emergency.startingBalance).toBe(75000);
    expect(closed.cumulativeInvestedTotal).toBe(7000); // 5,000 allocated + 2,000 swept
    expect(closed.closedCycles).toHaveLength(1);
    expect(closed.closedCycles[0].archivedDetails?.deposits).toHaveLength(1);
    expect(closed.closedCycles[0].archivedDetails?.expenses).toHaveLength(2);
  });

  it('escapes spreadsheet formulas in CSV and round-trips JSON backups', () => {
    const state = createDefaultState(new Date('2026-12-01T10:00:00'));
    state.expenses.push({
      id: 'e1',
      amount: 120,
      title: '=HYPERLINK("bad")',
      categoryId: 'other',
      bucket: 'needs',
      date: '2026-12-10',
      createdAt: '2026-12-10T10:00:00Z',
    });

    const csv = buildTransactionsCsv(state);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=HYPERLINK");

    const json = buildBackupJson(state);
    const restored = parseImportedBackup(json);
    expect(restored.expenses[0].title).toBe('=HYPERLINK("bad")');
  });

  it('tracks Yesterday/Today/Tomorrow planned items, ₹0 bank balance with Credit Card due date, and Where Your Money Went analytics', () => {
    const state = createDefaultState(new Date('2026-12-21T10:00:00'));
    state.cycle = {
      id: 'c1',
      label: 'Dec 2026',
      startDate: '2026-12-01',
      targetEndDate: '2026-12-30',
    };
    state.expenses = [
      {
        id: 'e_yest',
        amount: 200,
        title: 'Unknown leak',
        categoryId: 'untracked',
        bucket: 'enjoyment',
        date: '2026-12-20',
        entryStatus: 'spent',
        fundingSource: 'credit_card',
        creditDueDate: '2027-01-05',
        createdAt: '2026-12-20T20:00:00Z',
      },
      {
        id: 'e_tom',
        amount: 600,
        title: 'Milk & groceries tomorrow',
        categoryId: 'groceries',
        bucket: 'needs',
        date: '2026-12-22',
        entryStatus: 'planned',
        fundingSource: 'bank',
        createdAt: '2026-12-21T10:00:00Z',
      },
    ];
    state.bridges = [
      {
        id: 'br1',
        source: 'credit_card',
        label: 'Unknown leak',
        amount: 200,
        borrowedDate: '2026-12-20',
        dueDate: '2027-01-05',
        repaid: false,
        expenseId: 'e_yest',
        createdAt: '2026-12-20T20:00:00Z',
      },
    ];

    const metrics = computeDashboardMetrics(state, '2026-12-21');
    expect(metrics.isZeroBalanceDrySpell).toBe(true);
    expect(metrics.bankAvailableTotal).toBe(0); // Bank balance kept cleanly at ₹0
    expect(metrics.yesterdaySpent).toBe(200);
    expect(metrics.todaySpent).toBe(0);
    expect(metrics.tomorrowPlanned).toBe(600);
    expect(metrics.pendingBridgeTotal).toBe(200);
    expect(metrics.earliestDueBridge?.dueDate).toBe('2027-01-05');
    expect(metrics.untrackedTotal).toBe(200);
    expect(metrics.untrackedPercent).toBe(100);
    expect(metrics.microSpendsCount).toBe(1);
    expect(metrics.microSpendsTotal).toBe(200);
  });

  it('tracks Day +2 / upcoming planned totals separately from planned Credit Card / Bridge items', () => {
    const state = createDefaultState(new Date('2026-12-21T10:00:00'));
    state.cycle = {
      id: 'c1',
      label: 'Dec 2026',
      startDate: '2026-12-01',
      targetEndDate: '2026-12-30', // Dec 21..30 inclusive = 10 days
    };
    state.deposits = [
      {
        id: 'd1',
        streamId: 'stream_freelance',
        amount: 20000, // 10,000 Needs, 2,000 Enjoy -> 1,200/day Safe-to-Spend
        note: '',
        date: '2026-12-01',
        createdAt: '2026-12-01T10:00:00Z',
        checklistDone: { investment: true, emergency: true, needs: true, enjoyment: true },
      },
    ];
    state.expenses = [
      {
        id: 'e_tmrw_bank',
        amount: 1000,
        title: 'Groceries tomorrow',
        categoryId: 'groceries',
        bucket: 'needs',
        date: '2026-12-22',
        entryStatus: 'planned',
        fundingSource: 'bank',
        createdAt: '2026-12-21T10:00:00Z',
      },
      {
        id: 'e_day2_card',
        amount: 1500,
        title: 'Flight booking card',
        categoryId: 'entertainment',
        bucket: 'enjoyment',
        date: '2026-12-23',
        entryStatus: 'planned',
        fundingSource: 'credit_card',
        creditDueDate: '2027-01-10',
        createdAt: '2026-12-21T11:00:00Z',
      },
    ];

    const metrics = computeDashboardMetrics(state, '2026-12-21');
    expect(metrics.dayAfterDate).toBe('2026-12-23');
    expect(metrics.tomorrowPlanned).toBe(1000);
    expect(metrics.dayAfterPlanned).toBe(1500);
    expect(metrics.upcomingPlannedTotal).toBe(2500);
    expect(metrics.tomorrowBankPlannedNeeds).toBe(1000);
    expect(metrics.tomorrowBankPlannedEnjoyment).toBe(0);
    // Safe after tomorrow deducts ONLY bank planned Needs (10k - 1k = 9k / 10 = 900) + Enjoy (2k / 10 = 200) = 1,100
    expect(metrics.dailySafeAfterTomorrow).toBe(1100);
  });

  it('aggregates Yearly & Monthly history rollups across active cycle, archived cycles, and legacy summary-only cycles', () => {
    const state = createDefaultState(new Date('2026-12-21T10:00:00'));
    state.deposits = [
      {
        id: 'd_dec',
        streamId: 'stream_freelance',
        amount: 10000,
        note: '',
        date: '2026-12-21',
        createdAt: '2026-12-21T10:00:00Z',
        checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
      },
    ];
    state.expenses = [
      {
        id: 'e_dec_1',
        amount: 500,
        title: 'Groceries',
        categoryId: 'groceries',
        bucket: 'needs',
        date: '2026-12-21',
        entryStatus: 'spent',
        fundingSource: 'bank',
        createdAt: '2026-12-21T11:00:00Z',
      },
      {
        id: 'e_dec_leak',
        amount: 200,
        title: 'Cash leak',
        categoryId: 'untracked',
        bucket: 'enjoyment',
        date: '2026-12-21',
        entryStatus: 'spent',
        fundingSource: 'bank',
        createdAt: '2026-12-21T12:00:00Z',
      },
    ];
    state.closedCycles = [
      {
        id: 'c_nov',
        label: 'Nov 2026 Cycle',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        totalIncome: 30000,
        allocated: { needs: 15000, investment: 7500, emergency: 4500, enjoyment: 3000 },
        spentNeeds: 12000,
        spentEnjoyment: 2500,
        sweptToEmergency: 3500,
        sweptToInvestment: 0,
        closedAt: '2026-11-30T23:59:00Z',
        archivedDetails: {
          deposits: [
            {
              id: 'd_nov',
              streamId: 'stream_freelance',
              amount: 30000,
              note: '',
              date: '2026-11-05',
              createdAt: '2026-11-05T10:00:00Z',
              checklistDone: { investment: true, emergency: true, needs: true, enjoyment: true },
            },
          ],
          expenses: [
            {
              id: 'e_nov_1',
              amount: 12000,
              title: 'Rent',
              categoryId: 'utilities_health',
              bucket: 'needs',
              date: '2026-11-06',
              entryStatus: 'spent',
              fundingSource: 'bank',
              createdAt: '2026-11-06T10:00:00Z',
            },
            {
              id: 'e_nov_2',
              amount: 2500,
              title: 'Concert',
              categoryId: 'entertainment',
              bucket: 'enjoyment',
              date: '2026-11-18',
              entryStatus: 'spent',
              fundingSource: 'bank',
              createdAt: '2026-11-18T10:00:00Z',
            },
          ],
        },
      },
      {
        id: 'c_2025',
        label: 'Dec 2025 Cycle',
        startDate: '2025-12-01',
        endDate: '2025-12-31',
        totalIncome: 50000,
        allocated: { needs: 25000, investment: 12500, emergency: 7500, enjoyment: 5000 },
        spentNeeds: 20000,
        spentEnjoyment: 4000,
        sweptToEmergency: 6000,
        sweptToInvestment: 0,
        closedAt: '2025-12-31T23:59:00Z',
      },
    ];

    const rollups = computeHistoryRollups(state);
    expect(rollups.byYear.map((y) => y.periodKey)).toEqual(['2026', '2025']);
    expect(rollups.byYear[0].income).toBe(40000);
    expect(rollups.byYear[0].spent).toBe(15200);
    expect(rollups.byYear[0].spentNeeds).toBe(12500);
    expect(rollups.byYear[0].spentEnjoyment).toBe(2500);
    expect(rollups.byYear[0].untracked).toBe(200);
    expect(rollups.byYear[1].income).toBe(50000);
    expect(rollups.byYear[1].spent).toBe(24000);
    expect(rollups.byMonth.map((m) => m.periodKey)).toEqual(['2026-12', '2026-11', '2025-12']);
  });

  it('increases all 4 fund buckets proportionally on each added deposit and subtracts expenses only from their assigned bucket', () => {
    const state = createDefaultState(new Date('2026-12-22T10:00:00'));
    state.cycle = {
      id: 'c1',
      label: 'Dec 2026 Cycle',
      startDate: '2026-12-01',
      targetEndDate: '2026-12-31', // Dec 22..31 inclusive = 10 days
    };
    state.deposits = [
      {
        id: 'd1',
        streamId: 'stream_freelance',
        amount: 10000,
        note: '',
        date: '2026-12-22',
        createdAt: '2026-12-22T08:00:00Z',
        checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
      },
    ];
    state.expenses = [
      {
        id: 'e1',
        amount: 100,
        title: 'Shopping & Lifestyle',
        categoryId: 'shopping',
        bucket: 'enjoyment',
        date: '2026-12-22',
        entryStatus: 'spent',
        fundingSource: 'bank',
        createdAt: '2026-12-22T09:35:00Z',
      },
    ];

    const m1 = computeDashboardMetrics(state, '2026-12-22');
    expect(m1.allocatedNeeds).toBe(5000);
    expect(m1.allocatedInvestmentTotal).toBe(2500);
    expect(m1.allocatedEmergency).toBe(1500);
    expect(m1.allocatedEnjoyment).toBe(1000);
    expect(m1.remainingDailyNeeds).toBe(5000);
    expect(m1.remainingEnjoyment).toBe(900);
    expect(m1.bankAvailableTotal).toBe(5900);
    expect(m1.dailySafeTotal).toBe(590);

    // Adding ₹2,000 more cash increases ALL 4 fund buckets by 50/25/15/10
    state.deposits.push({
      id: 'd2',
      streamId: 'stream_freelance',
      amount: 2000,
      note: 'Side payout',
      date: '2026-12-22',
      createdAt: '2026-12-22T10:00:00Z',
      checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
    });

    const m2 = computeDashboardMetrics(state, '2026-12-22');
    expect(m2.allocatedNeeds).toBe(6000);
    expect(m2.allocatedInvestmentTotal).toBe(3000);
    expect(m2.allocatedEmergency).toBe(1800);
    expect(m2.allocatedEnjoyment).toBe(1200);
    expect(m2.remainingDailyNeeds).toBe(6000);
    expect(m2.remainingEnjoyment).toBe(1100);
    expect(m2.bankAvailableTotal).toBe(7100);
    expect(m2.dailySafeTotal).toBe(710);
  });

  it('supports custom ruleConfig ratios, per-deposit customSplit overrides, and falls back safely on invalid totals', () => {
    const state = createDefaultState(new Date('2026-12-01T10:00:00'));
    state.ruleConfig = { needs: 40, investment: 35, emergency: 15, enjoyment: 10 };
    state.emergency = {
      startingBalance: 0,
      monthlyNeedsBaseline: 10000,
      targetMonths: 3, // 30,000 target
    };
    state.deposits = [
      {
        id: 'd_auto',
        streamId: 'stream_freelance',
        amount: 10000, // 4000 / 3500 / 1500 / 1000
        note: '',
        date: '2026-12-05',
        createdAt: '2026-12-05T10:00:00Z',
        checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
      },
      {
        id: 'd_custom',
        streamId: 'stream_retainer',
        amount: 5000,
        note: 'Custom override',
        date: '2026-12-10',
        createdAt: '2026-12-10T10:00:00Z',
        checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
        customSplit: { needs: 2000, investment: 2000, emergency: 500, enjoyment: 500 },
      },
      {
        id: 'd_bad_custom',
        streamId: 'stream_side',
        amount: 1000,
        note: 'Bad sum falls back to ruleConfig',
        date: '2026-12-12',
        createdAt: '2026-12-12T10:00:00Z',
        checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
        customSplit: { needs: 999, investment: 999, emergency: 0, enjoyment: 0 },
      },
    ];

    const m = computeDashboardMetrics(state, '2026-12-15');
    expect(m.depositAllocations['d_auto'].needs).toBe(4000);
    expect(m.depositAllocations['d_auto'].investmentTotal).toBe(3500);
    expect(m.depositAllocations['d_custom'].isCustomSplit).toBe(true);
    expect(m.depositAllocations['d_custom'].investmentTotal).toBe(2000);
    expect(m.depositAllocations['d_bad_custom'].isCustomSplit).toBe(false);
    expect(m.depositAllocations['d_bad_custom'].needs).toBe(400);
    expect(m.allocatedNeeds).toBe(6400);
    expect(m.allocatedInvestmentTotal).toBe(5850);
    expect(m.allocatedEmergency).toBe(2150);
    expect(m.allocatedEnjoyment).toBe(1600);
  });

  it('tracks itemized extra ETF buys (external/needs/emergency/pool), manual bucketAdjustments, bankBalanceAnchor, and 23% / 0% asset split guards', () => {
    const state = createDefaultState(new Date('2026-12-30T10:00:00'));
    state.cycle = {
      id: 'c_dec',
      label: 'Dec 2026 Cycle',
      startDate: '2026-12-01',
      targetEndDate: '2026-12-31',
    };
    state.deposits = [
      {
        id: 'd1',
        streamId: 'stream_freelance',
        amount: 3300, // 1650 Needs, 825 Invest, 495 Emg, 330 Enjoy
        note: '',
        date: '2026-12-30',
        createdAt: '2026-12-30T07:38:00Z',
        checklistDone: { investment: false, emergency: false, needs: false, enjoyment: false },
      },
    ];
    state.investmentAssets = [
      { id: 'asset_index', name: 'Index', shortName: 'Index', percent: 0, expectedCagr: 12, color: '#047857' },
      { id: 'asset_etf', name: 'ETF', shortName: 'ETF', percent: 23, expectedCagr: 12, color: '#2563EB' },
    ];
    state.investmentEntries = [
      {
        id: 'inv_extra',
        assetId: 'asset_etf',
        assetNameSnapshot: 'ETF',
        amount: 2000,
        date: '2026-12-30',
        note: 'Extra ETF buy',
        fundingSource: 'external',
        createdAt: '2026-12-30T08:00:00Z',
      },
      {
        id: 'inv_needs',
        assetId: 'asset_etf',
        assetNameSnapshot: 'ETF',
        amount: 250,
        date: '2026-12-30',
        note: 'Moved from Needs',
        fundingSource: 'needs',
        createdAt: '2026-12-30T08:05:00Z',
      },
    ];
    state.bucketAdjustments = { needs: 0, investment: 500, emergency: 0, enjoyment: -50 };
    state.bankBalanceAnchor = { amount: 3500, updatedAt: '2026-12-30T09:00:00Z' };

    const m = computeDashboardMetrics(state, '2026-12-30');
    expect(m.assetSplitSumPercent).toBe(23);
    const etf = m.assetAllocations.find((a) => a.asset.id === 'asset_etf')!;
    expect(etf.effectivePercent).toBe(100);
    expect(etf.targetAmount).toBe(1325); // 825 auto + 500 manual
    expect(etf.actualAmount).toBe(2250); // 2000 external + 250 needs
    expect(etf.entryCount).toBe(2);
    expect(m.extraInvestedOutsidePool).toBe(2000);
    expect(m.totalActualInvestedCycle).toBe(2250);
    expect(m.remainingDailyNeeds).toBe(1400); // 1650 - 250 from needs
    expect(m.remainingEnjoyment).toBe(280); // 330 - 50 manual
    expect(m.uninvestedPoolRemaining).toBe(1325);
    expect(m.expectedBankCash).toBe(3005); // 1400 + 280 + 0 bills + 1325 uninvested pool
    expect(m.bankCashDiff).toBe(495);

    // Close cycle archives investmentEntries and resets bucketAdjustments
    const closed = closeCurrentCycleAndSweep(state, 'Jan 2027 Cycle', '2026-12-31');
    expect(closed.investmentEntries).toHaveLength(0);
    expect(closed.bucketAdjustments).toEqual({ needs: 0, investment: 0, emergency: 0, enjoyment: 0 });
    expect(closed.closedCycles[0].archivedDetails?.investmentEntries).toHaveLength(2);
    expect(closed.cumulativeInvestedTotal).toBe(2250 + m.sweepPreview.toInvestment);

    // 0% total guard: no NaN or division by zero
    state.investmentAssets = state.investmentAssets.map((a) => ({ ...a, percent: 0 }));
    const mZero = computeDashboardMetrics(state, '2026-12-30');
    expect(mZero.assetAllocations.every((a) => a.targetAmount === 0 && Number.isFinite(a.effectivePercent))).toBe(true);
  });

  it('includes live ₹1,730 mutual fund extra buy immediately inside Portfolio Summary and calculates manual market gain/loss without double counting', () => {
    const state = createDefaultState(new Date('2026-12-30T10:00:00'));
    state.investmentEntries = [
      {
        id: 'mf_1730',
        assetId: 'asset_index',
        assetNameSnapshot: 'Index / Mutual Funds (SIP)',
        amount: 1730,
        date: '2026-12-30',
        note: '',
        fundingSource: 'external',
        createdAt: '2026-12-30T09:01:47Z',
      },
    ];

    const summary = computePortfolioSummary(state);
    expect(summary.totalActualInvestedCycle).toBe(1730);
    expect(summary.totalPortfolioInvested).toBe(1730);
    expect(summary.totalCurrentValue).toBe(1730);
    expect(summary.totalUnrealizedGain).toBe(0);

    const mf = summary.holdings.find((h) => h.assetId === 'asset_index')!;
    expect(mf.allTimeInvested).toBe(1730);
    expect(mf.holdingSharePercent).toBe(100);

    // Optional manual current market value shows unrealized P&L accurately
    state.investmentAssets = state.investmentAssets.map((a) =>
      a.id === 'asset_index'
        ? { ...a, manualCurrentValue: 1903, valueUpdatedAt: '2026-12-30T10:00:00Z' }
        : a
    );
    const updated = computePortfolioSummary(state);
    expect(updated.totalCurrentValue).toBe(1903);
    expect(updated.totalUnrealizedGain).toBe(173);
    expect(updated.totalGainPercent).toBe(10);
  });
});
