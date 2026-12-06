-- ประเมินผลประจำปี: HR ล้างคะแนนแบบประเมินกลับเป็นค่าเริ่มต้น (ใช้หลังทดสอบระบบ หรือให้ผู้ประเมินเริ่มใหม่)
--   pm.annual_hr_reset_forms(p_plan, p_slot)
--     p_plan = null  → ทุกฉบับในรอบล่าสุด (pm.annual_cycle())
--     p_slot = null  → ทั้งผู้ประเมินหลักและคนที่ 2 ของแผนนั้น
--   ผล: form = โครงแบบฟอร์มของคนนั้น (annual_people.plan), status = none, ล้างเวลาแก้/ส่ง
--       (updated_at = null ทำให้การนำเข้า/ประกาศรายชื่อครั้งถัดไปสร้างโครงฟอร์มใหม่ทับได้ เหมือนฉบับที่ยังไม่มีใครแตะ)
--   ไม่แตะ: ผู้ประเมินที่มอบหมาย น้ำหนัก ตัวเลือกรายคน สถิติ วินัย ตั้งค่ารอบ
--   ทำไม่ได้เมื่อรอบอยู่ขั้นตอน 4 (ประกาศผลแล้ว) · ฉบับเดิมเก็บไว้ใน pm.audit_log (action = 'annual_reset') กู้คืนได้
create or replace function pm.annual_hr_reset_forms(p_plan uuid default null, p_slot int default null) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare v_cycle uuid; v_phase int; v_n int;
begin
  perform pm.annual_require_hr();
  if p_slot is not null and p_slot not in (1, 2) then raise exception 'slot ต้องเป็น 1 หรือ 2'; end if;
  v_cycle := pm.annual_cycle();
  if v_cycle is null then raise exception 'ยังไม่มีรอบประเมินประจำปี'; end if;
  select phase into v_phase from pm.annual_settings where cycle_id = v_cycle;
  if v_phase = 4 then raise exception 'รอบนี้ประกาศผลแล้ว (ขั้นตอน 4) — เปลี่ยนขั้นตอนกลับก่อนจึงล้างคะแนนได้'; end if;

  with target as (
    select f.plan_id, f.slot, to_jsonb(f) old_row, ap.plan
    from pm.annual_forms f
    join pm.annual_people ap on ap.plan_id = f.plan_id
    join pm.performance_plans pp on pp.id = f.plan_id and pp.cycle_id = v_cycle
    where (p_plan is null or f.plan_id = p_plan) and (p_slot is null or f.slot = p_slot)
      and (f.status <> 'none' or f.updated_at is not null)
    for update of f
  ), logged as (
    insert into pm.audit_log (actor_id, table_name, record_id, action, old_data)
    select auth.uid(), 'annual_forms', t.plan_id, 'annual_reset', t.old_row from target t
  ), done as (
    update pm.annual_forms f set form = coalesce(t.plan, '{}'::jsonb), status = 'none', updated_at = null, updated_by = null, submitted_at = null
    from target t where f.plan_id = t.plan_id and f.slot = t.slot
    returning 1
  )
  select count(*) into v_n from done;
  return jsonb_build_object('reset', v_n);
end $$;

revoke execute on function pm.annual_hr_reset_forms(uuid, int) from public, anon, authenticated;
grant execute on function pm.annual_hr_reset_forms(uuid, int) to authenticated;
