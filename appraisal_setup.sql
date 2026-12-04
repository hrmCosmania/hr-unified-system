-- หน้าผู้ประเมิน (/appraisal/): ผู้ประเมินล็อกอินด้วยรหัสพนักงาน + รหัสผ่าน แล้วประเมินเฉพาะลูกทีมของตัวเอง
-- ผู้ประเมินไม่เห็น hr_db (ข้อมูลหลัก/เงินเดือน) — ทุกอย่างผ่านฟังก์ชันด้านล่างเท่านั้น ตารางเปิดตรงไม่ได้
--
-- การไหลของข้อมูล
--   แอปหลัก (HR) --appr_admin_publish--> appr_items (รายชื่อ + ผู้ประเมิน + แบบฟอร์มตั้งต้น)
--   ผู้ประเมิน    --appr_save-->          appr_items.form
--   แอปหลัก (HR) <--appr_admin_pull--     แล้วรวมเข้า DB.annualAppraisal (ฉบับที่แก้ล่าสุดชนะ ทั้งสองทาง)
--
-- บัญชี: Edge Function "appr-accounts" สร้าง/คืนค่ารหัสผ่าน (รหัสเริ่มต้นอยู่ใน secret APPRAISAL_DEFAULT_PASSWORD
-- ของ Supabase ไม่อยู่ในโค้ด) แล้วเรียก appr_mark_reset — ผู้ประเมินต้องเปลี่ยนรหัสก่อนจึงจะเห็นรายชื่อ

-- 1) ตาราง ----------------------------------------------------------------------------------------
create table if not exists public.appr_rounds (
  year int primary key,
  phase int not null default 1,
  open boolean not null default false,
  deadline date,
  updated_at timestamptz not null default now()
);

create table if not exists public.appr_items (
  year int not null,
  emp_code text not null,
  evaluator_code text not null default '',
  info jsonb not null default '{}'::jsonb,
  form jsonb not null default '{}'::jsonb,
  status text not null default 'none' check (status in ('none', 'draft', 'submitted')),
  form_updated_at timestamptz,
  form_updated_by text,
  submitted_at timestamptz,
  primary key (year, emp_code)
);
create index if not exists appr_items_evaluator on public.appr_items (year, evaluator_code);

-- ผู้ประเมินคนที่ 2 (ถ้ามี): แบบฟอร์ม/สถานะแยกจากผู้ประเมินหลัก · weight2 = น้ำหนักของคนที่ 2 เป็น % (หลัก = 100 - weight2)
-- ผู้ประเมินสองคนไม่เห็นคะแนนของกันและกัน (appr_my_items ส่งเฉพาะแบบฟอร์มของตัวเอง)
alter table public.appr_items
  add column if not exists evaluator2_code text not null default '',
  add column if not exists weight2 numeric not null default 0,
  add column if not exists form2 jsonb not null default '{}'::jsonb,
  add column if not exists status2 text not null default 'none',
  add column if not exists form2_updated_at timestamptz,
  add column if not exists form2_updated_by text,
  add column if not exists submitted2_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'appr_items_status2_check') then
    alter table public.appr_items add constraint appr_items_status2_check check (status2 in ('none', 'draft', 'submitted'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'appr_items_weight2_check') then
    alter table public.appr_items add constraint appr_items_weight2_check check (weight2 >= 0 and weight2 < 100);
  end if;
end $$;
create index if not exists appr_items_evaluator2 on public.appr_items (year, evaluator2_code);

create table if not exists public.appr_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  emp_code text not null unique,
  display_name text not null default '',
  must_change boolean not null default true,
  pw_hash_at_reset text,
  reset_at timestamptz not null default now(),
  changed_at timestamptz
);

alter table public.appr_rounds enable row level security;
alter table public.appr_items enable row level security;
alter table public.appr_accounts enable row level security;
-- ไม่มี policy = ผู้ใช้ทั่วไปอ่าน/เขียนตรงไม่ได้ (ใช้ผ่านฟังก์ชัน security definer เท่านั้น)
revoke all on public.appr_rounds, public.appr_items, public.appr_accounts from anon, authenticated;

