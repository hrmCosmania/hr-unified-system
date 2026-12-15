-- ลาเป็นชั่วโมงจากแอพพนักงาน: ess_request รับ part = 'HOUR' พร้อม lvStart / lvEnd (ส่วนอื่นของฟังก์ชันเหมือนเดิมทุกอย่าง)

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
      'part', case when d1 = d2 and p_data ->> 'part' in ('AM', 'PM', 'HOUR') then p_data ->> 'part' else 'FULL' end);
    -- ลาเป็นชั่วโมง: ต้องระบุเวลาเริ่ม–สิ้นสุด (HH:MM) และลาวันเดียว
    if rec ->> 'part' = 'HOUR' then
      a := p_data ->> 'lvStart'; b := p_data ->> 'lvEnd';
      if coalesce(a, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' or coalesce(b, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' or a = b then
        raise exception 'กรุณาระบุเวลาที่ลา (ตั้งแต่–ถึง)';
      end if;
      rec := rec || jsonb_build_object('lvStart', a, 'lvEnd', b);
    end if;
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


revoke all on function public.ess_request(text, jsonb) from public, anon;
grant execute on function public.ess_request(text, jsonb) to authenticated;
