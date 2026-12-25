/*
  ทดสอบการซิงก์ทะเบียนพนักงาน → ประเมินประจำปี (pm.annual_apply_hr_db) บน Postgres จำลอง (PGlite) — ไม่แตะฐานข้อมูลจริง
    cd apps/performance/tests/db && npm i --no-save @electric-sql/pglite && node annualSync.test.mjs
*/
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const mig = (f) => fs.readFileSync(path.join(here, '../../supabase/migrations', f), 'utf8').replace(/\r\n/g, '\n');
const setup = fs.readFileSync(path.join(here, '../../../../appraisal_setup.sql'), 'utf8').replace(/\r\n/g, '\n');
const pg = new PGlite();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const q = async (sql, p) => (await pg.query(sql, p)).rows;

await pg.exec(fs.readFileSync(path.join(here, 'stub.sql'), 'utf8'));
await pg.exec(setup.match(/create table if not exists public\.appr_accounts \([\s\S]*?\n\);/)[0] + '\n' + setup.match(/create or replace function public\.appr_account\(\)[\s\S]*?end \$\$;/)[0]);
await pg.exec('create table public.hr_db (id text primary key, data jsonb, updated_at timestamptz default now());');
await pg.exec(mig('20261204000100_annual_appraisal.sql'));
if (!(await q(`select to_regclass('pm.audit_log') t`))[0].t) await pg.exec('create table pm.audit_log (id bigserial primary key, actor_id uuid, table_name text, record_id uuid, action text, old_data jsonb, created_at timestamptz default now())');
await pg.exec(mig('20261210000300_annual_auto_sync.sql'));
await pg.exec(mig('20261225000100_annual_level_s3.sql'));
await pg.exec(mig('20261225000200_annual_sync_started.sql'));
await pg.exec(mig('20261225000200_annual_sync_started.sql')); // รันซ้ำได้

await pg.exec(`
 insert into pm.employees(employee_code,first_name_th,last_name_th,nickname) values ('T001','ก','ทดสอบ','ก'),('T002','ข','ทดสอบ','ข'),('T003','ค','ทดสอบ','ค');
 insert into pm.review_cycles(code,name_th,year,start_date,end_date,status) values ('PMS-2026','2026',2026,'2026-01-01','2026-12-31','active');
 insert into pm.performance_plans(cycle_id, employee_id) select c.id, e.id from pm.review_cycles c, pm.employees e;
 insert into pm.annual_settings(cycle_id, cycle_start, cycle_end) select id, start_date, end_date from pm.review_cycles;`);
const rate = (r) => ({ comps: [{ id: 'C1', name: 'เดิม', weight: 100, rating: r }], kpi: [{ code: 'K1', name: 'เดิม', weight: 100, rating: r }] });
const info = { name: 'เดิม', level: 'O1', position: 'เดิม', dept: 'เดิม', jobId: 'J1', hireDate: '2020-01-01', behaviorMax: 50, compMax: 15, kpiMax: 35 };
await q(`insert into pm.annual_people(plan_id, info, plan) select id, $1::jsonb, $2::jsonb from pm.performance_plans`, [JSON.stringify(info), JSON.stringify(rate(''))]);
const planOf = async (c) => (await q(`select pp.id from pm.performance_plans pp join pm.employees e on e.id=pp.employee_id where e.employee_code=$1`, [c]))[0].id;
const form = (c, status, f, touched) => planOf(c).then((id) => q(`insert into pm.annual_forms(plan_id,slot,evaluator_id,form,status,updated_at) select $1,1,(select id from pm.employees where employee_code='T003'),$2::jsonb,$3,${touched ? 'now()' : 'null'}`, [id, JSON.stringify(f), status]));
await form('T001', 'none', rate(''), false);
await form('T002', 'draft', { ...rate(4), comment: 'ความเห็นเดิม' }, true);
await form('T003', 'submitted', rate(5), true);
const get = async (c) => (await q(`select ap.info, ap.plan, f.form, f.status, f.updated_at from pm.annual_people ap join pm.annual_forms f on f.plan_id=ap.plan_id where ap.plan_id=$1`, [await planOf(c)]))[0];
const data = (level, job = 'J2') => JSON.stringify({ employees: ['T001', 'T002', 'T003'].map((c) => ({ empCode: c, fullName: 'ใหม่ ' + c, level, position: 'ตำแหน่งใหม่', department: 'แผนกใหม่', jobCode: job })),
  competencies: [{ jobCode: 'J2', code: 'C9', name: 'ใหม่', weight: 100 }], kpiDefinitions: [{ jobCode: 'J2', code: 'K9', name: 'ใหม่', weight: 100 }], competencyDictionary: [] });

const before = { T002: await get('T002'), T003: await get('T003') };
await q(`insert into public.hr_db(id,data) values ('main','{"employees":[]}')`);
await q(`update public.hr_db set data=$1::jsonb where id='main'`, [data('M1')]); // ผ่าน trigger จริง
const a = await get('T001');
ok(a.info.level === 'M1' && a.info.jobId === 'J2' && a.plan.kpi[0].code === 'K9' && a.form.kpi[0].code === 'K9', 'ยังไม่เริ่ม: ระดับและแบบฟอร์มเปลี่ยนตามเดิม');
for (const c of ['T002', 'T003']) {
  const n = await get(c), b = before[c];
  ok(n.info.level === 'M1' && n.info.behaviorMax === 75 && n.info.position === 'ตำแหน่งใหม่' && n.info.dept === 'แผนกใหม่', c + ': ระดับ/ตำแหน่ง/แผนกซิงก์');
  ok(n.info.jobId === 'J1' && n.info.hireDate === '2020-01-01', c + ': jobId และข้อมูลอื่นคงเดิม');
  ok(JSON.stringify([n.form, n.plan, n.status, n.updated_at]) === JSON.stringify([b.form, b.plan, b.status, b.updated_at]), c + ': คะแนน ความเห็น โครงแบบ และสถานะไม่เปลี่ยน');
}
ok((await q(`select count(*)::int n from pm.audit_log where action='annual_hr_sync'`))[0].n === 3, 'เก็บค่าเดิมใน audit_log');
ok((await q(`select jsonb_array_length(pm.annual_apply_hr_db($1::jsonb)) n`, [data('M1')]))[0].n === 0, 'ซิงก์ซ้ำข้อมูลเดิม = ไม่มีอะไรเปลี่ยน');
await pg.exec('update pm.annual_settings set phase=4');
await q(`update public.hr_db set data=$1::jsonb where id='main'`, [data('S3')]);
ok((await get('T001')).info.level === 'M1' && (await get('T002')).info.level === 'M1', 'ประกาศผลแล้ว = ไม่ซิงก์');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
