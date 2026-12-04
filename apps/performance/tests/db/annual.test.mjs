/*
  ทดสอบ migration 20261204000100_annual_appraisal.sql บน Postgres จำลอง (PGlite) — ไม่แตะฐานข้อมูลจริง
    cd apps/performance/tests/db && npm i --no-save @electric-sql/pglite && node annual.test.mjs
  stub.sql = ตัวแทนของ auth / pm (employees, review_cycles, performance_plans, สิทธิ์ HR) ที่ Supabase ของจริงมีอยู่แล้ว
  ครอบคลุม: ตั้งค่ารอบ · HR มอบหมายผู้ประเมิน 1-2 คน · ผู้ประเมินเห็น/บันทึก/ส่งเฉพาะของตัวเอง · ตรวจคะแนนครบก่อนส่ง · เปิดแก้ใหม่ ·
  คนนอก/ไม่ใช่ HR ถูกปฏิเสธ · pm.whoami · ไม่มีสิทธิ์อ่านตารางตรง/เรียกฟังก์ชันภายใน
*/
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const MIG = path.join(here, '../../supabase/migrations/20261204000100_annual_appraisal.sql');
// บัญชีผู้ประเมินเดิม (public.appr_accounts + appr_account()) ดึงจาก appraisal_setup.sql ตรง ๆ เพื่อให้ทดสอบกับของจริง
const setup = fs.readFileSync(path.join(here, '../../../../appraisal_setup.sql'), 'utf8');
const oldPortalSql = setup.match(/create table if not exists public\.appr_rounds \([\s\S]*?\n\);/)[0] + '\n' +
  setup.match(/create table if not exists public\.appr_items \([\s\S]*?\n\);/)[0] + '\n' +
  setup.match(/alter table public\.appr_items\n  add column if not exists evaluator2_code[\s\S]*?;/)[0] + '\n' +
  'create table public.hr_db (id text primary key, data jsonb, updated_at timestamptz default now());';
const IMPORT = path.join(here, '../../supabase/migrations/20261204000200_annual_import.sql');
const RESIGNED = path.join(here, '../../supabase/migrations/20261204000300_annual_resigned.sql');
// ฟังก์ชันอ่านทะเบียนพนักงานจริง (hr_db_employee_rows) ดึงจากไฟล์ซิงก์ตรง ๆ
const syncSql = fs.readFileSync(path.join(here, '../../supabase/migrations/20261125000800_hr_unified_sync.sql'), 'utf8');
const rowsFn = syncSql.match(/create or replace function public\.hr_db_employee_rows\(\)[\s\S]*?\$\$;/)[0] + '\nrevoke execute on function public.hr_db_employee_rows() from public, anon, authenticated;';
const accountsSql = setup.match(/create table if not exists public\.appr_accounts \([\s\S]*?\n\);/)[0] + '\n' +
  setup.match(/create or replace function public\.appr_account\(\)[\s\S]*?end \$\$;/)[0];
const pg = new PGlite();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const as = async (uid, hr = false) => { await pg.exec(`select set_config('request.uid','${uid || ''}',false), set_config('request.hr','${hr ? 1 : 0}',false)`); };
const q = async (sql, params) => (await pg.query(sql, params)).rows;
const j = async (sql, params) => Object.values((await q(sql, params))[0])[0];
const fails = async (sql, params) => { try { await pg.query(sql, params); return null; } catch (e) { return e.message; } };

await pg.exec(fs.readFileSync(path.join(here, 'stub.sql'), 'utf8'));
await pg.exec(accountsSql);
await pg.exec(oldPortalSql);
await pg.exec(rowsFn);
try { await pg.exec(fs.readFileSync(MIG, 'utf8')); await pg.exec(fs.readFileSync(IMPORT, 'utf8')); await pg.exec(fs.readFileSync(RESIGNED, 'utf8')); console.log('migrations applied'); } catch (e) { console.log('MIGRATION ERROR:', e.message, e.position || ''); process.exit(1); }

