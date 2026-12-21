-- RupeeFlow relational schema with strict RLS, Data API grants, and indexed FKs

create or replace function public.rupeeflow_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.rupeeflow_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  emergency_starting_balance numeric(14, 2) not null default 0 check (emergency_starting_balance >= 0),
  monthly_needs_baseline numeric(14, 2) not null default 25000 check (monthly_needs_baseline >= 0),
  target_months integer not null default 3 check (target_months between 1 and 24),
  cumulative_invested_total numeric(14, 2) not null default 0 check (cumulative_invested_total >= 0),
  privacy_blur boolean not null default false,
  existing_portfolio_balance numeric(14, 2) not null default 0 check (existing_portfolio_balance >= 0),
  default_projection_years integer not null default 10 check (default_projection_years in (5, 10, 20, 30)),
  default_step_up_percent numeric(5, 2) not null default 5 check (default_step_up_percent >= 0 and default_step_up_percent <= 100),
  active_cycle jsonb not null,
  income_streams jsonb not null,
  investment_assets jsonb not null,
  investment_transfers jsonb not null default '{}'::jsonb,
  fixed_bills jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists rupeeflow_profiles_updated_at on public.rupeeflow_profiles;
create trigger rupeeflow_profiles_updated_at
  before update on public.rupeeflow_profiles
  for each row execute function public.rupeeflow_set_updated_at();

create table if not exists public.rupeeflow_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cycle_id text not null,
  stream_id text not null,
  amount numeric(14, 2) not null check (amount > 0),
  note text not null default '',
  deposit_date date not null,
  checklist_done jsonb not null default '{"investment":false,"emergency":false,"needs":false,"enjoyment":false}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists rupeeflow_deposits_user_cycle_date_idx
  on public.rupeeflow_deposits (user_id, cycle_id, deposit_date desc);

create table if not exists public.rupeeflow_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cycle_id text not null,
  amount numeric(14, 2) not null check (amount > 0),
  title text not null,
  category_id text not null,
  bucket text not null check (bucket in ('needs', 'enjoyment')),
  expense_date date not null,
  created_at timestamptz not null default now()
);

create index if not exists rupeeflow_expenses_user_cycle_date_idx
  on public.rupeeflow_expenses (user_id, cycle_id, expense_date desc);

create table if not exists public.rupeeflow_closed_cycles (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label text not null,
  start_date date not null,
  end_date date not null,
  total_income numeric(14, 2) not null check (total_income >= 0),
  allocated jsonb not null,
  spent_needs numeric(14, 2) not null check (spent_needs >= 0),
  spent_enjoyment numeric(14, 2) not null check (spent_enjoyment >= 0),
  swept_to_emergency numeric(14, 2) not null check (swept_to_emergency >= 0),
  swept_to_investment numeric(14, 2) not null check (swept_to_investment >= 0),
  closed_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists rupeeflow_closed_cycles_user_closed_at_idx
  on public.rupeeflow_closed_cycles (user_id, closed_at desc);

-- Enable Row Level Security on all public tables
alter table public.rupeeflow_profiles enable row level security;
alter table public.rupeeflow_deposits enable row level security;
alter table public.rupeeflow_expenses enable row level security;
alter table public.rupeeflow_closed_cycles enable row level security;

-- Lock down anonymous access and explicitly grant authenticated access
revoke all on table public.rupeeflow_profiles from anon, public, authenticated;
revoke all on table public.rupeeflow_deposits from anon, public, authenticated;
revoke all on table public.rupeeflow_expenses from anon, public, authenticated;
revoke all on table public.rupeeflow_closed_cycles from anon, public, authenticated;

grant select, insert, update, delete on table public.rupeeflow_profiles to authenticated;
grant select, insert, update, delete on table public.rupeeflow_deposits to authenticated;
grant select, insert, update, delete on table public.rupeeflow_expenses to authenticated;
grant select, insert, update, delete on table public.rupeeflow_closed_cycles to authenticated;

-- Granular owner-only RLS policies (with cached auth.uid())
create policy rupeeflow_profiles_select on public.rupeeflow_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy rupeeflow_profiles_insert on public.rupeeflow_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy rupeeflow_profiles_update on public.rupeeflow_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy rupeeflow_profiles_delete on public.rupeeflow_profiles
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy rupeeflow_deposits_select on public.rupeeflow_deposits
  for select to authenticated using ((select auth.uid()) = user_id);
create policy rupeeflow_deposits_insert on public.rupeeflow_deposits
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy rupeeflow_deposits_update on public.rupeeflow_deposits
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy rupeeflow_deposits_delete on public.rupeeflow_deposits
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy rupeeflow_expenses_select on public.rupeeflow_expenses
  for select to authenticated using ((select auth.uid()) = user_id);
create policy rupeeflow_expenses_insert on public.rupeeflow_expenses
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy rupeeflow_expenses_update on public.rupeeflow_expenses
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy rupeeflow_expenses_delete on public.rupeeflow_expenses
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy rupeeflow_closed_cycles_select on public.rupeeflow_closed_cycles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy rupeeflow_closed_cycles_insert on public.rupeeflow_closed_cycles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy rupeeflow_closed_cycles_update on public.rupeeflow_closed_cycles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy rupeeflow_closed_cycles_delete on public.rupeeflow_closed_cycles
  for delete to authenticated using ((select auth.uid()) = user_id);
