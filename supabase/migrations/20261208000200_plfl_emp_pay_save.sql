-- เฟส 2: แก้ข้อมูลเงินเดือนของพนักงานจากโปรไฟล์ในระบบ HR (บันทึกลงระบบเงินเดือน Payroll Full Loop)
--   plfl_emp_pay_save(รหัสพนักงาน, ข้อมูลเงินเดือนที่เห็นตอนเปิดฟอร์ม, สิ่งที่แก้)
--   - สิทธิ์เดียวกับระบบเงินเดือน: plfl_can_write('pay_profiles') = admin / hr / accountant
--   - แก้เฉพาะพนักงานคนนั้น · ถ้าข้อมูลของคนนั้นถูกแก้ไปแล้วหลังเปิดฟอร์ม → ไม่บันทึกทับ ({conflict:true})
--   - กติกาเดียวกับฟอร์มในระบบเงินเดือน (payroll/js/views/paysetup.js, Pay.setRate) — ประเภทการจ้างแก้ที่ระบบเงินเดือนเท่านั้น
--   - ประทับ configSeq ให้งวดที่ยังไม่ปิดต้องคำนวณใหม่ · งวดที่ปิดแล้วไม่ถูกแตะ (ปรับย้อนหลัง = ตกเบิก)
--   - เพิ่มเวอร์ชันเอกสาร → หน้าระบบเงินเดือนที่เปิดค้างอยู่บันทึกทับไม่ได้ · ประวัติรายฟิลด์บันทึกโดย trigger เดิม

-- ตรวจหลักสุดท้ายของเลขประจำตัว 13 หลัก
create or replace function public.plfl_tax_id_valid(p text) returns boolean
language sql immutable set search_path = public as $$
  select p ~ '^[0-9]{13}$'
     and (11 - (select sum(substr(p, i, 1)::int * (14 - i)) from generate_series(1, 12) i) % 11) % 10 = substr(p, 13, 1)::int
$$;

