-- ทะเบียนเอกสาร HR + อนุมัติโดย HR Manager (เริ่มใช้กับหนังสือรับรอง)
--   HR จัดทำ → รออนุมัติ → ผู้อนุมัติ อนุมัติ (ออกเลขที่ตอนนี้) หรือ ตีกลับ → HR แก้แล้วส่งใหม่
--   เลขที่ = {CMN|CIL}-HR 001/2569 ใช้ตัวนับเดิม (hr_cert_counters) ฉบับที่ถูกตีกลับไม่เสียเลข
--   ตัวเลขเงินเดือนแยกเก็บใน hr_document_pay อ่านได้เฉพาะผู้มีสิทธิ์ดูเงินเดือน — จำเป็นเพื่อให้ฉบับที่พิมพ์ตรงกับที่อนุมัติ
--   เขียนผ่านฟังก์ชันเท่านั้น ลบไม่ได้

create table if not exists public.hr_documents (
  id bigint generated always as identity primary key,
  doc_type text not null,
  company text not null check (company in ('CMN', 'CIL')),
  emp_code text not null,
  emp_name text not null,
  snap jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled', 'void')),
  rev int not null default 1,
  doc_no text unique,
  created_at timestamptz not null default now(),
  created_by uuid,
  created_by_name text not null default '',
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by_name text,
  reason text,                       -- เหตุผลที่ตีกลับ / ยกเลิก
  closed_at timestamptz,
  closed_by_name text
);
create index if not exists hr_documents_status on public.hr_documents (status);

create table if not exists public.hr_document_pay (
  doc_id bigint primary key references public.hr_documents (id),
  data jsonb not null
);

create table if not exists public.hr_doc_approvers (
  user_id uuid primary key,
  email text not null,
  added_at timestamptz not null default now()
);

alter table public.hr_documents enable row level security;
alter table public.hr_document_pay enable row level security;
alter table public.hr_doc_approvers enable row level security;
revoke all on public.hr_documents, public.hr_document_pay, public.hr_doc_approvers from anon, authenticated;
grant select on public.hr_documents, public.hr_document_pay to authenticated;

drop policy if exists hr_documents_read on public.hr_documents;
create policy hr_documents_read on public.hr_documents for select to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr'));
drop policy if exists hr_document_pay_read on public.hr_document_pay;
create policy hr_document_pay_read on public.hr_document_pay for select to authenticated
  using ((select public.plfl_role()) in ('admin', 'hr') and (select public.plfl_can_read('pay_profiles')));

create or replace function public.hr_doc_hr() returns text
language plpgsql stable security definer set search_path = public as $$
declare who text;
begin
  if coalesce(public.plfl_role(), '') not in ('admin', 'hr') then raise exception 'ทำรายการได้เฉพาะฝ่ายบุคคล'; end if;
  select email into who from auth.users where id = auth.uid();
  return coalesce(who, '');
end $$;

create or replace function public.hr_doc_is_approver() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.plfl_role(), '') in ('admin', 'hr') and exists (select 1 from public.hr_doc_approvers where user_id = auth.uid())
$$;

create or replace function public.hr_doc_me() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.hr_doc_hr();
  return jsonb_build_object('approver', public.hr_doc_is_approver(), 'admin', public.plfl_role() = 'admin',
    'approvers', coalesce((select jsonb_agg(email order by email) from public.hr_doc_approvers), '[]'::jsonb));
end $$;

