-- วันหยุดเฉพาะบริษัท: config.holidays[].co (เช่น 'CMN') = ใช้กับพนักงานบริษัทนั้นเท่านั้น (ไม่มี co = ทุกบริษัท)
--   ess_me ส่งเฉพาะวันหยุดที่ใช้กับพนักงานคนนี้ (เทียบกับ company ในทะเบียนพนักงานของระบบเงินเดือน) · ต่อจาก 20261215000300
create or replace function public.ess_me() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c jsonb; h jsonb; eid text; emp jsonb; conf jsonb; d0 text; m0 text; m1 text; card text; code text; reports text[];
  today text := to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD');
begin
  c := public.ess_ctx(); h := c -> 'hr'; eid := c ->> 'eid'; code := c ->> 'code';
  select data into conf from public.plfl_doc where key = 'config';
  if eid is not null then select data -> eid into emp from public.plfl_doc where key = 'employees'; end if;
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
    'roster', coalesce((select jsonb_object_agg(split_part(r.key, '|', 2), r.value) from public.plfl_doc d, jsonb_each(d.data) r
                        where d.key = 'roster' and eid is not null and r.key like eid || '|%' and split_part(r.key, '|', 2) >= d0), '{}'::jsonb),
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
