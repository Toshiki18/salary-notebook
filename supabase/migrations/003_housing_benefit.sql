-- 給与ノート: 社宅の会社負担額の列を追加します（実質手取り＝手取り＋会社負担額）。
-- すでに表を作ってある場合に、SQL Editor でこのファイルを1回実行してください。何度実行しても壊れません。

alter table public.payslips
  add column if not exists housing_benefit integer not null default 0;

alter table public.payslips drop constraint if exists payslips_housing_benefit_nonneg;
alter table public.payslips
  add constraint payslips_housing_benefit_nonneg check (housing_benefit >= 0);

-- 集計ビューに会社負担額と実質手取りを追加します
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

notify pgrst, 'reload schema';
