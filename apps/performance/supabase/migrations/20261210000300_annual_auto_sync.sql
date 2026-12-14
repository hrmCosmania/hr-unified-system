-- =====================================================================
-- ประเมินผลประจำปี: แบบประเมินตามทะเบียนพนักงาน / KPI / Competency อัตโนมัติ — 2026-12-10
--
-- เมื่อบันทึกในระบบ HR (hr_db) แล้ว employees / competencies / kpiDefinitions / competencyDictionary เปลี่ยน
-- ฐานข้อมูลปรับข้อมูลพนักงาน + โครงแบบประเมินของรอบล่าสุดให้เอง (กติกาเดียวกับ apps/performance/src/lib/annualRoster.ts)
--   • แตะเฉพาะคนที่ "ยังไม่มีใครเริ่มกรอก" ทุกฉบับ (status = none และ updated_at ว่าง) · รอบประกาศผลแล้ว (ขั้นตอน 4) ไม่แตะ
--   • ตำแหน่งที่ไม่มี KPI/Competency ในทะเบียน และ Job Code ไม่เปลี่ยน = คงของเดิมไว้ · ไม่มี Job Code = ไม่แตะแบบฟอร์ม
--   • ไม่เพิ่ม/ลบคนในรอบ ไม่เปลี่ยนผู้ประเมิน
--   • ค่าเดิมเก็บใน pm.audit_log (action = 'annual_hr_sync')
--   • ถ้าส่วนนี้ผิดพลาด การบันทึกในระบบ HR ยังสำเร็จ (แจ้ง warning)
-- =====================================================================

create or replace function pm.annual_apply_hr_db(p_data jsonb, p_dry boolean default false) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare
  v_cycle uuid; r record; e jsonb; v_job text; v_old_job text; v_level text; v_rank int; v_bmax numeric;
  v_info jsonb; v_plan jsonb; v_comps jsonb; v_kpis jsonb; v_changed boolean; out_ jsonb := '[]'::jsonb;
  c_levels constant jsonb := '{"S0":[0,"พนักงานปฏิบัติการ"],"S1":[1,"พนักงาน"],"S2":[2,"พนักงานอาวุโส"],"O1":[3,"เจ้าหน้าที่"],"O2":[4,"เจ้าหน้าที่อาวุโส"],"O3":[5,"หัวหน้าแผนก"],"M1":[6,"ผู้ช่วยผู้จัดการ/ผู้จัดการ"],"M2":[7,"ผู้จัดการอาวุโส"],"D1":[8,"กรรมการบริหาร"],"D2":[9,"กรรมการผู้จัดการ"],"C":[10,"ผู้บริหารสูงสุด (C-level)"]}';
