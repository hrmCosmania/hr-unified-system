-- แนบรูปประกอบคำขอ ลา / OT / ขอแก้เวลา ในแอพพนักงาน (/me/)
--   - รูปเก็บใน Storage bucket ส่วนตัว ess-attachments ที่ <รหัสพนักงาน>/<ชื่อไฟล์> (jpg/png/webp ไม่เกิน 3 MB; แอพย่อรูปก่อนอัปโหลด)
--   - อัปโหลด/ลบ: เจ้าของโฟลเดอร์เท่านั้น (ลบไม่ได้ถ้ารูปถูกแนบกับคำขอแล้ว) · ดู: เจ้าของ, หัวหน้าตามผังองค์กร, HR/ฝ่ายเงินเดือน (plfl_can_read)
--   - ess_request รับ p_data.files (เส้นทางไฟล์ ≤ 3) แล้วเก็บเป็น requests[id].files ในเอกสารคำขอของ Payroll

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ess-attachments', 'ess-attachments', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.ess_att_can_write(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_name ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$'
    and exists (select 1 from public.appr_accounts a where a.user_id = auth.uid() and not a.must_change and upper(a.emp_code) = upper(split_part(p_name, '/', 1)))
$$;

create or replace function public.ess_att_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ess_att_can_write(p_name)
    or exists (select 1 from public.appr_accounts a where a.user_id = auth.uid() and not a.must_change
               and exists (select 1 from public.ess_reports(a.emp_code) r where upper(r) = upper(split_part(p_name, '/', 1))))
    or public.plfl_can_read('requests')
$$;

create or replace function public.ess_att_can_delete(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ess_att_can_write(p_name)
    and not exists (select 1 from public.plfl_doc d, jsonb_each(d.data) r
                    where d.key = 'requests' and jsonb_typeof(r.value -> 'files') = 'array' and (r.value -> 'files') ? p_name)
$$;

revoke all on function public.ess_att_can_write(text), public.ess_att_can_read(text), public.ess_att_can_delete(text) from public, anon;
grant execute on function public.ess_att_can_write(text), public.ess_att_can_read(text), public.ess_att_can_delete(text) to authenticated;

drop policy if exists ess_att_insert on storage.objects;
drop policy if exists ess_att_select on storage.objects;
drop policy if exists ess_att_delete on storage.objects;
create policy ess_att_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ess-attachments' and public.ess_att_can_write(name));
create policy ess_att_select on storage.objects for select to authenticated
  using (bucket_id = 'ess-attachments' and public.ess_att_can_read(name));
create policy ess_att_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ess-attachments' and public.ess_att_can_delete(name));

create or replace function public.ess_request(p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c jsonb; eid text; conf jsonb; d1 text; d2 text; rec jsonb; dates text[]; lk text; pre text; t jsonb; n int; reason text; a text; b text;
  files jsonb := '[]'::jsonb; f text;
  today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  c := public.ess_ctx(); eid := c ->> 'eid';
  if eid is null then raise exception 'ยังไม่มีชื่อคุณในระบบเงินเดือน — แจ้ง HR'; end if;
  if p_kind not in ('LEAVE', 'OT', 'ADJ') then raise exception 'ประเภทคำขอไม่ถูกต้อง'; end if;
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
  else
    a := nullif(p_data ->> 'inT', ''); b := nullif(p_data ->> 'outT', '');
    if a is null and b is null then raise exception 'กรุณาระบุเวลาเข้าหรือเวลาออกอย่างน้อย 1 ช่อง'; end if;
    if (a is not null and a !~ '^([01]\d|2[0-3]):[0-5]\d$') or (b is not null and b !~ '^([01]\d|2[0-3]):[0-5]\d$') then raise exception 'เวลาไม่ถูกต้อง'; end if;
    if reason = '' then raise exception 'กรุณาระบุเหตุผลการแก้ไขเวลา'; end if;
    rec := rec || jsonb_build_object('adjIn', case when a is null then '' else d1 || ' ' || a end,
      'adjOut', case when b is null then '' else case when a is not null and b <= a then to_char(d1::date + 1, 'YYYY-MM-DD') else d1 end || ' ' || b end);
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
