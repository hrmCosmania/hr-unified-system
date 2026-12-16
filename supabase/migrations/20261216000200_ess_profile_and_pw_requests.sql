-- แอพพนักงาน: (1) ขอแก้ข้อมูลส่วนตัว (เบอร์โทร/ที่อยู่/ผู้ติดต่อฉุกเฉิน/บัญชีธนาคาร) → HR อนุมัติจึงมีผล
--              (2) แจ้งลืมรหัสผ่าน → HR เห็นรายการแล้วกดรีเซ็ต
-- ตารางไม่มี policy: เข้าถึงผ่านฟังก์ชัน security definer เท่านั้น

create table if not exists public.ess_profile_requests (
  id bigserial primary key,
  emp_code text not null,
  emp_name text,
  data jsonb not null,           -- ค่าที่ขอเปลี่ยน
  old jsonb not null default '{}'::jsonb,  -- ค่าเดิม ณ ตอนขอ (ให้ HR เทียบ)
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED','CANCELLED')),
  created_at timestamptz not null default now(),
  decided_by text, decided_at timestamptz, note text
);
create index if not exists ess_profile_requests_code on public.ess_profile_requests (emp_code, created_at desc);
alter table public.ess_profile_requests enable row level security;
revoke all on public.ess_profile_requests from anon, authenticated;

create table if not exists public.ess_pw_requests (
  emp_code text primary key,
  requested_at timestamptz not null default now(),
  status text not null default 'OPEN' check (status in ('OPEN','DONE')),
  done_at timestamptz, done_by text
);
alter table public.ess_pw_requests enable row level security;
revoke all on public.ess_pw_requests from anon, authenticated;

-- ค่าปัจจุบันของฉัน + คำขอล่าสุด
create or replace function public.ess_profile_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := public.ess_ctx(); h jsonb := c -> 'hr'; eid text := c ->> 'eid'; p jsonb;
begin
  select data -> eid into p from public.plfl_doc where key = 'pay_profiles';
  return jsonb_build_object(
    'cur', jsonb_build_object('phone', coalesce(h ->> 'phone', ''), 'currentAddress', coalesce(h ->> 'currentAddress', ''),
      'emergencyName', coalesce(h ->> 'emergencyName', ''), 'emergencyPhone', coalesce(h ->> 'emergencyPhone', ''),
      'emergencyRelation', coalesce(h ->> 'emergencyRelation', ''), 'bank', coalesce(p ->> 'bank', ''), 'acct', coalesce(p ->> 'acct', '')),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'data', r.data, 'status', r.status, 'createdAt', r.created_at, 'decidedAt', r.decided_at, 'note', r.note) order by r.id desc)
      from (select * from public.ess_profile_requests where emp_code = c ->> 'code' order by id desc limit 5) r), '[]'::jsonb));
end $$;

create or replace function public.ess_profile_request(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb := public.ess_ctx(); cur jsonb; k text; v text; clean jsonb := '{}'::jsonb; old jsonb := '{}'::jsonb; rid bigint; lim int;
begin
  cur := (public.ess_profile_get()) -> 'cur';
  for k in select jsonb_object_keys(coalesce(p_data, '{}'::jsonb)) loop
    if k not in ('phone','currentAddress','emergencyName','emergencyPhone','emergencyRelation','bank','acct') then raise exception 'ไม่รองรับฟิลด์ %', k; end if;
    v := trim(coalesce(p_data ->> k, ''));
    lim := case when k = 'currentAddress' then 300 else 60 end;
    if length(v) > lim then raise exception 'ข้อมูล % ยาวเกินไป', k; end if;
    if k in ('phone','emergencyPhone') and v <> '' and v !~ '^[0-9+() -]{6,20}$' then raise exception 'เบอร์โทรไม่ถูกต้อง'; end if;
    if k = 'acct' and v <> '' and v !~ '^[0-9-]{8,20}$' then raise exception 'เลขบัญชีต้องเป็นตัวเลข 8–20 หลัก'; end if;
    if v is distinct from coalesce(cur ->> k, '') then clean := clean || jsonb_build_object(k, v); old := old || jsonb_build_object(k, coalesce(cur ->> k, '')); end if;
  end loop;
  if clean = '{}'::jsonb then raise exception 'ไม่มีข้อมูลที่เปลี่ยนแปลง'; end if;
  update public.ess_profile_requests set status = 'CANCELLED', decided_at = now(), note = 'แทนที่ด้วยคำขอใหม่' where emp_code = c ->> 'code' and status = 'PENDING';
  insert into public.ess_profile_requests (emp_code, emp_name, data, old) values (c ->> 'code', c ->> 'name', clean, old) returning id into rid;
  return jsonb_build_object('ok', true, 'id', rid);
end $$;

-- ฝั่ง HR (admin / hr)
create or replace function public.ess_profile_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.appr_is_admin(), false) then raise exception 'เฉพาะ HR' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.id desc) from (select * from public.ess_profile_requests where status = 'PENDING' or decided_at > now() - interval '30 days' order by id desc limit 100) r), '[]'::jsonb);
end $$;

