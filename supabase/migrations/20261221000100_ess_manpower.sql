-- ขออัตรากำลัง (Manpower request) ผ่านแอพพนักงาน — หัวหน้างานกรอก → หัวหน้าสายตรงอนุมัติ → HR อนุมัติ/สร้างตำแหน่งงานเปิดรับ
--   - หัวหน้างาน = มีลูกทีมใน hr_db (ess_reports) · ผู้อนุมัติขั้นแรก = parentId ของผู้ขอ (ไม่มี parent → ไปที่ HR เลย)
--   - กรอกแบบย่อ: ตำแหน่ง จำนวน เหตุผล ความเร่งด่วน วันที่ต้องการคน + หน้าที่หลัก + การวัดผล (+ คุณสมบัติ/หมายเหตุ)
--   - HR อ่าน/แก้ตารางตรงจากระบบ HR (plfl_role admin/hr) · พนักงานเข้าถึงผ่านฟังก์ชัน ess_mp_* เท่านั้น
--   - สถานะ: PENDING_SUP → PENDING_HR → CONVERTED (HR สร้างตำแหน่งงานเปิดรับแล้ว) | REJECTED | CANCELLED

create table if not exists public.hr_manpower (
  id text primary key,
  created_at timestamptz not null default now(),
  requester_code text not null, requester_name text not null, company text, department text,
  position text not null, headcount int not null check (headcount between 1 and 99),
  emp_type text, reason text, priority text, needed_by date,
  duties text not null, measures text not null, qualifications text, note text,
  status text not null default 'PENDING_SUP' check (status in ('PENDING_SUP', 'PENDING_HR', 'CONVERTED', 'REJECTED', 'CANCELLED')),
  sup_code text, sup_name text, sup_decided_at timestamptz, sup_note text,
  hr_decided_at timestamptz, hr_decided_by text, hr_note text, requisition_code text
);
alter table public.hr_manpower enable row level security;
drop policy if exists hr_manpower_hr on public.hr_manpower;
create policy hr_manpower_hr on public.hr_manpower to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr')) with check ((select public.plfl_role()) in ('admin', 'hr'));

create or replace function public.ess_mp_view(r public.hr_manpower) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object('id', r.id, 'createdAt', r.created_at, 'requesterCode', r.requester_code, 'requesterName', r.requester_name,
    'company', r.company, 'department', r.department, 'position', r.position, 'headcount', r.headcount, 'type', r.emp_type, 'reason', r.reason,
    'priority', r.priority, 'neededBy', r.needed_by, 'duties', r.duties, 'measures', r.measures, 'qualifications', r.qualifications, 'note', r.note,
    'status', r.status, 'supName', r.sup_name, 'supDecidedAt', r.sup_decided_at, 'supNote', r.sup_note, 'hrDecidedAt', r.hr_decided_at, 'hrNote', r.hr_note,
    'requisitionCode', r.requisition_code)
$$;