// seed
const U1 = '00000000-0000-0000-0000-0000000000a1', U2 = '00000000-0000-0000-0000-0000000000a2', UH = '00000000-0000-0000-0000-0000000000f1', U9 = '00000000-0000-0000-0000-0000000000a9';
for (const u of [U1, U2, UH, U9]) await pg.query(`insert into auth.users(id,email) values ($1,$2)`, [u, u.slice(-2) + '@x.test']);
await pg.exec(`
 insert into pm.employees(employee_code,first_name_th,last_name_th,nickname) values
   ('T001','สมชาย','ทดสอบ','ชาย'),('T002','สมหญิง','ทดสอบ','หญิง'),('T003','พนักงาน','หนึ่ง','หนึ่ง'),('T004','พนักงาน','สอง','สอง'),('T009','คนนอก','ทดสอบ','นอก');
 insert into pm.review_cycles(code,name_th,year,start_date,end_date,status) values ('PMS-2026','ประเมิน 2026',2026,'2026-01-01','2026-12-31','active');
 insert into public.appr_accounts(user_id,emp_code,display_name,must_change,reset_at) values
   ('${U1}','T001','ชาย',true, now() - interval '1 day'),('${U2}','T002','หญิง',false, now() - interval '1 day'),('${U9}','T009','นอก',false, now() - interval '1 day');
`);
const plan = { comps: [{ id: 'c1', name: 'ความรับผิดชอบ', weight: 50, expected: 3, rating: '' }, { id: 'c2', name: 'ทำงานเป็นทีม', weight: 50, expected: 3, rating: '' }],
  kpi: [{ code: 'K1', name: 'ยอดขาย', weight: 60, rating: '' }, { code: 'K2', name: 'คุณภาพ', weight: 40, rating: '' }] };
const manualPlan = { comps: [{ id: 'c1', name: 'ความรับผิดชอบ', weight: 100, expected: 3, rating: '' }], kpi: [] };

console.log('HR flow');
await as(UH, true);
ok(await j(`select pm.annual_hr_set_settings($1::jsonb)`, [JSON.stringify({ deadline: '2027-01-20', pay_date: '2027-03-31', phase: 1 })]), 'set_settings returns');
let ov = await j(`select pm.annual_hr_overview()`);
ok(ov.year === 2026 && ov.settings.phase === 1 && ov.settings.deadline === '2027-01-20' && ov.settings.cycle_start === '2026-01-01', 'overview settings: ' + JSON.stringify(ov.settings));
ok(ov.settings.discipline_table.length === 4, 'discipline table default');
const pub = await j(`select pm.annual_hr_publish($1::jsonb)`, [JSON.stringify([
  { emp_code: 't003', info: { name: 'พนักงาน หนึ่ง', nick: 'หนึ่ง' }, plan, evaluator_code: 'T001', evaluator2_code: 'T002', weight2: 40 },
  { emp_code: 'T004', info: { name: 'พนักงาน สอง' }, plan: manualPlan, evaluator_code: 'T001' },
  { emp_code: 'NOPE', info: {}, plan, evaluator_code: 'T001' }])]);
ok(pub.items === 2, 'publish 2 items, got ' + JSON.stringify(pub));
ov = await j(`select pm.annual_hr_overview()`);
const p3 = ov.people.find(p => p.emp_code === 'T003'), p4 = ov.people.find(p => p.emp_code === 'T004');
ok(p3.evaluator_code === 'T001' && p3.evaluator2_code === 'T002' && Number(p3.weight2) === 40 && p3.forms.length === 2, 'T003 assignment: ' + JSON.stringify(p3.forms.map(f => f.slot)));
ok(p4.forms.length === 1 && Number(p4.weight2) === 0, 'T004 single evaluator');
ok((await q(`select count(*)::int n from pm.performance_plans where manager_id is not null`))[0].n === 2, 'plans created with manager');