create or replace function public.plfl_emp_pay_save(p_code text, p_base jsonb, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  eid text; prof_doc jsonb; cfg jsonb; cur jsonb; nxt jsonb; pay jsonb; pp jsonb := coalesce(p_patch -> 'pay', '{}'::jsonb);
  uname text; seq bigint; k text; v jsonb; recur jsonb := '{}'::jsonb; rates jsonb; h jsonb; prev numeric; old_rate numeric;
  new_salary numeric; rfrom text; tax text;
begin
  if auth.uid() is null or not coalesce(public.plfl_can_write('pay_profiles'), false) then
    return jsonb_build_object('denied', true);
  end if;
  select e.key into eid
  from public.plfl_doc d, jsonb_each(d.data) e
  where d.key = 'employees' and jsonb_typeof(d.data) = 'object' and e.value ->> 'code' = p_code
  order by (e.value ->> 'active') = 'false', e.key
  limit 1;
  if eid is null then return jsonb_build_object('missing', true); end if;

  select data into prof_doc from public.plfl_doc where key = 'pay_profiles' for update;
  select data into cfg from public.plfl_doc where key = 'pay_config' for update;
  if prof_doc is null or cfg is null then raise exception 'ระบบเงินเดือนยังไม่ได้ตั้งค่า — เปิดระบบเงินเดือนก่อน'; end if;

  cur := coalesce(prof_doc -> eid, '{}'::jsonb);
  if cur is distinct from coalesce(p_base, '{}'::jsonb) then return jsonb_build_object('conflict', true); end if;

  -- ข้อมูลภาษี / บัญชี / สวัสดิการ: รับเฉพาะฟิลด์ที่ฟอร์มระบบเงินเดือนมี
  pay := coalesce(cur -> 'pay', '{}'::jsonb);
  for k, v in select * from jsonb_each(pp) loop
    if k in ('sso', 'dilig', 'spouse') then
      if jsonb_typeof(v) <> 'boolean' then raise exception 'ค่า % ไม่ถูกต้อง', k; end if;
      pay := pay || jsonb_build_object(k, v);
    elsif k in ('pvd', 'children', 'parents', 'life', 'health', 'otherDed', 'prevIncome', 'prevTax', 'prevSso', 'prevPvd') then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric < 0 then raise exception 'ค่า % ต้องเป็นตัวเลขไม่ติดลบ', k; end if;
      if k = 'pvd' then v := to_jsonb(least((v #>> '{}')::numeric, 15)); end if;
      if k = 'parents' then v := to_jsonb(least((v #>> '{}')::numeric, 4)); end if;
      pay := pay || jsonb_build_object(k, v);
    elsif k in ('bank', 'acct', 'address', 'prevYear') then
      if jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 500 then raise exception 'ค่า % ไม่ถูกต้อง', k; end if;
      pay := pay || jsonb_build_object(k, trim(v #>> '{}'));
    elsif k = 'taxId' then
      tax := regexp_replace(coalesce(v #>> '{}', ''), '\D', '', 'g');
      -- เลขเดิมที่ผิดอยู่แล้วและไม่ได้แก้ ปล่อยผ่าน
      if tax <> '' and tax is distinct from (pay ->> 'taxId') and not public.plfl_tax_id_valid(tax) then
        raise exception 'เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง (ต้องมี 13 หลักและหลักตรวจสอบถูกต้อง)';
      end if;
      pay := pay || jsonb_build_object(k, tax);
    elsif k = 'recur' then
      if jsonb_typeof(v) <> 'object' then raise exception 'ค่า recur ไม่ถูกต้อง'; end if;
      select coalesce(jsonb_object_agg(e.key, round((e.value #>> '{}')::numeric, 2)), '{}'::jsonb) into recur
      from jsonb_each(v) e
      where jsonb_typeof(e.value) = 'number' and (e.value #>> '{}')::numeric > 0
        and exists (select 1 from jsonb_array_elements(cfg -> 'items') it where it ->> 'code' = e.key and it ->> 'mode' = 'RECUR');
      pay := pay || jsonb_build_object('recur', recur);
    else
      raise exception 'ไม่รองรับการแก้ฟิลด์ %', k;
    end if;
  end loop;
  nxt := cur;
  if pp <> '{}'::jsonb then nxt := nxt || jsonb_build_object('pay', pay); end if;

  -- ปรับอัตราค่าจ้าง (เหมือน Pay.setRate): เก็บประวัติ มีผลตั้งแต่วันที่ระบุ
  if p_patch ? 'salary' then
    if jsonb_typeof(p_patch -> 'salary') <> 'number' then raise exception 'อัตราค่าจ้างไม่ถูกต้อง'; end if;
    new_salary := (p_patch ->> 'salary')::numeric;
    if new_salary <= 0 then raise exception 'อัตราค่าจ้างต้องมากกว่า 0'; end if;
    if new_salary is distinct from coalesce((cur ->> 'salary')::numeric, 0) then
      rfrom := p_patch ->> 'rateFrom';
      if rfrom is null or rfrom !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'กรุณาระบุวันที่อัตราใหม่มีผล'; end if;
      perform rfrom::date;
      rates := coalesce(cur -> 'rates', '[]'::jsonb);
      -- อัตรา ณ วันก่อนหน้า (E.rateOn)
      if jsonb_array_length(rates) = 0 then
        old_rate := coalesce((cur ->> 'salary')::numeric, 0);
      else
        select coalesce((x ->> 'old')::numeric, 0) into old_rate from jsonb_array_elements(rates) x order by x ->> 'from' limit 1;
        select coalesce((x ->> 'salary')::numeric, 0) into prev from jsonb_array_elements(rates) x
          where x ->> 'from' < rfrom order by x ->> 'from' desc limit 1;
        old_rate := coalesce(prev, old_rate);
      end if;
      select coalesce(jsonb_agg(x), '[]'::jsonb) into rates from jsonb_array_elements(rates) x where x ->> 'from' <> rfrom;
      rates := rates || jsonb_build_object('from', rfrom, 'old', old_rate, 'salary', new_salary,
        'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'note', left(coalesce(p_patch ->> 'note', ''), 200));
      prev := null; nxt := nxt - 'rates';
      cur := '[]'::jsonb;
      for h in select x from jsonb_array_elements(rates) x order by x ->> 'from' loop
        if prev is not null then h := h || jsonb_build_object('old', prev); end if;
        prev := (h ->> 'salary')::numeric;
        cur := cur || h;
      end loop;
      nxt := nxt || jsonb_build_object('rates', cur, 'salary', prev);
    end if;
  end if;

  if nxt is not distinct from coalesce(prof_doc -> eid, '{}'::jsonb) then
    return jsonb_build_object('ok', true, 'unchanged', true);
  end if;

  uname := coalesce((select name from public.plfl_profile where user_id = auth.uid()), auth.jwt() ->> 'email');
  select greatest(coalesce((data ->> 'seq')::bigint, 0), 0) + 1 into seq from public.plfl_doc where key = 'meta' for update;
  if seq is not null then
    update public.plfl_doc set data = data || jsonb_build_object('seq', seq), version = version + 1,
      updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'meta';
    update public.plfl_doc set data = data || jsonb_build_object('configSeq', seq), version = version + 1,
      updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'pay_config';
  end if;
  update public.plfl_doc set data = data || jsonb_build_object(eid, nxt), version = version + 1,
    updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'pay_profiles';
  insert into public.plfl_activity (user_id, by_name, action, detail)
  values (auth.uid(), uname, 'แก้ไขข้อมูลเงินเดือน (จากระบบ HR)', p_code);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.plfl_emp_pay_save(text, jsonb, jsonb) from public, anon;
grant execute on function public.plfl_emp_pay_save(text, jsonb, jsonb) to authenticated;
revoke all on function public.plfl_tax_id_valid(text) from public, anon;