-- 2) ตัวช่วย -------------------------------------------------------------------------------------
create or replace function public.appr_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.plfl_role() in ('admin', 'hr'), false)
$$;

-- บัญชีผู้ประเมินของ session นี้ (ปฏิเสธ token ที่ออกก่อน HR คืนค่ารหัสผ่าน)
create or replace function public.appr_account()
returns public.appr_accounts language plpgsql stable security definer set search_path = public as $$
declare a public.appr_accounts;
begin
  select * into a from public.appr_accounts where user_id = auth.uid();
  if a.user_id is null then raise exception 'ไม่ใช่บัญชีผู้ประเมิน' using errcode = '42501'; end if;
  if coalesce((auth.jwt() ->> 'iat')::bigint, 0) < floor(extract(epoch from a.reset_at)) then
    raise exception 'รหัสผ่านถูกตั้งใหม่ กรุณาเข้าสู่ระบบอีกครั้ง' using errcode = '42501';
  end if;
  return a;
end $$;

-- 3) ฝั่งผู้ประเมิน -------------------------------------------------------------------------------
create or replace function public.appr_me()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a public.appr_accounts; r public.appr_rounds;
begin
  a := public.appr_account();
  select * into r from public.appr_rounds order by year desc limit 1;
  return jsonb_build_object('code', a.emp_code, 'name', a.display_name, 'must_change', a.must_change,
    'round', case when r.year is null then null else jsonb_build_object('year', r.year, 'phase', r.phase, 'open', r.open, 'deadline', r.deadline) end);
end $$;

-- เรียกหลัง supabase.auth.updateUser({password}) — ยืนยันจากฝั่งฐานข้อมูลว่ารหัสผ่านเปลี่ยนจริง
create or replace function public.appr_password_changed()
returns boolean language plpgsql security definer set search_path = public as $$
declare a public.appr_accounts; cur text;
begin
  a := public.appr_account();
  select encrypted_password into cur from auth.users where id = a.user_id;
  if cur is null or cur is not distinct from a.pw_hash_at_reset then return false; end if;
  update public.appr_accounts set must_change = false, changed_at = now() where user_id = a.user_id;
  return true;
end $$;

create or replace function public.appr_my_items()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a public.appr_accounts; y int;
begin
  a := public.appr_account();
  if a.must_change then raise exception 'กรุณาเปลี่ยนรหัสผ่านก่อน' using errcode = '42501'; end if;
  select year into y from public.appr_rounds order by year desc limit 1;
  -- role 1 = ผู้ประเมินหลัก · role 2 = ผู้ประเมินคนที่ 2 — ส่งเฉพาะแบบฟอร์มของตัวเอง (ไม่ส่งคะแนนของอีกคน และไม่ส่งน้ำหนัก)
  return coalesce((select jsonb_agg(jsonb_build_object('year', i.year, 'emp_code', i.emp_code, 'info', i.info,
      'role', case when i.evaluator_code = a.emp_code then 1 else 2 end,
      'form', case when i.evaluator_code = a.emp_code then i.form else i.form2 end,
      'status', case when i.evaluator_code = a.emp_code then i.status else i.status2 end,
      'updated_at', case when i.evaluator_code = a.emp_code then i.form_updated_at else i.form2_updated_at end,
      'submitted_at', case when i.evaluator_code = a.emp_code then i.submitted_at else i.submitted2_at end) order by i.info ->> 'name')
    from public.appr_items i where i.year = y and (i.evaluator_code = a.emp_code or i.evaluator2_code = a.emp_code)), '[]'::jsonb);
end $$;

