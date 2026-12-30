-- Full editability, custom splits, manual bucket controls, and itemized investment entries

alter table public.rupeeflow_profiles
  add column if not exists rule_config jsonb not null
    default '{"needs":50,"investment":25,"emergency":15,"enjoyment":10}'::jsonb,
  add column if not exists bucket_adjustments jsonb not null
    default '{"needs":0,"investment":0,"emergency":0,"enjoyment":0}'::jsonb,
  add column if not exists bank_balance_anchor jsonb;

alter table public.rupeeflow_deposits
  add column if not exists custom_split jsonb;

create table if not exists public.rupeeflow_investment_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cycle_id text not null,
  asset_id text not null,
  asset_name_snapshot text not null,
  amount numeric(14, 2) not null check (amount > 0),
  entry_date date not null,
  note text not null default '',
  funding_source text not null default 'investment_pool'
    check (funding_source in ('investment_pool', 'needs', 'enjoyment', 'emergency', 'external')),
  created_at timestamptz not null default now()
);

create index if not exists rupeeflow_inv_entries_user_cycle_date_idx
  on public.rupeeflow_investment_entries (user_id, cycle_id, entry_date desc);

alter table public.rupeeflow_investment_entries enable row level security;

revoke all on table public.rupeeflow_investment_entries from anon, public, authenticated;
grant select, insert, update, delete on table public.rupeeflow_investment_entries to authenticated;

drop policy if exists rupeeflow_inv_entries_select on public.rupeeflow_investment_entries;
drop policy if exists rupeeflow_inv_entries_insert on public.rupeeflow_investment_entries;
drop policy if exists rupeeflow_inv_entries_update on public.rupeeflow_investment_entries;
drop policy if exists rupeeflow_inv_entries_delete on public.rupeeflow_investment_entries;

create policy rupeeflow_inv_entries_select on public.rupeeflow_investment_entries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy rupeeflow_inv_entries_insert on public.rupeeflow_investment_entries
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy rupeeflow_inv_entries_update on public.rupeeflow_investment_entries
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy rupeeflow_inv_entries_delete on public.rupeeflow_investment_entries
  for delete to authenticated using ((select auth.uid()) = user_id);
