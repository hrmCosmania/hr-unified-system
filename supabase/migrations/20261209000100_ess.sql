-- แอพพนักงาน (/me/): ลงเวลาด้วย GPS · ยื่นลา / OT / ขอแก้เวลา · หัวหน้าตามผังองค์กรอนุมัติ
--   - ล็อกอินด้วยบัญชีเดียวกับหน้าผู้ประเมิน (appr_accounts: รหัสพนักงาน + รหัสผ่าน ต้องเปลี่ยนรหัสครั้งแรก)
--   - ข้อมูลเขียนลงระบบเงินเดือน Payroll Full Loop ตรงๆ (plfl_doc: punches:YYYY-MM, requests, meta, period:*)
--     รูปแบบเดียวกับที่แอพเงินเดือนบันทึกเอง เพื่อให้ขั้นตอนโอนเวลา/คำนวณใช้ได้ทันที
--   - หัวหน้า = parentId (รหัสพนักงานหัวหน้า) หรือ approvers ในฐานข้อมูลพนักงาน hr_db
--   - จุดลงเวลา (พิกัด + รัศมี) ตั้งในแอพเงินเดือน: config.settings.sites = [{name, lat, lng, radius}]
--   - พนักงานเห็นเฉพาะข้อมูลของตัวเอง · ทุกฟังก์ชันเป็น security definer (ผู้ใช้ไม่มีสิทธิ์อ่านตารางตรง)

-- ---------- ตัวช่วย (เรียกจากฟังก์ชันอื่นเท่านั้น) ----------
create or replace function public.ess_ctx() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.appr_accounts; h jsonb; eid text;
begin
  a := public.appr_account();
  if a.must_change then raise exception 'กรุณาเปลี่ยนรหัสผ่านก่อน' using errcode = '42501'; end if;
  select x into h from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x
    where d.id = 'main' and upper(trim(x ->> 'empCode')) = upper(a.emp_code) limit 1;
  if h is null or h ->> 'status' = 'Inactive' then raise exception 'ไม่พบข้อมูลพนักงาน หรือพ้นสภาพแล้ว' using errcode = '42501'; end if;
  eid := public.plfl_emp_id(h ->> 'empCode');
  return jsonb_build_object('code', h ->> 'empCode', 'eid', eid, 'name', coalesce(nullif(h ->> 'fullName', ''), a.display_name), 'hr', h);
end $$;

