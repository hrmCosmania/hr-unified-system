-- แอพพนักงาน: ตำแหน่งที่ HR เลือกให้ลงเวลาเข้า-ออกได้ทุกที่
--   - ตั้งในแอพเงินเดือน › ตั้งค่า › แอพพนักงาน: config.settings.punchAnywhere = ["ชื่อตำแหน่ง", ...]
--   - เทียบกับตำแหน่งในฐานข้อมูลพนักงาน hr_db (ไม่สนตัวพิมพ์เล็ก/ใหญ่และช่องว่างหัวท้าย) ตำแหน่งว่างไม่ได้รับยกเว้น
--   - ยังต้องเปิด GPS และบันทึกพิกัดทุกครั้ง นอกรัศมีบันทึกเป็น "แอพพนักงาน · นอกสถานที่"
--   - ตำแหน่งอื่นยังต้องอยู่ในรัศมีของจุดลงเวลาเหมือนเดิม
--   แทนที่ ess_me / ess_punch จาก 20261209000100_ess.sql (สิทธิ์ execute เดิมยังอยู่)

create or replace function public.ess_punch_anywhere(p_position text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.plfl_doc d,
      jsonb_array_elements_text(case when jsonb_typeof(d.data -> 'settings' -> 'punchAnywhere') = 'array' then d.data -> 'settings' -> 'punchAnywhere' else '[]'::jsonb end) x
    where d.key = 'config' and trim(coalesce(p_position, '')) <> '' and lower(trim(x)) = lower(trim(p_position)))
$$;
-- ตัวช่วย: เรียกจากฟังก์ชันอื่นเท่านั้น
revoke all on function public.ess_punch_anywhere(text) from public, anon, authenticated;

-- ---------- ข้อมูลของฉัน (เพิ่ม anywhere) ----------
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
    'anywhere', public.ess_punch_anywhere(h ->> 'position'),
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
  c jsonb; code text; conf jsonb; site jsonb; dist numeric; best jsonb; bestd numeric; t text; mk text; last text; rec jsonb; lk text; outside boolean; anywhere boolean;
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
  anywhere := public.ess_punch_anywhere(c -> 'hr' ->> 'position');
  if best is null and not anywhere then raise exception 'HR ยังไม่ได้ตั้งจุดลงเวลา'; end if;
  -- นอกรัศมีทุกจุด (หรือยังไม่มีจุด): ตำแหน่งทั่วไปถูกปฏิเสธ ตำแหน่งที่ HR ยกเว้นบันทึกเป็น "นอกสถานที่"
  outside := best is null or bestd > coalesce((best ->> 'radius')::numeric, 200);
  if outside and not anywhere then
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
  rec := jsonb_build_object('c', code, 't', t, 'dv', 'แอพพนักงาน · ' || case when outside then 'นอกสถานที่' else coalesce(best ->> 'name', '') end, 'src', 'app',
    'geo', jsonb_build_object('lat', round(p_lat, 6), 'lng', round(p_lng, 6), 'acc', round(coalesce(p_acc, 0)), 'd', round(bestd)));
  update public.plfl_doc set data = data || jsonb_build_array(rec), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = mk;
  perform public.ess_touch('punches', array[left(t, 10)], c ->> 'name');
  return jsonb_build_object('ok', true, 't', t, 'site', case when outside then null else best ->> 'name' end, 'distance', round(bestd), 'anywhere', outside);
end $$;
