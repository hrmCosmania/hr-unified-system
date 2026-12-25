-- ประเมินผลประจำปี: คนที่ผู้ประเมินเริ่มกรอกแล้ว ยังซิงก์ข้อมูลพนักงานจากทะเบียนต่อ (จนถึงก่อนประกาศผล ขั้นตอน 4)
--   ซิงก์: ชื่อ ชื่อเล่น ตำแหน่ง แผนก บริษัท ระดับ (และคะแนนเต็มตามระดับ)
--   ไม่แตะ: คะแนน ความเห็น โครงแบบประเมิน (KPI/สมรรถนะ) และ jobId — คง jobId เดิมให้ตรงกับแบบที่กรอกอยู่
--   คนที่ยังไม่มีใครเริ่มกรอก ทำงานเหมือนเดิมทุกอย่าง
--   แก้เฉพาะจุดในนิยามที่ใช้งานอยู่ (แบบเดียวกับ 20261225000100) · หาข้อความไม่เจอ = หยุด ไม่แก้ครึ่งๆ กลางๆ
do $$
declare
  def text := pg_get_functiondef('pm.annual_apply_hr_db(jsonb, boolean)'::regprocedure);
  pairs text[][] := array[
    ['select ap.plan_id, ap.info, ap.plan, emp.employee_code',
     'select ap.plan_id, ap.info, ap.plan, emp.employee_code,
      exists (select 1 from pm.annual_forms f where f.plan_id = ap.plan_id and (f.status <> ''none'' or f.updated_at is not null)) as started'],
    ['    where not exists (select 1 from pm.annual_forms f where f.plan_id = ap.plan_id and (f.status <> ''none'' or f.updated_at is not null))
', ''],
    ['''jobId'', v_job, ''level''', '''jobId'', case when r.started then v_old_job else v_job end, ''level'''],
    ['if v_job <> '''' then', 'if v_job <> '''' and not r.started then'],
    ['''jobTo'', v_job,', '''jobTo'', case when r.started then v_old_job else v_job end,']
  ];
  i int;
begin
  if position('as started' in def) > 0 then return; end if;   -- ทำแล้ว
  for i in 1 .. array_length(pairs, 1) loop
    if (length(def) - length(replace(def, pairs[i][1], ''))) <> length(pairs[i][1]) then
      raise exception 'ไม่พบจุดที่ต้องแก้ (หรือพบมากกว่า 1 จุด) ใน pm.annual_apply_hr_db: ข้อ %', i;
    end if;
    def := replace(def, pairs[i][1], pairs[i][2]);
  end loop;
  execute def;
end $$;
