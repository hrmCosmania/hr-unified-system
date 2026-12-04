-- =====================================================================
-- ประเมินผลประจำปีใน GrowTogether (schema pm) — 2026-12-04
-- ย้ายจากโมดูลในแอปหลัก + หน้า /appraisal/ (public.appr_*) มาอยู่ในโครงสร้างของ GrowTogether
--
--   pm.annual_settings : ตั้งค่ารอบ (ช่วงประเมิน, กำหนดส่ง, วันจ่าย, ขั้นตอน 1-4, ตารางคะแนนวินัย) 1 แถวต่อรอบ (pm.review_cycles)
--   pm.annual_people   : ข้อมูลรายคนของรอบ (ผู้ประเมินหลัก + ผู้ประเมินคนที่ 2 + น้ำหนัก, ยกเว้น, สถิติ/วินัยที่ HR กรอก, ข้อมูลพนักงาน ณ ตอนส่งแบบฟอร์ม)
--   pm.annual_forms    : แบบประเมิน 1 ฉบับต่อผู้ประเมิน 1 คน (slot 1 = หลัก, slot 2 = คนที่ 2) — ผู้ประเมินไม่เห็นฉบับของอีกคน
--
-- ความปลอดภัย: ทั้ง 3 ตารางเปิด RLS และไม่มี policy (ไม่มีใครอ่านตรงได้) ใช้ผ่านฟังก์ชัน security definer เท่านั้น
--   ฝั่งผู้ประเมิน: annual_me / annual_my_items / annual_save — ใช้บัญชีผู้ประเมินเดิม (public.appr_accounts: รหัสพนักงาน + รหัสผ่าน,
--     ต้องเปลี่ยนรหัสผ่านก่อน, token เก่าหลังรีเซ็ตใช้ไม่ได้) และเห็นเฉพาะคนที่ HR มอบหมาย ไม่เห็นเงินเดือน/สถิติ/วินัย/เกรด/น้ำหนัก
--   ฝั่ง HR: annual_hr_* — ต้องเป็น HR (pm.is_hr)
-- ตารางและฟังก์ชันเดิม (public.appr_*) ยังอยู่จนกว่าจะย้ายข้อมูลและปิดหน้าเก่า
-- =====================================================================

-- 1) ตาราง -----------------------------------------------------------------------------------------
create table if not exists pm.annual_settings (
  cycle_id         uuid primary key references pm.review_cycles(id) on delete cascade,
  cycle_start      date not null,
  cycle_end        date not null,
  deadline         date,
  pay_date         date,
  phase            smallint not null default 1 check (phase between 1 and 4),   -- 1-3 = เปิดให้ประเมิน, 4 = ประกาศผลแล้ว
  discipline_table jsonb not null default '[
    {"code":"none","label":"ไม่เคยถูกตักเตือน","score":40},
    {"code":"verbal","label":"ตักเตือนด้วยวาจา (เป็นลายลักษณ์อักษร)","score":30},
    {"code":"written1","label":"ตักเตือนเป็นลายลักษณ์อักษรครั้งที่ 1","score":20},
    {"code":"written2","label":"ตักเตือนเป็นลายลักษณ์อักษรครั้งที่ 2 / พักงาน","score":0}]'::jsonb,
  updated_at       timestamptz not null default now()
);

create table if not exists pm.annual_people (
  plan_id        uuid primary key references pm.performance_plans(id) on delete cascade,
  evaluator_id   uuid references pm.employees(id),
  evaluator2_id  uuid references pm.employees(id),
  weight2        numeric(5,2) not null default 0 check (weight2 >= 0 and weight2 < 100),   -- น้ำหนักคนที่ 2 (%) · คนหลัก = 100 - weight2
  exempt         boolean not null default false,
  line_lead      boolean,                                  -- null = เดาจากชื่อตำแหน่ง (หัวหน้าไลน์)
  special_raise  boolean not null default false,
  att            jsonb not null default '{}'::jsonb,       -- {late,sick,personal,absent} ที่ HR แก้เอง (ไม่มีคีย์ = ใช้ค่าอัตโนมัติ)
  disc_code      text not null default 'none',
  info           jsonb not null default '{}'::jsonb,       -- ข้อมูลพนักงาน ณ ตอนส่งแบบฟอร์ม: name, nick, position, dept, company, level, levelName, hireDate, jobId, compMax, kpiMax, behaviorMax
  plan           jsonb not null default '{}'::jsonb,       -- โครงแบบฟอร์มเริ่มต้น (comps/kpi จาก JD/KPI/Competency ของตำแหน่ง)
  updated_at     timestamptz not null default now(),
  check (evaluator2_id is null or evaluator2_id is distinct from evaluator_id)
);
create index if not exists annual_people_evaluator  on pm.annual_people (evaluator_id);
create index if not exists annual_people_evaluator2 on pm.annual_people (evaluator2_id);

