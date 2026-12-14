-- สลิปเงินเดือนในแอพพนักงาน (/me/)
--   - อ่านจากงวดที่ฝ่ายเงินเดือน "ปิดงวด" แล้ว (pay_run:YYYY-MM สถานะ APPROVED) เท่านั้น และเห็นหลังถึงวันที่จ่าย (payDate)
--   - พนักงานเห็นเฉพาะแถวของตัวเอง (ระบุจากบัญชีที่ล็อกอิน) · ไม่มีสิทธิ์อ่านตาราง plfl_doc ตรงๆ
--   - เลขบัญชีปิดบังเหลือ 4 ตัวท้าย · เงินสะสมทั้งปีรวมเฉพาะงวดที่ปิดแล้วในปีเดียวกัน

create or replace function public.ess_payslips() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; eid text; today text := to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD'); out jsonb;
begin
  c := public.ess_ctx(); eid := c ->> 'eid';
  if eid is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(x order by x ->> 'pk' desc), '[]'::jsonb) into out from (
    select jsonb_build_object('pk', d.data ->> 'pk', 'payDate', d.data ->> 'payDate', 'net', r ->> 'net', 'gross', r ->> 'gross', 'totalDed', r ->> 'totalDed') x
    from public.plfl_doc d, jsonb_array_elements(d.data -> 'rows') r
    where d.key like 'pay\_run:%' and d.data ->> 'status' = 'APPROVED' and r ->> 'e' = eid
      and coalesce(nullif(d.data ->> 'payDate', ''), '0000-00-00') <= today
    order by d.key desc limit 36) s;
  return out;
end $$;

create or replace function public.ess_payslip(p_pk text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; eid text; today text := to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD'); run jsonb; r jsonb; cutoff int; ps date; pe date;
  y jsonb; acct text; conf jsonb;
begin
  c := public.ess_ctx(); eid := c ->> 'eid';
  if eid is null then raise exception 'ยังไม่มีชื่อคุณในระบบเงินเดือน — แจ้ง HR'; end if;
  if coalesce(p_pk, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'งวดไม่ถูกต้อง'; end if;
  select data into run from public.plfl_doc where key = 'pay_run:' || p_pk;
  if run is null or run ->> 'status' <> 'APPROVED' or coalesce(nullif(run ->> 'payDate', ''), '0000-00-00') > today then
    raise exception 'ยังไม่มีสลิปงวดนี้';
  end if;
  select x into r from jsonb_array_elements(run -> 'rows') x where x ->> 'e' = eid limit 1;
  if r is null then raise exception 'ไม่พบสลิปของคุณในงวดนี้'; end if;
  select data into conf from public.plfl_doc where key = 'config';
  cutoff := coalesce((conf -> 'settings' ->> 'cutoffDay')::int, 0);
  pe := case when cutoff = 0 then (to_date(p_pk || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date
             else least(to_date(p_pk || '-01', 'YYYY-MM-DD') + (cutoff - 1), (to_date(p_pk || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date) end;
  ps := case when cutoff = 0 then to_date(p_pk || '-01', 'YYYY-MM-DD')
             else (to_date(p_pk || '-01', 'YYYY-MM-DD') - interval '1 month')::date + cutoff end;
  select jsonb_build_object('gross', coalesce(sum((x ->> 'gross')::numeric), 0), 'tax', coalesce(sum((x ->> 'tax')::numeric), 0),
         'sso', coalesce(sum((x ->> 'sso')::numeric), 0), 'pvd', coalesce(sum((x ->> 'pvd')::numeric), 0), 'net', coalesce(sum((x ->> 'net')::numeric), 0), 'months', count(*))
    into y
    from public.plfl_doc d, jsonb_array_elements(d.data -> 'rows') x
    where d.key >= 'pay_run:' || left(p_pk, 4) || '-01' and d.key <= 'pay_run:' || p_pk
      and d.data ->> 'status' = 'APPROVED' and x ->> 'e' = eid;
  acct := nullif(r ->> 'acct', '');
  return jsonb_build_object(
    'pk', p_pk, 'payDate', run ->> 'payDate', 'start', ps, 'end', pe,
    'code', r ->> 'code', 'name', r ->> 'name', 'dept', r ->> 'dept', 'position', r ->> 'position',
    'bank', r ->> 'bank', 'acct', case when acct is null then null else regexp_replace(acct, '\d(?=[\d-]{4})', '•', 'g') end,
    'earn', coalesce((select jsonb_agg(jsonb_build_object('name', e ->> 'name', 'amount', e -> 'amount')) from jsonb_array_elements(r -> 'earn') e), '[]'::jsonb),
    'deductions', coalesce((select jsonb_agg(jsonb_build_object('name', e ->> 'name', 'amount', e -> 'amount')) from jsonb_array_elements(r -> 'deductions') e), '[]'::jsonb),
    'gross', r -> 'gross', 'totalDed', r -> 'totalDed', 'net', r -> 'net',
    'time', r -> 'time', 'ytd', y);
end $$;

revoke all on function public.ess_payslips(), public.ess_payslip(text) from public, anon;
grant execute on function public.ess_payslips(), public.ess_payslip(text) to authenticated;
