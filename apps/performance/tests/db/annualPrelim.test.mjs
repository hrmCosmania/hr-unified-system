/*
  ทดสอบ prelim (คะแนนวินัย/สัดส่วนกลุ่ม สำหรับเกรดเบื้องต้น) ใน pm.annual_my_items บน Postgres จำลอง (PGlite) — ไม่แตะฐานข้อมูลจริง
    cd apps/performance/tests/db && npm i --no-save @electric-sql/pglite && node annualPrelim.test.mjs
*/
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8').replace(/\r\n/g, '\n');
const mig = (f) => read('../../supabase/migrations/' + f);
const setup = read('../../../../appraisal_setup.sql');
const pg = new PGlite();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const j = async (sql, p) => Object.values((await pg.query(sql, p)).rows[0])[0];

await pg.exec(read('stub.sql'));
await pg.exec(setup.match(/create table if not exists public\.appr_accounts \([\s\S]*?\n\);/)[0] + '\n' + setup.match(/create or replace function public\.appr_account\(\)[\s\S]*?end \$\$;/)[0]);
await pg.exec(setup.match(/create table if not exists public\.appr_rounds \([\s\S]*?\n\);/)[0] + '\n' + setup.match(/create table if not exists public\.appr_items \([\s\S]*?\n\);/)[0] + '\n' +
  setup.match(/alter table public\.appr_items\n  add column if not exists evaluator2_code[\s\S]*?;/)[0] + '\ncreate table public.hr_db (id text primary key, data jsonb, updated_at timestamptz default now());');
await pg.exec(mig('20261125000800_hr_unified_sync.sql').match(/create or replace function public\.hr_db_employee_rows\(\)[\s\S]*?\$\$;/)[0]);
for (const f of ['20261204000100_annual_appraisal.sql', '20261204000200_annual_import.sql', '20261204000300_annual_resigned.sql', '20261215000200_annual_att_for_evaluator.sql', '20261225000300_annual_prelim_grade.sql', '20261225000400_annual_second_sees_first.sql']) await pg.exec(mig(f));

const U1 = '00000000-0000-0000-0000-0000000000a1', U2 = '00000000-0000-0000-0000-0000000000a2', UH = '00000000-0000-0000-0000-0000000000f1', U9 = '00000000-0000-0000-0000-0000000000a9';
const as = (uid, hr = false) => pg.exec(`select set_config('request.uid','${uid}',false), set_config('request.hr','${hr ? 1 : 0}',false)`);
for (const u of [U1, U2, UH, U9]) await pg.query(`insert into auth.users(id,email) values ($1,$2)`, [u, u.slice(-2) + '@x.test']);
await pg.exec(`
 insert into pm.employees(employee_code,first_name_th,last_name_th,nickname) values ('T001','ก','ทดสอบ','ก'),('T002','ข','ทดสอบ','ข'),('T003','ค','ทดสอบ','ค'),('T004','ง','ทดสอบ','ง'),('T009','จ','ทดสอบ','จ');
 insert into pm.review_cycles(code,name_th,year,start_date,end_date,status) values ('PMS-2026','2026',2026,'2026-01-01','2026-12-31','active');
 insert into public.appr_accounts(user_id,emp_code,display_name,must_change,reset_at) values ('${U1}','T001','ก',false, now() - interval '1 day'),('${U2}','T002','ข',false, now() - interval '1 day'),('${U9}','T009','จ',false, now() - interval '1 day');`);
await as(UH, true);
await j(`select pm.annual_hr_set_settings($1::jsonb)`, [JSON.stringify({ phase: 1 })]);
const plan = { comps: [{ id: 'c1', name: 'x', weight: 100, expected: 3, rating: '' }], kpi: [{ code: 'K1', name: 'y', weight: 100, rating: '' }] };
await j(`select pm.annual_hr_publish($1::jsonb)`, [JSON.stringify([
  { emp_code: 'T003', info: { name: 'ค', position: 'หัวหน้าไลน์ผลิต' }, plan, evaluator_code: 'T001', evaluator2_code: 'T002', weight2: 40 },
  { emp_code: 'T004', info: { name: 'ง', position: 'เจ้าหน้าที่' }, plan, evaluator_code: 'T001' }])]);
