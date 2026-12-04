-- =====================================================================
-- ประเมินประจำปี: ซ่อนพนักงานที่ลาออกแล้ว
--   ที่มา: ทะเบียนพนักงานในแอปหลัก (public.hr_db → สถานะ "สิ้นสุดสถานะ (Inactive)") — ใช้ค่าสดจากทะเบียนโดยตรง
--   ไม่ต้องรอซิงก์เข้า pm.employees · ถ้าทะเบียนไม่มีคนนั้นเลยและ pm.employees เป็น terminated ก็นับว่าลาออก
--   ถ้าทะเบียนยังเป็น Active ถือว่ายังอยู่ (ทะเบียนชนะ pm.employees ที่อาจยังไม่ซิงก์)
--
--   pm.annual_gone()          — แผนที่ {รหัสพนักงาน: {end: วันที่สิ้นสุด}} ของคนที่ลาออกแล้ว (ใช้ภายในเท่านั้น)
--   pm.annual_hr_overview()   — เพิ่ม active / end_date ของผู้ถูกประเมิน และ evaluator_active / evaluator2_active ของผู้ประเมิน
--   pm.annual_my_items()      — ผู้ประเมินไม่เห็นคนที่ลาออกแล้วในรายการที่ต้องประเมิน
--   ข้อมูลเดิม (แบบประเมินที่กรอกไว้) ไม่ถูกลบ — แค่ไม่แสดง/ไม่นับ ถ้าตั้งสถานะกลับเป็น Active ก็กลับมาเอง
-- ลำดับ: รันหลัง 20261125000800_hr_unified_sync.sql และ 20261204000100/0200
-- =====================================================================

create or replace function pm.annual_gone() returns jsonb
language sql stable security definer set search_path = pm, public as $$
  select coalesce(jsonb_object_agg(code, jsonb_build_object('end', end_date)), '{}'::jsonb)
  from (
    select upper(trim(r.emp_code)) as code, r.end_date from public.hr_db_employee_rows() r where not r.active
    union all
    select upper(e.employee_code), e.termination_date from pm.employees e
     where e.status = 'terminated'
       and not exists (select 1 from public.hr_db_employee_rows() r where upper(trim(r.emp_code)) = upper(e.employee_code))
  ) s
$$;

-- ผู้ประเมิน: รายการที่ต้องประเมิน (ไม่รวมคนที่ลาออกแล้ว)
create or replace function pm.annual_my_items() returns jsonb
language plpgsql stable security definer set search_path = pm, public as $$
declare e pm.employees; v_cycle uuid; v_year int; v_gone jsonb;
begin
  e := pm.annual_evaluator();
  v_cycle := pm.annual_cycle();
  v_gone := pm.annual_gone();
  select c.year into v_year from pm.review_cycles c where c.id = v_cycle;
  return coalesce((
    select jsonb_agg(x.item order by x.nm)
    from (
      select ap.info ->> 'name' as nm,
        jsonb_build_object('plan_id', ap.plan_id, 'year', v_year, 'emp_code', emp.employee_code, 'info', ap.info,
          'role', case when ap.evaluator_id = e.id then 1 else 2 end,
          'form', case when f.updated_at is null then ap.plan else f.form end,
          'status', f.status, 'updated_at', f.updated_at, 'submitted_at', f.submitted_at) as item
      from pm.annual_people ap
      join pm.performance_plans p on p.id = ap.plan_id and p.cycle_id = v_cycle
      join pm.employees emp on emp.id = p.employee_id
      join pm.annual_forms f on f.plan_id = ap.plan_id and f.slot = case when ap.evaluator_id = e.id then 1 else 2 end
      where not ap.exempt and (ap.evaluator_id = e.id or ap.evaluator2_id = e.id)
        and not (v_gone ? upper(emp.employee_code))
    ) x), '[]'::jsonb);
end $$;

-- HR: ภาพรวมทั้งรอบ (เพิ่มสถานะลาออก)
create or replace function pm.annual_hr_overview() returns jsonb
language plpgsql stable security definer set search_path = pm, public as $$
declare v_cycle uuid; v_year int; s pm.annual_settings; v_gone jsonb;
begin
  perform pm.annual_require_hr();
  v_cycle := pm.annual_cycle();
  if v_cycle is null then return null; end if;
  v_gone := pm.annual_gone();
  select * into s from pm.annual_settings where cycle_id = v_cycle;
  select c.year into v_year from pm.review_cycles c where c.id = v_cycle;
  return jsonb_build_object(
    'cycle_id', v_cycle, 'year', v_year,
    'settings', jsonb_build_object('cycle_start', s.cycle_start, 'cycle_end', s.cycle_end, 'deadline', s.deadline, 'pay_date', s.pay_date,
      'phase', s.phase, 'discipline_table', s.discipline_table),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'plan_id', ap.plan_id, 'employee_id', p.employee_id, 'emp_code', emp.employee_code, 'info', ap.info,
        'active', not (v_gone ? upper(emp.employee_code)),
        'end_date', coalesce(v_gone -> upper(emp.employee_code) ->> 'end', emp.termination_date::text),
        'evaluator_code', (select employee_code from pm.employees where id = ap.evaluator_id),
        'evaluator2_code', (select employee_code from pm.employees where id = ap.evaluator2_id),
        'evaluator_active', (select not (v_gone ? upper(x.employee_code)) from pm.employees x where x.id = ap.evaluator_id),
        'evaluator2_active', (select not (v_gone ? upper(x.employee_code)) from pm.employees x where x.id = ap.evaluator2_id),
        'weight2', ap.weight2, 'exempt', ap.exempt, 'line_lead', ap.line_lead, 'special_raise', ap.special_raise,
        'att', ap.att, 'disc_code', ap.disc_code,
        'forms', coalesce((select jsonb_agg(jsonb_build_object('slot', f.slot, 'status', f.status, 'updated_at', f.updated_at, 'updated_by', f.updated_by,
                  'submitted_at', f.submitted_at, 'form', case when f.updated_at is null then ap.plan else f.form end) order by f.slot)
                from pm.annual_forms f where f.plan_id = ap.plan_id), '[]'::jsonb)
      ) order by ap.info ->> 'name')
      from pm.annual_people ap
      join pm.performance_plans p on p.id = ap.plan_id and p.cycle_id = v_cycle
      join pm.employees emp on emp.id = p.employee_id), '[]'::jsonb));
end $$;

-- ฟังก์ชันภายใน: ไม่เปิดให้เรียกผ่าน API (มีข้อมูลสถานะพนักงานจากทะเบียน)
revoke execute on function pm.annual_gone() from public, anon, authenticated;
