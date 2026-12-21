-- Add daily status, funding source, credit card due date, and bridge tracking

alter table public.rupeeflow_profiles
  add column if not exists no_spend_dates jsonb not null default '[]'::jsonb,
  add column if not exists daily_checkins jsonb not null default '{}'::jsonb;

alter table public.rupeeflow_expenses
  add column if not exists entry_status text not null default 'spent' check (entry_status in ('spent', 'planned')),
  add column if not exists funding_source text not null default 'bank' check (funding_source in ('bank', 'credit_card', 'emergency_bridge')),
  add column if not exists credit_due_date date;

create table if not exists public.rupeeflow_bridges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in ('credit_card', 'emergency_shield', 'iou')),
  label text not null,
  amount numeric(14, 2) not null check (amount > 0),
  borrowed_date date not null,
  due_date date not null,
  repaid boolean not null default false,
  repaid_at timestamptz,
  expense_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists rupeeflow_bridges_user_due_idx
  on public.rupeeflow_bridges (user_id, repaid, due_date asc);

alter table public.rupeeflow_bridges enable row level security;

revoke all on table public.rupeeflow_bridges from anon, public, authenticated;
grant select, insert, update, delete on table public.rupeeflow_bridges to authenticated;

drop policy if exists rupeeflow_bridges_select on public.rupeeflow_bridges;
drop policy if exists rupeeflow_bridges_insert on public.rupeeflow_bridges;
drop policy if exists rupeeflow_bridges_update on public.rupeeflow_bridges;
drop policy if exists rupeeflow_bridges_delete on public.rupeeflow_bridges;

create policy rupeeflow_bridges_select on public.rupeeflow_bridges
  for select to authenticated using ((select auth.uid()) = user_id);
create policy rupeeflow_bridges_insert on public.rupeeflow_bridges
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy rupeeflow_bridges_update on public.rupeeflow_bridges
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy rupeeflow_bridges_delete on public.rupeeflow_bridges
  for delete to authenticated using ((select auth.uid()) = user_id);