const set = (code, sql) => pg.exec(`update pm.annual_people set ${sql} where plan_id = (select pp.id from pm.performance_plans pp join pm.employees e on e.id=pp.employee_id where e.employee_code='${code}')`);
const items = async () => { await as(U1); const x = await j(`select pm.annual_my_items()`); return Object.fromEntries(x.map((i) => [i.emp_code, i])); };

let it = await items();
ok(Number(it.T004.prelim.disc) === 40 && it.T004.prelim.line_lead === false && it.T004.prelim.two === false, 'ค่าเริ่มต้น');
ok(it.T003.prelim.line_lead === true && it.T003.prelim.two === true, 'หัวหน้าไลน์จากชื่อตำแหน่ง + ผู้ประเมิน 2 คน');
await set('T004', `disc_code='written1', line_lead=true`); await set('T003', `disc_code='zzz', line_lead=false`);
it = await items();
ok(Number(it.T004.prelim.disc) === 20 && it.T004.prelim.line_lead === true, 'คะแนนวินัยตามตาราง + HR ติ๊กหัวหน้าไลน์');
ok(Number(it.T003.prelim.disc) === 40 && it.T003.prelim.line_lead === false, 'รหัสวินัยไม่รู้จัก = แถวแรก (เหมือนหน้า HR)');
ok(!/written1|disc_code|weight2|evaluator/.test(JSON.stringify(it)), 'ไม่ส่งระดับใบเตือน/น้ำหนัก/ผู้ประเมินอีกคน');
// ผู้ประเมินคนที่ 2 เห็นผลคนที่ 1 หลังส่งเท่านั้น
const second = async () => { await as(U2); return (await j(`select pm.annual_my_items()`))[0]; };
const form = (r) => JSON.stringify({ comps: [{ rating: r }], kpi: [{ rating: r }], strengths: 'ลับ-คนที่1', develop: '', comment: '' });
let s2 = await second();
ok(s2.emp_code === 'T003' && s2.role === 2 && s2.first.submitted === false && !s2.first.form, 'คนที่ 1 ยังไม่เริ่ม = ไม่มีผล');
await as(U1); await j(`select pm.annual_save($1,$2::jsonb,false)`, [it.T003.plan_id, form(4)]);
s2 = await second();
ok(s2.first.submitted === false && !JSON.stringify(s2).includes('ลับ-คนที่1'), 'ฉบับร่างของคนที่ 1 ไม่หลุด');
await as(U1); await j(`select pm.annual_save($1,$2::jsonb,true)`, [it.T003.plan_id, form(5)]);
s2 = await second();
ok(s2.first.submitted === true && s2.first.form.comps[0].rating === '5' && s2.first.form.strengths === 'ลับ-คนที่1' && s2.first.at, 'ส่งแล้ว = เห็นคะแนนและความเห็น');
ok(s2.form.comps[0].rating === '' && s2.status === 'none', 'แบบของคนที่ 2 ยังว่าง ไม่ถูกเติมให้');
await j(`select pm.annual_save($1,$2::jsonb,true)`, [s2.plan_id, JSON.stringify({ comps: [{ rating: 2 }], kpi: [{ rating: 2 }], strengths: 'ลับ-คนที่2' })]);
it = await items();
ok(it.T003.first === null && it.T004.first === null && !JSON.stringify(it).includes('ลับ-คนที่2'), 'คนที่ 1 ไม่เห็นของคนที่ 2');
await as(U9);
ok((await j(`select pm.annual_my_items()`)).length === 0, 'คนที่ไม่ได้รับมอบหมายไม่เห็นอะไร');
ok((await j(`select has_function_privilege('anon','pm.annual_my_items()','execute')`)) === false, 'anon เรียกไม่ได้');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