-- ค่าคะแนน 1-5 หรือ '' (ยังไม่ให้)
create or replace function public.appr_rating(v jsonb)
returns text language sql immutable set search_path = '' as $$
  select case when (v #>> '{}') in ('1', '2', '3', '4', '5') then (v #>> '{}') else '' end
$$;

-- บันทึก/ส่งแบบประเมิน: รับเฉพาะคะแนน ข้อความความเห็น และ KPI ที่กรอกเอง (กรณีตำแหน่งไม่มี KPI ในระบบ)
create or replace function public.appr_save(p_year int, p_emp text, p_form jsonb, p_submit boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a public.appr_accounts; r public.appr_rounds; it public.appr_items;
  comps jsonb := '[]'::jsonb; kpi jsonb := '[]'::jsonb; f jsonb; x jsonb; i int; n int;
  manual boolean; wsum numeric := 0; missing int := 0; nm text; wt numeric;
  slot int; base jsonb; cur_status text;
begin
  a := public.appr_account();
  if a.must_change then raise exception 'กรุณาเปลี่ยนรหัสผ่านก่อน' using errcode = '42501'; end if;
  select * into r from public.appr_rounds where year = p_year;
  if r.year is null or not r.open then raise exception 'รอบการประเมินปิดแล้ว แก้ไขไม่ได้'; end if;
  select * into it from public.appr_items where year = p_year and emp_code = p_emp for update;
  if it.emp_code is null or (it.evaluator_code <> a.emp_code and it.evaluator2_code <> a.emp_code) then raise exception 'ไม่ได้รับมอบหมายให้ประเมินพนักงานคนนี้' using errcode = '42501'; end if;
  -- slot 1 = ผู้ประเมินหลัก (form/status) · slot 2 = ผู้ประเมินคนที่ 2 (form2/status2) — แยกกันเด็ดขาด
  slot := case when it.evaluator_code = a.emp_code then 1 else 2 end;
  base := case when slot = 1 then it.form else it.form2 end;
  cur_status := case when slot = 1 then it.status else it.status2 end;
  if cur_status = 'submitted' then raise exception 'ส่งผลการประเมินแล้ว ถ้าต้องแก้ไขให้ติดต่อ HR'; end if;

  -- สมรรถนะ: โครงสร้างตามที่ HR ตั้ง รับเฉพาะคะแนน
  n := coalesce(jsonb_array_length(base -> 'comps'), 0);
  for i in 0 .. n - 1 loop
    x := (base -> 'comps' -> i) || jsonb_build_object('rating', public.appr_rating(p_form -> 'comps' -> i -> 'rating'));
    if x ->> 'rating' = '' then missing := missing + 1; end if;
    comps := comps || jsonb_build_array(x);
  end loop;

  -- KPI: ถ้ามาจากระบบ (มี code) รับเฉพาะคะแนน · ถ้าทั้งชุดเป็นแบบกรอกเอง รับชื่อ/น้ำหนัก/คะแนน (สูงสุด 20 แถว)
  manual := not exists (select 1 from jsonb_array_elements(coalesce(base -> 'kpi', '[]'::jsonb)) e where coalesce(e ->> 'code', '') <> '');
  if manual then
    n := least(coalesce(jsonb_array_length(p_form -> 'kpi'), 0), 20);
    for i in 0 .. n - 1 loop
      nm := left(btrim(coalesce(p_form -> 'kpi' -> i ->> 'name', '')), 300);
      wt := case when (p_form -> 'kpi' -> i ->> 'weight') ~ '^\d+(\.\d+)?$' then least(100, (p_form -> 'kpi' -> i ->> 'weight')::numeric) else null end;
      x := jsonb_build_object('code', '', 'name', nm, 'weight', coalesce(to_jsonb(wt), '""'::jsonb), 'rating', public.appr_rating(p_form -> 'kpi' -> i -> 'rating'));
      wsum := wsum + coalesce(wt, 0);
      if x ->> 'rating' = '' or nm = '' then missing := missing + 1; end if;
      kpi := kpi || jsonb_build_array(x);
    end loop;
    if n = 0 then missing := missing + 1; end if;
  else
    n := coalesce(jsonb_array_length(base -> 'kpi'), 0);
    for i in 0 .. n - 1 loop
      x := (base -> 'kpi' -> i) || jsonb_build_object('rating', public.appr_rating(p_form -> 'kpi' -> i -> 'rating'));
      wsum := wsum + coalesce((case when (x ->> 'weight') ~ '^\d+(\.\d+)?$' then (x ->> 'weight')::numeric end), 0);
      if x ->> 'rating' = '' then missing := missing + 1; end if;
      kpi := kpi || jsonb_build_array(x);
    end loop;
  end if;

  if p_submit and (missing > 0 or abs(wsum - 100) > 0.001 or jsonb_array_length(comps) = 0) then
    raise exception 'ยังให้คะแนนไม่ครบ (สมรรถนะทุกข้อ + KPI ทุกตัว และน้ำหนัก KPI รวม 100%%)';
  end if;

  f := base || jsonb_build_object('comps', comps, 'kpi', kpi,
    'strengths', left(coalesce(p_form ->> 'strengths', ''), 4000),
    'develop', left(coalesce(p_form ->> 'develop', ''), 4000),
    'comment', left(coalesce(p_form ->> 'comment', ''), 4000));
  if slot = 1 then
    update public.appr_items set form = f,
      status = case when p_submit then 'submitted' else 'draft' end,
      form_updated_at = now(), form_updated_by = 'evaluator:' || a.emp_code,
      submitted_at = case when p_submit then now() else null end
    where year = p_year and emp_code = p_emp
    returning * into it;
    return jsonb_build_object('status', it.status, 'updated_at', it.form_updated_at, 'form', it.form);
  end if;
  update public.appr_items set form2 = f,
    status2 = case when p_submit then 'submitted' else 'draft' end,
    form2_updated_at = now(), form2_updated_by = 'evaluator:' || a.emp_code,
    submitted2_at = case when p_submit then now() else null end
  where year = p_year and emp_code = p_emp
  returning * into it;
  return jsonb_build_object('status', it.status2, 'updated_at', it.form2_updated_at, 'form', it.form2);
end $$;

-- 4) ฝั่ง HR (แอปหลัก) ---------------------------------------------------------------------------
-- p_round: {year, phase, open, deadline}
-- p_items: [{emp_code, evaluator_code, info, plan:{comps,kpi}, ev?:{...form, status, updatedAt}}]
create or replace function public.appr_admin_publish(p_round jsonb, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare y int; x jsonb; ev jsonb; ts timestamptz; ev2 jsonb; ts2 timestamptz; ec2 text; w2 numeric;
  cur public.appr_items; up int := 0; hidden int := 0; codes text[];
begin
  if not public.appr_is_admin() then raise exception 'เฉพาะ HR' using errcode = '42501'; end if;
  y := (p_round ->> 'year')::int;
  insert into public.appr_rounds (year, phase, open, deadline, updated_at)
  values (y, coalesce((p_round ->> 'phase')::int, 1), coalesce((p_round ->> 'open')::boolean, false), nullif(p_round ->> 'deadline', '')::date, now())
  on conflict (year) do update set phase = excluded.phase, open = excluded.open, deadline = excluded.deadline, updated_at = now();

  for x in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    codes := array_append(codes, x ->> 'emp_code');
    ev := x -> 'ev';
    ts := nullif(ev ->> 'updatedAt', '')::timestamptz;
    -- ผู้ประเมินคนที่ 2: คนเดียวเป็นทั้งสองบทบาทไม่ได้ · น้ำหนัก 0-99%
    ev2 := x -> 'ev2';
    ts2 := nullif(ev2 ->> 'updatedAt', '')::timestamptz;
    ec2 := coalesce(x ->> 'evaluator2_code', '');
    if ec2 = coalesce(x ->> 'evaluator_code', '') then ec2 := ''; end if;
    w2 := case when ec2 = '' then 0 else least(99, greatest(0, coalesce(nullif(x ->> 'weight2', '')::numeric, 0))) end;
    select * into cur from public.appr_items where year = y and emp_code = x ->> 'emp_code' for update;
    if cur.emp_code is null then
      insert into public.appr_items (year, emp_code, evaluator_code, info, form, status, form_updated_at, form_updated_by, submitted_at,
        evaluator2_code, weight2, form2, status2, form2_updated_at, form2_updated_by, submitted2_at)
      values (y, x ->> 'emp_code', coalesce(x ->> 'evaluator_code', ''), coalesce(x -> 'info', '{}'::jsonb),
        case when ev is not null then ev - 'status' - 'updatedAt' - 'submittedAt' - 'evaluatorId' - 'empId' else coalesce(x -> 'plan', '{}'::jsonb) end,
        case when ev is null then 'none' when ev ->> 'status' = 'submitted' then 'submitted' else 'draft' end,
        ts, case when ev is null then null else 'hr' end, nullif(ev ->> 'submittedAt', '')::timestamptz,
        ec2, w2,
        case when ev2 is not null then ev2 - 'status' - 'updatedAt' - 'submittedAt' - 'evaluatorId' - 'empId' when ec2 <> '' then coalesce(x -> 'plan', '{}'::jsonb) else '{}'::jsonb end,
        case when ev2 is null then 'none' when ev2 ->> 'status' = 'submitted' then 'submitted' else 'draft' end,
        ts2, case when ev2 is null then null else 'hr' end, nullif(ev2 ->> 'submittedAt', '')::timestamptz);
    else
      update public.appr_items set evaluator_code = coalesce(x ->> 'evaluator_code', ''), evaluator2_code = ec2, weight2 = w2, info = coalesce(x -> 'info', '{}'::jsonb) where year = y and emp_code = cur.emp_code;
      if ev is not null and ts is not null and (cur.form_updated_at is null or ts > cur.form_updated_at) then
        -- HR แก้ล่าสุด -> ส่งให้ผู้ประเมินเห็น (ถ้า HR บันทึกเป็นร่าง = เปิดให้ผู้ประเมินแก้ต่อ)
        update public.appr_items set form = ev - 'status' - 'updatedAt' - 'submittedAt' - 'evaluatorId' - 'empId',
          status = case when ev ->> 'status' = 'submitted' then 'submitted' else 'draft' end,
          form_updated_at = ts, form_updated_by = 'hr', submitted_at = nullif(ev ->> 'submittedAt', '')::timestamptz
        where year = y and emp_code = cur.emp_code;
      elsif ev is null and cur.status = 'none' and x ? 'plan' then
        update public.appr_items set form = x -> 'plan' where year = y and emp_code = cur.emp_code;   -- JD/KPI อาจเปลี่ยน
      end if;
      -- ผู้ประเมินคนที่ 2: กติกาเดียวกัน (ฉบับที่แก้ล่าสุดชนะ · ถ้า HR บันทึกเป็นร่าง = เปิดให้แก้ต่อ)
      if ev2 is not null and ts2 is not null and (cur.form2_updated_at is null or ts2 > cur.form2_updated_at) then
        update public.appr_items set form2 = ev2 - 'status' - 'updatedAt' - 'submittedAt' - 'evaluatorId' - 'empId',
          status2 = case when ev2 ->> 'status' = 'submitted' then 'submitted' else 'draft' end,
          form2_updated_at = ts2, form2_updated_by = 'hr', submitted2_at = nullif(ev2 ->> 'submittedAt', '')::timestamptz
        where year = y and emp_code = cur.emp_code;
      elsif ev2 is null and cur.status2 = 'none' and ec2 <> '' and x ? 'plan' then
        update public.appr_items set form2 = x -> 'plan' where year = y and emp_code = cur.emp_code;
      end if;
    end if;
    up := up + 1;
  end loop;

  -- คนที่หลุดจากรอบ (ยกเว้น/ลาออก): ยังไม่เริ่ม = ลบ · มีคะแนนแล้ว = ซ่อนจากผู้ประเมิน (เก็บไว้)
  delete from public.appr_items where year = y and status = 'none' and not (emp_code = any (coalesce(codes, '{}')));
  update public.appr_items set evaluator_code = '', evaluator2_code = '' where year = y and (evaluator_code <> '' or evaluator2_code <> '') and not (emp_code = any (coalesce(codes, '{}')));
  get diagnostics hidden = row_count;
  return jsonb_build_object('year', y, 'items', up, 'hidden', hidden);
end $$;

create or replace function public.appr_admin_pull(p_year int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.appr_is_admin() then raise exception 'เฉพาะ HR' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('emp_code', emp_code, 'evaluator_code', evaluator_code, 'form', form, 'status', status,
      'updated_at', form_updated_at, 'updated_by', form_updated_by, 'submitted_at', submitted_at,
      'evaluator2_code', evaluator2_code, 'form2', form2, 'status2', status2,
      'updated2_at', form2_updated_at, 'updated2_by', form2_updated_by, 'submitted2_at', submitted2_at))
    from public.appr_items where year = p_year and (form_updated_at is not null or form2_updated_at is not null)), '[]'::jsonb);
