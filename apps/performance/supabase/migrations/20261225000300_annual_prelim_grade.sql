-- ผู้ประเมินเห็น % และเกรดเบื้องต้นเมื่อให้คะแนนครบ: annual_my_items ส่ง prelim เพิ่ม
--   disc = คะแนนวินัย (ตัวเลขอย่างเดียว ไม่ส่งระดับใบเตือน/รายละเอียด) · line_lead = ใช้สัดส่วนกลุ่มปฏิบัติการ · two = มีผู้ประเมิน 2 คน
--   เกณฑ์ตรงกับ disciplineScore / isLineLead ใน src/lib · ส่วนอื่นของฟังก์ชันเหมือน 20261215000200
create or replace function pm.annual_my_items()
returns jsonb language plpgsql stable security definer set search_path to 'pm', 'public' as $$
declare e pm.employees; v_cycle uuid; v_year int; v_gone jsonb; v_disc jsonb;
begin
  e := pm.annual_evaluator();
  v_cycle := pm.annual_cycle();
  v_gone := pm.annual_gone();
  select c.year into v_year from pm.review_cycles c where c.id = v_cycle;
  select s.discipline_table into v_disc from pm.annual_settings s where s.cycle_id = v_cycle;
  return coalesce((
    select jsonb_agg(x.item order by x.nm)
    from (
      select ap.info ->> 'name' as nm,
        jsonb_build_object('plan_id', ap.plan_id, 'year', v_year, 'emp_code', emp.employee_code,
          'info', (ap.info - 'att') || case when pm.annual_att_snapshot(ap.att) is null then '{}'::jsonb
                  else jsonb_build_object('att', pm.annual_att_snapshot(ap.att)) end,
          'prelim', jsonb_build_object(
            'disc', coalesce((select (d ->> 'score')::numeric from jsonb_array_elements(v_disc) d where d ->> 'code' = ap.disc_code limit 1), (v_disc -> 0 ->> 'score')::numeric),
            'line_lead', coalesce(ap.line_lead, coalesce(ap.info ->> 'position', '') like '%หัวหน้าไลน์%'),
            'two', ap.evaluator2_id is not null),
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
