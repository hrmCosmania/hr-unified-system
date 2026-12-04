-- =====================================================================
-- ย้ายข้อมูลประเมินประจำปีจากหน้าผู้ประเมินเดิม (public.appr_*) + แอปหลัก (hr_db.annualAppraisal) เข้า pm.annual_* — 2026-12-04
--   pm.annual_import_portal(p_year)  เรียกโดย HR · ทำซ้ำได้ (idempotent) ไม่เขียนทับแบบที่แก้ใน GrowTogether ใหม่กว่า
--   อ่านจาก
--     public.appr_rounds / appr_items : รายชื่อ ผู้ประเมิน 1-2 คน น้ำหนัก แบบฟอร์ม (คะแนนที่กรอกแล้วด้วย) สถานะ
--     public.hr_db (id='main').data.annualAppraisal : ตั้งค่ารอบ + flags (ไม่อยู่ในเกณฑ์/หัวหน้าไลน์/ปรับเงินเดือนพิเศษ) + สถิติ + วินัย
--   พนักงานที่ไม่มีใน pm.employees จะถูกข้าม (นับแยกในผลลัพธ์)
-- ตารางเดิมไม่ถูกแก้/ลบ — ปิดหน้าเก่าทีหลังเมื่อตรวจข้อมูลครบแล้ว
-- =====================================================================
create or replace function pm.annual_import_portal(p_year int default null) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare
  v_year int; v_cycle uuid; c pm.review_cycles; r public.appr_rounds; aa jsonb; st jsonb;
  it public.appr_items; emp pm.employees; e1 pm.employees; e2 pm.employees; v_plan uuid; v_skel jsonb; w2 numeric;
  n_items int := 0; n_skip int := 0; n_flags int := 0; n_flags_skip int := 0; k text; v jsonb; fl jsonb; att jsonb; disc jsonb;