end $$;

create or replace function public.appr_admin_accounts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.appr_is_admin() then raise exception 'เฉพาะ HR' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('emp_code', a.emp_code, 'name', a.display_name, 'must_change', a.must_change,
      'reset_at', a.reset_at, 'changed_at', a.changed_at, 'last_sign_in_at', u.last_sign_in_at) order by a.emp_code)
    from public.appr_accounts a join auth.users u on u.id = a.user_id), '[]'::jsonb);
end $$;

-- เรียกจาก Edge Function (service_role) หลังสร้างบัญชี/คืนค่ารหัสผ่าน: บังคับเปลี่ยนรหัส + ตัด session เดิม
create or replace function public.appr_mark_reset(p_email text, p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid; h text;
begin
  select id, encrypted_password into uid, h from auth.users where lower(email) = lower(p_email);
  if uid is null then raise exception 'ไม่พบบัญชี %', p_email; end if;
  insert into public.appr_accounts (user_id, emp_code, display_name, must_change, pw_hash_at_reset, reset_at, changed_at)
  values (uid, p_code, coalesce(p_name, ''), true, h, now(), null)
  on conflict (user_id) do update set emp_code = excluded.emp_code, display_name = case when excluded.display_name <> '' then excluded.display_name else public.appr_accounts.display_name end,
    must_change = true, pw_hash_at_reset = excluded.pw_hash_at_reset, reset_at = now(), changed_at = null;
  delete from auth.sessions where user_id = uid;
  return uid;
end $$;

-- 5) สิทธิ์เรียกฟังก์ชัน --------------------------------------------------------------------------
revoke all on function public.appr_is_admin(), public.appr_account(), public.appr_me(), public.appr_password_changed(), public.appr_my_items(),
  public.appr_rating(jsonb), public.appr_save(int, text, jsonb, boolean), public.appr_admin_publish(jsonb, jsonb), public.appr_admin_pull(int),
  public.appr_admin_accounts(), public.appr_mark_reset(text, text, text) from public, anon, authenticated;
