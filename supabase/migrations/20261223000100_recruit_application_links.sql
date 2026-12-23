-- ใบสมัครออนไลน์ + แนบเอกสาร สำหรับผู้สมัครที่ได้รับ Job Offer (โมดูล Recruitment, 2026-12-23)
--
-- ขั้นตอน: HR กด "สร้างลิงก์ใบสมัคร" ที่ผู้สมัคร → ได้ลิงก์ /apply/?t=<token 64 hex> ส่งไปกับอีเมล Job Offer
--          ผู้สมัครเปิดลิงก์ (ไม่ต้องล็อกอิน) กรอกใบสมัครตามแบบ FM-HR-0001 แนบเอกสาร บันทึกร่างได้ แล้วกดส่ง
--          HR เห็นสถานะ ข้อมูล และเปิดเอกสารผ่าน signed URL
--
-- ข้อมูลส่วนบุคคล (PDPA): ใบสมัครและเอกสารอยู่ในตารางนี้และ bucket ส่วนตัว recruit-app-docs เท่านั้น ไม่อยู่ใน hr_db
--   - อ่าน/แก้/ลบ: บัญชี admin/hr (plfl_role) เท่านั้น — ผู้ประเมิน บัญชีอื่น และ anon อ่านตารางตรงไม่ได้
--   - ผู้สมัคร (anon): ผ่าน RPC recruit_app_open / recruit_app_save ด้วย token ของตัวเองเท่านั้น
--     อัปโหลดไฟล์ได้เฉพาะโฟลเดอร์ <token>/ ของลิงก์ที่ยังใช้ได้ (ยังไม่หมดอายุ ไม่ถูกยกเลิก ยังไม่ได้ส่ง) ไม่เกิน 40 ไฟล์
--     อ่าน/ลบ/เขียนทับไฟล์ไม่ได้ (ไม่มี policy select/update/delete ให้ anon)
--   - ไฟล์: PDF/JPG/PNG ไม่เกิน 10 MB (บังคับที่ bucket) · ลิงก์มีอายุ 1–60 วัน · ลิงก์ใหม่ของผู้สมัครคนเดิมยกเลิกลิงก์เก่าที่ยังไม่ส่ง
--   - PDPA: ผู้สมัครต้องกดยอมรับ (recruit_app_consent) ก่อน จึงจะบันทึกร่าง/อัปโหลดไฟล์/ส่งได้ — เก็บเวลาและฉบับข้อความที่ยอมรับ
--   - ส่งแล้วแก้ไม่ได้ จนกว่า HR จะ "เปิดให้แก้ไข" · HR ลบใบสมัคร = ลบแถว + ไฟล์ (หน้า HR ลบไฟล์ใน Storage ก่อน)

-- 1) ตารางลิงก์ + ข้อมูลใบสมัคร
create table if not exists public.recruit_app_links (
  token text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  candidate_id text not null,                 -- DB.recruitmentCandidates[].id ใน hr_db
  company text,
  position text,
  candidate_name text,                        -- ชื่อที่ HR มี (แสดงทักทายในหน้าผู้สมัคร)
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  revoked_at timestamptz,
  first_opened_at timestamptz,
  last_opened_at timestamptz,
  open_count int not null default 0,
  form jsonb not null default '{}'::jsonb,    -- ข้อมูลตามแบบฟอร์ม FM-HR-0001
  docs jsonb not null default '[]'::jsonb,    -- [{type, path, name, size, mime, at}]
  draft_saved_at timestamptz,
  submitted_at timestamptz,
  consent_at timestamptz,
  consent_version text,
  constraint recruit_app_token_format check (token ~ '^[0-9a-f]{64}$'),
  constraint recruit_app_expiry check (expires_at > created_at and expires_at <= created_at + interval '60 days 1 minute')
);
create index if not exists recruit_app_links_candidate on public.recruit_app_links (candidate_id, created_at desc);

alter table public.recruit_app_links enable row level security;
revoke all on public.recruit_app_links from anon;
grant select, insert, update, delete on public.recruit_app_links to authenticated;
drop policy if exists recruit_app_links_hr on public.recruit_app_links;
create policy recruit_app_links_hr on public.recruit_app_links for all to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'))
  with check ((select public.plfl_role()) in ('admin', 'hr'));

-- ลิงก์ใหม่ของผู้สมัครคนเดิม → ยกเลิกลิงก์เก่าที่ยังไม่ได้ส่ง (ใช้ได้ทีละลิงก์ต่อคน)
create or replace function public.recruit_app_links_one_active() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.recruit_app_links set revoked_at = now()
   where candidate_id = new.candidate_id and token <> new.token and revoked_at is null and submitted_at is null;
  return new;
end $$;
drop trigger if exists recruit_app_links_one_active on public.recruit_app_links;
create trigger recruit_app_links_one_active after insert on public.recruit_app_links
  for each row execute function public.recruit_app_links_one_active();

