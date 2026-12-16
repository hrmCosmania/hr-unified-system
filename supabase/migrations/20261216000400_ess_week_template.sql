-- แอพพนักงานอ่านตารางกะจากแม่แบบรายสัปดาห์ + ข้อยกเว้น (ess_me ส่ง roster ที่รวมแล้ว: ย้อนหลัง 62 วัน ถึงล่วงหน้า 60 วัน)
--   แทนที่ ess_me ของ 20261216000300 (ส่วนอื่นเหมือนเดิม)
-- ตารางกะ = แม่แบบรายสัปดาห์ของพนักงาน + ข้อยกเว้น (เหมือน E.codeOn ใน payroll/js/engine.js)
--   ลำดับ: เซลล์ข้อยกเว้นใน roster > (นอกช่วงจ้างงาน = ว่าง) > วันหยุดบริษัท (HOL) > แม่แบบ (emp.week[7] / emp.weekAlt สัปดาห์คี่ ถ้าไม่มี = ตามรูปแบบ pattern)
create or replace function public.ess_day_code(p_emp jsonb, p_cell text, p_d date, p_conf jsonb) returns text
language plpgsql stable set search_path = public as $$
declare
  ds text := to_char(p_d, 'YYYY-MM-DD'); dw int := extract(dow from p_d)::int; wk int := floor(((p_d - date '1970-01-01') - 4) / 7.0)::int;
  pat text := coalesce(nullif(p_emp ->> 'pattern', ''), 'SIX'); work text; w jsonb; shifts jsonb := coalesce(p_conf -> 'shifts', '[]'::jsonb);
  has_hol boolean; day_c text; night_c text; team_a boolean := coalesce(p_emp ->> 'team', 'A') <> 'B';
begin
  if nullif(p_cell, '') is not null then return p_cell; end if;
  if nullif(p_emp ->> 'start', '') is not null and ds < (p_emp ->> 'start') then return ''; end if;
  if nullif(p_emp ->> 'end', '') is not null and ds > (p_emp ->> 'end') then return ''; end if;
  select exists (select 1 from jsonb_array_elements(shifts) s where s ->> 'code' = 'HOL') into has_hol;
  if has_hol and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_conf -> 'holidays') = 'array' then p_conf -> 'holidays' else '[]'::jsonb end) h
        where h ->> 'date' = ds and (coalesce(h ->> 'co', '') = '' or h ->> 'co' = coalesce(p_emp ->> 'company', ''))) then
    return 'HOL';
  end if;
  if jsonb_typeof(p_emp -> 'week') = 'array' and jsonb_array_length(p_emp -> 'week') = 7 then
    w := case when wk % 2 <> 0 and jsonb_typeof(p_emp -> 'weekAlt') = 'array' and jsonb_array_length(p_emp -> 'weekAlt') = 7 then p_emp -> 'weekAlt' else p_emp -> 'week' end;
    return coalesce(w ->> dw, '');
  end if;
  select case when exists (select 1 from jsonb_array_elements(shifts) s where s ->> 'code' = p_emp ->> 'shift') then p_emp ->> 'shift'
              else (select s ->> 'code' from jsonb_array_elements(shifts) s where coalesce(s ->> 'type', 'WORK') = 'WORK' limit 1) end into work;
  if pat ~ '^PC[1-5]$' then return case when dw = substr(pat, 3, 1)::int then 'OFF' else work end; end if;
  if pat = 'OFFICE5' then return case when dw in (0, 6) then 'OFF' else work end; end if;
  if pat = 'ROTATE' then
    if dw = 0 then return 'OFF'; end if;
    day_c := case when exists (select 1 from jsonb_array_elements(shifts) s where s ->> 'code' = 'D') then 'D' else work end;
    night_c := case when exists (select 1 from jsonb_array_elements(shifts) s where s ->> 'code' = 'N') then 'N' else work end;
    return case when (wk % 2 = 0) = team_a then day_c else night_c end;
  end if;
  return case when dw = 0 then 'OFF' else work end;
end $$;
revoke all on function public.ess_day_code(jsonb, text, date, jsonb) from public, anon, authenticated;

create or replace function public.ess_me() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c jsonb; h jsonb; eid text; emp jsonb; conf jsonb; d0 text; m0 text; m1 text; card text; code text; reports text[]; rost jsonb;
  today text := to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD');