console.log('evaluator 1');
await as(U1);
let me = await j(`select pm.annual_me()`);
ok(me.must_change === true && me.code === 'T001' && me.round.open === true, 'annual_me must_change: ' + JSON.stringify(me));
ok((await fails(`select pm.annual_my_items()`))?.includes('เปลี่ยนรหัสผ่าน'), 'blocked until password change');
await as(UH, true); await pg.exec(`update public.appr_accounts set must_change=false where emp_code='T001'`);
await as(U1);
let items = await j(`select pm.annual_my_items()`);
ok(items.length === 2 && items.every(i => i.role === 1), 'items for T001: ' + items.length);
const it3 = items.find(i => i.emp_code === 'T003');
ok(it3.info.name && it3.form.comps.length === 2 && !('weight2' in it3) && !JSON.stringify(it3).includes('"att"'), 'no leaked fields');
const f3 = (r) => ({ comps: [{ rating: r }, { rating: r }], kpi: [{ rating: r }, { rating: r }], strengths: 'ดี', develop: '', comment: 'x' });
let r = await j(`select pm.annual_save($1,$2::jsonb,false)`, [it3.plan_id, JSON.stringify({ comps: [{ rating: 4 }, { rating: '' }], kpi: [{ rating: 5 }, { rating: 3 }], strengths: 'ok' })]);
ok(r.status === 'draft' && r.form.comps[0].rating === '4' && r.form.comps[1].rating === '', 'draft saved, rating coerced: ' + JSON.stringify(r.form.comps));
ok((await fails(`select pm.annual_save($1,$2::jsonb,true)`, [it3.plan_id, JSON.stringify({ comps: [{ rating: 4 }, { rating: '' }], kpi: [{ rating: 5 }, { rating: 3 }] })]))?.includes('ยังให้คะแนนไม่ครบ'), 'incomplete submit rejected');
ok((await fails(`select pm.annual_save($1,$2::jsonb,false)`, [it3.plan_id, JSON.stringify({ comps: [{ rating: 9 }, { rating: 'x' }], kpi: [{ rating: 0 }, { rating: 6 }] })])) === null, 'bad ratings coerced to blank on draft');
r = await j(`select pm.annual_save($1,$2::jsonb,true)`, [it3.plan_id, JSON.stringify(f3(4))]);
ok(r.status === 'submitted' && r.submitted_at, 'submitted');
ok((await fails(`select pm.annual_save($1,$2::jsonb,false)`, [it3.plan_id, JSON.stringify(f3(5))]))?.includes('ส่งผลการประเมินแล้ว'), 'cannot edit after submit');
// manual KPI (T004)
const it4 = items.find(i => i.emp_code === 'T004');
ok((await fails(`select pm.annual_save($1,$2::jsonb,true)`, [it4.plan_id, JSON.stringify({ comps: [{ rating: 3 }], kpi: [{ name: 'a', weight: 50, rating: 3 }] })]))?.includes('ยังให้คะแนนไม่ครบ'), 'manual KPI weight must sum to 100');
r = await j(`select pm.annual_save($1,$2::jsonb,true)`, [it4.plan_id, JSON.stringify({ comps: [{ rating: 3 }], kpi: [{ name: 'a', weight: 60, rating: 3 }, { name: 'b', weight: 40, rating: 4 }] })]);
ok(r.status === 'submitted' && r.form.kpi.length === 2 && r.form.kpi[1].name === 'b', 'manual KPI accepted');

console.log('evaluator 2');
await as(U2);
items = await j(`select pm.annual_my_items()`);
ok(items.length === 1 && items[0].role === 2 && items[0].emp_code === 'T003', 'T002 sees only its own assignment');
ok(items[0].status === 'none' || items[0].status === null || items[0].status === 'none', 'second evaluator form is blank: ' + items[0].status);
ok(JSON.stringify(items[0].form).indexOf('"rating":"4"') < 0 && items[0].form.comps.every(c => c.rating === ''), 'does not see first evaluator ratings');
r = await j(`select pm.annual_save($1,$2::jsonb,true)`, [items[0].plan_id, JSON.stringify(f3(2))]);
ok(r.status === 'submitted', 'second evaluator submitted');