-- 2) สถานะลิงก์
create or replace function public.recruit_app_state(p_token text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when l.revoked_at is not null then 'revoked'
                when l.submitted_at is not null then 'submitted'
                when l.expires_at <= now() then 'expired'
                else 'open' end
      from public.recruit_app_links l
     where p_token ~ '^[0-9a-f]{64}$' and l.token = p_token), 'invalid')
$$;

-- 3) ที่เก็บเอกสาร (ส่วนตัว)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recruit-app-docs', 'recruit-app-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ผู้สมัครอัปโหลด: <token>/<ชนิดเอกสาร>/<ชื่อไฟล์>.pdf|jpg|jpeg|png ของลิงก์ที่ยังเปิดอยู่ ไม่เกิน 40 ไฟล์ต่อลิงก์
create or replace function public.recruit_app_can_upload(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    p_name ~ '^[0-9a-f]{64}/(id_card|house_reg|education|bank_book|work_cert|name_change|criminal|driving)/[A-Za-z0-9_-]{1,80}\.(pdf|jpg|jpeg|png)$'
    and public.recruit_app_state(split_part(p_name, '/', 1)) = 'open'
    and exists (select 1 from public.recruit_app_links l where l.token = split_part(p_name, '/', 1) and l.consent_at is not null)
    and (select count(*) from storage.objects o
          where o.bucket_id = 'recruit-app-docs' and o.name like split_part(p_name, '/', 1) || '/%') < 40, false)
$$;
create or replace function public.recruit_app_is_hr() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.plfl_role() in ('admin', 'hr'), false)
$$;
-- Supabase ให้สิทธิ์ execute แก่ anon/authenticated โดยอัตโนมัติ → ถอนให้ครบ แล้วให้เฉพาะที่ต้องใช้
revoke all on function public.recruit_app_state(text), public.recruit_app_can_upload(text), public.recruit_app_is_hr(),
  public.recruit_app_links_one_active() from public, anon, authenticated;
grant execute on function public.recruit_app_can_upload(text) to anon;
grant execute on function public.recruit_app_is_hr() to authenticated;

drop policy if exists recruit_app_docs_insert on storage.objects;
drop policy if exists recruit_app_docs_hr_select on storage.objects;
drop policy if exists recruit_app_docs_hr_delete on storage.objects;
create policy recruit_app_docs_insert on storage.objects for insert to anon
  with check (bucket_id = 'recruit-app-docs' and public.recruit_app_can_upload(name));
create policy recruit_app_docs_hr_select on storage.objects for select to authenticated
  using (bucket_id = 'recruit-app-docs' and public.recruit_app_is_hr());
create policy recruit_app_docs_hr_delete on storage.objects for delete to authenticated
  using (bucket_id = 'recruit-app-docs' and public.recruit_app_is_hr());