-- รอบของวันที่ (เหมือน U.periodOf)
create or replace function public.plfl_period_of(d text, cutoff int) returns text
language sql immutable set search_path = public as $$
  select case when coalesce(cutoff, 0) = 0 or substr(d, 9, 2)::int <= cutoff then left(d, 7)
              else to_char(to_date(left(d, 7) || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM') end
$$;

-- รอบที่ส่งให้ฝ่ายเงินเดือนแล้ว (ล็อก) ในวันที่เหล่านี้
create or replace function public.ess_locked(p_dates text[]) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(distinct pk, ', ') from (
    select public.plfl_period_of(d, coalesce((select (data -> 'settings' ->> 'cutoffDay')::int from public.plfl_doc where key = 'config'), 0)) pk
    from unnest(p_dates) d) x
  where exists (select 1 from public.plfl_doc where key = 'period:' || x.pk and data ->> 'locked' = 'true')
$$;

-- เพิ่มตัวนับ meta.seq และประทับว่าข้อมูลประเภท kind ของรอบเหล่านี้เปลี่ยน (เหมือน E.touch)
create or replace function public.ess_touch(p_kind text, p_dates text[], p_by text, p_counter text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare seq bigint; n int; cutoff int;
begin
  select coalesce((data ->> 'seq')::bigint, 0) + 1, coalesce((data -> 'counters' ->> p_counter)::int, 0) + 1 into seq, n
    from public.plfl_doc where key = 'meta' for update;
  if seq is null then raise exception 'ระบบเงินเดือนยังไม่ได้ตั้งค่า'; end if;
  update public.plfl_doc set data = data || jsonb_build_object('seq', seq)
      || case when p_counter is null then '{}'::jsonb else jsonb_build_object('counters', coalesce(data -> 'counters', '{}'::jsonb) || jsonb_build_object(p_counter, n)) end,
    version = version + 1, updated_at = now(), updated_by = auth.uid(), updated_by_name = p_by where key = 'meta';
  cutoff := coalesce((select (data -> 'settings' ->> 'cutoffDay')::int from public.plfl_doc where key = 'config'), 0);
  update public.plfl_doc set data = data || jsonb_build_object('stamps', coalesce(data -> 'stamps', '{}'::jsonb) || jsonb_build_object(p_kind, seq)),
    version = version + 1, updated_at = now(), updated_by = auth.uid(), updated_by_name = p_by
  where key in (select distinct 'period:' || public.plfl_period_of(d, cutoff) from unnest(p_dates) d);
  return jsonb_build_object('seq', seq, 'n', n);
end $$;

-- รหัสพนักงานที่คนนี้เป็นหัวหน้า (ผังองค์กร)
create or replace function public.ess_reports(p_code text) returns setof text
language sql stable security definer set search_path = public as $$
  select x ->> 'empCode' from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x
  where d.id = 'main' and x ->> 'status' is distinct from 'Inactive' and upper(coalesce(x ->> 'empCode', '')) <> upper(p_code)
    and (upper(coalesce(x ->> 'parentId', '')) = upper(p_code)
         or (jsonb_typeof(x -> 'approvers') = 'array' and exists (select 1 from jsonb_array_elements_text(x -> 'approvers') ap where upper(ap) = upper(p_code))))
$$;

-- คำขอในรูปที่แอพพนักงานแสดง (เติมรหัส/ชื่อพนักงาน)
create or replace function public.ess_req_view(r jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select r || jsonb_build_object('code', e ->> 'code', 'name', coalesce(h ->> 'fullName', e ->> 'name'), 'nick', h ->> 'nickname',
    'position', h ->> 'position', 'dept', h ->> 'department')
  from (select (select data -> (r ->> 'e') from public.plfl_doc where key = 'employees') e) a
  left join lateral (select x h from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x
                     where d.id = 'main' and x ->> 'empCode' = a.e ->> 'code' limit 1) b on true
$$;

-- ---------- ข้อมูลของฉัน ----------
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
    'holidays', coalesce(conf -> 'holidays', '[]'::jsonb),
    'leaveTypes', coalesce(conf -> 'leaveTypes', '[]'::jsonb),
    'cutoff', coalesce(conf -> 'settings' -> 'cutoffDay', '0'::jsonb),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('name', s ->> 'name', 'lat', (s ->> 'lat')::numeric, 'lng', (s ->> 'lng')::numeric, 'radius', (s ->> 'radius')::numeric))
                       from jsonb_array_elements(case when jsonb_typeof(conf -> 'settings' -> 'sites') = 'array' then conf -> 'settings' -> 'sites' else '[]'::jsonb end) s), '[]'::jsonb),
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
                         where d.id = 'main' and upper(x ->> 'empCode') = upper(coalesce(nullif(h ->> 'parentId', ''), h -> 'approvers' ->> 0, '')) limit 1), 'null'::jsonb),
    'teamSize', coalesce(array_length(reports, 1), 0),
    'pendingApprovals', (select count(*) from public.plfl_doc d, jsonb_each(d.data) r, public.plfl_doc ed
                         where d.key = 'requests' and ed.key = 'employees' and r.value ->> 'status' = 'PENDING'
                           and (ed.data -> (r.value ->> 'e') ->> 'code') = any(reports))
  );
end $$;

