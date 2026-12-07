-- สัญญาจ้าง & NDA: แยกออกจากข้อมูลก้อนใหญ่ (hr_db.data.contractDocs) มาเป็นตารางของตัวเอง (2026-12-07)
--   1 เอกสาร = 1 แถว → สร้าง/แก้ฉบับไหนก็บันทึกเฉพาะฉบับนั้น ผู้ใช้หลายคนทำพร้อมกันไม่ทับกัน
--   doc = ข้อมูลเอกสารทั้งก้อน (รูปแบบเดียวกับที่หน้าเว็บใช้: id, kind, company, empCode, empName, status, snap, files, ...)
--   snap มีเลขบัตรประชาชน/ที่อยู่ (ไม่มีเงินเดือน) จึงให้สิทธิ์เฉพาะบัญชี admin/hr ใน plfl_profile
--   ลบจากหน้าเว็บ = ตั้ง deleted_at (ซ่อน) กู้คืนได้: update hr_contract_docs set deleted_at = null where id = '...';
create table if not exists public.hr_contract_docs (
  id text primary key,
  company text,
  kind text not null,
  emp_code text,
  emp_name text not null default '',
  status text not null default 'ร่าง',
  doc jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  deleted_at timestamptz
);
create index if not exists hr_contract_docs_emp on public.hr_contract_docs (emp_code);
alter table public.hr_contract_docs enable row level security;
revoke all on public.hr_contract_docs from anon;
grant select, insert, update on public.hr_contract_docs to authenticated;   -- ไม่ให้ลบจริงจากหน้าเว็บ

drop policy if exists hr_contract_docs_hr on public.hr_contract_docs;
create policy hr_contract_docs_hr on public.hr_contract_docs for all to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'))
  with check ((select public.plfl_role()) in ('admin', 'hr'));

-- ผู้แก้ล่าสุดเป็นของจริงเสมอ (ไม่เชื่อค่าที่หน้าเว็บส่งมา)
create or replace function public.hr_contract_docs_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.created_at := old.created_at; end if;
  return new;
end $$;
drop trigger if exists hr_contract_docs_stamp on public.hr_contract_docs;
create trigger hr_contract_docs_stamp before insert or update on public.hr_contract_docs
  for each row execute function public.hr_contract_docs_stamp();
