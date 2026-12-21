import { ExpenseBucket, ExpenseCategoryId } from '../types/finance';
import { EXPENSE_CATEGORIES, getCategoryMeta } from './calculator';
import { round2 } from './format';

export interface ParsedQuickExpense {
  amount: number | null;
  title: string;
  categoryId: ExpenseCategoryId;
  bucket: ExpenseBucket;
}

/**
 * Parses quick mobile expense strings like:
 * - "180 coffee"
 * - "₹1,250 groceries bigbasket"
 * - "450 zomato dinner"
 * - "lunch 140"
 */
export function parseQuickExpenseInput(raw: string): ParsedQuickExpense {
  const cleaned = raw.trim();
  if (!cleaned) {
    return {
      amount: null,
      title: '',
      categoryId: 'groceries',
      bucket: 'needs',
    };
  }

  // Extract first monetary number (supports commas like 1,250.50 and optional currency prefix)
  const amountRegex = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i;
  const match = cleaned.match(amountRegex);

  let amount: number | null = null;
  let remainingText = cleaned;

  if (match && match[1]) {
    const parsedNum = Number(match[1].replace(/,/g, ''));
    if (Number.isFinite(parsedNum) && parsedNum > 0) {
      amount = round2(parsedNum);
      remainingText = cleaned.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
    }
  }

  // Strip standalone currency words left behind
  remainingText = remainingText.replace(/^(?:rs\.?|inr|₹)\s+/i, '').trim();

  const lower = remainingText.toLowerCase();

  // Detect explicit bucket override hints in text e.g. "#enjoy" or "#need"
  let explicitBucket: ExpenseBucket | null = null;
  if (/(?:#needs?|!needs?)\b/i.test(lower)) {
    explicitBucket = 'needs';
    remainingText = remainingText.replace(/(?:#needs?|!needs?)\b/gi, '').trim();
  } else if (/(?:#enjoy(?:ment)?|!enjoy(?:ment)?|#fun)\b/i.test(lower)) {
    explicitBucket = 'enjoyment';
    remainingText = remainingText.replace(/(?:#enjoy(?:ment)?|!enjoy(?:ment)?|#fun)\b/gi, '').trim();
  }

  // Score categories with specific brand/item keywords taking precedence over generic meal-time words
  const GENERIC_MEAL_WORDS = new Set(['breakfast', 'lunch', 'dinner', 'meal', 'water']);
  let matchedCategory: ExpenseCategoryId = 'other';
  let bestScore = 0;

  for (const cat of EXPENSE_CATEGORIES) {
    for (const kw of cat.keywords) {
      if (!lower.includes(kw)) continue;
      const specificityBonus = GENERIC_MEAL_WORDS.has(kw) ? 0 : 100;
      const score = specificityBonus + kw.length;
      if (score > bestScore) {
        bestScore = score;
        matchedCategory = cat.id;
      }
    }
  }

  // If no text was typed yet or unrecognized, default gracefully
  const meta = getCategoryMeta(matchedCategory);
  const bucket: ExpenseBucket = explicitBucket ?? meta.defaultBucket;

  const formattedTitle = remainingText
    ? remainingText.charAt(0).toUpperCase() + remainingText.slice(1)
    : matchedCategory !== 'other'
      ? meta.label
      : 'Quick Expense';

  return {
    amount,
    title: formattedTitle,
    categoryId: matchedCategory,
    bucket,
  };
}
