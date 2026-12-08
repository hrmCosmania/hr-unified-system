-- ตั้งค่าเงินเดือนและการจ่ายรายคนให้ครบจากโปรไฟล์พนักงานในระบบ HR (ไม่ต้องสลับไประบบเงินเดือน)
--   1) plfl_emp_pay_save รับเพิ่ม: ประเภทการจ้าง เลขบัตรสแกน กะ รูปแบบวันทำงาน ทีม  (p_patch.emp / p_patch.empBase)
--   2) plfl_emp_add  เพิ่มพนักงานจากฐานข้อมูล HR เข้าระบบเงินเดือน (กติกาเดียวกับ Store.syncEmployees)
--   3) plfl_emp_inputs / plfl_emp_input_write  รายการเงินได้-เงินหักเฉพาะงวด (โบนัส คอมมิชชั่น เบิกล่วงหน้า)
-- สิทธิ์เท่าระบบเงินเดือนทุกอย่าง · ข้อมูลยังเก็บที่ระบบเงินเดือนที่เดียว · ประวัติรายฟิลด์บันทึกโดย trigger เดิม

create or replace function public.plfl_stamp_periods(p_seq bigint, p_by text) returns void
language sql security definer set search_path = public as $$
  update public.plfl_doc set data = data || jsonb_build_object('stamps', coalesce(data -> 'stamps', '{}'::jsonb) || jsonb_build_object('config', p_seq)),
    version = version + 1, updated_at = now(), updated_by = auth.uid(), updated_by_name = p_by
  where key like 'period:%';
$$;
revoke all on function public.plfl_stamp_periods(bigint, text) from public, anon, authenticated;