create or replace function public.ess_profile_decide(p_id bigint, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.ess_profile_requests; uname text; hr_upd jsonb := '{}'::jsonb; eid text; k text; emps jsonb; idx int; h public.hr_db;
begin
  if not coalesce(public.appr_is_admin(), false) then raise exception 'เฉพาะ HR' using errcode = '42501'; end if;
  select * into r from public.ess_profile_requests where id = p_id for update;
  if r.id is null or r.status <> 'PENDING' then return jsonb_build_object('conflict', true); end if;
  select coalesce((select name from public.plfl_profile where user_id = auth.uid()), 'HR') into uname;
  if p_approve then
    for k in select jsonb_object_keys(r.data) loop
      if k in ('phone','currentAddress','emergencyName','emergencyPhone','emergencyRelation') then hr_upd := hr_upd || jsonb_build_object(k, r.data -> k); end if;
    end loop;
    if hr_upd <> '{}'::jsonb then
      select * into h from public.hr_db where id = 'main' for update;
      select i - 1 into idx from jsonb_array_elements(h.data -> 'employees') with ordinality t(x, i) where upper(trim(x ->> 'empCode')) = upper(r.emp_code);
      if idx is null then raise exception 'ไม่พบพนักงานในฐานข้อมูลกลาง'; end if;
      emps := jsonb_set(h.data -> 'employees', array[idx::text], (h.data -> 'employees' -> idx) || hr_upd || jsonb_build_object('updatedAt', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
      update public.hr_db set data = jsonb_set(h.data, '{employees}', emps) || jsonb_build_object('_base', h.updated_at), updated_at = now() where id = 'main';
    end if;
    if r.data ? 'bank' or r.data ? 'acct' then
      eid := public.plfl_emp_id(r.emp_code);
      if eid is null then raise exception 'พนักงานยังไม่อยู่ในระบบเงินเดือน — ตั้งค่าบัญชีที่หน้าเงินเดือน'; end if;
      update public.plfl_doc set data = jsonb_set(data, array[eid], coalesce(data -> eid, '{}'::jsonb) || (r.data - 'phone' - 'currentAddress' - 'emergencyName' - 'emergencyPhone' - 'emergencyRelation')),
        version = version + 1, updated_at = now(), updated_by = auth.uid(), updated_by_name = uname where key = 'pay_profiles';
      perform public.ess_touch('profile', array[]::text[], uname);
    end if;
  end if;
  update public.ess_profile_requests set status = case when p_approve then 'APPROVED' else 'REJECTED' end, decided_by = uname, decided_at = now(), note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ลืมรหัสผ่าน: เรียกได้ก่อนล็อกอิน ตอบเหมือนกันเสมอ (ไม่บอกว่ารหัสนี้มีบัญชีหรือไม่)
create or replace function public.ess_forgot_password(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare code text := upper(trim(coalesce(p_code, '')));
begin
  if code ~ '^[A-Z0-9_-]{1,30}$' and exists (select 1 from public.appr_accounts where upper(emp_code) = code)
     and (select count(*) from public.ess_pw_requests where status = 'OPEN') < 150 then
    insert into public.ess_pw_requests (emp_code) values (code)
    on conflict (emp_code) do update set requested_at = now(), status = 'OPEN', done_at = null, done_by = null
      where public.ess_pw_requests.status = 'DONE' or public.ess_pw_requests.requested_at < now() - interval '10 minutes';
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ess_pw_requests_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.appr_is_admin(), false) then raise exception 'เฉพาะ HR' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', q.emp_code, 'at', q.requested_at,
      'name', coalesce((select x ->> 'fullName' from public.hr_db d, jsonb_array_elements(d.data -> 'employees') x where d.id = 'main' and upper(trim(x ->> 'empCode')) = q.emp_code limit 1), q.emp_code)) order by q.requested_at)
    from public.ess_pw_requests q where q.status = 'OPEN'), '[]'::jsonb);
end $$;

create or replace function public.ess_pw_requests_done(p_codes text[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not coalesce(public.appr_is_admin(), false) then raise exception 'เฉพาะ HR' using errcode = '42501'; end if;
  update public.ess_pw_requests set status = 'DONE', done_at = now(), done_by = (select coalesce((select name from public.plfl_profile where user_id = auth.uid()), 'HR'))
    where status = 'OPEN' and emp_code = any (select upper(x) from unnest(p_codes) x);
  get diagnostics n = row_count; return n;
end $$;

revoke all on function public.ess_profile_get(), public.ess_profile_request(jsonb), public.ess_profile_list(), public.ess_profile_decide(bigint, boolean, text),
  public.ess_forgot_password(text), public.ess_pw_requests_list(), public.ess_pw_requests_done(text[]) from public, anon;
grant execute on function public.ess_profile_get(), public.ess_profile_request(jsonb), public.ess_profile_list(), public.ess_profile_decide(bigint, boolean, text),
  public.ess_pw_requests_list(), public.ess_pw_requests_done(text[]) to authenticated;
grant execute on function public.ess_forgot_password(text) to anon, authenticated;
