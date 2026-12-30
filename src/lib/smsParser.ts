import { ExpenseBucket, ExpenseCategoryId, FinanceState } from '../types/finance';
import { round2, toLocalDateISO } from './format';
import { parseQuickExpenseInput } from './parser';

export interface AccountInput {
  name: string;
  last4?: string;
  currentBalance: number;
  creditLimit?: number;
  billingDay?: number;
  dueDay?: number;
  note?: string;
}

const LONG_DIGIT_RUN_RE = /(?:\d[\s-]?){12,19}/;
const SENSITIVE_TERM_RE = /\b(cvv|cvc|upi\s*pin|mpin|atm\s*pin|otp|password|netbanking)\b/i;

export function validateAccountMetadata(input: AccountInput): string | null {
  const name = input.name.trim();
  const note = (input.note ?? '').trim();

  if (!name || name.length > 60) {
    return 'Enter an account nickname between 1 and 60 characters.';
  }
  if (LONG_DIGIT_RUN_RE.test(name) || LONG_DIGIT_RUN_RE.test(note)) {
    return 'For safety, never enter full card or bank account numbers. Use the last 4 digits only.';
  }
  if (SENSITIVE_TERM_RE.test(name) || SENSITIVE_TERM_RE.test(note)) {
    return 'For safety, never store CVV, PIN, OTP, or banking passwords.';
  }
  if (input.last4 && !/^\d{4}$/.test(input.last4)) {
    return 'Last 4 digits must be exactly 4 numbers (e.g. 4821).';
  }
  if (!Number.isFinite(input.currentBalance)) {
    return 'Enter a valid numeric balance.';
  }
  if (input.creditLimit !== undefined && (!Number.isFinite(input.creditLimit) || input.creditLimit < 0)) {
    return 'Credit limit must be zero or positive.';
  }
  if (input.billingDay !== undefined && (input.billingDay < 1 || input.billingDay > 31)) {
    return 'Billing day must be between 1 and 31.';
  }
  if (input.dueDay !== undefined && (input.dueDay < 1 || input.dueDay > 31)) {
    return 'Due day must be between 1 and 31.';
  }
  return null;
}

export interface ParsedStatementItem {
  id: string;
  direction: 'debit' | 'credit';
  amount: number;
  title: string;
  date: string;
  categoryId: ExpenseCategoryId;
  bucket: ExpenseBucket;
  last4?: string;
  isDuplicate: boolean;
  rawLine: string;
}

function normalizeDateToken(raw: string, fallbackIso: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dmY = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmY) {
    const day = Number(dmY[1]);
    const month = Number(dmY[2]);
    let year = Number(dmY[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return fallbackIso;
}

function buildFingerprint(date: string, amount: number, title: string): string {
  const cleanTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${date}|${round2(amount)}|${cleanTitle}`;
}

export function parseSmsOrStatementLines(
  rawText: string,
  existingState: FinanceState,
  todayIso: string = toLocalDateISO()
): ParsedStatementItem[] {
  const existingKeys = new Set<string>();
  for (const exp of existingState.expenses) {
    existingKeys.add(buildFingerprint(exp.date, exp.amount, exp.title));
  }
  for (const dep of existingState.deposits) {
    existingKeys.add(buildFingerprint(dep.date, dep.amount, dep.note || 'Deposit'));
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedStatementItem[] = [];

  lines.forEach((line, idx) => {
    // 1) Try simple CSV row: date, description, amount[, debit|credit]
    if (line.includes(',') && !/\b(debited|credited|spent|received)\b/i.test(line)) {
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length >= 3) {
        const amtRaw = Number(cols[2].replace(/[₹,\s]/g, ''));
        if (Number.isFinite(amtRaw) && amtRaw !== 0) {
          const dirHint = (cols[3] ?? '').toLowerCase();
          const direction: 'debit' | 'credit' =
            dirHint.includes('cred') || dirHint.includes('in') || (dirHint === '' && amtRaw > 0 && /salary|credit|refund/i.test(cols[1]))
              ? 'credit'
              : 'debit';
          const amount = round2(Math.abs(amtRaw));
          const date = normalizeDateToken(cols[0], todayIso);
          const title = cols[1] || 'Imported transaction';
          const parsedQuick = parseQuickExpenseInput(`${amount} ${title}`);
          results.push({
            id: `imp_${idx}_${date}_${amount}`,
            direction,
            amount,
            title,
            date,
            categoryId: parsedQuick.categoryId,
            bucket: parsedQuick.bucket,
            isDuplicate: existingKeys.has(buildFingerprint(date, amount, title)),
            rawLine: line,
          });
          return;
        }
      }
    }

    // 2) Indian Bank / UPI SMS alert pattern
    const amountMatch = line.match(
      /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i
    );
    if (!amountMatch) return;
    const amount = round2(Number(amountMatch[1].replace(/,/g, '')));
    if (!Number.isFinite(amount) || amount <= 0) return;

    const direction: 'debit' | 'credit' =
      /\b(credited|received|deposited|refunded)\b/i.test(line) &&
      !/\b(debited|spent|paid|sent)\b/i.test(line)
        ? 'credit'
        : 'debit';

    const dateMatch = line.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b/);
    const date = dateMatch ? normalizeDateToken(dateMatch[1], todayIso) : todayIso;

    const last4Match = line.match(/(?:xx+|x+|\*{2,}|a\/c\s*ending|card\s*ending)\s*(\d{4})\b/i);
    const merchantMatch = line.match(
      /\b(?:to|at|from|info[:\s]+)\s*([A-Za-z0-9 &.'_-]{2,40}?)(?:\s+(?:on|ref|utr|upi|avl|bal|using|via)\b|[.,;]|$)/i
    );
    const rawTitle = merchantMatch?.[1]?.trim() || (direction === 'credit' ? 'UPI / Bank Credit' : 'UPI / Bank Debit');
    const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);
    const parsedQuick = parseQuickExpenseInput(`${amount} ${title}`);

    results.push({
      id: `imp_${idx}_${date}_${amount}`,
      direction,
      amount,
      title,
      date,
      categoryId: parsedQuick.categoryId,
      bucket: parsedQuick.bucket,
      last4: last4Match?.[1],
      isDuplicate: existingKeys.has(buildFingerprint(date, amount, title)),
      rawLine: line,
    });
  });

  return results;
}
