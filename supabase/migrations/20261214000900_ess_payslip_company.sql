-- สลิป PDF ในแอพพนักงาน: ess_payslip คืนชื่อบริษัท + เลขผู้เสียภาษี (ของบริษัทที่พนักงานสังกัด) เพิ่ม
create or replace function public.ess_payslip(p_pk text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; eid text; today text := to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD'); run jsonb; r jsonb; cutoff int; ps date; pe date;
  y jsonb; acct text; conf jsonb; pconf jsonb; co text; coname text; cotax text; prof jsonb;
begin
  c := public.ess_ctx(); eid := c ->> 'eid';
  if eid is null then raise exception 'ยังไม่มีชื่อคุณในระบบเงินเดือน — แจ้ง HR'; end if;
  if coalesce(p_pk, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'งวดไม่ถูกต้อง'; end if;
  select data into run from public.plfl_doc where key = 'pay_run:' || p_pk;
  if run is null or not (
       (run ->> 'status' = 'APPROVED' and coalesce(nullif(run ->> 'payDate', ''), '0000-00-00') <= today)
    or (coalesce(run ->> 'status', '') <> 'APPROVED' and coalesce(run ->> 'essPreview', '') = 'true')) then
    raise exception 'ยังไม่มีสลิปงวดนี้';
  end if;
  select x into r from jsonb_array_elements(run -> 'rows') x where x ->> 'e' = eid limit 1;
  if r is null then raise exception 'ไม่พบสลิปของคุณในงวดนี้'; end if;
  select data into conf from public.plfl_doc where key = 'config';
  select data into pconf from public.plfl_doc where key = 'pay_config';
  -- ชื่อบริษัท/เลขผู้เสียภาษีของบริษัทที่พนักงานสังกัด (ค่าปัจจุบันของ Payroll เป็นของบริษัทที่ HR เลือกล่าสุด)
  co := upper(coalesce(c -> 'hr' ->> 'company', ''));
  if co <> '' and coalesce(conf -> 'settings' ->> 'companyActive', '') <> co and (conf -> 'settings' -> 'companyProfiles') ? co then
    coname := conf -> 'settings' -> 'companyProfiles' -> co ->> 'name';
    cotax := pconf -> 'settings' -> 'companyProfiles' -> co ->> 'companyTaxId';
  else
    coname := conf -> 'company' ->> 'name';
    cotax := pconf -> 'settings' ->> 'companyTaxId';
  end if;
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
    'company', jsonb_build_object('name', coname, 'taxId', cotax),
    'pk', p_pk, 'preview', coalesce(run ->> 'status', '') <> 'APPROVED', 'payDate', run ->> 'payDate', 'start', ps, 'end', pe,
    'code', r ->> 'code', 'name', r ->> 'name', 'dept', r ->> 'dept', 'position', r ->> 'position',
    'bank', r ->> 'bank', 'acct', case when acct is null then null else regexp_replace(acct, '\d(?=[\d-]{4})', '•', 'g') end,
    'earn', coalesce((select jsonb_agg(jsonb_build_object('name', e ->> 'name', 'amount', e -> 'amount')) from jsonb_array_elements(r -> 'earn') e), '[]'::jsonb),
    'deductions', coalesce((select jsonb_agg(jsonb_build_object('name', e ->> 'name', 'amount', e -> 'amount')) from jsonb_array_elements(r -> 'deductions') e), '[]'::jsonb),
    'gross', r -> 'gross', 'totalDed', r -> 'totalDed', 'net', r -> 'net',
    'time', r -> 'time', 'ytd', y,
    'tax', jsonb_build_object('tax', r -> 'tax', 'taxIncome', r -> 'taxIncome') || coalesce((
      select jsonb_object_agg(k, v) from jsonb_each(r -> 'taxCalc') kv(k, v)
      where k in ('method', 'regular', 'irregular', 'nonTaxEarn', 'taxDed', 'allowances', 'annualNet', 'annualTax', 'irrTax',
                  'left', 'annualIncome', 'annualTaxAll', 'priorIncome', 'priorTax', 'prevIncome', 'prevTax')), '{}'::jsonb));
end $$;

revoke all on function public.ess_payslip(text) from public, anon;
grant execute on function public.ess_payslip(text) to authenticated;
