-- 給与ノート: 企業名の列を追加します。
-- すでに schema.sql を実行済みの場合に、SQL Editor でこのファイルを1回実行してください。
-- 何度実行しても壊れません。登録済みの明細は企業名が空のまま残ります（アプリの「編集」から入れられます）。

alter table public.payslips
  add column if not exists company text not null default '';

alter table public.payslips drop constraint if exists payslips_company_len;
alter table public.payslips
  add constraint payslips_company_len check (char_length(company) <= 60);

-- 同じ月に2社から支給がある（転職月など）場合も登録できるよう、重複の判定に企業名を含めます
alter table public.payslips drop constraint if exists payslips_user_id_month_kind_key;
alter table public.payslips drop constraint if exists payslips_user_id_month_kind_company_key;
alter table public.payslips
  add constraint payslips_user_id_month_kind_company_key unique (user_id, month, kind, company);

-- 集計ビューを企業別にも見られるように作り直します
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
  sum(ot_hours) filter (where kind = 'salary') as ot_hours
from public.payslips
group by user_id, month, company;

revoke all on public.payslips_monthly from anon;
grant select on public.payslips_monthly to authenticated;

-- PostgREST に新しい列を知らせます
notify pgrst, 'reload schema';
