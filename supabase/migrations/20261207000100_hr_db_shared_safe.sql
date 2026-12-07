-- ฐานข้อมูล HR กลาง (hr_db): ใช้ร่วมกันได้ทุกบัญชี HR + เก็บประวัติ + กันข้อมูลหายผิดปกติ (2026-12-07)
--
-- 1) สิทธิ์: เดิม policy hr_db_admin_only (migration harden_hr_db_interim, 2026-11-02) ให้เข้าได้บัญชีเดียว
--    บัญชี HR อื่นจึงอ่าน/บันทึกฐานกลางไม่ได้ และทำงานอยู่บนข้อมูลในเครื่องตัวเองโดยไม่รู้ตัว
--    ใหม่: บัญชีที่มี role admin หรือ hr ใน plfl_profile (ตั้งที่ระบบเงินเดือน › ผู้ใช้) — ผู้ประเมิน (@appraisal.local)
--    และบัญชีอื่นยังเข้าไม่ได้เหมือนเดิม
-- 2) ประวัติ: ทุกครั้งที่บันทึก เก็บ "ค่าเดิม" ของหัวข้อที่เปลี่ยน (เช่น employees, contractDocs) ลง hr_db_history 30 วัน
--    กู้คืน: select changed->'employees' from hr_db_history where row_id='main' and saved_at > '<เวลาก่อนเกิดปัญหา>' order by saved_at limit 1;
-- 3) กันหาย:
--    ก) บันทึกจากหน้าเว็บต้องบอกว่าแก้ต่อจากฉบับไหน (data._base = updated_at ที่โหลดมา) และต้องตรงกับฉบับบนคลาวด์
--       → หน้าเว็บเวอร์ชันเก่าที่เปิดค้างไว้ (ไม่ส่ง _base) หรือข้อมูลในเครื่องที่เก่ากว่า จะบันทึกทับไม่ได้อีก
--    ข) ปฏิเสธการบันทึกที่ทำให้รายการหลักหายเกินปกติในครั้งเดียว
--    การแก้ผ่าน SQL Editor / service (auth.uid() ว่าง) ไม่ถูกตรวจข้อ ก) · ตั้งใจลบจำนวนมาก: set local hr.allow_shrink = 'on';

-- 1) สิทธิ์
drop policy if exists hr_db_admin_only on public.hr_db;
drop policy if exists hr_db_hr_accounts on public.hr_db;
create policy hr_db_hr_accounts on public.hr_db for all to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'))
  with check ((select public.plfl_role()) in ('admin', 'hr'));

-- 2) ประวัติ
create table if not exists public.hr_db_history (
  id bigserial primary key,
  row_id text not null,
  saved_at timestamptz not null default now(),
  saved_by uuid default auth.uid(),
  old_updated_at timestamptz,
  changed jsonb not null            -- { หัวข้อ: ค่าเดิมก่อนบันทึก } (หัวข้อที่ถูกลบ = ค่าเดิม, หัวข้อใหม่ = null)
);
create index if not exists hr_db_history_row_time on public.hr_db_history (row_id, saved_at desc);
alter table public.hr_db_history enable row level security;   -- ไม่มี policy: อ่านได้เฉพาะผู้ดูแลผ่าน SQL Editor
revoke all on public.hr_db_history from anon, authenticated;

-- 3) ตรวจก่อนบันทึก + เก็บประวัติ
create or replace function public.hr_db_guard_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text; o int; n int; diff jsonb;
  watched text[] := array['employees','jd','kpiDefinitions','competencies','competencyDictionary',
                          'probationActions','onboardingChecklists','positionRevisions',
                          'recruitmentRequisitions','recruitmentCandidates'];
begin
  if auth.uid() is not null and new.id = 'main' then
    if (new.data ->> '_base') is null or (new.data ->> '_base')::timestamptz is distinct from old.updated_at then
      raise exception 'บันทึกไม่สำเร็จ: หน้านี้ใช้ข้อมูลฉบับเก่ากว่าฐานข้อมูลกลาง — กรุณารีเฟรชหน้าเว็บ (กด F5) แล้วทำรายการอีกครั้ง'
        using errcode = 'P0001';
    end if;
  end if;
  new.data := new.data - '_base';
  if new.data is not distinct from old.data then return new; end if;

  if coalesce(current_setting('hr.allow_shrink', true), '') <> 'on' then
    foreach k in array watched loop
      o := case when jsonb_typeof(old.data -> k) = 'array' then jsonb_array_length(old.data -> k) else 0 end;
      n := case when jsonb_typeof(new.data -> k) = 'array' then jsonb_array_length(new.data -> k) else 0 end;
      if o >= 3 and n < o - greatest(2, ceil(o * 0.2)::int) then
        raise exception 'บันทึกไม่สำเร็จ: ข้อมูล "%" จะลดจาก % เหลือ % รายการในครั้งเดียว ซึ่งผิดปกติ — กรุณารีเฟรชหน้าเว็บแล้วลองใหม่ (ระบบป้องกันข้อมูลหาย)', k, o, n
          using errcode = 'P0001';
      end if;
    end loop;
  end if;

  select jsonb_object_agg(key, old.data -> key) into diff
  from (select jsonb_object_keys(old.data) key union select jsonb_object_keys(new.data)) ks
  where (old.data -> key) is distinct from (new.data -> key);
  if diff is not null then
    insert into public.hr_db_history (row_id, old_updated_at, changed) values (old.id, old.updated_at, diff);
  end if;
  delete from public.hr_db_history where saved_at < now() - interval '30 days';
  return new;
end $$;

drop trigger if exists hr_db_guard_history on public.hr_db;
create trigger hr_db_guard_history before update on public.hr_db
  for each row execute function public.hr_db_guard_history();
