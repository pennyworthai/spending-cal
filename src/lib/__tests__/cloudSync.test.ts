import { describe, expect, it, vi } from 'vitest';
import { SupabaseClient } from '@supabase/supabase-js';
import { normalizeStateUuids, syncFinanceStateToCloud } from '../cloudSync';
import { createDefaultState } from '../storage';

function makeMockSupabase(failDeleteTable?: string): SupabaseClient {
  const from = vi.fn((table: string) => ({
    upsert: vi.fn().mockResolvedValue({ error: null }),
    select: vi.fn(() => {
      const result = { data: [{ id: 'stale-row-id' }], error: null };
      const chain = {
        eq: vi.fn(() => chain),
        then: (resolve: (val: typeof result) => unknown) => Promise.resolve(result).then(resolve),
      };
      return chain;
    }),
    delete: vi.fn(() => {
      const result =
        failDeleteTable === table
          ? { error: new Error(`delete failed on ${table}`) }
          : { error: null };
      const chain = {
        eq: vi.fn(() => chain),
        in: vi.fn(() => Promise.resolve(result)),
        then: (resolve: (val: typeof result) => unknown) => Promise.resolve(result).then(resolve),
      };
      return chain;
    }),
  }));
  return { from } as unknown as SupabaseClient;
}

describe('cloudSync safety & normalization', () => {
  it('throws loudly when a Supabase delete reconciliation fails (never swallows errors)', async () => {
    const client = makeMockSupabase('rupeeflow_investment_entries');
    const state = createDefaultState(new Date('2026-12-30T10:00:00'));

    await expect(syncFinanceStateToCloud(client, 'user-1', state)).rejects.toThrow(
      /delete failed on rupeeflow_investment_entries/i
    );
  });

  it('normalizes non-UUID IDs on investmentEntries cleanly', () => {
    const state = createDefaultState(new Date('2026-12-30T10:00:00'));
    state.investmentEntries = [
      {
        id: 'legacy-inv-1',
        assetId: 'asset_index',
        assetNameSnapshot: 'Index',
        amount: 2000,
        date: '2026-12-30',
        note: 'ETF',
        fundingSource: 'external',
        createdAt: '2026-12-30T10:00:00Z',
      },
    ];
    const normalized = normalizeStateUuids(state);
    expect(normalized.investmentEntries[0].id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });
});
