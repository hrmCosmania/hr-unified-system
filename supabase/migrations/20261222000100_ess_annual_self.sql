-- ประเมินประจำปี: พนักงานเขียน "ผลงานของตนเองในปีที่ผ่านมา" (ข้อความอิสระ ไม่มีคะแนน ไม่เข้าสูตรเกรด)
--   เขียน/แก้ได้ในแอพพนักงาน (/me/) ตลอดช่วงที่รอบประเมินยังเปิด (phase 1-3)
--   ผู้ประเมินเห็นข้อความนี้ในฟอร์มประเมินเป็นข้อมูลประกอบ (pm.annual_my_items คืน 'self')
--   ตารางเปิด RLS ไม่มี policy — เข้าถึงผ่านฟังก์ชันเท่านั้น
create table if not exists pm.annual_self (
  plan_id     uuid primary key references pm.performance_plans(id) on delete cascade,
  body        text not null default '' check (char_length(body) <= 4000),
  updated_at  timestamptz not null default now()
);
alter table pm.annual_self enable row level security;
revoke all on pm.annual_self from anon, authenticated;

-- แผนของพนักงานที่ล็อกอินในรอบล่าสุด (null = ไม่อยู่ในรอบ/ยกเว้น/พ้นสภาพ)
create or replace function public.ess_self_plan(p_code text) returns uuid
language sql stable security definer set search_path = pm, public as $$
  select ap.plan_id from pm.annual_people ap
  join pm.performance_plans pp on pp.id = ap.plan_id and pp.cycle_id = pm.annual_cycle()
  join pm.employees e on e.id = pp.employee_id
  where upper(e.employee_code) = upper(p_code) and not ap.exempt and not (pm.annual_gone() ? upper(e.employee_code))
$$;
revoke all on function public.ess_self_plan(text) from public, anon, authenticated;

create or replace function public.ess_self_get() returns jsonb
language plpgsql stable security definer set search_path = pm, public as $$
declare c jsonb; v_plan uuid; s pm.annual_settings; y int; b record;
begin
  c := public.ess_ctx();
  v_plan := public.ess_self_plan(c ->> 'code');
  if v_plan is null then return jsonb_build_object('eligible', false); end if;
  select st.* into s from pm.annual_settings st where st.cycle_id = pm.annual_cycle();
  select cy.year into y from pm.review_cycles cy where cy.id = s.cycle_id;
  select body, updated_at into b from pm.annual_self where plan_id = v_plan;
  return jsonb_build_object('eligible', true, 'year', y, 'open', s.phase <= 3, 'deadline', s.deadline,
    'body', coalesce(b.body, ''), 'updated_at', b.updated_at);
end $$;

create or replace function public.ess_self_save(p_body text) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare c jsonb; v_plan uuid; s pm.annual_settings; t text := left(coalesce(p_body, ''), 4000);
begin
  c := public.ess_ctx();
  v_plan := public.ess_self_plan(c ->> 'code');
  if v_plan is null then raise exception 'ไม่อยู่ในรอบประเมินประจำปี' using errcode = '42501'; end if;
  select st.* into s from pm.annual_settings st where st.cycle_id = pm.annual_cycle();
  if s.phase > 3 then raise exception 'รอบการประเมินปิดแล้ว' using errcode = '42501'; end if;
  insert into pm.annual_self (plan_id, body, updated_at) values (v_plan, t, now())
  on conflict (plan_id) do update set body = excluded.body, updated_at = now();
  return jsonb_build_object('ok', true, 'updated_at', now());
end $$;

revoke all on function public.ess_self_get(), public.ess_self_save(text) from public, anon;
grant execute on function public.ess_self_get(), public.ess_self_save(text) to authenticated;

-- ผู้ประเมินเห็นข้อความของผู้ถูกประเมิน (เพิ่มคีย์ 'self' เท่านั้น ส่วนอื่นเหมือนเดิม)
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
          'self', coalesce(sf.body, ''),
          'status', f.status, 'updated_at', f.updated_at, 'submitted_at', f.submitted_at) as item
      from pm.annual_people ap
      join pm.performance_plans p on p.id = ap.plan_id and p.cycle_id = v_cycle
      join pm.employees emp on emp.id = p.employee_id
      join pm.annual_forms f on f.plan_id = ap.plan_id and f.slot = case when ap.evaluator_id = e.id then 1 else 2 end
      left join pm.annual_self sf on sf.plan_id = ap.plan_id
      where not ap.exempt and (ap.evaluator_id = e.id or ap.evaluator2_id = e.id)
        and not (v_gone ? upper(emp.employee_code))
    ) x), '[]'::jsonb);
end $$;