begin
  v_cycle := pm.annual_cycle();
  if v_cycle is null then return out_; end if;
  if exists (select 1 from pm.annual_settings where cycle_id = v_cycle and phase = 4) then return out_; end if;
  if jsonb_typeof(p_data -> 'employees') is distinct from 'array' then return out_; end if;

  for r in
    select ap.plan_id, ap.info, ap.plan, emp.employee_code
    from pm.annual_people ap
    join pm.performance_plans pp on pp.id = ap.plan_id and pp.cycle_id = v_cycle
    join pm.employees emp on emp.id = pp.employee_id
    where not exists (select 1 from pm.annual_forms f where f.plan_id = ap.plan_id and (f.status <> 'none' or f.updated_at is not null))
  loop
    select x into e from jsonb_array_elements(p_data -> 'employees') x where upper(trim(x ->> 'empCode')) = r.employee_code limit 1;
    if e is null then continue; end if;

    v_job := coalesce(e ->> 'jobCode', '');
    v_old_job := coalesce(r.info ->> 'jobId', '');
    v_level := upper(trim(split_part(coalesce(e ->> 'level', ''), ',', 1)));
    if not c_levels ? v_level then v_level := 'O1'; end if;
    v_rank := (c_levels -> v_level ->> 0)::int;
    v_bmax := case when v_rank >= 6 then 75 else 50 end;
    v_info := coalesce(r.info, '{}'::jsonb) || jsonb_build_object(
      'name', coalesce(nullif(e ->> 'fullName', ''), e ->> 'empCode'), 'nick', trim(coalesce(e ->> 'nickname', '')),
      'position', coalesce(e ->> 'position', ''), 'dept', coalesce(e ->> 'department', ''), 'company', coalesce(e ->> 'company', ''),
      'jobId', v_job, 'level', v_level, 'levelName', c_levels -> v_level ->> 1,
      'behaviorMax', v_bmax, 'compMax', round(v_bmax * 0.3, 2), 'kpiMax', round(v_bmax * 0.7, 2));

    v_plan := coalesce(r.plan, '{}'::jsonb);
    if v_job <> '' then
      select jsonb_agg(jsonb_build_object(
               'id', a.c ->> 'code', 'type', a.c ->> 'type', 'name', coalesce(nullif(a.c ->> 'name', ''), d.x ->> 'name', a.c ->> 'code'),
               'weight', coalesce(nullif(a.c ->> 'weight', '')::numeric, 0),
               'expected', coalesce(to_jsonb(nullif(a.c ->> 'expectedLevel', '')::numeric), '""'::jsonb), 'rating', '',
               'def', coalesce(d.x ->> 'definition', ''),
               'lv', case when d.x is null then '[]'::jsonb else jsonb_build_array(d.x ->> 'level1', d.x ->> 'level2', d.x ->> 'level3', d.x ->> 'level4', d.x ->> 'level5') end
             ) order by a.i)
        into v_comps
        from jsonb_array_elements(coalesce(p_data -> 'competencies', '[]'::jsonb)) with ordinality a(c, i)
        left join lateral (select y as x from jsonb_array_elements(coalesce(p_data -> 'competencyDictionary', '[]'::jsonb)) y where y ->> 'code' = a.c ->> 'code' limit 1) d on true
       where a.c ->> 'jobCode' = v_job;

      select jsonb_agg(jsonb_build_object(
               'code', k ->> 'code', 'name', k ->> 'name', 'weight', coalesce(nullif(k ->> 'weight', '')::numeric, 0), 'rating', '',
               'target', coalesce(k ->> 'target', ''), 'formula', coalesce(k ->> 'formula', ''),
               'r', jsonb_build_array(k ->> 'rating1', k ->> 'rating2', k ->> 'rating3', k ->> 'rating4', k ->> 'rating5')
             ) order by k ->> 'code')
        into v_kpis
        from jsonb_array_elements(coalesce(p_data -> 'kpiDefinitions', '[]'::jsonb)) k
       where k ->> 'jobCode' = v_job;

      /* Job Code ใหม่ที่ยังไม่มีข้อมูล = ใช้ค่าเริ่มต้นแบบเดียวกับตอนเพิ่มคนเข้ารอบ */
      if v_comps is null and v_job <> v_old_job then
        select jsonb_agg(jsonb_build_object('id', g.code, 'type', 'Core', 'name', coalesce(d.x ->> 'name', g.code), 'weight', 20, 'expected', 4, 'rating', '',
                 'def', coalesce(d.x ->> 'definition', ''),
                 'lv', case when d.x is null then '[]'::jsonb else jsonb_build_array(d.x ->> 'level1', d.x ->> 'level2', d.x ->> 'level3', d.x ->> 'level4', d.x ->> 'level5') end) order by g.n)
          into v_comps
          from (select n, 'CC70-0' || n || '-' || case when v_rank >= 6 then 'M' when v_rank >= 3 then 'O' else 'P' end as code from generate_series(1, 5) n) g
          left join lateral (select y as x from jsonb_array_elements(coalesce(p_data -> 'competencyDictionary', '[]'::jsonb)) y where y ->> 'code' = g.code limit 1) d on true;
      end if;
      if v_kpis is null and v_job <> v_old_job then
        v_kpis := '[{"code":"","name":"","weight":"","rating":""},{"code":"","name":"","weight":"","rating":""},{"code":"","name":"","weight":"","rating":""}]'::jsonb;
      end if;

      if v_comps is not null then v_plan := jsonb_set(v_plan, '{comps}', v_comps); end if;
      if v_kpis is not null then v_plan := jsonb_set(v_plan, '{kpi}', v_kpis); end if;
    end if;

    v_changed := v_info is distinct from r.info or v_plan is distinct from r.plan;
    if not v_changed then continue; end if;

    out_ := out_ || jsonb_build_object('code', r.employee_code, 'jobFrom', v_old_job, 'jobTo', v_job,
      'levelFrom', r.info ->> 'level', 'levelTo', v_level,
      'kpiFrom', (select string_agg(coalesce(k ->> 'code', ''), ',' order by k ->> 'code') from jsonb_array_elements(coalesce(r.plan -> 'kpi', '[]'::jsonb)) k),
      'kpiTo', (select string_agg(coalesce(k ->> 'code', ''), ',' order by k ->> 'code') from jsonb_array_elements(coalesce(v_plan -> 'kpi', '[]'::jsonb)) k),
      'compFrom', (select string_agg(k ->> 'id', ',' order by k ->> 'id') from jsonb_array_elements(coalesce(r.plan -> 'comps', '[]'::jsonb)) k),
      'compTo', (select string_agg(k ->> 'id', ',' order by k ->> 'id') from jsonb_array_elements(coalesce(v_plan -> 'comps', '[]'::jsonb)) k));

    if p_dry then continue; end if;

    insert into pm.audit_log (actor_id, table_name, record_id, action, old_data)
    select auth.uid(), 'annual_people', r.plan_id, 'annual_hr_sync', jsonb_build_object('info', r.info, 'plan', r.plan);
    update pm.annual_people set info = v_info, plan = v_plan, updated_at = now() where plan_id = r.plan_id;
    update pm.annual_forms set form = v_plan where plan_id = r.plan_id and status = 'none' and updated_at is null and v_plan is distinct from r.plan;
  end loop;
  return out_;
end $$;

revoke execute on function pm.annual_apply_hr_db(jsonb, boolean) from public, anon, authenticated;

create or replace function public.hr_db_sync_annual() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.id = 'main' and (
       (old.data -> 'employees') is distinct from (new.data -> 'employees')
    or (old.data -> 'competencies') is distinct from (new.data -> 'competencies')
    or (old.data -> 'kpiDefinitions') is distinct from (new.data -> 'kpiDefinitions')
    or (old.data -> 'competencyDictionary') is distinct from (new.data -> 'competencyDictionary')) then
    begin
      perform pm.annual_apply_hr_db(new.data);
    exception when others then
      raise warning 'hr_db_sync_annual: %', sqlerrm;
    end;
  end if;
  return new;
end $$;

revoke execute on function public.hr_db_sync_annual() from public, anon, authenticated;

drop trigger if exists hr_db_sync_annual on public.hr_db;
create trigger hr_db_sync_annual after update of data on public.hr_db
  for each row execute function public.hr_db_sync_annual();