console.log('outsider');
await as(U9);
ok((await fails(`select pm.annual_save($1,$2::jsonb,false)`, [it3.plan_id, JSON.stringify(f3(1))]))?.includes('ไม่ได้รับมอบหมาย'), 'unassigned evaluator rejected');
ok((await j(`select pm.annual_my_items()`)).length === 0, 'outsider sees nothing');
ok((await fails(`select pm.annual_hr_overview()`))?.includes('เฉพาะ HR'), 'non-HR cannot read overview');
ok((await fails(`select pm.annual_hr_publish('[]'::jsonb)`))?.includes('เฉพาะ HR'), 'non-HR cannot publish');

console.log('HR results');
await as(UH, true);
ov = await j(`select pm.annual_hr_overview()`);
const q3 = ov.people.find(p => p.emp_code === 'T003');
ok(q3.forms.every(f => f.status === 'submitted') && q3.forms[0].form.comps[0].rating === '4' && q3.forms[1].form.comps[0].rating === '2', 'HR sees both submitted forms');
ok((await j(`select pm.annual_hr_reopen($1,2)`, [q3.plan_id])).reopened === true, 'reopen slot 2');
await as(U2); r = await j(`select pm.annual_save($1,$2::jsonb,false)`, [q3.plan_id, JSON.stringify(f3(3))]); ok(r.status === 'draft', 'second evaluator can edit after reopen');
await as(UH, true);
r = await j(`select pm.annual_hr_save_form($1,1,$2::jsonb,false)`, [q3.plan_id, JSON.stringify(f3(5))]);
ok(r.status === 'draft', 'HR saves on behalf (draft)');
r = await j(`select pm.annual_hr_set_person($1,$2::jsonb)`, [q3.plan_id, JSON.stringify({ weight2: 25, att: { late: 2 }, disc_code: 'verbal', special_raise: true })]);
ok(Number(r.weight2) === 25, 'weight2 patched to 25');
ov = await j(`select pm.annual_hr_overview()`);
const z = ov.people.find(p => p.emp_code === 'T003');
ok(z.att.late === 2 && z.disc_code === 'verbal' && z.special_raise === true && z.evaluator2_code === 'T002', 'person patch applied, evaluator kept');
r = await j(`select pm.annual_hr_set_person($1,$2::jsonb)`, [q3.plan_id, JSON.stringify({ evaluator2_code: '' })]);
ok(Number(r.weight2) === 0, 'removing second evaluator resets weight');
r = await j(`select pm.annual_hr_set_person($1,$2::jsonb)`, [q3.plan_id, JSON.stringify({ evaluator2_code: 'T001' })]);
ok(Number(r.weight2) === 0, 'second = first is ignored');
r = await j(`select pm.annual_hr_set_person($1,$2::jsonb)`, [q3.plan_id, JSON.stringify({ evaluator2_code: 'T002', weight2: 150 })]);
ok(Number(r.weight2) === 99, 'weight clamps to 99');

console.log('whoami');
await as(U1);
let w = await j(`select pm.whoami()`);
ok(w.role === 'manager' && w.annual_evaluator === true && w.employee_code === 'T001', 'whoami evaluator: ' + JSON.stringify(w));
await as(U9);
w = await j(`select pm.whoami()`);
ok(w.role === 'employee' && w.annual_evaluator === true, 'whoami unassigned evaluator = employee');
await as(UH, true);
w = await j(`select pm.whoami()`);
ok(w.role === 'hr' && w.annual_evaluator === false, 'whoami hr');

console.log('grants');
await as(U1);
await pg.exec('set role authenticated');
ok((await fails(`select * from pm.annual_forms`))?.includes('permission denied'), 'no direct table read');
ok((await fails(`select pm.annual_evaluator()`))?.includes('permission denied'), 'internal fn not callable');
ok((await fails(`select pm.annual_clean_form('{}'::jsonb,'{}'::jsonb,false)`))?.includes('permission denied'), 'clean_form not callable');
ok((await fails(`select pm.annual_gone()`))?.includes('permission denied'), 'annual_gone not callable');
{ const e = await fails(`select pm.annual_me()`); ok(e === null, 'annual_me callable by authenticated: ' + e); }
await pg.exec('reset role');


