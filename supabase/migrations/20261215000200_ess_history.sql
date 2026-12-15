-- แอพพนักงาน: ดูประวัติลงเวลาย้อนหลังทีละรอบเงินเดือน (ess_me ส่งเวลาสแกนแค่ 62 วันล่าสุด)
-- อ่านอย่างเดียว · คืนเฉพาะข้อมูลของพนักงานที่ล็อกอินอยู่ · ย้อนหลังได้ราว 1 ปี
create or replace function public.ess_history(p_pk text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c jsonb; eid text; code text; card text; cutoff int; first date; ps date; pe date; d0 text; d1 text;
  today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  c := public.ess_ctx(); eid := c ->> 'eid'; code := c ->> 'code';
  if p_pk is null or p_pk !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'งวดไม่ถูกต้อง'; end if;
  cutoff := coalesce((select (data -> 'settings' ->> 'cutoffDay')::int from public.plfl_doc where key = 'config'), 0);
  first := to_date(p_pk || '-01', 'YYYY-MM-DD');
  pe := (first + interval '1 month - 1 day')::date;
  ps := first;
  if cutoff > 0 then
    ps := least((first - interval '1 month')::date + cutoff, first);
    if cutoff < extract(day from pe) then pe := first + (cutoff - 1); end if;
  end if;
  if pe < today - 420 or ps > today then raise exception 'วันที่อยู่นอกช่วงที่ดูได้'; end if;
  d0 := to_char(ps, 'YYYY-MM-DD'); d1 := to_char(pe, 'YYYY-MM-DD');
  if eid is not null then
    card := nullif(trim(coalesce((select data -> eid ->> 'card' from public.plfl_doc where key = 'employees'), '')), '');
  end if;
  return jsonb_build_object(
    'punches', coalesce((select jsonb_agg(p order by p ->> 't') from public.plfl_doc d, jsonb_array_elements(d.data) p
                         where d.key in ('punches:' || left(d0, 7), 'punches:' || left(d1, 7))
                           and jsonb_typeof(d.data) = 'array' and left(p ->> 't', 10) between d0 and d1
                           and upper(trim(p ->> 'c')) in (upper(code), upper(coalesce(card, code)))), '[]'::jsonb),
    'roster', coalesce((select jsonb_object_agg(split_part(r.key, '|', 2), r.value) from public.plfl_doc d, jsonb_each(d.data) r
                        where d.key = 'roster' and eid is not null and r.key like eid || '|%' and split_part(r.key, '|', 2) between d0 and d1), '{}'::jsonb));
end $$;

revoke all on function public.ess_history(text) from public, anon;
grant execute on function public.ess_history(text) to authenticated;