create table if not exists pm.annual_forms (
  plan_id       uuid not null references pm.performance_plans(id) on delete cascade,
  slot          smallint not null check (slot in (1, 2)),
  evaluator_id  uuid references pm.employees(id),
  form          jsonb not null default '{}'::jsonb,        -- {comps:[{id,name,weight,expected,rating,...}], kpi:[{code,name,weight,rating,...}], strengths, develop, comment}
  status        text not null default 'none' check (status in ('none', 'draft', 'submitted')),
  updated_at    timestamptz,
  updated_by    text,                                      -- 'evaluator:CODE' | 'hr'
  submitted_at  timestamptz,
  primary key (plan_id, slot)
);

alter table pm.annual_settings enable row level security;
alter table pm.annual_people   enable row level security;
alter table pm.annual_forms    enable row level security;
revoke all on pm.annual_settings, pm.annual_people, pm.annual_forms from anon, authenticated;

-- 2) ตัวช่วย ---------------------------------------------------------------------------------------
create or replace function pm.annual_require_hr() returns void
language plpgsql stable security definer set search_path = pm, public as $$
begin
  if not pm.is_hr() then raise exception 'เฉพาะ HR' using errcode = '42501'; end if;
end $$;

-- รอบประเมินประจำปีล่าสุด (ปีล่าสุดที่มีการตั้งค่า)
create or replace function pm.annual_cycle() returns uuid
language sql stable security definer set search_path = pm, public as $$
  select s.cycle_id from pm.annual_settings s join pm.review_cycles c on c.id = s.cycle_id order by c.year desc limit 1
$$;

-- ผู้ประเมินที่ล็อกอิน = พนักงานใน pm ที่ตรงกับบัญชีผู้ประเมิน (ต้องเปลี่ยนรหัสผ่านแล้ว · รหัสที่ HR รีเซ็ตแล้วต้องเข้าใหม่)
create or replace function pm.annual_evaluator() returns pm.employees
language plpgsql stable security definer set search_path = pm, public as $$
declare a public.appr_accounts; e pm.employees;
begin
  a := public.appr_account();
  if a.must_change then raise exception 'กรุณาเปลี่ยนรหัสผ่านก่อน' using errcode = '42501'; end if;
  select * into e from pm.employees where employee_code = a.emp_code;
  if e.id is null then raise exception 'ไม่พบพนักงานรหัส % ใน GrowTogether', a.emp_code using errcode = '42501'; end if;
  return e;
end $$;

-- 3) ฝั่งผู้ประเมิน -------------------------------------------------------------------------------
create or replace function pm.annual_me() returns jsonb
language plpgsql stable security definer set search_path = pm, public as $$
declare a public.appr_accounts; e pm.employees; s pm.annual_settings; y int;
begin
  a := public.appr_account();                       -- ต้องเป็นบัญชีผู้ประเมิน (ยังไม่ต้องเปลี่ยนรหัสผ่านก็เรียกได้ เพื่อให้หน้าจอพาไปเปลี่ยน)
  select * into e from pm.employees where employee_code = a.emp_code;
  select st.* into s from pm.annual_settings st join pm.review_cycles c on c.id = st.cycle_id order by c.year desc limit 1;
  select c.year into y from pm.review_cycles c where c.id = s.cycle_id;
  return jsonb_build_object('code', a.emp_code, 'must_change', a.must_change, 'linked', e.id is not null,
    'name', coalesce(nullif(a.display_name, ''), concat_ws(' ', e.first_name_th, nullif(e.last_name_th, '-'))),
    'round', case when s.cycle_id is null then null else jsonb_build_object('year', y, 'phase', s.phase, 'open', s.phase <= 3, 'deadline', s.deadline) end);