console.log('import from old portal');
{
  const skel = (rows) => ({ comps: [{ id: 'c1', name: 'ความรับผิดชอบ', weight: 50, expected: 3, rating: rows }, { id: 'c2', name: 'ทำงานเป็นทีม', weight: 50, expected: 3, rating: rows }],
    kpi: [{ code: 'K1', name: 'ยอดขาย', weight: 60, rating: rows }, { code: 'K2', name: 'คุณภาพ', weight: 40, rating: rows }], strengths: '', develop: '', comment: '' });
  await pg.exec(`
    delete from pm.annual_forms; delete from pm.annual_people; delete from pm.annual_settings; delete from pm.performance_plans;
    insert into pm.employees(employee_code,first_name_th,last_name_th,nickname) values ('T005','พนักงาน','ห้า','ห้า');
    insert into public.appr_rounds(year,phase,open,deadline) values (2026,1,true,'2027-01-20');`);
  const started = { ...skel(4), strengths: 'ดี', comment: 'ok' };
  await pg.query(`insert into public.appr_items(year,emp_code,evaluator_code,evaluator2_code,weight2,info,form,status,form_updated_at,form_updated_by,form2) values
      (2026,'T003','T001','T002',0,$1,$2,'draft','2026-12-05T01:00:00Z','evaluator:T001',$3),
      (2026,'T004','T001','',0,$4,$5,'none',null,null,'{}'),
      (2026,'T777','T001','',0,'{}',$3,'none',null,null,'{}')`,
    [JSON.stringify({ name: 'พนักงาน หนึ่ง', nick: 'หนึ่ง', level: 'O1' }), JSON.stringify(started), JSON.stringify(skel('')), JSON.stringify({ name: 'พนักงาน สอง' }), JSON.stringify({ comps: [{ id: 'c1', name: 'x', weight: 100, rating: '' }], kpi: [{ name: 'พิมพ์เอง', weight: 100, rating: 3 }] })]);
  await pg.query(`insert into public.hr_db(id,data) values ('main',$1)`, [JSON.stringify({ annualAppraisal: {
    settings: { year: 2026, cycleStart: '2025-12-01', cycleEnd: '2026-11-30', deadline: '2027-01-20', payDate: '2027-03-31', phase: 2,
      disciplineTable: [{ code: 'none', label: 'ไม่เคย', score: 40 }, { code: 'verbal', label: 'วาจา', score: 25 }] },
    flags: { 2026: { t009: { exempt: true }, T003: { lineLead: true, specialRaise: true }, ZZ999: { exempt: true } } },
    att: { 2026: { T003: { late: 4, sick: 2 } } }, disc: { 2026: { T003: 'verbal' } } } })]);
  await as(UH, true);
  let res = await j(`select pm.annual_import_portal()`);
  ok(res.year === 2026 && res.items === 2 && res.skipped_items === 1 && res.flags === 2 && res.skipped_flags === 1, 'import counts: ' + JSON.stringify(res));
  ov = await j(`select pm.annual_hr_overview()`);
  ok(ov.settings.cycle_start === '2025-12-01' && ov.settings.cycle_end === '2026-11-30' && ov.settings.phase === 2 && ov.settings.pay_date === '2027-03-31', 'settings imported: ' + JSON.stringify(ov.settings));
  ok(ov.settings.discipline_table.length === 2 && ov.settings.discipline_table[1].score === 25, 'discipline table imported');
  const a3 = ov.people.find(p => p.emp_code === 'T003'), a4 = ov.people.find(p => p.emp_code === 'T004'), a9 = ov.people.find(p => p.emp_code === 'T009');
  ok(a3.evaluator_code === 'T001' && a3.evaluator2_code === 'T002' && Number(a3.weight2) === 40, 'T003 evaluators + default 40% weight');
  const s1 = a3.forms.find(f => f.slot === 1), s2 = a3.forms.find(f => f.slot === 2);
  ok(s1.status === 'draft' && s1.form.comps[0].rating === 4 && s1.form.strengths === 'ดี', 'started form carried over: ' + JSON.stringify(s1.form.comps[0]));
  ok(s2.status === 'none' && s2.form.comps.every(c => c.rating === '') && s2.form.strengths === '', 'second form blank skeleton');
  ok(a3.line_lead === true && a3.special_raise === true && a3.att.late === 4 && a3.disc_code === 'verbal', 'flags/att/disc imported');
  ok(a9 && a9.exempt === true && a9.info.name.includes('ทดสอบ') === false || a9?.exempt === true, 'exempt person without item gets a row');
  ok(Array.isArray(a4.forms) && a4.forms.length === 1 && Array.isArray((await j(`select pm.annual_hr_overview()`)).people.find(p => p.emp_code === 'T004').forms[0].form.kpi) && a4.forms[0].form.kpi.length === 0, 'manual-KPI skeleton has no KPI rows');
  // idempotent + never overwrites a newer GrowTogether save
  await pg.exec(`update pm.annual_forms set status='submitted', updated_at='2026-12-20T00:00:00Z', form = jsonb_set(form,'{strengths}','"แก้ใน GrowTogether"') where slot=1 and plan_id=(select pp.id from pm.performance_plans pp join pm.employees e on e.id=pp.employee_id where e.employee_code='T003')`);
  res = await j(`select pm.annual_import_portal(2026)`);
  ov = await j(`select pm.annual_hr_overview()`);
  const b3 = ov.people.find(p => p.emp_code === 'T003').forms.find(f => f.slot === 1);
  ok(res.items === 2 && b3.status === 'submitted' && b3.form.strengths === 'แก้ใน GrowTogether', 're-run keeps newer GrowTogether form');
  ok((await q(`select count(*)::int n from pm.annual_people`))[0].n === 3, 'no duplicate people after re-run');
  await as(U9);
  ok((await fails(`select pm.annual_import_portal()`))?.includes('เฉพาะ HR'), 'non-HR cannot import');
}