create or replace function public.hr_doc_approver_set(p_email text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid; mail text;
begin
  if coalesce(public.plfl_role(), '') <> 'admin' then raise exception 'กำหนดผู้อนุมัติได้เฉพาะผู้ดูแลระบบ'; end if;
  if not p_on then delete from public.hr_doc_approvers where lower(email) = lower(trim(p_email)); return; end if;
  select u.id, u.email into uid, mail from auth.users u join public.plfl_profile p on p.id = u.id
    where lower(u.email) = lower(trim(p_email)) and p.role in ('admin', 'hr');
  if uid is null then raise exception 'ไม่พบบัญชี HR อีเมลนี้'; end if;
  insert into public.hr_doc_approvers (user_id, email) values (uid, mail) on conflict (user_id) do nothing;
end $$;

-- ส่งอนุมัติ (p_id = แก้ฉบับที่ถูกตีกลับแล้วส่งใหม่)
create or replace function public.hr_doc_submit(p jsonb, p_pay jsonb default null, p_id bigint default null) returns public.hr_documents
language plpgsql security definer set search_path = public as $$
declare
  who text := public.hr_doc_hr();
  t text := trim(coalesce(p ->> 'type', ''));
  co text := p ->> 'company';
  code text := trim(coalesce(p ->> 'empCode', ''));
  nm text := trim(coalesce(p ->> 'empName', ''));
  s jsonb := coalesce(p -> 'snap', '{}'::jsonb) - 'baseSalary' - 'travel' - 'extras' - 'salary' - 'stampImg' - 'signImg';
  rec public.hr_documents;
begin
  if t not in ('cert_salary', 'cert_work', 'cert_pass') then raise exception 'ประเภทเอกสารไม่ถูกต้อง'; end if;
  if co is null or co not in ('CMN', 'CIL') then raise exception 'ไม่พบบริษัทของพนักงาน'; end if;
  if code = '' or nm = '' then raise exception 'กรุณาเลือกพนักงาน'; end if;
  if p_pay is not null and not public.plfl_can_read('pay_profiles') then raise exception 'บัญชีนี้ไม่มีสิทธิ์ทำเอกสารที่ระบุเงินเดือน'; end if;
  if p_id is null then
    insert into public.hr_documents (doc_type, company, emp_code, emp_name, snap, created_by, created_by_name)
    values (t, co, code, nm, s, auth.uid(), who) returning * into rec;
  else
    update public.hr_documents set doc_type = t, company = co, emp_code = code, emp_name = nm, snap = s, status = 'pending',
      rev = rev + 1, submitted_at = now(), decided_at = null, decided_by_name = null, reason = null
      where id = p_id and status = 'rejected' returning * into rec;
    if rec.id is null then raise exception 'ส่งใหม่ได้เฉพาะฉบับที่ถูกตีกลับ'; end if;
    delete from public.hr_document_pay where doc_id = p_id;
  end if;
  if p_pay is not null then insert into public.hr_document_pay (doc_id, data) values (rec.id, p_pay); end if;
  return rec;
end $$;

-- อนุมัติ / ตีกลับ (p_rev = ฉบับที่ผู้อนุมัติเปิดดู กันอนุมัติเนื้อหาที่ถูกแก้ไปแล้ว)
create or replace function public.hr_doc_decide(p_id bigint, p_rev int, p_approve boolean, p_reason text default '') returns public.hr_documents
language plpgsql security definer set search_path = public as $$
declare
  who text := public.hr_doc_hr();
  y int := extract(year from (now() at time zone 'Asia/Bangkok'))::int + 543;
  n int; rec public.hr_documents;
begin
  if not public.hr_doc_is_approver() then raise exception 'บัญชีนี้ไม่ใช่ผู้อนุมัติเอกสาร'; end if;
  select * into rec from public.hr_documents where id = p_id for update;
  if rec.id is null or rec.status <> 'pending' or rec.rev <> p_rev then raise exception 'เอกสารนี้เปลี่ยนไปแล้ว กรุณาเปิดดูใหม่'; end if;
  if p_approve then
    if exists (select 1 from public.hr_document_pay where doc_id = p_id) and not public.plfl_can_read('pay_profiles') then
      raise exception 'บัญชีนี้ไม่มีสิทธิ์ดูเงินเดือน จึงอนุมัติฉบับนี้ไม่ได้';
    end if;
    insert into public.hr_cert_counters as c (company, year, last_no) values (rec.company, y, 1)
      on conflict (company, year) do update set last_no = c.last_no + 1 returning last_no into n;
    update public.hr_documents set status = 'approved', decided_at = now(), decided_by_name = who,
      doc_no = rec.company || '-HR ' || lpad(n::text, greatest(3, length(n::text)), '0') || '/' || y
      where id = p_id returning * into rec;
  else
    if trim(coalesce(p_reason, '')) = '' then raise exception 'กรุณาระบุเหตุผลที่ตีกลับ'; end if;
    update public.hr_documents set status = 'rejected', decided_at = now(), decided_by_name = who, reason = left(trim(p_reason), 300)
      where id = p_id returning * into rec;
  end if;
  return rec;
end $$;

-- ยกเลิก: ยังไม่อนุมัติ = HR คนไหนก็ได้ · อนุมัติแล้ว = เฉพาะผู้อนุมัติ (เลขที่ไม่นำกลับมาใช้)
create or replace function public.hr_doc_close(p_id bigint, p_reason text) returns public.hr_documents
language plpgsql security definer set search_path = public as $$
declare who text := public.hr_doc_hr(); rec public.hr_documents;
begin
  if trim(coalesce(p_reason, '')) = '' then raise exception 'กรุณาระบุเหตุผลที่ยกเลิก'; end if;
  select * into rec from public.hr_documents where id = p_id for update;
  if rec.id is null or rec.status in ('cancelled', 'void') then raise exception 'ไม่พบเอกสาร หรือยกเลิกไปแล้ว'; end if;
  if rec.status = 'approved' and not public.hr_doc_is_approver() then raise exception 'ฉบับที่อนุมัติแล้ว ยกเลิกได้เฉพาะผู้อนุมัติ'; end if;
  update public.hr_documents set status = case when rec.status = 'approved' then 'void' else 'cancelled' end,
    closed_at = now(), closed_by_name = who, reason = left(trim(p_reason), 300) where id = p_id returning * into rec;
  return rec;
end $$;

revoke all on function public.hr_doc_hr(), public.hr_doc_is_approver() from public, anon, authenticated;
revoke all on function public.hr_doc_me(), public.hr_doc_approver_set(text, boolean), public.hr_doc_submit(jsonb, jsonb, bigint),
  public.hr_doc_decide(bigint, int, boolean, text), public.hr_doc_close(bigint, text) from public, anon;
grant execute on function public.hr_doc_me(), public.hr_doc_approver_set(text, boolean), public.hr_doc_submit(jsonb, jsonb, bigint),
  public.hr_doc_decide(bigint, int, boolean, text), public.hr_doc_close(bigint, text) to authenticated;

-- การ์ดหนังสือรับรองชุดแรก (ออกเลขทันทีไม่ผ่านอนุมัติ) เลิกใช้ — ปิดฟังก์ชัน เก็บตารางไว้ดูย้อนหลัง
revoke execute on function public.hr_cert_issue(jsonb) from authenticated;
