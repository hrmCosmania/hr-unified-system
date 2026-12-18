-- ขอแก้ไข / ขอยกเลิก คำขอที่อนุมัติแล้ว (ลา / OT / แก้เวลา) จากแอพพนักงาน
--   พนักงานยื่น amend ติดกับคำขอเดิม (คำขอเดิมยัง APPROVED และมีผลกับเงินเดือนเหมือนเดิมจนกว่าหัวหน้าจะอนุมัติ)
--   หัวหน้าอนุมัติ → คำขอเดิม CANCELLED (+ replacedBy) แล้วสร้างคำขอใหม่ APPROVED จากข้อมูลที่ตรวจแล้ว · ไม่อนุมัติ → amend.status = REJECTED
--   รอบเงินเดือนที่ปิดแล้ว (ของวันเดิมหรือวันใหม่) ทำไม่ได้ · คำขอที่นำเข้าจาก HumanSoft แก้ไม่ได้
create or replace function public.ess_req_dates(r jsonb) returns text[]
language sql immutable set search_path = public as $$
  select case when r ->> 'kind' = 'LEAVE'
    then array(select to_char(g, 'YYYY-MM-DD') from generate_series((r ->> 'date')::date, coalesce(r ->> 'dateTo', r ->> 'date')::date, interval '1 day') g)
    else array[r ->> 'date'] end
$$;