-- 4) ผู้สมัครเปิดลิงก์: คืนข้อมูลที่บันทึกไว้ (เฉพาะลิงก์ที่ยังเปิดอยู่) หรือบอกสถานะ
create or replace function public.recruit_app_open(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st text; l public.recruit_app_links;
begin
  st := public.recruit_app_state(p_token);
  if st = 'invalid' then return jsonb_build_object('status', 'invalid'); end if;
  update public.recruit_app_links
     set open_count = open_count + 1, last_opened_at = now(), first_opened_at = coalesce(first_opened_at, now())
   where token = p_token returning * into l;
  if st <> 'open' then
    return jsonb_build_object('status', st, 'company', l.company, 'submitted_at', l.submitted_at);
  end if;
  return jsonb_build_object('status', 'open', 'company', l.company, 'position', l.position, 'candidate_name', l.candidate_name,
    'expires_at', l.expires_at, 'draft_saved_at', l.draft_saved_at, 'consent_at', l.consent_at, 'form', l.form,
    'docs', (select coalesce(jsonb_agg(jsonb_build_object('type', d ->> 'type', 'path', d ->> 'path', 'name', d ->> 'name',
                                                         'size', d -> 'size', 'mime', d ->> 'mime')), '[]'::jsonb)
               from jsonb_array_elements(l.docs) d));
end $$;

-- 5) ผู้สมัครยอมรับการเก็บ/ใช้ข้อมูลส่วนบุคคล (ต้องทำก่อนกรอก/แนบไฟล์)
create or replace function public.recruit_app_consent(p_token text, p_version text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare at timestamptz;
begin
  if public.recruit_app_state(p_token) <> 'open' then
    raise exception 'ลิงก์นี้ใช้ไม่ได้แล้ว (%)', public.recruit_app_state(p_token) using errcode = 'P0001';
  end if;
  update public.recruit_app_links
     set consent_at = coalesce(consent_at, now()), consent_version = coalesce(consent_version, left(coalesce(p_version, 'v1'), 40))
   where token = p_token returning consent_at into at;
  return jsonb_build_object('ok', true, 'consent_at', at);
end $$;

-- 6) ผู้สมัครบันทึกร่าง / ส่ง
--    p_docs = [{type, path, name}] ของไฟล์ที่อัปโหลดแล้ว — ขนาด/ชนิดไฟล์อ่านจาก Storage ไม่เชื่อค่าจากหน้าเว็บ
create or replace function public.recruit_app_save(p_token text, p_form jsonb, p_docs jsonb, p_submit boolean default false, p_consent boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.recruit_app_links; d jsonb; o record; v_docs jsonb := '[]'::jsonb; t text; missing text[] := '{}';
  req_docs text[] := array['id_card', 'house_reg', 'education', 'bank_book'];
  all_docs text[] := array['id_card', 'house_reg', 'education', 'bank_book', 'work_cert', 'name_change', 'criminal', 'driving'];
  idn text; phone text;
begin
  if public.recruit_app_state(p_token) <> 'open' then
    raise exception 'ลิงก์นี้ใช้ไม่ได้แล้ว (%)', public.recruit_app_state(p_token) using errcode = 'P0001';
  end if;
  select * into l from public.recruit_app_links where token = p_token for update;
  if l.consent_at is null then raise exception 'กรุณายอมรับการเก็บและใช้ข้อมูลส่วนบุคคลก่อน'; end if;
  if jsonb_typeof(p_form) is distinct from 'object' or octet_length(p_form::text) > 60000 then
    raise exception 'ข้อมูลใบสมัครไม่ถูกต้องหรือยาวเกินไป';
  end if;
  if jsonb_typeof(coalesce(p_docs, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_docs, '[]'::jsonb)) > 40 then
    raise exception 'รายการเอกสารไม่ถูกต้อง';
  end if;
  for d in select * from jsonb_array_elements(coalesce(p_docs, '[]'::jsonb)) loop
    t := d ->> 'type';
    if t is null or not (t = any(all_docs)) or coalesce(d ->> 'path', '') not like p_token || '/' || t || '/%' then
      raise exception 'เอกสารไม่ถูกต้อง';
    end if;
    select o2.name, o2.metadata into o from storage.objects o2 where o2.bucket_id = 'recruit-app-docs' and o2.name = d ->> 'path';
    if not found then raise exception 'ไม่พบไฟล์ที่อัปโหลด กรุณาแนบใหม่'; end if;
    if v_docs @> jsonb_build_array(jsonb_build_object('path', d ->> 'path')) then continue; end if;
    if (select count(*) from jsonb_array_elements(v_docs) x where x ->> 'type' = t) >= 5 then
      raise exception 'แนบได้ไม่เกิน 5 ไฟล์ต่อเอกสาร';
    end if;
    v_docs := v_docs || jsonb_build_object('type', t, 'path', d ->> 'path', 'name', left(coalesce(d ->> 'name', 'file'), 120),
      'size', (o.metadata ->> 'size')::bigint, 'mime', o.metadata ->> 'mimetype', 'at', now());
  end loop;

  if p_submit then
    if not p_consent then raise exception 'กรุณายอมรับการเก็บและใช้ข้อมูลส่วนบุคคลก่อนส่ง'; end if;
    idn := regexp_replace(coalesce(p_form ->> 'idNumber', ''), '\D', '', 'g');
    phone := regexp_replace(coalesce(p_form ->> 'mobile', ''), '\D', '', 'g');
    if coalesce(trim(p_form ->> 'firstName'), '') = '' or coalesce(trim(p_form ->> 'lastName'), '') = '' then missing := array_append(missing, 'ชื่อ-นามสกุล'::text); end if;
    if length(idn) <> 13 then missing := array_append(missing, 'เลขบัตรประชาชน 13 หลัก'::text); end if;
    if coalesce(p_form ->> 'birthDate', '') !~ '^\d{4}-\d{2}-\d{2}$' then missing := array_append(missing, 'วันเกิด'::text); end if;
    if length(phone) not between 9 and 10 then missing := array_append(missing, 'เบอร์มือถือ'::text); end if;
    foreach t in array req_docs loop
      if not exists (select 1 from jsonb_array_elements(v_docs) x where x ->> 'type' = t) then
        missing := array_append(missing, (case t when 'id_card' then 'สำเนาบัตรประชาชน' when 'house_reg' then 'สำเนาทะเบียนบ้าน'
                                      when 'education' then 'สำเนาวุฒิการศึกษา' else 'สำเนาหน้าบัญชีธนาคารไทยพาณิชย์' end)::text);
      end if;
    end loop;
    if array_length(missing, 1) > 0 then raise exception 'ยังขาด: %', array_to_string(missing, ', '); end if;
  end if;

  update public.recruit_app_links
     set form = p_form, docs = v_docs,
         draft_saved_at = now(),
         submitted_at = case when p_submit then now() end
   where token = p_token;
  return jsonb_build_object('ok', true, 'status', case when p_submit then 'submitted' else 'open' end, 'saved_at', now(), 'docs', v_docs);
end $$;

revoke all on function public.recruit_app_open(text), public.recruit_app_consent(text, text), public.recruit_app_save(text, jsonb, jsonb, boolean, boolean) from public, anon, authenticated;
grant execute on function public.recruit_app_open(text), public.recruit_app_consent(text, text), public.recruit_app_save(text, jsonb, jsonb, boolean, boolean) to anon, authenticated;