create or replace function public.plfl_emp_pay_save(p_code text, p_base jsonb, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  eid text; prof_doc jsonb; cfg jsonb; cur jsonb; nxt jsonb; pay jsonb; pp jsonb := coalesce(p_patch -> 'pay', '{}'::jsonb);
  uname text; seq bigint; k text; v jsonb; recur jsonb := '{}'::jsonb; rates jsonb; h jsonb; prev numeric; old_rate numeric;
  new_salary numeric; rfrom text; tax text;
  emp_doc jsonb; emp jsonb; emp_new jsonb; ep jsonb := coalesce(p_patch -> 'emp', '{}'::jsonb);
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

  -- การจ้างและกะ (เก็บในทะเบียนพนักงานของระบบเงินเดือน — บัญชีฝ่ายบัญชีแก้ไม่ได้ เหมือนในระบบเงินเดือน)
  if ep <> '{}'::jsonb and not coalesce(public.plfl_can_write('employees'), false) then
    return jsonb_build_object('denied_emp', true);
  end if;
  select data into emp_doc from public.plfl_doc where key = 'employees' for update;
  emp := emp_doc -> eid;
  emp_new := emp;
  if ep <> '{}'::jsonb then
    for k, v in select * from jsonb_each(ep) loop
      if k not in ('payType', 'card', 'shift', 'pattern', 'team') or jsonb_typeof(v) <> 'string' then
        raise exception 'ไม่รองรับการแก้ฟิลด์ %', k;
      end if;
      if coalesce(emp ->> k, '') is distinct from coalesce(p_patch -> 'empBase' ->> k, '') then
        return jsonb_build_object('conflict', true);
      end if;
      tax := trim(v #>> '{}');
      if k = 'payType' and tax not in ('M', 'D') then raise exception 'ประเภทการจ้างไม่ถูกต้อง'; end if;
      if k = 'pattern' and tax not in ('OFFICE5', 'SIX', 'ROTATE') then raise exception 'รูปแบบการจัดกะไม่ถูกต้อง'; end if;
      if k = 'team' and tax not in ('A', 'B') then raise exception 'ทีมกะไม่ถูกต้อง'; end if;
      if k = 'shift' and not exists (select 1 from public.plfl_doc d, jsonb_array_elements(d.data -> 'shifts') s
          where d.key = 'config' and s ->> 'code' = tax and coalesce(s ->> 'type', 'WORK') = 'WORK') then
        raise exception 'ไม่พบกะ % ในระบบเงินเดือน', tax;
      end if;
      if k = 'card' then
        if length(tax) > 40 then raise exception 'เลขบัตรยาวเกินไป'; end if;
        if tax <> '' and exists (select 1 from jsonb_each(emp_doc) o where o.key <> eid and (o.value ->> 'card' = tax or o.value ->> 'code' = tax)) then
          raise exception 'เลขบัตรซ้ำกับพนักงานคนอื่น';
        end if;
      end if;
      emp_new := emp_new || jsonb_build_object(k, tax);
    end loop;
    tax := null;
  end if;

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

  if nxt is not distinct from coalesce(prof_doc -> eid, '{}'::jsonb) and emp_new is not distinct from emp then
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
  if nxt is distinct from coalesce(prof_doc -> eid, '{}'::jsonb) then
    update public.plfl_doc set data = data || jsonb_build_object(eid, nxt), version = version + 1,
      updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'pay_profiles';
  end if;
  if emp_new is distinct from emp then
    update public.plfl_doc set data = data || jsonb_build_object(eid, emp_new), version = version + 1,
      updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'employees';
    -- เหมือน Store.touch('config'): ผลเทียบเวลากับกะของทุกรอบต้องคำนวณใหม่
    if seq is not null then perform public.plfl_stamp_periods(seq, uname); end if;
  end if;
  insert into public.plfl_activity (user_id, by_name, action, detail)
  values (auth.uid(), uname, 'แก้ไขข้อมูลเงินเดือน (จากระบบ HR)', p_code);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.plfl_emp_pay_save(text, jsonb, jsonb) from public, anon;
grant execute on function public.plfl_emp_pay_save(text, jsonb, jsonb) to authenticated;

-- วันที่จากฐานข้อมูล HR (ISO หรือ วว/ดด/ปปปป ทั้ง พ.ศ./ค.ศ.) → ISO, ว่างถ้าอ่านไม่ได้
create or replace function public.plfl_iso_date(p text) returns text
language plpgsql immutable set search_path = public as $$
declare t text := trim(coalesce(p, '')); m text[]; y int;
begin
  if t ~ '^\d{4}-\d{2}-\d{2}' then return left(t, 10); end if;
  m := regexp_match(t, '^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$');
  if m is null then return ''; end if;
  y := m[3]::int; if y > 2400 then y := y - 543; end if;
  return y || '-' || lpad(m[2], 2, '0') || '-' || lpad(m[1], 2, '0');
end $$;
revoke all on function public.plfl_iso_date(text) from public, anon;

create or replace function public.plfl_emp_add(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  h jsonb; emp_doc jsonb; conf jsonb; e jsonb; eid text; n int; seq bigint; uname text; dept text; co text; st text; sh text;
  code text := upper(trim(coalesce(p_code, '')));
begin
  if auth.uid() is null or not coalesce(public.plfl_can_write('employees'), false) then
    return jsonb_build_object('denied', true);
  end if;
  select x into h from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x
    where d.id = 'main' and upper(trim(x ->> 'empCode')) = code limit 1;
  if code = '' or h is null or trim(coalesce(h ->> 'fullName', '')) = '' then return jsonb_build_object('not_in_hr', true); end if;
  if h ->> 'status' = 'Inactive' then return jsonb_build_object('inactive', true); end if;

  select data into emp_doc from public.plfl_doc where key = 'employees' for update;
  select data into conf from public.plfl_doc where key = 'config' for update;
  if emp_doc is null or conf is null then raise exception 'ระบบเงินเดือนยังไม่ได้ตั้งค่า — เปิดระบบเงินเดือนก่อน'; end if;
  if exists (select 1 from jsonb_each(emp_doc) o where upper(trim(o.value ->> 'code')) = code) then
    return jsonb_build_object('ok', true, 'unchanged', true);
  end if;

  select coalesce(max(nullif(regexp_replace(key, '\D', '', 'g'), '')::int), 0) + 1 into n from jsonb_object_keys(emp_doc) key;
  eid := 'E' || lpad(n::text, greatest(4, length(n::text)), '0');
  select s ->> 'code' into sh from jsonb_array_elements(conf -> 'shifts') with ordinality t(s, i)
    where coalesce(s ->> 'type', 'WORK') = 'WORK' order by i limit 1;
  dept := coalesce(nullif(trim(h ->> 'department'), ''), '-');
  co := upper(trim(coalesce(h ->> 'company', '')));
  st := public.plfl_iso_date(h ->> 'startDate');
  e := jsonb_build_object('id', eid, 'code', code, 'card', '', 'name', h ->> 'fullName', 'dept', dept, 'position', trim(coalesce(h ->> 'position', '')),
         'payType', 'M', 'shift', coalesce(sh, 'D'), 'pattern', 'SIX', 'team', 'A', 'active', true, 'hru', true);
  if co <> '' then e := e || jsonb_build_object('company', co); end if;
  if st <> '' then e := e || jsonb_build_object('start', st); end if;

  uname := coalesce((select name from public.plfl_profile where user_id = auth.uid()), auth.jwt() ->> 'email');
  update public.plfl_doc set data = data || jsonb_build_object(eid, e), version = version + 1,
    updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'employees';
  update public.plfl_doc set data = data || jsonb_build_object(eid, jsonb_build_object('salary', 0)), version = version + 1,
    updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'pay_profiles';
  if dept <> '-' and not coalesce(conf -> 'depts', '[]'::jsonb) ? dept then
    update public.plfl_doc set data = data || jsonb_build_object('depts', coalesce(data -> 'depts', '[]'::jsonb) || to_jsonb(dept)), version = version + 1,
      updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'config';
  end if;
  select coalesce((data ->> 'seq')::bigint, 0) + 1 into seq from public.plfl_doc where key = 'meta' for update;
  if seq is not null then
    update public.plfl_doc set data = data || jsonb_build_object('seq', seq), version = version + 1,
      updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'meta';
    update public.plfl_doc set data = data || jsonb_build_object('configSeq', seq), version = version + 1,
      updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'pay_config';
    perform public.plfl_stamp_periods(seq, uname);
  end if;
  insert into public.plfl_activity (user_id, by_name, action, detail) values (auth.uid(), uname, 'เพิ่มพนักงาน (จากระบบ HR)', code);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.plfl_emp_add(text) from public, anon;
grant execute on function public.plfl_emp_add(text) to authenticated;

-- รหัสภายในของพนักงานในระบบเงินเดือน (คนที่ยังใช้งานอยู่ก่อน)
create or replace function public.plfl_emp_id(p_code text) returns text
language sql stable security definer set search_path = public as $$
  select e.key from public.plfl_doc d, jsonb_each(d.data) e
  where d.key = 'employees' and jsonb_typeof(d.data) = 'object' and e.value ->> 'code' = p_code
  order by (e.value ->> 'active') = 'false', e.key limit 1
$$;
revoke all on function public.plfl_emp_id(text) from public, anon, authenticated;

create or replace function public.plfl_emp_inputs(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid text; cfg jsonb;
begin
  if auth.uid() is null or not coalesce(public.plfl_can_read('pay_config'), false) then return jsonb_build_object('denied', true); end if;
  eid := public.plfl_emp_id(p_code);
  if eid is null then return jsonb_build_object('missing', true); end if;
  select data into cfg from public.plfl_doc where key = 'pay_config';
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(it) from jsonb_array_elements(cfg -> 'items') it where it ->> 'sys' is distinct from 'true'), '[]'::jsonb),
    'cutoff', coalesce((select data -> 'settings' -> 'cutoffDay' from public.plfl_doc where key = 'config'), '0'::jsonb),
    'closed', coalesce((select jsonb_agg(substr(key, 9)) from public.plfl_doc where key like 'pay\_run:%' and data ->> 'status' = 'APPROVED'), '[]'::jsonb),
    'inputs', coalesce((select jsonb_agg(r || jsonb_build_object('pk', p.key) order by p.key desc, r ->> 'id')
        from jsonb_each(coalesce(cfg -> 'inputs', '{}'::jsonb)) p, jsonb_array_elements(p.value) r where r ->> 'e' = eid), '[]'::jsonb));
end $$;
revoke all on function public.plfl_emp_inputs(text) from public, anon;
grant execute on function public.plfl_emp_inputs(text) to authenticated;

-- เพิ่ม/ลบรายการประจำงวดของคนเดียว: p_remove = id ที่จะลบ, p_add = รายการใหม่
create or replace function public.plfl_emp_input_write(p_code text, p_pk text, p_add jsonb, p_remove text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  eid text; cfg jsonb; meta jsonb; it jsonb; list jsonb; rec jsonb; amt numeric; seq bigint; n int; uname text; tx boolean; def boolean;
begin
  if auth.uid() is null or not coalesce(public.plfl_can_write('pay_config'), false) then return jsonb_build_object('denied', true); end if;
  if coalesce(p_pk, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'งวดไม่ถูกต้อง'; end if;
  eid := public.plfl_emp_id(p_code);
  if eid is null then return jsonb_build_object('missing', true); end if;
  select data into cfg from public.plfl_doc where key = 'pay_config' for update;
  select data into meta from public.plfl_doc where key = 'meta' for update;
  if cfg is null or meta is null then raise exception 'ระบบเงินเดือนยังไม่ได้ตั้งค่า — เปิดระบบเงินเดือนก่อน'; end if;
  if exists (select 1 from public.plfl_doc where key = 'pay_run:' || p_pk and data ->> 'status' = 'APPROVED') then
    return jsonb_build_object('closed', true);
  end if;
  list := coalesce(cfg -> 'inputs' -> p_pk, '[]'::jsonb);

  if p_add is not null then
    select x into it from jsonb_array_elements(cfg -> 'items') x where x ->> 'code' = p_add ->> 'code' and x ->> 'sys' is distinct from 'true';
    if it is null then raise exception 'ไม่พบรายการเงินได้/เงินหักนี้'; end if;
    if jsonb_typeof(p_add -> 'amount') is distinct from 'number' then raise exception 'จำนวนเงินไม่ถูกต้อง'; end if;
    amt := round((p_add ->> 'amount')::numeric, 2);
    if amt <= 0 then raise exception 'จำนวนเงินต้องมากกว่า 0'; end if;
    n := coalesce((meta -> 'counters' ->> 'PI')::int, 0) + 1;
    rec := jsonb_build_object('id', 'PI-' || lpad(n::text, greatest(4, length(n::text)), '0'), 'e', eid, 'code', it ->> 'code', 'amount', amt,
             'note', left(trim(coalesce(p_add ->> 'note', '')), 200));
    -- Pay.itemTaxable: เงินได้คิดภาษีเป็นค่าตั้งต้น · เงินหักเป็นหลังภาษี — เก็บเฉพาะเมื่อต่างจากค่าของรายการ
    def := case when it ->> 'kind' = 'DED' then coalesce(it -> 'taxable' = 'true'::jsonb, false) else coalesce(it -> 'taxable' <> 'false'::jsonb, true) end;
    if jsonb_typeof(p_add -> 'taxable') = 'boolean' then
      tx := (p_add ->> 'taxable')::boolean;
      if tx <> def then rec := rec || jsonb_build_object('taxable', tx); end if;
    end if;
    list := list || rec;
    meta := meta || jsonb_build_object('counters', coalesce(meta -> 'counters', '{}'::jsonb) || jsonb_build_object('PI', n));
  else
    select x into rec from jsonb_array_elements(list) x where x ->> 'id' = p_remove and x ->> 'e' = eid;
    if rec is null then return jsonb_build_object('conflict', true); end if;
    select coalesce(jsonb_agg(x), '[]'::jsonb) into list from jsonb_array_elements(list) x where not (x ->> 'id' = p_remove and x ->> 'e' = eid);
  end if;

  seq := coalesce((meta ->> 'seq')::bigint, 0) + 1;
  uname := coalesce((select name from public.plfl_profile where user_id = auth.uid()), auth.jwt() ->> 'email');
  update public.plfl_doc set data = meta || jsonb_build_object('seq', seq), version = version + 1,
    updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'meta';
  -- เหมือน Pay.touch(s, pk): งวดนั้นต้องคำนวณใหม่
  update public.plfl_doc set data = data
      || jsonb_build_object('inputs', coalesce(data -> 'inputs', '{}'::jsonb) || jsonb_build_object(p_pk, list))
      || jsonb_build_object('stamps', coalesce(data -> 'stamps', '{}'::jsonb) || jsonb_build_object(p_pk, seq)),
    version = version + 1, updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'pay_config';
  insert into public.plfl_activity (user_id, by_name, action, detail)
  values (auth.uid(), uname, case when p_add is not null then 'เพิ่มรายการประจำงวด (จากระบบ HR)' else 'ลบรายการประจำงวด (จากระบบ HR)' end,
    p_code || ' ' || (rec ->> 'code') || ' ' || (rec ->> 'amount') || ' งวด ' || p_pk);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.plfl_emp_input_write(text, text, jsonb, text) from public, anon;
grant execute on function public.plfl_emp_input_write(text, text, jsonb, text) to authenticated;
