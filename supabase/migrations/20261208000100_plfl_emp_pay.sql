-- แท็บ "เงินเดือน & การจ่าย" ในโปรไฟล์พนักงานของระบบ HR: อ่านข้อมูลจากระบบเงินเดือน (Payroll Full Loop) โดยตรง (2026-12-08)
--   คืนเฉพาะข้อมูลของพนักงานคนเดียว (ไม่ส่งเงินเดือนทั้งบริษัทมาที่เบราว์เซอร์)
--   สิทธิ์เดียวกับระบบเงินเดือน: plfl_can_read('pay_profiles') = admin / hr / accountant
--   บันทึกการเปิดดูลง plfl_audit (op = 'view') ไม่เกิน 1 ครั้ง / ผู้ใช้ / พนักงาน / 10 นาที — ดูได้ที่ระบบเงินเดือน › ตั้งค่า › ประวัติการแก้ไข
--   อ่านอย่างเดียว ไม่แก้ข้อมูลเงินเดือน
create or replace function public.plfl_emp_pay(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  eid text; emp jsonb; prof jsonb; items jsonb; shifts jsonb; runs jsonb; uname text;
begin
  if auth.uid() is null or not public.plfl_can_read('pay_profiles') then
    return jsonb_build_object('denied', true);
  end if;
  select e.key, e.value into eid, emp
  from public.plfl_doc d, jsonb_each(d.data) e
  where d.key = 'employees' and jsonb_typeof(d.data) = 'object' and e.value ->> 'code' = p_code
  order by (e.value ->> 'active') = 'false', e.key
  limit 1;
  if eid is null then return jsonb_build_object('missing', true); end if;

  select data -> eid into prof from public.plfl_doc where key = 'pay_profiles';
  select data -> 'items' into items from public.plfl_doc where key = 'pay_config';
  select data -> 'shifts' into shifts from public.plfl_doc where key = 'config';
  select coalesce(jsonb_agg(jsonb_build_object('pk', substr(d.key, 9), 'status', d.data ->> 'status',
           'payDate', d.data ->> 'payDate', 'approvedAt', d.data ->> 'approvedAt', 'row', r.value) order by d.key desc), '[]'::jsonb)
    into runs
  from public.plfl_doc d, jsonb_array_elements(case when jsonb_typeof(d.data -> 'rows') = 'array' then d.data -> 'rows' else '[]'::jsonb end) r
  where d.key like 'pay\_run:%' and r.value ->> 'e' = eid;

  if not exists (select 1 from public.plfl_audit a where a.op = 'view' and a.doc = 'pay_profiles' and a.path = eid
                   and a.user_id = auth.uid() and a.at > now() - interval '10 minutes') then
    uname := (select name from public.plfl_profile where user_id = auth.uid());
    insert into public.plfl_audit (user_id, user_name, doc, op, path)
    values (auth.uid(), coalesce(uname, auth.jwt() ->> 'email'), 'pay_profiles', 'view', eid);
  end if;

  return jsonb_build_object('id', eid, 'emp', emp, 'prof', coalesce(prof, '{}'::jsonb), 'items', coalesce(items, '[]'::jsonb),
                            'shifts', coalesce(shifts, '[]'::jsonb), 'runs', runs);
end $$;
revoke all on function public.plfl_emp_pay(text) from public, anon;
grant execute on function public.plfl_emp_pay(text) to authenticated;
