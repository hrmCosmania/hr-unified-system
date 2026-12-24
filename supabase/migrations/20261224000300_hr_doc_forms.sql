-- ระบบเอกสาร /documents/ เก็บข้อมูลของตัวเอง ไม่เขียนลง hr_db (2026-12-24)
--   hr_fm_docs      = แบบฟอร์ม FM-HR ที่กรอกและบันทึก (1 รายการ = 1 แถว) · ลบจากหน้าเว็บ = ตั้ง deleted_at
--   hr_doc_settings = ชื่อผู้ลงนาม รูปตราและลายเซ็นของหนังสือรับรอง ต่อบริษัท
--   เห็น/แก้ได้เฉพาะบัญชี admin/hr ใน plfl_profile (ระดับเดียวกับ hr_db)
create table if not exists public.hr_fm_docs (
  id text primary key,
  code text not null,
  company text not null check (company in ('CMN', 'CIL')),
  doc jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  deleted_at timestamptz
);
create index if not exists hr_fm_docs_code on public.hr_fm_docs (code);

create table if not exists public.hr_doc_settings (
  company text primary key check (company in ('CMN', 'CIL')),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

alter table public.hr_fm_docs enable row level security;
alter table public.hr_doc_settings enable row level security;
revoke all on public.hr_fm_docs, public.hr_doc_settings from anon, authenticated;
grant select, insert, update on public.hr_fm_docs, public.hr_doc_settings to authenticated;

drop policy if exists hr_fm_docs_hr on public.hr_fm_docs;
create policy hr_fm_docs_hr on public.hr_fm_docs for all to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'))
  with check ((select public.plfl_role()) in ('admin', 'hr'));
drop policy if exists hr_doc_settings_hr on public.hr_doc_settings;
create policy hr_doc_settings_hr on public.hr_doc_settings for all to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'))
  with check ((select public.plfl_role()) in ('admin', 'hr'));

create or replace function public.hr_doc_forms_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists hr_fm_docs_stamp on public.hr_fm_docs;
create trigger hr_fm_docs_stamp before insert or update on public.hr_fm_docs
  for each row execute function public.hr_doc_forms_stamp();
drop trigger if exists hr_doc_settings_stamp on public.hr_doc_settings;
create trigger hr_doc_settings_stamp before insert or update on public.hr_doc_settings
  for each row execute function public.hr_doc_forms_stamp();

-- ย้ายของที่บันทึกไว้เดิมใน hr_db มาที่ตารางใหม่ (ของเดิมไม่ถูกลบ · รันซ้ำได้ ไม่ทับ)
insert into public.hr_fm_docs (id, code, company, doc)
select d ->> 'id', d ->> 'code', case when d ->> 'company' = 'CIL' then 'CIL' else 'CMN' end, d
from public.hr_db h, jsonb_array_elements(case when jsonb_typeof(h.data -> 'fmDocs') = 'array' then h.data -> 'fmDocs' else '[]'::jsonb end) d
where h.id = 'main' and d ->> 'id' is not null and d ->> 'code' is not null
on conflict (id) do nothing;

insert into public.hr_doc_settings (company, data)
select c, jsonb_strip_nulls(jsonb_build_object(
    'signer', h.data #> array['settings', 'certSigners', c],
    'stamp', h.data #> array['settings', 'certAssets', c, 'stamp'],
    'sign', h.data #> array['settings', 'certAssets', c, 'sign']))
from public.hr_db h, unnest(array['CMN', 'CIL']) c
where h.id = 'main'
on conflict (company) do nothing;
