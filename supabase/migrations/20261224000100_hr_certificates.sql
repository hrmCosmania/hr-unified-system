-- หนังสือรับรองการทำงาน: เลขที่เอกสารออกที่ฐานข้อมูล (ไม่ซ้ำแม้กดพร้อมกันหลายคน) + ทะเบียนการออก (log)
--   เลขที่ = {CMN|CIL}-HR 001/2569 นับแยกบริษัท เริ่ม 1 ใหม่ทุกปี พ.ศ.
--   ไม่เก็บตัวเลขเงินเดือน (เก็บแค่ว่าฉบับนั้นระบุเงินเดือนหรือไม่) · ลบไม่ได้ ยกเลิกได้พร้อมเหตุผล เลขที่ไม่นำกลับมาใช้
--   อ่านได้เฉพาะบัญชี admin/hr · เขียนได้ผ่านฟังก์ชัน hr_cert_issue / hr_cert_void เท่านั้น

create table if not exists public.hr_cert_counters (
  company text not null,
  year int not null,
  last_no int not null default 0,
  primary key (company, year)
);
alter table public.hr_cert_counters enable row level security;
revoke all on public.hr_cert_counters from anon, authenticated;

create table if not exists public.hr_certificates (
  id bigint generated always as identity primary key,
  doc_no text not null unique,
  company text not null check (company in ('CMN', 'CIL')),
  emp_code text not null,
  emp_name text not null,
  snap jsonb not null,                       -- ข้อความที่พิมพ์ในฉบับนั้น (ไม่มีเงินเดือน) ใช้พิมพ์ซ้ำ
  has_salary boolean not null default false,
  purpose text not null default '',
  issued_at timestamptz not null default now(),
  issued_by uuid,
  issued_by_name text not null default '',
  voided_at timestamptz,
  voided_by_name text,
  void_reason text
);
create index if not exists hr_certificates_emp on public.hr_certificates (emp_code);
alter table public.hr_certificates enable row level security;
revoke all on public.hr_certificates from anon, authenticated;
grant select on public.hr_certificates to authenticated;

drop policy if exists hr_certificates_read on public.hr_certificates;
create policy hr_certificates_read on public.hr_certificates for select to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'));

create or replace function public.hr_cert_issue(p jsonb) returns public.hr_certificates
language plpgsql security definer set search_path = public as $$
declare
  co text := p ->> 'company';
  code text := trim(coalesce(p ->> 'empCode', ''));
  nm text := trim(coalesce(p ->> 'empName', ''));
  y int := extract(year from (now() at time zone 'Asia/Bangkok'))::int + 543;
  n int; who text; rec public.hr_certificates;
begin
  if coalesce(public.plfl_role(), '') not in ('admin', 'hr') then raise exception 'ออกหนังสือรับรองได้เฉพาะฝ่ายบุคคล'; end if;
  if co is null or co not in ('CMN', 'CIL') then raise exception 'ไม่พบบริษัทของพนักงาน'; end if;
  if code = '' or nm = '' then raise exception 'กรุณาเลือกพนักงาน'; end if;
  insert into public.hr_cert_counters as c (company, year, last_no) values (co, y, 1)
    on conflict (company, year) do update set last_no = c.last_no + 1
    returning last_no into n;
  select email into who from auth.users where id = auth.uid();
  insert into public.hr_certificates (doc_no, company, emp_code, emp_name, snap, has_salary, purpose, issued_by, issued_by_name)
  values (co || '-HR ' || lpad(n::text, greatest(3, length(n::text)), '0') || '/' || y, co, code, nm,
          coalesce(p -> 'snap', '{}'::jsonb) - 'salary', coalesce((p ->> 'hasSalary')::boolean, false),
          left(trim(coalesce(p ->> 'purpose', '')), 300), auth.uid(), coalesce(who, ''))
  returning * into rec;
  return rec;
end $$;

create or replace function public.hr_cert_void(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if coalesce(public.plfl_role(), '') not in ('admin', 'hr') then raise exception 'ยกเลิกได้เฉพาะฝ่ายบุคคล'; end if;
  if trim(coalesce(p_reason, '')) = '' then raise exception 'กรุณาระบุเหตุผลที่ยกเลิก'; end if;
  select email into who from auth.users where id = auth.uid();
  update public.hr_certificates set voided_at = now(), voided_by_name = coalesce(who, ''), void_reason = left(trim(p_reason), 300)
    where id = p_id and voided_at is null;
  if not found then raise exception 'ไม่พบเอกสาร หรือยกเลิกไปแล้ว'; end if;
end $$;

revoke all on function public.hr_cert_issue(jsonb), public.hr_cert_void(bigint, text) from public, anon;
grant execute on function public.hr_cert_issue(jsonb), public.hr_cert_void(bigint, text) to authenticated;