begin
  perform pm.annual_require_hr();
  v_year := coalesce(p_year, (select max(year) from public.appr_rounds));
  if v_year is null then raise exception 'ไม่พบรอบประเมินในหน้าผู้ประเมินเดิม'; end if;
  select * into c from pm.review_cycles where year = v_year order by (status = 'active') desc, start_date desc limit 1;
  if c.id is null then raise exception 'ยังไม่มีรอบประเมินปี % ใน GrowTogether', v_year; end if;
  v_cycle := c.id;
  select * into r from public.appr_rounds where year = v_year;
  select data -> 'annualAppraisal' into aa from public.hr_db where id = 'main';
  st := case when coalesce(aa -> 'settings' ->> 'year', '') = v_year::text then aa -> 'settings' else '{}'::jsonb end;

  insert into pm.annual_settings (cycle_id, cycle_start, cycle_end, deadline, pay_date, phase)
  values (v_cycle, coalesce(nullif(st ->> 'cycleStart', '')::date, c.start_date), coalesce(nullif(st ->> 'cycleEnd', '')::date, c.end_date),
          coalesce(nullif(st ->> 'deadline', '')::date, r.deadline), nullif(st ->> 'payDate', '')::date,
          greatest(1, least(4, coalesce(nullif(st ->> 'phase', '')::int, r.phase, 1))))
  on conflict (cycle_id) do update set cycle_start = excluded.cycle_start, cycle_end = excluded.cycle_end, deadline = excluded.deadline,
    pay_date = excluded.pay_date, phase = excluded.phase, updated_at = now();
  if jsonb_typeof(st -> 'disciplineTable') = 'array' and jsonb_array_length(st -> 'disciplineTable') > 0 then
    update pm.annual_settings set discipline_table = st -> 'disciplineTable' where cycle_id = v_cycle;
  end if;

  for it in select * from public.appr_items where year = v_year order by emp_code loop
    select * into emp from pm.employees where employee_code = upper(it.emp_code);
    if emp.id is null then n_skip := n_skip + 1; continue; end if;
    select * into e1 from pm.employees where employee_code = upper(nullif(it.evaluator_code, ''));
    select * into e2 from pm.employees where employee_code = upper(nullif(it.evaluator2_code, ''));
    if e2.id is not null and e2.id = e1.id then e2 := null; end if;
    w2 := case when e2.id is null then 0 when coalesce(it.weight2, 0) >= 1 then least(99, it.weight2) else 40 end;

    -- โครงแบบฟอร์มเริ่มต้น = แบบที่ HR ส่งไป แต่ล้างคะแนน/ความเห็น (KPI แบบกรอกเอง = ว่าง)
    v_skel := it.form || jsonb_build_object(
      'comps', coalesce((select jsonb_agg(x || '{"rating":""}'::jsonb order by o) from jsonb_array_elements(coalesce(it.form -> 'comps', '[]'::jsonb)) with ordinality t(x, o)), '[]'::jsonb),
      'kpi', case when exists (select 1 from jsonb_array_elements(coalesce(it.form -> 'kpi', '[]'::jsonb)) kx where coalesce(kx ->> 'code', '') <> '')
                  then coalesce((select jsonb_agg(x || '{"rating":""}'::jsonb order by o) from jsonb_array_elements(it.form -> 'kpi') with ordinality t(x, o)), '[]'::jsonb)
                  else '[]'::jsonb end,
      'strengths', '', 'develop', '', 'comment', '');

    insert into pm.performance_plans (cycle_id, employee_id, manager_id) values (v_cycle, emp.id, e1.id)
    on conflict (cycle_id, employee_id) do update set manager_id = excluded.manager_id
    returning id into v_plan;
    insert into pm.annual_people (plan_id, evaluator_id, evaluator2_id, weight2, info, plan)
    values (v_plan, e1.id, e2.id, w2, it.info, v_skel)
    on conflict (plan_id) do update set evaluator_id = excluded.evaluator_id, evaluator2_id = excluded.evaluator2_id, weight2 = excluded.weight2,
      info = excluded.info, plan = excluded.plan, updated_at = now();

    insert into pm.annual_forms (plan_id, slot, evaluator_id, form, status, updated_at, updated_by, submitted_at)
    values (v_plan, 1, e1.id, case when it.form_updated_at is null then v_skel else it.form end, case when it.form_updated_at is null then 'none' else it.status end,
            it.form_updated_at, it.form_updated_by, it.submitted_at)
    on conflict (plan_id, slot) do update set evaluator_id = excluded.evaluator_id, form = excluded.form, status = excluded.status,
      updated_at = excluded.updated_at, updated_by = excluded.updated_by, submitted_at = excluded.submitted_at
    where pm.annual_forms.updated_at is null or excluded.updated_at > pm.annual_forms.updated_at;
    if e2.id is not null then
      insert into pm.annual_forms (plan_id, slot, evaluator_id, form, status, updated_at, updated_by, submitted_at)
      values (v_plan, 2, e2.id, case when it.form2_updated_at is null then v_skel else it.form2 end, case when it.form2_updated_at is null then 'none' else it.status2 end,
              it.form2_updated_at, it.form2_updated_by, it.submitted2_at)
      on conflict (plan_id, slot) do update set evaluator_id = excluded.evaluator_id, form = excluded.form, status = excluded.status,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by, submitted_at = excluded.submitted_at
      where pm.annual_forms.updated_at is null or excluded.updated_at > pm.annual_forms.updated_at;
    end if;
    n_items := n_items + 1;
  end loop;

  -- flags: ไม่อยู่ในเกณฑ์ (exempt) / หัวหน้าไลน์ / ปรับเงินเดือนพิเศษ — คนที่ไม่อยู่ในเกณฑ์และไม่มีรายการประเมิน ก็สร้างแถวไว้เพื่อให้ HR เห็นและนำกลับได้
  fl := coalesce(aa -> 'flags' -> v_year::text, '{}'::jsonb);
  if jsonb_typeof(fl) = 'object' then
    for k, v in select * from jsonb_each(fl) loop
      select * into emp from pm.employees where employee_code = upper(k);
      if emp.id is null then n_flags_skip := n_flags_skip + 1; continue; end if;
      select id into v_plan from pm.performance_plans where cycle_id = v_cycle and employee_id = emp.id;
      if v_plan is null and coalesce((v ->> 'exempt')::boolean, false) then
        insert into pm.performance_plans (cycle_id, employee_id) values (v_cycle, emp.id) returning id into v_plan;
      end if;
      if v_plan is null then continue; end if;
      insert into pm.annual_people (plan_id, info) values (v_plan, jsonb_build_object('name', concat_ws(' ', emp.first_name_th, nullif(emp.last_name_th, '-')), 'nick', coalesce(emp.nickname, '')))
      on conflict (plan_id) do nothing;
      update pm.annual_people set
        exempt = case when v ? 'exempt' then coalesce((v ->> 'exempt')::boolean, false) else exempt end,
        line_lead = case when v ? 'lineLead' then (v ->> 'lineLead')::boolean else line_lead end,
        special_raise = case when v ? 'specialRaise' then coalesce((v ->> 'specialRaise')::boolean, false) else special_raise end,
        updated_at = now()
      where plan_id = v_plan;
      n_flags := n_flags + 1;
    end loop;
  end if;

  -- สถิติการมาทำงาน (ที่ HR แก้เอง) และวินัย
  att := coalesce(aa -> 'att' -> v_year::text, '{}'::jsonb);
  if jsonb_typeof(att) = 'object' then
    for k, v in select * from jsonb_each(att) loop
      if jsonb_typeof(v) = 'object' then
        update pm.annual_people ap set att = v, updated_at = now()
        from pm.performance_plans p join pm.employees e on e.id = p.employee_id
        where ap.plan_id = p.id and p.cycle_id = v_cycle and e.employee_code = upper(k);
      end if;
    end loop;
  end if;
  disc := coalesce(aa -> 'disc' -> v_year::text, '{}'::jsonb);
  if jsonb_typeof(disc) = 'object' then
    for k, v in select * from jsonb_each(disc) loop
      if jsonb_typeof(v) = 'string' and (v #>> '{}') <> '' then
        update pm.annual_people ap set disc_code = v #>> '{}', updated_at = now()
        from pm.performance_plans p join pm.employees e on e.id = p.employee_id
        where ap.plan_id = p.id and p.cycle_id = v_cycle and e.employee_code = upper(k);
      end if;
    end loop;
  end if;

  return jsonb_build_object('year', v_year, 'cycle_id', v_cycle, 'items', n_items, 'skipped_items', n_skip, 'flags', n_flags, 'skipped_flags', n_flags_skip);
end $$;
revoke execute on function pm.annual_import_portal(int) from public, anon;
grant execute on function pm.annual_import_portal(int) to authenticated;
