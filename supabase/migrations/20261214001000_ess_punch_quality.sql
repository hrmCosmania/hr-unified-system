-- คุณภาพการลงเวลาในแอพพนักงาน
--  1) config.settings.punchMaxAcc = ความคลาดเคลื่อน GPS สูงสุดที่รับ (เมตร, ค่าเริ่มต้น 100, 0 = ไม่ตรวจ) — ตรวจที่ฐานข้อมูล
--  2) config.settings.punchSelfie = true -> ต้องแนบรูปถ่ายตอนลงเวลา (เก็บใน bucket ess-attachments, path อยู่ใน punch.photo)
--  3) ปิดสิทธิ์เรียก trigger function hr_db_guard_history ผ่าน API
drop function if exists public.ess_punch(numeric, numeric, numeric);
create or replace function public.ess_punch(p_lat numeric, p_lng numeric, p_acc numeric, p_photo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c jsonb; code text; conf jsonb; site jsonb; dist numeric; best jsonb; bestd numeric; t text; mk text; last text; rec jsonb; lk text; outside boolean; anywhere boolean; maxacc numeric; selfie boolean;
  bkk timestamp := now() at time zone 'Asia/Bangkok';
begin
  c := public.ess_ctx(); code := c ->> 'code';
  if c ->> 'eid' is null then raise exception 'ยังไม่มีชื่อคุณในระบบเงินเดือน — แจ้ง HR'; end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then raise exception 'อ่านพิกัดไม่ได้ — เปิด GPS แล้วลองใหม่'; end if;
  select data into conf from public.plfl_doc where key = 'config';
  -- คุณภาพ GPS: ความคลาดเคลื่อนเกินเกณฑ์ (ค่าเริ่มต้น 100 ม. ตั้ง 0 = ไม่ตรวจ) หรือเครื่องไม่รายงานค่า (มักเป็นโปรแกรมปลอมตำแหน่ง) = ไม่รับ
  maxacc := coalesce(nullif(conf -> 'settings' ->> 'punchMaxAcc', '')::numeric, 100);
  selfie := coalesce(conf -> 'settings' ->> 'punchSelfie', '') = 'true';
  if maxacc > 0 and (p_acc is null or p_acc <= 0 or p_acc > maxacc) then
    return jsonb_build_object('weak', true, 'acc', round(coalesce(p_acc, 0)), 'max', maxacc);
  end if;
  if selfie and nullif(p_photo, '') is null then return jsonb_build_object('needPhoto', true); end if;
  if nullif(p_photo, '') is not null and p_photo !~ ('^' || upper(code) || '/[0-9a-f-]{36}\.jpg$') then raise exception 'รูปไม่ถูกต้อง — ถ่ายใหม่'; end if;
  for site in select s from jsonb_array_elements(case when jsonb_typeof(conf -> 'settings' -> 'sites') = 'array' then conf -> 'settings' -> 'sites' else '[]'::jsonb end) s loop
    -- ระยะทางบนผิวโลก (haversine) เป็นเมตร
    dist := 2 * 6371000 * asin(sqrt(power(sin(radians(p_lat - (site ->> 'lat')::numeric) / 2), 2)
              + cos(radians(p_lat)) * cos(radians((site ->> 'lat')::numeric)) * power(sin(radians(p_lng - (site ->> 'lng')::numeric) / 2), 2)));
    if bestd is null or dist - coalesce((site ->> 'radius')::numeric, 200) < bestd - coalesce((best ->> 'radius')::numeric, 200) then best := site; bestd := dist; end if;
  end loop;
  anywhere := public.ess_punch_anywhere_emp(code);
  if best is null and not anywhere then raise exception 'HR ยังไม่ได้ตั้งจุดลงเวลา'; end if;
  -- นอกรัศมีทุกจุด (หรือยังไม่มีจุด): คนทั่วไปถูกปฏิเสธ คนที่ HR ยกเว้นบันทึกเป็น "นอกสถานที่"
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
  if nullif(p_photo, '') is not null then rec := rec || jsonb_build_object('photo', p_photo); end if;
  update public.plfl_doc set data = data || jsonb_build_array(rec), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = mk;
  perform public.ess_touch('punches', array[left(t, 10)], c ->> 'name');
  return jsonb_build_object('ok', true, 't', t, 'site', case when outside then null else best ->> 'name' end, 'distance', round(bestd), 'anywhere', outside);
end $$;

revoke all on function public.ess_punch(numeric, numeric, numeric, text) from public, anon;
grant execute on function public.ess_punch(numeric, numeric, numeric, text) to authenticated;
do $$ begin
  if to_regprocedure('public.hr_db_guard_history()') is not null then
    revoke all on function public.hr_db_guard_history() from public, anon, authenticated;
  end if;
end $$;