end $$;

-- รายชื่อที่ต้องประเมิน: ส่งเฉพาะแบบฟอร์มของผู้ประเมินคนนี้ (ไม่ส่งฉบับของอีกคน/น้ำหนัก/สถิติ/วินัย)
create or replace function pm.annual_my_items() returns jsonb
language plpgsql stable security definer set search_path = pm, public as $$
declare e pm.employees; v_cycle uuid; v_year int;
begin
  e := pm.annual_evaluator();
  v_cycle := pm.annual_cycle();
  select c.year into v_year from pm.review_cycles c where c.id = v_cycle;
  return coalesce((
    select jsonb_agg(x.item order by x.nm)
    from (
      select ap.info ->> 'name' as nm,
        jsonb_build_object('plan_id', ap.plan_id, 'year', v_year, 'emp_code', emp.employee_code, 'info', ap.info,
          'role', case when ap.evaluator_id = e.id then 1 else 2 end,
          'form', case when f.updated_at is null then ap.plan else f.form end,
          'status', f.status, 'updated_at', f.updated_at, 'submitted_at', f.submitted_at) as item
      from pm.annual_people ap
      join pm.performance_plans p on p.id = ap.plan_id and p.cycle_id = v_cycle
      join pm.employees emp on emp.id = p.employee_id
      join pm.annual_forms f on f.plan_id = ap.plan_id and f.slot = case when ap.evaluator_id = e.id then 1 else 2 end
      where not ap.exempt and (ap.evaluator_id = e.id or ap.evaluator2_id = e.id)
    ) x), '[]'::jsonb);
end $$;

