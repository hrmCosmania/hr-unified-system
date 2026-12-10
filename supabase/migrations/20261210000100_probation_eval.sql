-- ประเมินทดลองงาน: ผลจากหัวหน้างานเข้าระบบทันที (เดิมส่งไป Google Sheets)
--   HR (plfl_role admin/hr) สร้างลิงก์ใช้ครั้งเดียว → หัวหน้ากรอกโดยไม่ต้องล็อกอิน → ส่งผ่าน RPC submit_probation_eval
--   ผู้ที่ไม่ได้ล็อกอินอ่านตารางไม่ได้เลย ทำได้อย่างเดียวคือส่งผลด้วยโทเค็นที่ยังไม่ถูกใช้และไม่หมดอายุ
--   รหัสพนักงาน/ชื่อ/บริษัท มาจากลิงก์ที่ HR สร้าง ไม่เชื่อค่าที่แบบฟอร์มส่งมา

create table if not exists public.hr_probation_links (
  token text primary key check (token ~ '^[0-9a-f]{40}$'),
  emp_code text not null,
  emp_name text not null default '',
  company text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  expires_at timestamptz not null default now() + interval '90 days',
  used_at timestamptz
);
create index if not exists hr_probation_links_emp on public.hr_probation_links (emp_code);

create table if not exists public.hr_probation_evals (
  id uuid primary key default gen_random_uuid(),
  token text not null unique references public.hr_probation_links (token),
  emp_code text not null,
  emp_name text not null default '',
  company text,
  evaluator text not null default '',
  result text not null default '',
  total_score int not null default 0,
  data jsonb not null,
  submitted_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists hr_probation_evals_emp on public.hr_probation_evals (emp_code);

alter table public.hr_probation_links enable row level security;
alter table public.hr_probation_evals enable row level security;
revoke all on public.hr_probation_links, public.hr_probation_evals from anon, authenticated;
grant select, insert on public.hr_probation_links to authenticated;
grant select on public.hr_probation_evals to authenticated;
grant update (deleted_at) on public.hr_probation_evals to authenticated;   -- ซ่อนได้ แก้คะแนนของหัวหน้าไม่ได้

drop policy if exists hr_probation_links_hr on public.hr_probation_links;
create policy hr_probation_links_hr on public.hr_probation_links for all to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'))
  with check ((select public.plfl_role()) in ('admin', 'hr'));
drop policy if exists hr_probation_evals_hr on public.hr_probation_evals;
create policy hr_probation_evals_hr on public.hr_probation_evals for all to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'))
  with check ((select public.plfl_role()) in ('admin', 'hr'));

create or replace function public.submit_probation_eval(p_token text, p_data jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  l public.hr_probation_links;
  v_total int;
  v_count int;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{40}$' then return 'invalid'; end if;
  select * into l from public.hr_probation_links where token = p_token for update;
  if not found then return 'invalid'; end if;
  if l.used_at is not null then return 'used'; end if;
  if l.expires_at < now() then return 'expired'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 100000 then return 'bad_data'; end if;
  if coalesce(p_data->>'result', '') = '' or coalesce(p_data->>'evaluator', '') = '' then return 'bad_data'; end if;
  -- คะแนนรวมคิดใหม่จากคะแนนรายข้อ (ต้องครบ 10 ข้อ ข้อละ 1–5)
  select count(*), coalesce(sum(e.value::int), 0) into v_count, v_total
    from jsonb_each_text(p_data) e
    where e.key ~ '^score_([1-9]|10)_' and e.value ~ '^[1-5]$';
  if v_count <> 10 then return 'bad_data'; end if;

  insert into public.hr_probation_evals (token, emp_code, emp_name, company, evaluator, result, total_score, data)
  values (l.token, l.emp_code, l.emp_name, l.company, left(p_data->>'evaluator', 200), left(p_data->>'result', 100), v_total, p_data);
  update public.hr_probation_links set used_at = now() where token = l.token;
  return 'ok';
end $$;
revoke all on function public.submit_probation_eval(text, jsonb) from public;
grant execute on function public.submit_probation_eval(text, jsonb) to anon, authenticated;