-- ---------- ลงเวลา ----------
create or replace function public.ess_punch(p_lat numeric, p_lng numeric, p_acc numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c jsonb; code text; conf jsonb; site jsonb; dist numeric; best jsonb; bestd numeric; t text; mk text; last text; rec jsonb; lk text;
  bkk timestamp := now() at time zone 'Asia/Bangkok';
begin
  c := public.ess_ctx(); code := c ->> 'code';
  if c ->> 'eid' is null then raise exception 'ยังไม่มีชื่อคุณในระบบเงินเดือน — แจ้ง HR'; end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then raise exception 'อ่านพิกัดไม่ได้ — เปิด GPS แล้วลองใหม่'; end if;
  select data into conf from public.plfl_doc where key = 'config';
  for site in select s from jsonb_array_elements(case when jsonb_typeof(conf -> 'settings' -> 'sites') = 'array' then conf -> 'settings' -> 'sites' else '[]'::jsonb end) s loop
    -- ระยะทางบนผิวโลก (haversine) เป็นเมตร
    dist := 2 * 6371000 * asin(sqrt(power(sin(radians(p_lat - (site ->> 'lat')::numeric) / 2), 2)
              + cos(radians(p_lat)) * cos(radians((site ->> 'lat')::numeric)) * power(sin(radians(p_lng - (site ->> 'lng')::numeric) / 2), 2)));
    if bestd is null or dist - coalesce((site ->> 'radius')::numeric, 200) < bestd - coalesce((best ->> 'radius')::numeric, 200) then best := site; bestd := dist; end if;
  end loop;
  if best is null then raise exception 'HR ยังไม่ได้ตั้งจุดลงเวลา'; end if;
  if bestd > coalesce((best ->> 'radius')::numeric, 200) then
    return jsonb_build_object('outside', true, 'site', best ->> 'name', 'distance', round(bestd), 'radius', coalesce((best ->> 'radius')::numeric, 200));
  end if;
  t := to_char(bkk, 'YYYY-MM-DD HH24:MI');
  lk := public.ess_locked(array[left(t, 10)]);
  if lk is not null then raise exception 'รอบ % ส่งให้ฝ่ายเงินเดือนแล้ว — ลงเวลาไม่ได้ แจ้ง HR', lk; end if;
  mk := 'punches:' || left(t, 7);
  insert into public.plfl_doc (key, data, updated_by, updated_by_name) values (mk, '[]'::jsonb, auth.uid(), c ->> 'name') on conflict (key) do nothing;
  select max(p ->> 't') into last from public.plfl_doc d, jsonb_array_elements(d.data) p where d.key = mk and upper(p ->> 'c') = upper(code);
  if last is not null and last >= to_char(bkk - interval '1 minute', 'YYYY-MM-DD HH24:MI') then
    return jsonb_build_object('ok', true, 'duplicate', true, 't', last);
  end if;
  rec := jsonb_build_object('c', code, 't', t, 'dv', 'แอพพนักงาน · ' || coalesce(best ->> 'name', ''), 'src', 'app',
    'geo', jsonb_build_object('lat', round(p_lat, 6), 'lng', round(p_lng, 6), 'acc', round(coalesce(p_acc, 0)), 'd', round(bestd)));
  update public.plfl_doc set data = data || jsonb_build_array(rec), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = mk;
  perform public.ess_touch('punches', array[left(t, 10)], c ->> 'name');
  return jsonb_build_object('ok', true, 't', t, 'site', best ->> 'name', 'distance', round(bestd));
end $$;

-- ---------- ยื่นคำขอ ----------
create or replace function public.ess_request(p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c jsonb; eid text; conf jsonb; d1 text; d2 text; rec jsonb; dates text[]; lk text; pre text; t jsonb; n int; reason text; a text; b text;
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
  select data into conf from public.plfl_doc where key = 'config';
  rec := jsonb_build_object('kind', p_kind, 'e', eid, 'date', d1, 'reason', reason, 'status', 'PENDING',
    'createdAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'createdBy', c ->> 'name', 'src', 'app');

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

-- ยกเลิกคำขอของตัวเองที่ยังรออนุมัติ
create or replace function public.ess_cancel(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r jsonb; dates text[];
begin
  c := public.ess_ctx();
  select data -> p_id into r from public.plfl_doc where key = 'requests' for update;
  if r is null or r ->> 'e' is distinct from c ->> 'eid' then raise exception 'ไม่พบคำขอนี้'; end if;
  if r ->> 'status' <> 'PENDING' then return jsonb_build_object('conflict', true, 'status', r ->> 'status'); end if;
  dates := case when r ->> 'kind' = 'LEAVE' then array(select to_char(g, 'YYYY-MM-DD') from generate_series((r ->> 'date')::date, coalesce(r ->> 'dateTo', r ->> 'date')::date, interval '1 day') g) else array[r ->> 'date'] end;
  r := r || jsonb_build_object('status', 'CANCELLED', 'decidedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'decidedBy', c ->> 'name');
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  perform public.ess_touch('requests', dates, c ->> 'name');
  return jsonb_build_object('ok', true);
end $$;

-- ---------- หัวหน้า ----------
create or replace function public.ess_team() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; reports text[];
begin
  c := public.ess_ctx();
  reports := array(select public.ess_reports(c ->> 'code'));
  return jsonb_build_object(
    'members', coalesce((select jsonb_agg(jsonb_build_object('code', x ->> 'empCode', 'name', x ->> 'fullName', 'nick', x ->> 'nickname', 'position', x ->> 'position') order by x ->> 'empCode')
                         from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x where d.id = 'main' and x ->> 'empCode' = any(reports)), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(public.ess_req_view(r.value) order by r.value ->> 'status' <> 'PENDING', r.value ->> 'createdAt' desc)
                          from public.plfl_doc d, jsonb_each(d.data) r, public.plfl_doc ed
                          where d.key = 'requests' and ed.key = 'employees' and (ed.data -> (r.value ->> 'e') ->> 'code') = any(reports)
                            and (r.value ->> 'status' = 'PENDING' or coalesce(r.value ->> 'decidedAt', r.value ->> 'createdAt') >= to_char(now() - interval '60 days', 'YYYY-MM-DD'))), '[]'::jsonb));
end $$;

create or replace function public.ess_decide(p_id text, p_approve boolean, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r jsonb; who text; dates text[]; lk text;
begin
  c := public.ess_ctx();
  select data -> p_id into r from public.plfl_doc where key = 'requests' for update;
  if r is null then raise exception 'ไม่พบคำขอนี้'; end if;
  select data -> (r ->> 'e') ->> 'code' into who from public.plfl_doc where key = 'employees';
  if who is null or not exists (select 1 from public.ess_reports(c ->> 'code') x where upper(x) = upper(who)) then
    raise exception 'คุณไม่ใช่หัวหน้าของพนักงานคนนี้' using errcode = '42501';
  end if;
  if r ->> 'status' <> 'PENDING' then return jsonb_build_object('conflict', true, 'status', r ->> 'status'); end if;
  dates := case when r ->> 'kind' = 'LEAVE' then array(select to_char(g, 'YYYY-MM-DD') from generate_series((r ->> 'date')::date, coalesce(r ->> 'dateTo', r ->> 'date')::date, interval '1 day') g) else array[r ->> 'date'] end;
  lk := public.ess_locked(dates);
  if lk is not null then raise exception 'รอบ % ส่งให้ฝ่ายเงินเดือนแล้ว — ให้ HR อนุมัติในระบบเงินเดือน', lk; end if;
  r := r || jsonb_build_object('status', case when p_approve then 'APPROVED' else 'REJECTED' end,
    'decidedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'decidedBy', c ->> 'name',
    'decidedByCode', c ->> 'code', 'decideNote', left(trim(coalesce(p_note, '')), 300));
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  perform public.ess_touch('requests', dates, c ->> 'name');
  insert into public.plfl_activity (user_id, by_name, action, detail)
  values (auth.uid(), c ->> 'name', case when p_approve then 'หัวหน้าอนุมัติคำขอ (แอพพนักงาน)' else 'หัวหน้าไม่อนุมัติคำขอ (แอพพนักงาน)' end, p_id || ' ' || who);
  return jsonb_build_object('ok', true, 'request', r);
end $$;

revoke all on function public.ess_ctx(), public.ess_locked(text[]), public.ess_touch(text, text[], text, text), public.ess_reports(text),
  public.ess_req_view(jsonb) from public, anon, authenticated;
revoke all on function public.plfl_period_of(text, int) from public, anon;
revoke all on function public.ess_me(), public.ess_punch(numeric, numeric, numeric), public.ess_request(text, jsonb), public.ess_cancel(text),
  public.ess_team(), public.ess_decide(text, boolean, text) from public, anon;
grant execute on function public.ess_me(), public.ess_punch(numeric, numeric, numeric), public.ess_request(text, jsonb), public.ess_cancel(text),
  public.ess_team(), public.ess_decide(text, boolean, text) to authenticated;