-- ค่าคะแนน 1-5 หรือ '' (ยังไม่ให้)
create or replace function pm.annual_rating(v jsonb) returns text
language sql immutable set search_path = '' as $$
  select case when (v #>> '{}') in ('1', '2', '3', '4', '5') then (v #>> '{}') else '' end
$$;

-- ตรวจ/สร้างฟอร์มที่รับเข้ามา: รับเฉพาะคะแนน ความเห็น และ KPI ที่กรอกเอง (กรณีตำแหน่งไม่มี KPI ในระบบ) — ใช้ร่วมกันทั้งผู้ประเมินและ HR
create or replace function pm.annual_clean_form(p_base jsonb, p_form jsonb, p_submit boolean) returns jsonb
language plpgsql immutable set search_path = pm, public as $$
declare
  comps jsonb := '[]'::jsonb; kpi jsonb := '[]'::jsonb; x jsonb; i int; n int;
  manual boolean; wsum numeric := 0; missing int := 0; nm text; wt numeric;
begin
  n := coalesce(jsonb_array_length(p_base -> 'comps'), 0);
  for i in 0 .. n - 1 loop
    x := (p_base -> 'comps' -> i) || jsonb_build_object('rating', pm.annual_rating(p_form -> 'comps' -> i -> 'rating'));
    if x ->> 'rating' = '' then missing := missing + 1; end if;
    comps := comps || jsonb_build_array(x);
  end loop;

  manual := not exists (select 1 from jsonb_array_elements(coalesce(p_base -> 'kpi', '[]'::jsonb)) e where coalesce(e ->> 'code', '') <> '');
  if manual then
    n := least(coalesce(jsonb_array_length(p_form -> 'kpi'), 0), 20);
    for i in 0 .. n - 1 loop
      nm := left(btrim(coalesce(p_form -> 'kpi' -> i ->> 'name', '')), 300);
      wt := case when (p_form -> 'kpi' -> i ->> 'weight') ~ '^\d+(\.\d+)?$' then least(100, (p_form -> 'kpi' -> i ->> 'weight')::numeric) else null end;
      x := jsonb_build_object('code', '', 'name', nm, 'weight', coalesce(to_jsonb(wt), '""'::jsonb), 'rating', pm.annual_rating(p_form -> 'kpi' -> i -> 'rating'));
      wsum := wsum + coalesce(wt, 0);
      if x ->> 'rating' = '' or nm = '' then missing := missing + 1; end if;
      kpi := kpi || jsonb_build_array(x);
    end loop;
    if n = 0 then missing := missing + 1; end if;
  else
    n := coalesce(jsonb_array_length(p_base -> 'kpi'), 0);
    for i in 0 .. n - 1 loop
      x := (p_base -> 'kpi' -> i) || jsonb_build_object('rating', pm.annual_rating(p_form -> 'kpi' -> i -> 'rating'));
      wsum := wsum + coalesce((case when (x ->> 'weight') ~ '^\d+(\.\d+)?$' then (x ->> 'weight')::numeric end), 0);
      if x ->> 'rating' = '' then missing := missing + 1; end if;
      kpi := kpi || jsonb_build_array(x);
    end loop;
  end if;

  if p_submit and (missing > 0 or abs(wsum - 100) > 0.001 or jsonb_array_length(comps) = 0) then
    raise exception 'ยังให้คะแนนไม่ครบ (สมรรถนะทุกข้อ + KPI ทุกตัว และน้ำหนัก KPI รวม 100%%)';
  end if;

  return p_base || jsonb_build_object('comps', comps, 'kpi', kpi,
    'strengths', left(coalesce(p_form ->> 'strengths', ''), 4000),
    'develop', left(coalesce(p_form ->> 'develop', ''), 4000),
    'comment', left(coalesce(p_form ->> 'comment', ''), 4000));
end $$;

-- บันทึก/ส่งแบบประเมินของผู้ประเมินที่ล็อกอิน (ผู้ประเมินหลัก → slot 1 · คนที่ 2 → slot 2)
create or replace function pm.annual_save(p_plan uuid, p_form jsonb, p_submit boolean) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare
  e pm.employees; s pm.annual_settings; ap pm.annual_people; cur pm.annual_forms; v_slot int; v_base jsonb; v_new jsonb;
begin
  e := pm.annual_evaluator();
  select st.* into s from pm.annual_settings st join pm.performance_plans p on p.cycle_id = st.cycle_id where p.id = p_plan;
  if s.cycle_id is null or s.phase > 3 then raise exception 'รอบการประเมินปิดแล้ว แก้ไขไม่ได้'; end if;
  select * into ap from pm.annual_people where plan_id = p_plan for update;
  if ap.plan_id is null or ap.exempt or (ap.evaluator_id is distinct from e.id and ap.evaluator2_id is distinct from e.id) then
    raise exception 'ไม่ได้รับมอบหมายให้ประเมินพนักงานคนนี้' using errcode = '42501';
  end if;
  v_slot := case when ap.evaluator_id = e.id then 1 else 2 end;
  select * into cur from pm.annual_forms where plan_id = p_plan and slot = v_slot for update;
  if cur.plan_id is null then raise exception 'ยังไม่มีแบบฟอร์ม — ติดต่อ HR'; end if;
  if cur.status = 'submitted' then raise exception 'ส่งผลการประเมินแล้ว ถ้าต้องแก้ไขให้ติดต่อ HR'; end if;
  v_base := case when cur.updated_at is null then ap.plan else cur.form end;
  v_new := pm.annual_clean_form(v_base, p_form, p_submit);
  update pm.annual_forms set form = v_new, evaluator_id = e.id,
    status = case when p_submit then 'submitted' else 'draft' end,
    updated_at = now(), updated_by = 'evaluator:' || e.employee_code,
    submitted_at = case when p_submit then now() else null end
  where plan_id = p_plan and slot = v_slot
  returning * into cur;
  return jsonb_build_object('status', cur.status, 'updated_at', cur.updated_at, 'submitted_at', cur.submitted_at, 'form', cur.form);
end $$;

-- 4) ฝั่ง HR ---------------------------------------------------------------------------------------
-- ภาพรวมทั้งรอบ: ตั้งค่า + ทุกคนพร้อมแบบประเมินของผู้ประเมินทั้งสองคน (ใช้คำนวณเกรดฝั่งหน้าจอ)
create or replace function pm.annual_hr_overview() returns jsonb
language plpgsql stable security definer set search_path = pm, public as $$
declare v_cycle uuid; v_year int; s pm.annual_settings;
begin
  perform pm.annual_require_hr();
  v_cycle := pm.annual_cycle();
  if v_cycle is null then return null; end if;
  select * into s from pm.annual_settings where cycle_id = v_cycle;
  select c.year into v_year from pm.review_cycles c where c.id = v_cycle;
  return jsonb_build_object(
    'cycle_id', v_cycle, 'year', v_year,
    'settings', jsonb_build_object('cycle_start', s.cycle_start, 'cycle_end', s.cycle_end, 'deadline', s.deadline, 'pay_date', s.pay_date,
      'phase', s.phase, 'discipline_table', s.discipline_table),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'plan_id', ap.plan_id, 'employee_id', p.employee_id, 'emp_code', emp.employee_code, 'info', ap.info,
        'evaluator_code', (select employee_code from pm.employees where id = ap.evaluator_id),
        'evaluator2_code', (select employee_code from pm.employees where id = ap.evaluator2_id),
        'weight2', ap.weight2, 'exempt', ap.exempt, 'line_lead', ap.line_lead, 'special_raise', ap.special_raise,
        'att', ap.att, 'disc_code', ap.disc_code,
        'forms', coalesce((select jsonb_agg(jsonb_build_object('slot', f.slot, 'status', f.status, 'updated_at', f.updated_at, 'updated_by', f.updated_by,
                  'submitted_at', f.submitted_at, 'form', case when f.updated_at is null then ap.plan else f.form end) order by f.slot)
                from pm.annual_forms f where f.plan_id = ap.plan_id), '[]'::jsonb)
      ) order by ap.info ->> 'name')
      from pm.annual_people ap
      join pm.performance_plans p on p.id = ap.plan_id and p.cycle_id = v_cycle
      join pm.employees emp on emp.id = p.employee_id), '[]'::jsonb));
