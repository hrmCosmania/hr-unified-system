-- แก้ไขคำขอที่ยังรออนุมัติ (ลา / OT / แก้เวลา) จากแอพพนักงาน
--   ยกเลิกคำขอเดิม (CANCELLED + replacedBy) แล้วยื่นใหม่ผ่าน ess_request ในธุรกรรมเดียว
--   ผ่านการตรวจเดียวกับยื่นใหม่ทุกข้อ (รอบปิด · ลาซ้ำช่วง · เวลา) · ถ้าไม่ผ่านจะย้อนกลับ คำขอเดิมไม่เปลี่ยน
--   รูปแนบเดิมคงไว้ ถ้าไม่ได้ส่ง files มาใหม่
create or replace function public.ess_edit(p_id text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r jsonb; dates text[]; res jsonb; nid text; kind text;
begin
  c := public.ess_ctx();
  select data -> p_id into r from public.plfl_doc where key = 'requests' for update;
  if r is null or r ->> 'e' is distinct from c ->> 'eid' then raise exception 'ไม่พบคำขอนี้'; end if;
  if r ->> 'status' <> 'PENDING' then return jsonb_build_object('conflict', true, 'status', r ->> 'status'); end if;
  kind := r ->> 'kind';
  if kind not in ('LEAVE', 'OT', 'ADJ') then raise exception 'คำขอชนิดนี้แก้ไขไม่ได้ — ยกเลิกแล้วยื่นใหม่'; end if;
  dates := case when kind = 'LEAVE' then array(select to_char(g, 'YYYY-MM-DD') from generate_series((r ->> 'date')::date, coalesce(r ->> 'dateTo', r ->> 'date')::date, interval '1 day') g) else array[r ->> 'date'] end;
  if public.ess_locked(dates) is not null then raise exception 'รอบเงินเดือนของคำขอนี้ปิดแล้ว — แก้ไขไม่ได้ แจ้ง HR'; end if;
  r := r || jsonb_build_object('status', 'CANCELLED', 'decidedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'decidedBy', c ->> 'name');
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r), version = version + 1, updated_at = now(),
    updated_by = auth.uid(), updated_by_name = c ->> 'name' where key = 'requests';
  perform public.ess_touch('requests', dates, c ->> 'name');
  if jsonb_typeof(p_data -> 'files') is distinct from 'array' and jsonb_typeof(r -> 'files') = 'array' then
    p_data := p_data || jsonb_build_object('files', r -> 'files');
  end if;
  res := public.ess_request(kind, p_data);   -- ผิดเงื่อนไขจะ raise และย้อนกลับทั้งหมด
  nid := res -> 'request' ->> 'id';
  update public.plfl_doc set data = data || jsonb_build_object(p_id, r || jsonb_build_object('replacedBy', nid)), version = version + 1, updated_at = now() where key = 'requests';
  insert into public.plfl_activity (user_id, by_name, action, detail) values (auth.uid(), c ->> 'name', 'แก้ไขคำขอจากแอพพนักงาน', p_id || ' → ' || nid);
  return res || jsonb_build_object('replaced', p_id);
end $$;
revoke all on function public.ess_edit(text, jsonb) from public, anon;
grant execute on function public.ess_edit(text, jsonb) to authenticated;
