-- Safe metadata-only bank/card accounts vault (strictly NO full card numbers, CVV, PINs, or credentials)

create table if not exists public.rupeeflow_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  account_type text not null check (account_type in ('bank', 'credit_card', 'cash', 'upi_wallet')),
  last4 text check (last4 is null or last4 ~ '^[0-9]{4}$'),
  current_balance numeric(14, 2) not null default 0,
  credit_limit numeric(14, 2) check (credit_limit is null or credit_limit >= 0),
  billing_day integer check (billing_day is null or billing_day between 1 and 31),
  due_day integer check (due_day is null or due_day between 1 and 31),
  note text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists rupeeflow_accounts_user_idx
  on public.rupeeflow_accounts (user_id, archived, created_at desc);

alter table public.rupeeflow_expenses
  add column if not exists account_id uuid;

alter table public.rupeeflow_deposits
  add column if not exists account_id uuid;

alter table public.rupeeflow_bridges
  add column if not exists account_id uuid;

alter table public.rupeeflow_accounts enable row level security;

revoke all on table public.rupeeflow_accounts from anon, public, authenticated;
grant select, insert, update, delete on table public.rupeeflow_accounts to authenticated;

drop policy if exists rupeeflow_accounts_select on public.rupeeflow_accounts;
drop policy if exists rupeeflow_accounts_insert on public.rupeeflow_accounts;
drop policy if exists rupeeflow_accounts_update on public.rupeeflow_accounts;
drop policy if exists rupeeflow_accounts_delete on public.rupeeflow_accounts;

create policy rupeeflow_accounts_select on public.rupeeflow_accounts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy rupeeflow_accounts_insert on public.rupeeflow_accounts
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy rupeeflow_accounts_update on public.rupeeflow_accounts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy rupeeflow_accounts_delete on public.rupeeflow_accounts
  for delete to authenticated using ((select auth.uid()) = user_id);
