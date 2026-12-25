-- คอลัมน์ "เงินเดือน" ในทะเบียนพนักงานของระบบ HR: อ่านอัตราค่าจ้างจากระบบเงินเดือนโดยตรง (2026-12-25)
--   คืนเฉพาะ อัตรา + ประเภทการจ้าง ของรหัสที่ขอ (ไม่มีบัญชีธนาคาร เลขภาษี หรือสลิป)
--   สิทธิ์เดียวกับ plfl_emp_pay: plfl_can_read('pay_profiles') = admin / hr / accountant
--   บันทึกการเปิดดูลง plfl_audit (op = 'view') ไม่เกิน 1 ครั้ง / ผู้ใช้ / 10 นาที · อ่านอย่างเดียว ไม่แก้ข้อมูลเงินเดือน
create or replace function public.plfl_emp_pay_list(p_codes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  res jsonb; n int; uname text;
begin
  if auth.uid() is null or not public.plfl_can_read('pay_profiles') then
    return jsonb_build_object('denied', true);
  end if;

  select coalesce(jsonb_object_agg(x.code, jsonb_build_object('salary', x.salary, 'payType', x.pay_type)), '{}'::jsonb), count(*)
    into res, n
  from (
    select distinct on (e.value ->> 'code') e.value ->> 'code' as code,
           coalesce((p.data -> e.key ->> 'salary')::numeric, 0) as salary,
           coalesce(e.value ->> 'payType', 'M') as pay_type
    from public.plfl_doc d
    cross join lateral jsonb_each(d.data) e
    left join public.plfl_doc p on p.key = 'pay_profiles'
    where d.key = 'employees' and e.value ->> 'code' = any (p_codes)
    order by e.value ->> 'code', (e.value ->> 'active') = 'false', e.key
  ) x;

  if n > 0 and not exists (select 1 from public.plfl_audit a where a.op = 'view' and a.doc = 'pay_profiles' and a.path like 'ทะเบียนพนักงาน (%'
                             and a.user_id = auth.uid() and a.at > now() - interval '10 minutes') then
    uname := (select name from public.plfl_profile where user_id = auth.uid());
    insert into public.plfl_audit (user_id, user_name, doc, op, path)
    values (auth.uid(), coalesce(uname, auth.jwt() ->> 'email'), 'pay_profiles', 'view', 'ทะเบียนพนักงาน (' || n || ' คน)');
  end if;

  return jsonb_build_object('list', res);
end $$;
revoke all on function public.plfl_emp_pay_list(text[]) from public, anon;
grant execute on function public.plfl_emp_pay_list(text[]) to authenticated;
