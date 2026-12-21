import { describe, expect, it } from 'vitest';
import {
  closeCurrentCycleAndSweep,
  computeDashboardMetrics,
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
});