grant execute on function public.appr_is_admin(), public.appr_me(), public.appr_password_changed(), public.appr_my_items(),
  public.appr_save(int, text, jsonb, boolean), public.appr_admin_publish(jsonb, jsonb), public.appr_admin_pull(int), public.appr_admin_accounts() to authenticated;
grant execute on function public.appr_mark_reset(text, text, text) to service_role;

-- 6) ปิดช่องโหว่เดิม: ตารางเหล่านี้เคยให้ "ใครก็ได้ที่ล็อกอิน" เข้าถึง — เมื่อมีบัญชีผู้ประเมินแล้วต้องจำกัดเฉพาะ HR
drop policy if exists "authenticated manage calendar feed" on public.hr_calendar_feed;
create policy "hr manage calendar feed" on public.hr_calendar_feed
  for all to authenticated using (public.appr_is_admin()) with check (public.appr_is_admin());

drop policy if exists "authenticated manage pulse tokens" on public.recruit_pulse_tokens;
create policy "hr manage pulse tokens" on public.recruit_pulse_tokens
  for all to authenticated using (public.appr_is_admin()) with check (public.appr_is_admin());

drop policy if exists "authenticated read pulse responses" on public.recruit_pulse_responses;
create policy "hr read pulse responses" on public.recruit_pulse_responses
  for select to authenticated using (public.appr_is_admin());

drop policy if exists "authenticated manage resumes" on storage.objects;
create policy "hr manage resumes" on storage.objects
  for all to authenticated using (bucket_id = 'resumes' and public.appr_is_admin()) with check (bucket_id = 'resumes' and public.appr_is_admin());