create or replace function public.ess_amend(p_id text, p_type text, p_data jsonb, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r jsonb; kind text; rsn text; rec jsonb; res jsonb; am jsonb;
begin
  c := public.ess_ctx();
  select data -> p_id into r from public.plfl_doc where key = 'requests' for update;
  if r is null or r ->> 'e' is distinct from c ->> 'eid' then raise exception 'ไม่พบคำขอนี้'; end if;
  if r ->> 'status' <> 'APPROVED' then return jsonb_build_object('conflict', true, 'status', r ->> 'status'); end if;
  kind := r ->> 'kind';
  if kind not in ('LEAVE', 'OT', 'ADJ') then raise exception 'คำขอชนิดนี้ขอแก้ไขไม่ได้ — แจ้ง HR'; end if;
  if r ->> 'src' = 'humansoft' then raise exception 'คำขอนี้นำเข้าจากระบบเดิม แก้ไขไม่ได้ — แจ้ง HR'; end if;
  if p_type not in ('EDIT', 'CANCEL') then raise exception 'ประเภทไม่ถูกต้อง'; end if;
  if r #>> '{amend,status}' = 'PENDING' then raise exception 'มีคำขอแก้ไข/ยกเลิกรออนุมัติอยู่แล้ว'; end if;
  rsn := left(trim(coalesce(p_reason, '')), 500);
  if rsn = '' then raise exception 'กรุณาระบุเหตุผล'; end if;
  if public.ess_locked(public.ess_req_dates(r)) is not null then raise exception 'รอบเงินเดือนของคำขอนี้ปิดแล้ว — แจ้ง HR'; end if;
  if p_type = 'EDIT' then
    -- ตรวจด้วยเงื่อนไขเดียวกับยื่นใหม่: ยกเลิกของเดิมชั่วคราว → ess_request → ย้อนกลับทั้งหมด เก็บเฉพาะผลที่ตรวจแล้ว
    begin
      update public.plfl_doc set data = data || jsonb_build_object(p_id, r || '{"status":"CANCELLED"}'::jsonb) where key = 'requests';
      if jsonb_typeof(p_data -> 'files') is distinct from 'array' and jsonb_typeof(r -> 'files') = 'array' then
        p_data := p_data || jsonb_build_object('files', r -> 'files');
      end if;
      res := public.ess_request(kind, p_data);
      raise exception 'AMEND_OK:%', res::text;
    exception when others then
      if sqlerrm like 'AMEND_OK:%' then rec := (substr(sqlerrm, 10)::jsonb) -> 'request'; else raise; end if;
    end;
    rec := rec - 'id' - 'status' - 'createdAt' - 'createdBy';
  end if;
  am := jsonb_build_object('type', p_type, 'reason', rsn, 'status', 'PENDING',
    'createdAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'createdBy', c ->> 'name')
    || case when rec is null then '{}'::jsonb else jsonb_build_object('rec', rec) end;
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r || jsonb_build_object('amend', am)), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  insert into public.plfl_activity (user_id, by_name, action, detail) values (auth.uid(), c ->> 'name', 'ขอ' || case when p_type = 'EDIT' then 'แก้ไข' else 'ยกเลิก' end || 'คำขอที่อนุมัติแล้ว (แอพพนักงาน)', p_id);
  return jsonb_build_object('ok', true, 'request', r || jsonb_build_object('amend', am));
end $$;

create or replace function public.ess_amend_cancel(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r jsonb;
begin
  c := public.ess_ctx();
  select data -> p_id into r from public.plfl_doc where key = 'requests' for update;
  if r is null or r ->> 'e' is distinct from c ->> 'eid' then raise exception 'ไม่พบคำขอนี้'; end if;
  if r #>> '{amend,status}' is distinct from 'PENDING' then return jsonb_build_object('conflict', true); end if;
  r := r - 'amend';
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  return jsonb_build_object('ok', true, 'request', r);
end $$;

create or replace function public.ess_amend_decide(p_id text, p_approve boolean, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r jsonb; am jsonb; who text; lk text; note text; ts text; nrec jsonb; nid text; pre text; n int; dates text[];
begin
  c := public.ess_ctx();
  select data -> p_id into r from public.plfl_doc where key = 'requests' for update;
  if r is null then raise exception 'ไม่พบคำขอนี้'; end if;
  select data -> (r ->> 'e') ->> 'code' into who from public.plfl_doc where key = 'employees';
  if who is null or not exists (select 1 from public.ess_reports(c ->> 'code') x where upper(x) = upper(who)) then
    raise exception 'คุณไม่ใช่หัวหน้าของพนักงานคนนี้' using errcode = '42501';
  end if;
  am := r -> 'amend';
  if am is null or am ->> 'status' <> 'PENDING' or r ->> 'status' <> 'APPROVED' then return jsonb_build_object('conflict', true); end if;
  note := left(trim(coalesce(p_note, '')), 300);
  ts := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  dates := public.ess_req_dates(r);
  if p_approve then
    if am ->> 'type' = 'EDIT' then dates := dates || public.ess_req_dates(am -> 'rec'); end if;
    lk := public.ess_locked(dates);
    if lk is not null then raise exception 'รอบ % ส่งให้ฝ่ายเงินเดือนแล้ว — ให้ HR ดำเนินการในระบบเงินเดือน', lk; end if;
    if am ->> 'type' = 'EDIT' then
      pre := case r ->> 'kind' when 'LEAVE' then 'LV' when 'OT' then 'OT' else 'AJ' end;
      n := (public.ess_touch('requests', dates, c ->> 'name', pre) ->> 'n')::int;
      nid := pre || '-' || lpad(n::text, greatest(4, length(n::text)), '0');
      nrec := (am -> 'rec') || jsonb_build_object('id', nid, 'status', 'APPROVED', 'createdAt', am ->> 'createdAt', 'createdBy', am ->> 'createdBy',
        'decidedAt', ts, 'decidedBy', c ->> 'name', 'decidedByCode', c ->> 'code', 'decideNote', note, 'amendOf', p_id, 'amendReason', am ->> 'reason');
      update public.plfl_doc set data = data || jsonb_build_object(nid, nrec) where key = 'requests';
    end if;
    r := (r - 'amend') || jsonb_build_object('status', 'CANCELLED', 'decidedAt', ts, 'decidedBy', c ->> 'name', 'decidedByCode', c ->> 'code',
      'decideNote', note, 'amendApproved', am || jsonb_build_object('status', 'APPROVED')) || case when nid is null then '{}'::jsonb else jsonb_build_object('replacedBy', nid) end;
  else
    r := r || jsonb_build_object('amend', am || jsonb_build_object('status', 'REJECTED', 'decidedAt', ts, 'decidedBy', c ->> 'name', 'decideNote', note));
  end if;
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  perform public.ess_touch('requests', dates, c ->> 'name');
  insert into public.plfl_activity (user_id, by_name, action, detail)
  values (auth.uid(), c ->> 'name', case when p_approve then 'หัวหน้าอนุมัติขอแก้ไข/ยกเลิก (แอพพนักงาน)' else 'หัวหน้าไม่อนุมัติขอแก้ไข/ยกเลิก (แอพพนักงาน)' end, p_id || coalesce(' → ' || nid, ''));
  return jsonb_build_object('ok', true, 'request', r);
end $$;

-- หัวหน้าเห็นคำขอที่มี amend รออนุมัติ + เลขรออนุมัติรวม amend
create or replace function public.ess_team() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; reports text[];
begin
  c := public.ess_ctx();
  reports := array(select public.ess_reports(c ->> 'code'));
  return jsonb_build_object(
    'members', coalesce((select jsonb_agg(jsonb_build_object('code', x ->> 'empCode', 'name', x ->> 'fullName', 'nick', x ->> 'nickname', 'position', x ->> 'position') order by x ->> 'empCode')
                         from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x where d.id = 'main' and x ->> 'empCode' = any(reports)), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(public.ess_req_view(r.value) order by (r.value ->> 'status' = 'PENDING' or r.value #>> '{amend,status}' = 'PENDING') desc, r.value ->> 'createdAt' desc)
                          from public.plfl_doc d, jsonb_each(d.data) r, public.plfl_doc ed
                          where d.key = 'requests' and ed.key = 'employees' and (ed.data -> (r.value ->> 'e') ->> 'code') = any(reports)
                            and (r.value ->> 'status' = 'PENDING' or r.value #>> '{amend,status}' = 'PENDING'
                                 or coalesce(r.value ->> 'decidedAt', r.value ->> 'createdAt') >= to_char(now() - interval '60 days', 'YYYY-MM-DD'))), '[]'::jsonb));
end $$;

do $$ declare d text; begin
  d := pg_get_functiondef('public.ess_me()'::regprocedure);
  if position($q$r.value ->> 'status' = 'PENDING'$q$ in d) = 0 then raise exception 'ess_me: pattern not found'; end if;
  d := replace(d, $q$r.value ->> 'status' = 'PENDING'$q$, $q$(r.value ->> 'status' = 'PENDING' or r.value #>> '{amend,status}' = 'PENDING')$q$);
  execute d;
end $$;

revoke all on function public.ess_req_dates(jsonb) from public, anon;
revoke all on function public.ess_amend(text, text, jsonb, text), public.ess_amend_cancel(text), public.ess_amend_decide(text, boolean, text) from public, anon;
grant execute on function public.ess_amend(text, text, jsonb, text), public.ess_amend_cancel(text), public.ess_amend_decide(text, boolean, text) to authenticated;
