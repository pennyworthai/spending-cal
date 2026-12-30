import { FinanceState } from '../types/finance';
import { getCategoryMeta } from './calculator';
import { formatINR } from './format';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @)
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildTransactionsCsv(state: FinanceState): string {
  const streamMap = new Map(state.incomeStreams.map((s) => [s.id, s.name]));
  const rows: string[][] = [
    [
      'Type',
      'Date',
      'Title / Stream',
      'Bucket',
      'Category',
      'Status',
      'Funding Source',
      'Credit Due Date',
      'Amount (INR)',
      'Formatted',
    ],
  ];

  for (const dep of state.deposits) {
    rows.push([
      'Income',
      dep.date,
      dep.note ? `${streamMap.get(dep.streamId) ?? 'Income'} — ${dep.note}` : streamMap.get(dep.streamId) ?? 'Income',
      '50/25/15/10 Split',
      'Take-Home Deposit',
      'Received',
      'Bank',
      '',
      dep.amount.toFixed(2),
      formatINR(dep.amount),
    ]);
  }

  for (const exp of state.expenses) {
    rows.push([
      'Expense',
      exp.date,
      exp.title,
      exp.bucket === 'needs' ? 'Needs (50%)' : 'Enjoyment (10%)',
      getCategoryMeta(exp.categoryId).label,
      exp.entryStatus === 'planned' ? 'Planned' : 'Spent',
      exp.fundingSource === 'credit_card'
        ? 'Credit Card'
        : exp.fundingSource === 'emergency_bridge'
          ? 'Emergency Bridge'
          : 'Bank/Cash',
      exp.creditDueDate ?? '',
      (-exp.amount).toFixed(2),
      formatINR(exp.amount),
    ]);
  }

  for (const inv of state.investmentEntries ?? []) {
    rows.push([
      'Investment',
      inv.date,
      inv.note ? `${inv.assetNameSnapshot} — ${inv.note}` : inv.assetNameSnapshot,
      'Investment',
      inv.assetNameSnapshot,
      'Invested',
      inv.fundingSource === 'external'
        ? 'Extra Outside Cash'
        : inv.fundingSource === 'needs'
          ? 'Needs Pool'
          : inv.fundingSource === 'enjoyment'
            ? 'Enjoyment Pool'
            : inv.fundingSource === 'emergency'
              ? 'Emergency Shield'
              : 'Investment Pool',
      '',
      inv.amount.toFixed(2),
      formatINR(inv.amount),
    ]);
  }

  // UTF-8 BOM for clean Excel rendering of ₹ symbol
  return '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function buildBackupJson(state: FinanceState): string {
  return JSON.stringify(
    {
      app: 'RupeeFlow',
      exportedAt: new Date().toISOString(),
      state,
    },
    null,
    2
  );
}

export function parseImportedBackup(raw: string): FinanceState {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON backup format.');
  }
  const candidate =
    'state' in parsed && parsed.state && typeof parsed.state === 'object'
      ? (parsed.state as Partial<FinanceState>)
      : (parsed as Partial<FinanceState>);

  if (
    !candidate.cycle ||
    !Array.isArray(candidate.incomeStreams) ||
    !Array.isArray(candidate.deposits) ||
    !Array.isArray(candidate.expenses) ||
    !Array.isArray(candidate.investmentAssets) ||
    !candidate.emergency
  ) {
    throw new Error('Backup file is missing required RupeeFlow financial sections.');
  }

  return candidate as FinanceState;
}
