-- 給与ノート: Supabase の SQL Editor に貼り付けて 1 回実行してください。
-- 何度実行しても壊れないように書いてあります。
-- 以前のバージョンで作った表には、supabase/migrations/ の中のファイルを番号順に実行してください。

create table if not exists public.payslips (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month        text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),   -- 例: 2026-11
  kind         text not null default 'salary' check (kind in ('salary', 'bonus')),
  company      text not null default '' constraint payslips_company_len check (char_length(company) <= 60),  -- 企業名
  ot_hours     numeric(6,2) check (ot_hours >= 0),                       -- 残業時間（未入力は null）
  -- 支給
  base         integer not null default 0,
  overtime     integer not null default 0,
  allowance    integer not null default 0,
  commute      integer not null default 0,
  other_pay    integer not null default 0,
  -- 控除
  health       integer not null default 0,
  care         integer not null default 0,
  pension      integer not null default 0,
  employment   integer not null default 0,
  income_tax   integer not null default 0,
  resident_tax integer not null default 0,
  other_ded    integer not null default 0,
  -- 会社負担（明細外）：実質手取りに足す
  housing_benefit integer not null default 0 constraint payslips_housing_benefit_nonneg check (housing_benefit >= 0),
  memo         text not null default '' check (char_length(memo) <= 120),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint payslips_user_id_month_kind_company_key unique (user_id, month, kind, company)
);

-- 本人の行だけ読み書きできるようにする（Row Level Security）
alter table public.payslips enable row level security;

drop policy if exists "payslips_select_own" on public.payslips;
drop policy if exists "payslips_insert_own" on public.payslips;
drop policy if exists "payslips_update_own" on public.payslips;
drop policy if exists "payslips_delete_own" on public.payslips;

create policy "payslips_select_own" on public.payslips
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "payslips_insert_own" on public.payslips
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "payslips_update_own" on public.payslips
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "payslips_delete_own" on public.payslips
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ログインしていない人には一切見せない
revoke all on public.payslips from anon;
grant select, insert, update, delete on public.payslips to authenticated;

-- 更新日時を自動で入れる
create or replace function public.payslips_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists payslips_touch on public.payslips;
create trigger payslips_touch before update on public.payslips
  for each row execute function public.payslips_touch();

-- 月ごとの集計ビュー（Supabase の Table Editor や SQL で見る用）
drop view if exists public.payslips_monthly;
create view public.payslips_monthly with (security_invoker = true) as
select
  user_id,
  month,
  company,
  sum(base + overtime + allowance + commute + other_pay) as gross,
  sum(health + care + pension + employment + income_tax + resident_tax + other_ded) as deductions,
  sum(base + overtime + allowance + commute + other_pay
      - (health + care + pension + employment + income_tax + resident_tax + other_ded)) as net,
  sum(housing_benefit) as housing_benefit,
  sum(base + overtime + allowance + commute + other_pay
      - (health + care + pension + employment + income_tax + resident_tax + other_ded)
      + housing_benefit) as real_net,
  sum(ot_hours) filter (where kind = 'salary') as ot_hours
from public.payslips
group by user_id, month, company;

revoke all on public.payslips_monthly from anon;
grant select on public.payslips_monthly to authenticated;