begin
  c := public.ess_ctx(); h := c -> 'hr'; eid := c ->> 'eid'; code := c ->> 'code';
  select data into conf from public.plfl_doc where key = 'config';
  if eid is not null then select data -> eid into emp from public.plfl_doc where key = 'employees'; end if;
  select data into rost from public.plfl_doc where key = 'roster';
  rost := coalesce(rost, '{}'::jsonb);
  card := nullif(trim(coalesce(emp ->> 'card', '')), '');
  d0 := to_char((now() at time zone 'Asia/Bangkok')::date - 62, 'YYYY-MM-DD');
  m0 := left(d0, 7); m1 := left(today, 7);
  reports := array(select public.ess_reports(code));
  return jsonb_build_object(
    'code', code, 'name', c ->> 'name', 'nick', h ->> 'nickname', 'position', h ->> 'position', 'dept', h ->> 'department',
    'division', h ->> 'division', 'company', h ->> 'company', 'startDate', h ->> 'startDate', 'email', h ->> 'email',
    'today', today, 'now', to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'inPayroll', eid is not null,
    'emp', case when emp is null then null else jsonb_build_object('id', eid, 'shift', emp ->> 'shift', 'pattern', emp ->> 'pattern', 'team', emp ->> 'team', 'payType', emp ->> 'payType', 'start', emp ->> 'start', 'end', emp ->> 'end') end,
    'shifts', coalesce(conf -> 'shifts', '[]'::jsonb),
    'holidays', coalesce((select jsonb_agg(hh - 'co') from jsonb_array_elements(case when jsonb_typeof(conf -> 'holidays') = 'array' then conf -> 'holidays' else '[]'::jsonb end) hh
      where coalesce(hh ->> 'co', '') = '' or hh ->> 'co' = coalesce(emp ->> 'company', '')), '[]'::jsonb),
    'leaveTypes', coalesce(conf -> 'leaveTypes', '[]'::jsonb),
    'cutoff', coalesce(conf -> 'settings' -> 'cutoffDay', '0'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('name', s ->> 'name', 'lat', (s ->> 'lat')::numeric, 'lng', (s ->> 'lng')::numeric, 'radius', (s ->> 'radius')::numeric))
                       from jsonb_array_elements(case when jsonb_typeof(conf -> 'settings' -> 'sites') = 'array' then conf -> 'settings' -> 'sites' else '[]'::jsonb end) s), '[]'::jsonb),
    'anywhere', public.ess_punch_anywhere_emp(code),
    'roster', coalesce((select jsonb_object_agg(to_char(g, 'YYYY-MM-DD'), x.code)
                        from generate_series(d0::date, today::date + 60, interval '1 day') gs(g),
                        lateral (select public.ess_day_code(emp, rost -> (eid || '|' || to_char(g, 'YYYY-MM-DD')) #>> '{}', g::date, conf) code) x
                        where eid is not null and emp is not null and x.code <> ''), '{}'::jsonb),
    'punches', coalesce((select jsonb_agg(p order by p ->> 't') from public.plfl_doc d, jsonb_array_elements(d.data) p
                         where d.key in ('punches:' || m0, 'punches:' || m1, 'punches:' || to_char(to_date(m0 || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM'))
                           and jsonb_typeof(d.data) = 'array' and p ->> 't' >= d0
                           and upper(trim(p ->> 'c')) in (upper(code), upper(coalesce(card, code)))), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(r.value order by r.value ->> 'createdAt' desc) from public.plfl_doc d, jsonb_each(d.data) r
                          where d.key = 'requests' and eid is not null and r.value ->> 'e' = eid
                            and left(r.value ->> 'date', 4) >= to_char(now() at time zone 'Asia/Bangkok' - interval '1 year', 'YYYY')), '[]'::jsonb),
    'quotaOverride', coalesce((select jsonb_object_agg(o ->> 'leaveType', (o ->> 'days')::numeric) from public.hr_db d, jsonb_array_elements(d.data -> 'leaveEntitlementOverrides') o
                               where d.id = 'main' and o ->> 'employeeCode' = code and (o ->> 'year')::int = left(today, 4)::int), '{}'::jsonb),
    'locked', coalesce((select jsonb_agg(substr(key, 8)) from public.plfl_doc where key like 'period:%' and data ->> 'locked' = 'true'), '[]'::jsonb),
    'manager', coalesce((select jsonb_build_object('code', x ->> 'empCode', 'name', x ->> 'fullName') from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x
                         where d.id = 'main' and upper(x ->> 'empCode') = (select upper(a) from public.ess_approvers(code) a limit 1) limit 1), 'null'::jsonb),
    'teamSize', coalesce(array_length(reports, 1), 0),
    'pendingApprovals', (select count(*) from public.plfl_doc d, jsonb_each(d.data) r, public.plfl_doc ed
                         where d.key = 'requests' and ed.key = 'employees' and r.value ->> 'status' = 'PENDING'
                           and (ed.data -> (r.value ->> 'e') ->> 'code') = any(reports))
  );
end $$;