create or replace function public.ess_mp_create(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; me text; h jsonb; par jsonb; n int; nid text; r public.hr_manpower;
  pos text := left(trim(coalesce(p_data ->> 'position', '')), 120);
  du text := left(trim(coalesce(p_data ->> 'duties', '')), 1500);
  me_ text := left(trim(coalesce(p_data ->> 'measures', '')), 1000);
  hc int := coalesce(nullif(p_data ->> 'headcount', '')::int, 0);
begin
  c := public.ess_ctx(); me := c ->> 'code'; h := c -> 'hr';
  if not exists (select 1 from public.ess_reports(me)) then raise exception 'เฉพาะหัวหน้างาน (ผู้ที่มีลูกทีมในผังองค์กร) ที่ขออัตรากำลังได้' using errcode = '42501'; end if;
  if pos = '' then raise exception 'กรุณาระบุตำแหน่ง'; end if;
  if hc < 1 or hc > 99 then raise exception 'จำนวนที่ต้องการต้องอยู่ระหว่าง 1–99 อัตรา'; end if;
  if du = '' then raise exception 'กรุณากรอกหน้าที่หลักของตำแหน่ง'; end if;
  if me_ = '' then raise exception 'กรุณากรอกการวัดผล (KPI แบบย่อ)'; end if;
  select x into par from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x
    where d.id = 'main' and upper(x ->> 'empCode') = upper(coalesce(h ->> 'parentId', '')) and x ->> 'status' is distinct from 'Inactive' limit 1;
  perform pg_advisory_xact_lock(hashtext('hr_manpower_no'));
  select count(*) into n from public.hr_manpower where id like 'MP-' || to_char(now(), 'YYYY') || '-%';
  nid := 'MP-' || to_char(now(), 'YYYY') || '-' || lpad((n + 1)::text, 3, '0');
  insert into public.hr_manpower (id, requester_code, requester_name, company, department, position, headcount, emp_type, reason, priority, needed_by,
    duties, measures, qualifications, note, status, sup_code, sup_name)
  values (nid, me, c ->> 'name', h ->> 'company', coalesce(nullif(h ->> 'department', ''), ''), pos, hc,
    left(coalesce(p_data ->> 'type', ''), 40), left(coalesce(p_data ->> 'reason', ''), 60), left(coalesce(p_data ->> 'priority', ''), 20),
    nullif(p_data ->> 'neededBy', '')::date, du, me_, left(trim(coalesce(p_data ->> 'qualifications', '')), 800), left(trim(coalesce(p_data ->> 'note', '')), 500),
    case when par is null then 'PENDING_HR' else 'PENDING_SUP' end, par ->> 'empCode', par ->> 'fullName')
  returning * into r;
  insert into public.plfl_activity (user_id, by_name, action, detail) values (auth.uid(), c ->> 'name', 'หัวหน้าขออัตรากำลัง (แอพพนักงาน)', nid || ' ' || pos);
  return jsonb_build_object('ok', true, 'request', public.ess_mp_view(r));
end $$;

create or replace function public.ess_mp_mine() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb;
begin
  c := public.ess_ctx();
  return coalesce((select jsonb_agg(public.ess_mp_view(r) order by r.created_at desc) from public.hr_manpower r where upper(r.requester_code) = upper(c ->> 'code')), '[]'::jsonb);
end $$;

-- คำขอของลูกทีมที่รอเรา (และที่ตัดสินแล้วใน 60 วัน)
create or replace function public.ess_mp_team() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; reports text[];
begin
  c := public.ess_ctx(); reports := array(select public.ess_reports(c ->> 'code'));
  return coalesce((select jsonb_agg(public.ess_mp_view(r) order by r.status <> 'PENDING_SUP', r.created_at desc) from public.hr_manpower r
    where upper(r.sup_code) = upper(c ->> 'code') and r.requester_code = any(reports)
      and (r.status = 'PENDING_SUP' or r.created_at >= now() - interval '60 days')), '[]'::jsonb);
end $$;

create or replace function public.ess_mp_cancel(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r public.hr_manpower;
begin
  c := public.ess_ctx();
  select * into r from public.hr_manpower where id = p_id and upper(requester_code) = upper(c ->> 'code') for update;
  if not found then raise exception 'ไม่พบคำขอนี้'; end if;
  if r.status not in ('PENDING_SUP', 'PENDING_HR') then return jsonb_build_object('conflict', true, 'status', r.status); end if;
  update public.hr_manpower set status = 'CANCELLED' where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ess_mp_decide(p_id text, p_approve boolean, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r public.hr_manpower;
begin
  c := public.ess_ctx();
  select * into r from public.hr_manpower where id = p_id for update;
  if not found then raise exception 'ไม่พบคำขอนี้'; end if;
  if upper(coalesce(r.sup_code, '')) <> upper(c ->> 'code') or not exists (select 1 from public.ess_reports(c ->> 'code') x where upper(x) = upper(r.requester_code)) then
    raise exception 'คุณไม่ใช่ผู้อนุมัติของคำขอนี้' using errcode = '42501';
  end if;
  if r.status <> 'PENDING_SUP' then return jsonb_build_object('conflict', true, 'status', r.status); end if;
  update public.hr_manpower set status = case when p_approve then 'PENDING_HR' else 'REJECTED' end, sup_decided_at = now(), sup_note = left(trim(coalesce(p_note, '')), 300)
    where id = p_id returning * into r;
  insert into public.plfl_activity (user_id, by_name, action, detail)
  values (auth.uid(), c ->> 'name', case when p_approve then 'หัวหน้าอนุมัติคำขออัตรากำลัง' else 'หัวหน้าไม่อนุมัติคำขออัตรากำลัง' end, p_id);
  return jsonb_build_object('ok', true, 'request', public.ess_mp_view(r));
end $$;

revoke all on function public.ess_mp_view(public.hr_manpower) from public, anon, authenticated;
revoke all on function public.ess_mp_create(jsonb), public.ess_mp_mine(), public.ess_mp_team(), public.ess_mp_cancel(text), public.ess_mp_decide(text, boolean, text) from public, anon;
grant execute on function public.ess_mp_create(jsonb), public.ess_mp_mine(), public.ess_mp_team(), public.ess_mp_cancel(text), public.ess_mp_decide(text, boolean, text) to authenticated;
