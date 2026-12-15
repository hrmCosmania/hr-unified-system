-- ผู้ประเมินเห็นสถิติการมาทำงานที่ HR บันทึกไว้ (pm.annual_people.att) — คิดสดตอนเปิดหน้า ไม่ต้องกดส่ง
--   ช่องที่ HR ยังไม่ได้บันทึกส่งเป็น null (หน้าแบบประเมินแสดง "รอข้อมูล") · คะแนนรวมมีเมื่อครบ 4 ช่อง
--   เกณฑ์คะแนนตรงกับ ATTENDANCE_RULES ใน src/lib/annualScoring.ts
create or replace function pm.annual_att_snapshot(p_att jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  with v as (
    select (p_att ->> 'late')::numeric l, (p_att ->> 'sick')::numeric s,
           (p_att ->> 'personal')::numeric p, (p_att ->> 'absent')::numeric a
  ), c as (
    select l, s, p, a,
      case when l is null then null when l <= 3 then 10 when l <= 8 then 7 when l <= 13 then 5 when l <= 18 then 3 else 0 end sl,
      case when s is null then null when s <= 5 then 10 when s <= 12 then 7 when s <= 20 then 5 when s <= 30 then 3 else 0 end ss,
      case when p is null then null when p <= 2 then 10 when p <= 5 then 7 when p <= 9 then 4 when p <= 14 then 1 else 0 end sp,
      case when a is null then null when a <= 0 then 20 when a <= 1 then 10 else 0 end sa
    from v
  )
  select case when l is null and s is null and p is null and a is null then null else
    jsonb_build_object('late', l, 'sick', s, 'personal', p, 'absent', a,
      'score', jsonb_build_object('late', sl, 'sick', ss, 'personal', sp, 'absent', sa, 'total', sl + ss + sp + sa, 'max', 50))
  end from c
$$;
revoke all on function pm.annual_att_snapshot(jsonb) from public, anon, authenticated;

create or replace function pm.annual_my_items()
returns jsonb language plpgsql stable security definer set search_path to 'pm', 'public' as $$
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
        jsonb_build_object('plan_id', ap.plan_id, 'year', v_year, 'emp_code', emp.employee_code,
          'info', (ap.info - 'att') || case when pm.annual_att_snapshot(ap.att) is null then '{}'::jsonb
                  else jsonb_build_object('att', pm.annual_att_snapshot(ap.att)) end,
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