end $$;

-- ตั้งค่ารอบ (ช่วงประเมิน, กำหนดส่ง, วันจ่าย, ขั้นตอน, ตารางวินัย) — ส่งเฉพาะคีย์ที่ต้องการแก้ · สร้างแถวให้ถ้ายังไม่มี (ใช้รอบ pm ที่ active ล่าสุด)
create or replace function pm.annual_hr_set_settings(p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare v_cycle uuid; c pm.review_cycles;
begin
  perform pm.annual_require_hr();
  v_cycle := coalesce(nullif(p_settings ->> 'cycle_id', '')::uuid, pm.annual_cycle());
  if v_cycle is null then
    select * into c from pm.review_cycles where status = 'active' order by year desc limit 1;
    if c.id is null then raise exception 'ยังไม่มีรอบประเมินที่เปิดอยู่ใน GrowTogether'; end if;
    v_cycle := c.id;
  else
    select * into c from pm.review_cycles where id = v_cycle;
  end if;
  insert into pm.annual_settings (cycle_id, cycle_start, cycle_end, deadline, pay_date, phase)
  values (v_cycle, coalesce(nullif(p_settings ->> 'cycle_start', '')::date, c.start_date), coalesce(nullif(p_settings ->> 'cycle_end', '')::date, c.end_date),
          nullif(p_settings ->> 'deadline', '')::date, nullif(p_settings ->> 'pay_date', '')::date, coalesce((p_settings ->> 'phase')::smallint, 1))
  on conflict (cycle_id) do update set
    cycle_start = coalesce(nullif(p_settings ->> 'cycle_start', '')::date, pm.annual_settings.cycle_start),
    cycle_end = coalesce(nullif(p_settings ->> 'cycle_end', '')::date, pm.annual_settings.cycle_end),
    deadline = case when p_settings ? 'deadline' then nullif(p_settings ->> 'deadline', '')::date else pm.annual_settings.deadline end,
    pay_date = case when p_settings ? 'pay_date' then nullif(p_settings ->> 'pay_date', '')::date else pm.annual_settings.pay_date end,
    phase = coalesce((p_settings ->> 'phase')::smallint, pm.annual_settings.phase),
    updated_at = now();
  if p_settings ? 'discipline_table' and jsonb_typeof(p_settings -> 'discipline_table') = 'array' then
    update pm.annual_settings set discipline_table = p_settings -> 'discipline_table' where cycle_id = v_cycle;
  end if;
  return jsonb_build_object('cycle_id', v_cycle);
end $$;

-- ส่งรายชื่อ/โครงแบบฟอร์มของรอบ (HR): สร้างแผนประเมินให้ถ้ายังไม่มี, บันทึกข้อมูลพนักงาน/ผู้ประเมิน/โครงฟอร์ม
--   p_items: [{emp_code, info, plan:{comps,kpi,...}, evaluator_code, evaluator2_code, weight2, exempt, line_lead, special_raise}]
--   ฟอร์มที่ผู้ประเมินเริ่มกรอกแล้วไม่ถูกแตะ (ฟอร์มที่ยังไม่เริ่มจะอัปเดตตามโครงใหม่)
create or replace function pm.annual_hr_publish(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare v_cycle uuid; x jsonb; emp pm.employees; e1 pm.employees; e2 pm.employees; v_plan uuid; w2 numeric; n int := 0;
begin
  perform pm.annual_require_hr();
  v_cycle := pm.annual_cycle();
  if v_cycle is null then raise exception 'ยังไม่ได้ตั้งค่ารอบประเมินประจำปี'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select * into emp from pm.employees where employee_code = upper(x ->> 'emp_code');
    if emp.id is null then continue; end if;
    select * into e1 from pm.employees where employee_code = upper(nullif(x ->> 'evaluator_code', ''));
    select * into e2 from pm.employees where employee_code = upper(nullif(x ->> 'evaluator2_code', ''));
    if e2.id is not null and e2.id = e1.id then e2 := null; end if;
    w2 := case when e2.id is null then 0 else least(99, greatest(0, coalesce(nullif(x ->> 'weight2', '')::numeric, 40))) end;
    insert into pm.performance_plans (cycle_id, employee_id, manager_id) values (v_cycle, emp.id, e1.id)
    on conflict (cycle_id, employee_id) do update set manager_id = excluded.manager_id
    returning id into v_plan;
    insert into pm.annual_people (plan_id, evaluator_id, evaluator2_id, weight2, exempt, line_lead, special_raise, info, plan)
    values (v_plan, e1.id, e2.id, w2, coalesce((x ->> 'exempt')::boolean, false), (x ->> 'line_lead')::boolean, coalesce((x ->> 'special_raise')::boolean, false),
            coalesce(x -> 'info', '{}'::jsonb), coalesce(x -> 'plan', '{}'::jsonb))
    on conflict (plan_id) do update set evaluator_id = excluded.evaluator_id, evaluator2_id = excluded.evaluator2_id, weight2 = excluded.weight2,
      exempt = excluded.exempt, line_lead = excluded.line_lead, special_raise = excluded.special_raise, info = excluded.info, plan = excluded.plan, updated_at = now();
    insert into pm.annual_forms (plan_id, slot, evaluator_id, form) values (v_plan, 1, e1.id, coalesce(x -> 'plan', '{}'::jsonb))
    on conflict (plan_id, slot) do update set evaluator_id = excluded.evaluator_id,
      form = case when pm.annual_forms.updated_at is null then excluded.form else pm.annual_forms.form end;
    if e2.id is not null then
      insert into pm.annual_forms (plan_id, slot, evaluator_id, form) values (v_plan, 2, e2.id, coalesce(x -> 'plan', '{}'::jsonb))
      on conflict (plan_id, slot) do update set evaluator_id = excluded.evaluator_id,
        form = case when pm.annual_forms.updated_at is null then excluded.form else pm.annual_forms.form end;
    end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('items', n);
end $$;

-- แก้ข้อมูลรายคน (HR): ผู้ประเมิน, ผู้ประเมินคนที่ 2 + น้ำหนัก, ยกเว้น, หัวหน้าไลน์, ปรับเงินเดือนพิเศษ, สถิติ, วินัย — ส่งเฉพาะคีย์ที่ต้องการแก้
create or replace function pm.annual_hr_set_person(p_plan uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare ap pm.annual_people; e1 uuid; e2 uuid; w2 numeric;
begin
  perform pm.annual_require_hr();
  select * into ap from pm.annual_people where plan_id = p_plan for update;
  if ap.plan_id is null then raise exception 'ไม่พบข้อมูลรายคนของแผนนี้'; end if;
  e1 := case when p_patch ? 'evaluator_code' then (select id from pm.employees where employee_code = upper(nullif(p_patch ->> 'evaluator_code', ''))) else ap.evaluator_id end;
  e2 := case when p_patch ? 'evaluator2_code' then (select id from pm.employees where employee_code = upper(nullif(p_patch ->> 'evaluator2_code', ''))) else ap.evaluator2_id end;
  if e2 is not null and e2 = e1 then e2 := null; end if;
  w2 := case when e2 is null then 0
             when p_patch ? 'weight2' then least(99, greatest(1, coalesce(nullif(p_patch ->> 'weight2', '')::numeric, 40)))
             when ap.weight2 > 0 then ap.weight2 else 40 end;
  update pm.annual_people set evaluator_id = e1, evaluator2_id = e2, weight2 = w2,
    exempt = case when p_patch ? 'exempt' then (p_patch ->> 'exempt')::boolean else exempt end,
    line_lead = case when p_patch ? 'line_lead' then (p_patch ->> 'line_lead')::boolean else line_lead end,
    special_raise = case when p_patch ? 'special_raise' then (p_patch ->> 'special_raise')::boolean else special_raise end,
    att = case when p_patch ? 'att' and jsonb_typeof(p_patch -> 'att') = 'object' then p_patch -> 'att' else att end,
    disc_code = case when p_patch ? 'disc_code' then coalesce(nullif(p_patch ->> 'disc_code', ''), 'none') else disc_code end,
    updated_at = now()
  where plan_id = p_plan;
  update pm.performance_plans set manager_id = e1 where id = p_plan;
  if e1 is not null then
    insert into pm.annual_forms (plan_id, slot, evaluator_id, form) values (p_plan, 1, e1, ap.plan)
    on conflict (plan_id, slot) do update set evaluator_id = excluded.evaluator_id,
      form = case when pm.annual_forms.updated_at is null then excluded.form else pm.annual_forms.form end;
  end if;
  if e2 is not null then
    insert into pm.annual_forms (plan_id, slot, evaluator_id, form) values (p_plan, 2, e2, ap.plan)
    on conflict (plan_id, slot) do update set evaluator_id = excluded.evaluator_id,
      form = case when pm.annual_forms.updated_at is null then excluded.form else pm.annual_forms.form end;
  end if;
  return jsonb_build_object('plan_id', p_plan, 'weight2', w2);
end $$;

-- HR กรอก/ส่งแบบประเมินแทนผู้ประเมิน (p_submit = true ต้องครบเหมือนผู้ประเมินส่งเอง)
create or replace function pm.annual_hr_save_form(p_plan uuid, p_slot int, p_form jsonb, p_submit boolean) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare ap pm.annual_people; cur pm.annual_forms; v_new jsonb;
begin
  perform pm.annual_require_hr();
  select * into ap from pm.annual_people where plan_id = p_plan for update;
  if ap.plan_id is null then raise exception 'ไม่พบข้อมูลรายคนของแผนนี้'; end if;
  select * into cur from pm.annual_forms where plan_id = p_plan and slot = p_slot for update;
  if cur.plan_id is null then raise exception 'ยังไม่มีแบบฟอร์มของผู้ประเมินคนนี้'; end if;
  v_new := pm.annual_clean_form(case when cur.updated_at is null then ap.plan else cur.form end, p_form, p_submit);
  update pm.annual_forms set form = v_new, status = case when p_submit then 'submitted' else 'draft' end,
    updated_at = now(), updated_by = 'hr', submitted_at = case when p_submit then now() else null end
  where plan_id = p_plan and slot = p_slot returning * into cur;
  return jsonb_build_object('status', cur.status, 'updated_at', cur.updated_at, 'form', cur.form);
end $$;

-- HR เปิดแบบที่ส่งแล้วให้ผู้ประเมินแก้ต่อ
create or replace function pm.annual_hr_reopen(p_plan uuid, p_slot int) returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare cur pm.annual_forms;
begin
  perform pm.annual_require_hr();
  update pm.annual_forms set status = 'draft', submitted_at = null, updated_at = now(), updated_by = 'hr'
  where plan_id = p_plan and slot = p_slot and status = 'submitted' returning * into cur;
  return jsonb_build_object('reopened', cur.plan_id is not null);
end $$;

-- 5) สิทธิ์เรียกฟังก์ชัน ----------------------------------------------------------------------------
revoke execute on function pm.annual_require_hr(), pm.annual_cycle(), pm.annual_evaluator(), pm.annual_me(), pm.annual_my_items(), pm.annual_rating(jsonb),
  pm.annual_clean_form(jsonb, jsonb, boolean), pm.annual_save(uuid, jsonb, boolean), pm.annual_hr_overview(), pm.annual_hr_set_settings(jsonb),
  pm.annual_hr_publish(jsonb), pm.annual_hr_set_person(uuid, jsonb), pm.annual_hr_save_form(uuid, int, jsonb, boolean), pm.annual_hr_reopen(uuid, int)
  from public, anon, authenticated;
grant execute on function pm.annual_me(), pm.annual_my_items(), pm.annual_save(uuid, jsonb, boolean),
  pm.annual_hr_overview(), pm.annual_hr_set_settings(jsonb), pm.annual_hr_publish(jsonb), pm.annual_hr_set_person(uuid, jsonb),
  pm.annual_hr_save_form(uuid, int, jsonb, boolean), pm.annual_hr_reopen(uuid, int) to authenticated;

-- 6) pm.whoami(): รู้จักบัญชีผู้ประเมิน (public.appr_accounts) และผู้ที่ HR มอบหมายให้ประเมิน --------------
--   • ผูก pm.employees.user_id ให้ตามรหัสพนักงานของบัญชีผู้ประเมิน (ถ้ายังไม่ผูก)
--   • role = manager ถ้าถูกมอบหมายเป็นผู้ประเมิน (ไม่ต้องมีลูกทีมตามสายบังคับบัญชา)
--   • annual_evaluator = true สำหรับบัญชีผู้ประเมิน (หน้าจอใช้จำกัดเมนูเฉพาะแบบประเมิน)
create or replace function pm.whoami() returns jsonb
language plpgsql security definer set search_path = pm, public as $$
declare
  uid uuid := auth.uid();
  v_email text; v_name text; v_emp pm.employees%rowtype; v_role text; v_acc public.appr_accounts; v_annual boolean := false;
begin
  if uid is null then return null; end if;
  select email, coalesce(raw_user_meta_data->>'name', raw_user_meta_data->>'full_name') into v_email, v_name from auth.users where id = uid;
  v_name := coalesce((select nullif(trim(name), '') from public.plfl_profile where user_id = uid), v_name);

  select * into v_emp from pm.employees where user_id = uid limit 1;
  if v_emp.id is null then
    select * into v_acc from public.appr_accounts where user_id = uid;
    if v_acc.user_id is not null then
      select * into v_emp from pm.employees where employee_code = v_acc.emp_code and user_id is null limit 1;
      if v_emp.id is not null then update pm.employees set user_id = uid where id = v_emp.id; end if;
    end if;
  end if;
  if v_emp.id is null and coalesce(v_email, '') <> '' then
    select * into v_emp from pm.employees where lower(email) = lower(v_email) and user_id is null and status <> 'terminated'
    order by created_at limit 1;
    if v_emp.id is not null then
      update pm.employees set user_id = uid where id = v_emp.id;
    end if;
  end if;
  v_annual := exists (select 1 from public.appr_accounts where user_id = uid);

  v_role := case
    when pm.hr_account() or exists (select 1 from pm.user_roles where employee_id = v_emp.id and role in ('hr_admin', 'hrbp', 'executive')) then 'hr'
    when v_emp.id is not null and (exists (select 1 from pm.employees where manager_id = v_emp.id and status <> 'terminated')
         or exists (select 1 from pm.user_roles where employee_id = v_emp.id and role = 'manager')
         or exists (select 1 from pm.annual_people where (evaluator_id = v_emp.id or evaluator2_id = v_emp.id) and not exempt)) then 'manager'
    else 'employee' end;

  return jsonb_build_object(
    'user_id', uid, 'email', v_email,
    'name', coalesce(nullif(trim(concat_ws(' ', v_emp.first_name_th, nullif(v_emp.last_name_th, '-'))), ''), v_name, split_part(coalesce(v_email, ''), '@', 1)),
    'employee_id', v_emp.id, 'employee_code', v_emp.employee_code,
    'role', v_role, 'annual_evaluator', v_annual and v_role <> 'hr');
end $$;
revoke execute on function pm.whoami() from public, anon;
grant execute on function pm.whoami() to authenticated;
