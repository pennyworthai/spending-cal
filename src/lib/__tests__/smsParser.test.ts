import { describe, expect, it } from 'vitest';
import { parseSmsOrStatementLines, validateAccountMetadata } from '../smsParser';
import { createDefaultState } from '../storage';

describe('validateAccountMetadata (strict no-credentials guard)', () => {
  it('accepts safe nicknames with optional last 4 digits', () => {
    expect(
      validateAccountMetadata({
        name: 'HDFC Savings',
        last4: '4821',
        currentBalance: 12000,
        dueDay: 15,
      })
    ).toBeNull();
  });

  it('rejects full card numbers, CVV/PIN terms, invalid last4, and bad dueDay', () => {
    expect(
      validateAccountMetadata({
        name: 'Card 4111 2222 3333 4444',
        currentBalance: 0,
      })
    ).toMatch(/never enter full card/i);

    expect(
      validateAccountMetadata({
        name: 'ICICI',
        note: 'cvv 456',
        currentBalance: 0,
      })
    ).toMatch(/never store CVV/i);

    expect(
      validateAccountMetadata({
        name: 'SBI',
        last4: '12',
        currentBalance: 0,
      })
    ).toMatch(/exactly 4 numbers/i);

    expect(
      validateAccountMetadata({
        name: 'Axis Card',
        currentBalance: 0,
        dueDay: 35,
      })
    ).toMatch(/between 1 and 31/i);
  });
});

describe('parseSmsOrStatementLines (client-side UPI/Bank parser)', () => {
  it('parses Indian UPI debit/credit SMS alerts, CSV rows, and flags duplicates', () => {
    const state = createDefaultState(new Date('2026-12-30T10:00:00'));
    state.expenses = [
      {
        id: 'e1',
        amount: 250,
        title: 'Swiggy',
        categoryId: 'dining_out',
        bucket: 'enjoyment',
        date: '2026-12-30',
        createdAt: '2026-12-30T09:00:00Z',
      },
    ];

    const text = [
      'INR 250.00 debited via UPI to SWIGGY on 30-12-26 from A/c XX4821',
      'Credited with Rs. 5,000.00 from CLIENT on 2026-12-28',
      '2026-12-29,Zepto groceries,420,debit',
    ].join('\n');

    const parsed = parseSmsOrStatementLines(text, state, '2026-12-30');
    expect(parsed).toHaveLength(3);

    expect(parsed[0].direction).toBe('debit');
    expect(parsed[0].amount).toBe(250);
    expect(parsed[0].date).toBe('2026-12-30');
    expect(parsed[0].last4).toBe('4821');
    expect(parsed[0].isDuplicate).toBe(true);

    expect(parsed[1].direction).toBe('credit');
    expect(parsed[1].amount).toBe(5000);
    expect(parsed[1].date).toBe('2026-12-28');
    expect(parsed[1].isDuplicate).toBe(false);

    expect(parsed[2].direction).toBe('debit');
    expect(parsed[2].amount).toBe(420);
    expect(parsed[2].categoryId).toBe('groceries');
  });
});
