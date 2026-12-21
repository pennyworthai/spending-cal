import { describe, expect, it } from 'vitest';
import { parseQuickExpenseInput } from '../parser';

describe('parseQuickExpenseInput', () => {
  it('parses coffee/dining entries into Enjoyment (10%) by default', () => {
    expect(parseQuickExpenseInput('180 coffee')).toEqual({
      amount: 180,
      title: 'Coffee',
      categoryId: 'coffee_snacks',
      bucket: 'enjoyment',
    });

    expect(parseQuickExpenseInput('₹450 zomato dinner')).toEqual({
      amount: 450,
      title: 'Zomato dinner',
      categoryId: 'dining_out',
      bucket: 'enjoyment',
    });

    expect(parseQuickExpenseInput('300 restaurant lunch')).toEqual({
      amount: 300,
      title: 'Restaurant lunch',
      categoryId: 'dining_out',
      bucket: 'enjoyment',
    });

    expect(parseQuickExpenseInput('200 unknown')).toEqual({
      amount: 200,
      title: 'Unknown',
      categoryId: 'untracked',
      bucket: 'enjoyment',
    });
  });

  it('parses groceries, tiffin meals, and transit into Needs (50%) by default', () => {
    expect(parseQuickExpenseInput('₹1,250 groceries bigbasket')).toEqual({
      amount: 1250,
      title: 'Groceries bigbasket',
      categoryId: 'groceries',
      bucket: 'needs',
    });

    expect(parseQuickExpenseInput('tiffin lunch 120')).toEqual({
      amount: 120,
      title: 'Tiffin lunch',
      categoryId: 'home_meals',
      bucket: 'needs',
    });

    expect(parseQuickExpenseInput('85 uber')).toEqual({
      amount: 85,
      title: 'Uber',
      categoryId: 'transport',
      bucket: 'needs',
    });
  });

  it('supports explicit #needs / #enjoy bucket overrides in text', () => {
    expect(parseQuickExpenseInput('200 coffee #needs')).toEqual({
      amount: 200,
      title: 'Coffee',
      categoryId: 'coffee_snacks',
      bucket: 'needs',
    });
  });

  it('handles empty or non-numeric input gracefully', () => {
    expect(parseQuickExpenseInput('')).toEqual({
      amount: null,
      title: '',
      categoryId: 'groceries',
      bucket: 'needs',
    });

    expect(parseQuickExpenseInput('coffee only')).toEqual({
      amount: null,
      title: 'Coffee only',
      categoryId: 'coffee_snacks',
      bucket: 'enjoyment',
    });
  });
});
