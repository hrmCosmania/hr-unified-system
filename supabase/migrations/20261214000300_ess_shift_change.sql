-- คำขอเปลี่ยนกะ / สลับวันหยุด จากแอพพนักงาน (หัวหน้าอนุมัติ แก้ตารางกะทันที) และรูปแบบกะ PC (วันหยุดไม่ตายตัว)
--   ess_request รับ kind SHIFT · ess_decide เขียนตารางกะเมื่ออนุมัติ · ess_cancel รองรับสองวัน · plfl_emp_pay_save รับ pattern PC
--   ส่วนอื่นของฟังก์ชันเหมือนเดิมทุกอย่าง

create or replace function public.ess_request(p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c jsonb; eid text; conf jsonb; d1 text; d2 text; rec jsonb; dates text[]; lk text; pre text; t jsonb; n int; reason text; a text; b text;
  files jsonb := '[]'::jsonb; f text; sh jsonb; s0 text; s1 text; i1 boolean; o1 boolean;
  today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  c := public.ess_ctx(); eid := c ->> 'eid';
  if eid is null then raise exception 'ยังไม่มีชื่อคุณในระบบเงินเดือน — แจ้ง HR'; end if;
  if p_kind not in ('LEAVE', 'OT', 'ADJ', 'SHIFT') then raise exception 'ประเภทคำขอไม่ถูกต้อง'; end if;
  d1 := p_data ->> 'date';
  if coalesce(d1, '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'กรุณาเลือกวันที่'; end if;
  perform d1::date;
  if d1::date < today - 90 or d1::date > today + 365 then raise exception 'วันที่อยู่นอกช่วงที่ยื่นได้'; end if;
  reason := left(trim(coalesce(p_data ->> 'reason', '')), 500);
  -- รูปแนบ (อัปโหลดไว้ที่ Storage bucket ess-attachments โฟลเดอร์ตามรหัสพนักงานก่อนยื่นคำขอ) ไม่เกิน 3 รูป
  if jsonb_typeof(p_data -> 'files') = 'array' then
    if jsonb_array_length(p_data -> 'files') > 3 then raise exception 'แนบรูปได้ไม่เกิน 3 รูป'; end if;
    for f in select jsonb_array_elements_text(p_data -> 'files') loop
      if f !~ '^[A-Za-z0-9_-]+/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$' or upper(split_part(f, '/', 1)) <> upper(c ->> 'code')
         or not exists (select 1 from storage.objects o where o.bucket_id = 'ess-attachments' and o.name = f) then
        raise exception 'รูปแนบไม่ถูกต้อง กรุณาแนบใหม่';
      end if;
      files := files || to_jsonb(f);
    end loop;
  end if;
  select data into conf from public.plfl_doc where key = 'config';
  rec := jsonb_build_object('kind', p_kind, 'e', eid, 'date', d1, 'reason', reason, 'status', 'PENDING',
    'createdAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'createdBy', c ->> 'name', 'src', 'app')
    || case when jsonb_array_length(files) > 0 then jsonb_build_object('files', files) else '{}'::jsonb end;

  if p_kind = 'LEAVE' then
    d2 := coalesce(nullif(p_data ->> 'dateTo', ''), d1);
    if d2 !~ '^\d{4}-\d{2}-\d{2}$' or d2 < d1 then raise exception 'วันที่สิ้นสุดต้องไม่น้อยกว่าวันเริ่มลา'; end if;
    if d2::date - d1::date > 120 then raise exception 'ลาได้ครั้งละไม่เกิน 120 วัน'; end if;
    select x into t from jsonb_array_elements(coalesce(conf -> 'leaveTypes', '[]'::jsonb)) x where x ->> 'code' = p_data ->> 'leaveType';
    if t is null then raise exception 'ไม่พบประเภทการลานี้'; end if;
    dates := array(select to_char(g, 'YYYY-MM-DD') from generate_series(d1::date, d2::date, interval '1 day') g);
    if exists (select 1 from public.plfl_doc d, jsonb_each(d.data) r where d.key = 'requests' and r.value ->> 'e' = eid and r.value ->> 'kind' = 'LEAVE'
                 and r.value ->> 'status' in ('PENDING', 'APPROVED') and r.value ->> 'date' <= d2 and coalesce(r.value ->> 'dateTo', r.value ->> 'date') >= d1) then
      raise exception 'มีคำขอลาในช่วงวันนี้อยู่แล้ว';
    end if;
    rec := rec || jsonb_build_object('dateTo', d2, 'leaveType', t ->> 'code',
      'part', case when d1 = d2 and p_data ->> 'part' in ('AM', 'PM') then p_data ->> 'part' else 'FULL' end);
    pre := 'LV';
  elsif p_kind = 'OT' then
    a := p_data ->> 'start'; b := p_data ->> 'end';
    if coalesce(a, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' or coalesce(b, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'กรุณาระบุเวลาเริ่มและสิ้นสุด OT'; end if;
    if a = b then raise exception 'เวลาเริ่มและสิ้นสุดต้องไม่เท่ากัน'; end if;
    rec := rec || jsonb_build_object('otStart', d1 || ' ' || a, 'otEnd', case when b < a then to_char(d1::date + 1, 'YYYY-MM-DD') else d1 end || ' ' || b);
    dates := array[d1]; pre := 'OT';
  elsif p_kind = 'SHIFT' then
    -- เปลี่ยนกะ / สลับวันหยุด: วันที่ date -> shift และ (ถ้าสลับ) date2 -> shift2
    select x into sh from jsonb_array_elements(coalesce(conf -> 'shifts', '[]'::jsonb)) x
      where x ->> 'code' = p_data ->> 'shift' and coalesce(x ->> 'type', 'WORK') in ('WORK', 'OFF') limit 1;
    if sh is null then raise exception 'กรุณาเลือกกะใหม่'; end if;
    d2 := nullif(p_data ->> 'date2', '');
    dates := array[d1];
    if d2 is not null then
      if d2 !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'กรุณาเลือกวันที่สลับ'; end if;
      if d2 = d1 then raise exception 'สองวันที่สลับต้องไม่ใช่วันเดียวกัน'; end if;
      if d2::date < today - 90 or d2::date > today + 365 then raise exception 'วันที่อยู่นอกช่วงที่ยื่นได้'; end if;
      select x into t from jsonb_array_elements(coalesce(conf -> 'shifts', '[]'::jsonb)) x
        where x ->> 'code' = p_data ->> 'shift2' and coalesce(x ->> 'type', 'WORK') in ('WORK', 'OFF') limit 1;
      if t is null then raise exception 'กรุณาเลือกกะของวันที่สลับ'; end if;
      dates := dates || d2;
    end if;
    if reason = '' then raise exception 'กรุณาระบุเหตุผลการเปลี่ยนกะ'; end if;
    if exists (select 1 from public.plfl_doc d, jsonb_each(d.data) r where d.key = 'requests' and r.value ->> 'e' = eid and r.value ->> 'kind' = 'SHIFT'
                 and r.value ->> 'status' = 'PENDING' and (r.value ->> 'date' = any(dates) or r.value ->> 'date2' = any(dates))) then
      raise exception 'มีคำขอเปลี่ยนกะของวันนี้รออนุมัติอยู่แล้ว';
    end if;
    rec := rec || jsonb_build_object('shift', sh ->> 'code', 'shiftName', coalesce(sh ->> 'name', sh ->> 'code'));
    if d2 is not null then
      rec := rec || jsonb_build_object('date2', d2, 'shift2', t ->> 'code', 'shift2Name', coalesce(t ->> 'name', t ->> 'code'));
    end if;
    pre := 'SC';
  else
    a := nullif(p_data ->> 'inT', ''); b := nullif(p_data ->> 'outT', '');
    if a is null and b is null then raise exception 'กรุณาระบุเวลาเข้าหรือเวลาออกอย่างน้อย 1 ช่อง'; end if;
    if (a is not null and a !~ '^([01]\d|2[0-3]):[0-5]\d$') or (b is not null and b !~ '^([01]\d|2[0-3]):[0-5]\d$') then raise exception 'เวลาไม่ถูกต้อง'; end if;
    if reason = '' then raise exception 'กรุณาระบุเหตุผลการแก้ไขเวลา'; end if;
    -- กะของวันนั้น (ตารางกะ ถ้าไม่ใช่วันทำงานใช้กะประจำ) : กะข้ามเที่ยงคืน เวลาหลังเที่ยงคืนเป็นวันถัดไป · กรอกแค่เวลาออกที่ไม่เกินเวลาเข้ากะ = วันถัดไป
    select x into sh from jsonb_array_elements(coalesce(conf -> 'shifts', '[]'::jsonb)) x
      where x ->> 'code' = (select data ->> (eid || '|' || d1) from public.plfl_doc where key = 'roster') and coalesce(x ->> 'type', 'WORK') = 'WORK' limit 1;
    if sh is null then
      select x into sh from jsonb_array_elements(coalesce(conf -> 'shifts', '[]'::jsonb)) x
        where x ->> 'code' = (select data -> eid ->> 'shift' from public.plfl_doc where key = 'employees') and coalesce(x ->> 'type', 'WORK') = 'WORK' limit 1;
    end if;
    s0 := nullif(sh ->> 'start', ''); s1 := nullif(sh ->> 'end', '');
    i1 := a is not null and s0 is not null and s1 <= s0 and a < s1;
    o1 := b is not null and (i1 or (a is not null and b <= a) or (a is null and s0 is not null and b <= s0));
    rec := rec || jsonb_build_object(
      'adjIn', case when a is null then '' else to_char(d1::date + i1::int, 'YYYY-MM-DD') || ' ' || a end,
      'adjOut', case when b is null then '' else to_char(d1::date + o1::int, 'YYYY-MM-DD') || ' ' || b end);
    dates := array[d1]; pre := 'AJ';
  end if;

  lk := public.ess_locked(dates);
  if lk is not null then raise exception 'รอบ % ส่งให้ฝ่ายเงินเดือนแล้ว — ยื่นคำขอย้อนหลังไม่ได้ แจ้ง HR', lk; end if;
  n := (public.ess_touch('requests', dates, c ->> 'name', pre) ->> 'n')::int;
  rec := jsonb_build_object('id', pre || '-' || lpad(n::text, greatest(4, length(n::text)), '0')) || rec;
  insert into public.plfl_doc (key, data, updated_by, updated_by_name) values ('requests', '{}'::jsonb, auth.uid(), c ->> 'name') on conflict (key) do nothing;
  update public.plfl_doc set data = data || jsonb_build_object(rec ->> 'id', rec), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  insert into public.plfl_activity (user_id, by_name, action, detail) values (auth.uid(), c ->> 'name', 'ยื่นคำขอจากแอพพนักงาน', (rec ->> 'id') || ' ' || (c ->> 'code'));
  return jsonb_build_object('ok', true, 'request', rec);
end $$;

create or replace function public.ess_cancel(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r jsonb; dates text[];
begin
  c := public.ess_ctx();
  select data -> p_id into r from public.plfl_doc where key = 'requests' for update;
  if r is null or r ->> 'e' is distinct from c ->> 'eid' then raise exception 'ไม่พบคำขอนี้'; end if;
  if r ->> 'status' <> 'PENDING' then return jsonb_build_object('conflict', true, 'status', r ->> 'status'); end if;
  dates := case when r ->> 'kind' = 'LEAVE' then array(select to_char(g, 'YYYY-MM-DD') from generate_series((r ->> 'date')::date, coalesce(r ->> 'dateTo', r ->> 'date')::date, interval '1 day') g) when r ->> 'kind' = 'SHIFT' and r ->> 'date2' is not null then array[r ->> 'date', r ->> 'date2'] else array[r ->> 'date'] end;
  r := r || jsonb_build_object('status', 'CANCELLED', 'decidedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'decidedBy', c ->> 'name');
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  perform public.ess_touch('requests', dates, c ->> 'name');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ess_decide(p_id text, p_approve boolean, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r jsonb; who text; dates text[]; lk text; roster jsonb; prev jsonb := '{}'::jsonb; eid text;
begin
  c := public.ess_ctx();
  select data -> p_id into r from public.plfl_doc where key = 'requests' for update;
  if r is null then raise exception 'ไม่พบคำขอนี้'; end if;
  select data -> (r ->> 'e') ->> 'code' into who from public.plfl_doc where key = 'employees';
  if who is null or not exists (select 1 from public.ess_reports(c ->> 'code') x where upper(x) = upper(who)) then
    raise exception 'คุณไม่ใช่หัวหน้าของพนักงานคนนี้' using errcode = '42501';
  end if;
  if r ->> 'status' <> 'PENDING' then return jsonb_build_object('conflict', true, 'status', r ->> 'status'); end if;
  dates := case when r ->> 'kind' = 'LEAVE' then array(select to_char(g, 'YYYY-MM-DD') from generate_series((r ->> 'date')::date, coalesce(r ->> 'dateTo', r ->> 'date')::date, interval '1 day') g) when r ->> 'kind' = 'SHIFT' and r ->> 'date2' is not null then array[r ->> 'date', r ->> 'date2'] else array[r ->> 'date'] end;
  lk := public.ess_locked(dates);
  if lk is not null then raise exception 'รอบ % ส่งให้ฝ่ายเงินเดือนแล้ว — ให้ HR อนุมัติในระบบเงินเดือน', lk; end if;
  r := r || jsonb_build_object('status', case when p_approve then 'APPROVED' else 'REJECTED' end,
    'decidedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'decidedBy', c ->> 'name',
    'decidedByCode', c ->> 'code', 'decideNote', left(trim(coalesce(p_note, '')), 300));
  -- อนุมัติคำขอเปลี่ยนกะ: เขียนลงตารางกะทันที เก็บค่าเดิมไว้ใน prev ให้ระบบเงินเดือนย้อนได้ (เหมือน E.applyShift)
  if p_approve and r ->> 'kind' = 'SHIFT' then
    eid := r ->> 'e';
    insert into public.plfl_doc (key, data, updated_by, updated_by_name) values ('roster', '{}'::jsonb, auth.uid(), c ->> 'name') on conflict (key) do nothing;
    select data into roster from public.plfl_doc where key = 'roster' for update;
    prev := jsonb_build_object(r ->> 'date', coalesce(roster ->> (eid || '|' || (r ->> 'date')), ''));
    roster := roster || jsonb_build_object(eid || '|' || (r ->> 'date'), r ->> 'shift');
    if r ->> 'date2' is not null then
      prev := prev || jsonb_build_object(r ->> 'date2', coalesce(roster ->> (eid || '|' || (r ->> 'date2')), ''));
      roster := roster || jsonb_build_object(eid || '|' || (r ->> 'date2'), r ->> 'shift2');
    end if;
    update public.plfl_doc set data = roster, version = version + 1, updated_at = now(), updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'roster';
    r := r || jsonb_build_object('applied', true, 'prev', prev);
    perform public.ess_touch('roster', dates, c ->> 'name');
  end if;
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  perform public.ess_touch('requests', dates, c ->> 'name');
  insert into public.plfl_activity (user_id, by_name, action, detail)
  values (auth.uid(), c ->> 'name', case when p_approve then 'หัวหน้าอนุมัติคำขอ (แอพพนักงาน)' else 'หัวหน้าไม่อนุมัติคำขอ (แอพพนักงาน)' end, p_id || ' ' || who);
  return jsonb_build_object('ok', true, 'request', r);
end $$;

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
      if k = 'pattern' and tax not in ('OFFICE5', 'SIX', 'ROTATE', 'PC') then raise exception 'รูปแบบการจัดกะไม่ถูกต้อง'; end if;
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

revoke all on function public.ess_request(text, jsonb), public.ess_cancel(text), public.ess_decide(text, boolean, text) from public, anon;
grant execute on function public.ess_request(text, jsonb), public.ess_cancel(text), public.ess_decide(text, boolean, text) to authenticated;
revoke all on function public.plfl_emp_pay_save(text, jsonb, jsonb) from public, anon;
grant execute on function public.plfl_emp_pay_save(text, jsonb, jsonb) to authenticated;