console.log('resigned employees');
{
  await as(UH, true);
  await pg.exec(`insert into pm.employees(employee_code,first_name_th,last_name_th,status) values ('T015','ออก','จากระบบ','terminated'),('T016','ยัง','อยู่','terminated')`);
  await pg.exec(`update public.hr_db set data = jsonb_set(data, '{employees}', $$[
    {"empCode":"T001","fullName":"สมชาย ทดสอบ","status":"Active"},
    {"empCode":"T002","fullName":"สมหญิง ทดสอบ","status":"Inactive"},
    {"empCode":"T003","fullName":"พนักงาน หนึ่ง","status":"Active"},
    {"empCode":"T004","fullName":"พนักงาน สอง","status":"Inactive","endDate":"2026-11-15"},
    {"empCode":"T016","fullName":"ยัง อยู่","status":"Active"}]$$::jsonb) where id='main'`);
  const gone = await j(`select pm.annual_gone()`);
  ok('T004' in gone && 'T002' in gone && 'T015' in gone, 'gone: registry Inactive + pm terminated not in registry: ' + JSON.stringify(gone));
  ok(!('T003' in gone) && !('T016' in gone) && !('T001' in gone), 'registry Active wins over pm terminated');
  ov = await j(`select pm.annual_hr_overview()`);
  const r3 = ov.people.find(p => p.emp_code === 'T003'), r4 = ov.people.find(p => p.emp_code === 'T004');
  ok(r3.active === true && r3.evaluator_active === true && r3.evaluator2_active === false, 'T003 active, 2nd evaluator resigned: ' + JSON.stringify([r3.active, r3.evaluator_active, r3.evaluator2_active]));
  ok(r4.active === false && r4.end_date === '2026-11-15' && r4.evaluator_active === true && r4.evaluator2_active === null, 'T004 resigned with end date: ' + JSON.stringify([r4.active, r4.end_date, r4.evaluator2_active]));
  await as(U1);
  const mine = await j(`select pm.annual_my_items()`);
  ok(mine.some(i => i.emp_code === 'T003') && !mine.some(i => i.emp_code === 'T004'), 'evaluator no longer sees resigned person: ' + mine.map(i => i.emp_code));
  await as(UH, true);
  await pg.exec(`update public.hr_db set data = jsonb_set(data, '{employees,3,status}', '"Active"') where id='main'`);
  ok((await j(`select pm.annual_hr_overview()`)).people.find(p => p.emp_code === 'T004').active === true, 'set back to Active → returns');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
