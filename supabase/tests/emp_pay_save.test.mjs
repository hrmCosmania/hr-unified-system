/*
  ทดสอบ 20261208000200_plfl_emp_pay_save.sql บน Postgres จำลอง (PGlite) ใช้ schema จริงของระบบเงินเดือน — ไม่แตะฐานข้อมูลจริง
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node emp_pay_save.test.mjs
  ผลการปรับอัตราเทียบกับ Pay.setRate ของระบบเงินเดือนตัวจริง (payroll/js)
*/
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const box = { console }; box.window = box; vm.createContext(box);
['payroll/js/util.js', 'payroll/js/engine.js', 'payroll/js/payroll.js'].forEach((f) => vm.runInContext(read(f), box));
const { Payroll: Pay, U } = box.PL;

const pg = new PGlite();
await pg.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql as $$ select '{"email":"t@example.test"}'::jsonb $$;
`);
const schema = read('payroll/supabase/001_plfl_schema.sql');
const grab = (re) => schema.match(re)[0];
await pg.exec([
  grab(/create table if not exists public\.plfl_profile \([\s\S]*?\n\);/),
  grab(/create or replace function public\.plfl_role\(\)[\s\S]*?\$\$;/),
  grab(/create or replace function public\.plfl_doc_class[\s\S]*?\$\$;/),
  grab(/create or replace function public\.plfl_can_read[\s\S]*?\$\$;/),
  grab(/create or replace function public\.plfl_can_write[\s\S]*?\$\$;/),
  grab(/create table if not exists public\.plfl_doc \([\s\S]*?\n\);/),
  grab(/create table if not exists public\.plfl_audit \([\s\S]*?\n\);/),
  grab(/create or replace function public\.plfl_jdiff[\s\S]*?end \$\$;/),
  grab(/create or replace function public\.plfl_doc_audit\(\)[\s\S]*?end \$\$;/),
  grab(/create trigger plfl_doc_audit[\s\S]*?;/),
  grab(/create table if not exists public\.plfl_activity \([\s\S]*?\n\);/),
].join('\n'));
await pg.exec('create table public.hr_db (id text primary key, data jsonb not null)');
await pg.exec(read('supabase/migrations/20261208000200_plfl_emp_pay_save.sql'));
await pg.exec(read('supabase/migrations/20261208000300_plfl_emp_setup.sql'));
await pg.exec(read('supabase/migrations/20261214000500_pc_fixed_day_off.sql'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const j = async (sql, p) => Object.values((await pg.query(sql, p)).rows[0])[0];
const fails = async (sql, p) => { try { await pg.query(sql, p); return ''; } catch (e) { return e.message; } };
const U1 = '00000000-0000-0000-0000-000000000001', U2 = '00000000-0000-0000-0000-000000000002';
const as = (u) => pg.exec(`select set_config('request.uid','${u}',false)`);
await pg.exec(`insert into auth.users values ('${U1}'),('${U2}');
  insert into public.plfl_profile (user_id,email,name,role) values ('${U1}','a@example.test','HR ทดสอบ','hr'),('${U2}','m@example.test','หัวหน้า','manager')`);
const start = { salary: 20000, rates: [], pay: { recur: {}, sso: true, pvd: 0, taxId: '', bank: '', acct: '', extra: 'keep' } };
const put = (key, data) => pg.query('insert into public.plfl_doc (key,data) values ($1,$2::jsonb) on conflict (key) do update set data=excluded.data', [key, JSON.stringify(data)]);
await put('employees', { E1: { id: 'E1', code: 'T001' }, E2: { id: 'E2', code: 'T002' } });
await put('pay_profiles', { E1: start, E2: { salary: 30000, pay: {} } });
await put('pay_config', { items: [{ code: 'POS', mode: 'RECUR' }, { code: 'BONUS', mode: 'ONCE' }], configSeq: 3 });
await put('meta', { seq: 7 });

const doc = async (key) => (await pg.query('select data, version from public.plfl_doc where key=$1', [key])).rows[0];
const prof = async () => (await doc('pay_profiles')).data.E1;
const save = async (patch, base, code = 'T001') => j('select public.plfl_emp_pay_save($1,$2::jsonb,$3::jsonb)', [code, JSON.stringify(base ?? (await prof())), JSON.stringify(patch)]);

await as(U2);
ok((await save({ salary: 99999, rateFrom: '2026-12-01' })).denied, 'manager denied');
await as('');
ok((await save({ salary: 99999, rateFrom: '2026-12-01' })).denied, 'anonymous denied');
await as(U1);
ok((await save({ salary: 1 }, {}, 'NOPE')).missing, 'unknown code');
ok((await save({ pay: { bank: 'x' } }, { salary: 1 })).conflict, 'stale base → conflict');
ok((await prof()).salary === 20000, 'nothing written on denied/conflict');

let r = await save({ pay: { recur: { POS: 1500.456, BONUS: 9, ZZ: 1, }, pvd: 40, parents: 9, taxId: '1-2345-67890-12-1', bank: ' KBank ', acct: '123-4', sso: false } });
let p = await prof();
ok(r.ok, 'save pay fields');
ok(JSON.stringify(p.pay.recur) === '{"POS":1500.46}', 'recur limited to RECUR items: ' + JSON.stringify(p.pay.recur));
ok(p.pay.pvd === 15 && p.pay.parents === 4, 'pvd/parents capped');
ok(p.pay.taxId === '1234567890121' && p.pay.bank === 'KBank' && p.pay.sso === false && p.pay.extra === 'keep', 'values stored, other keys kept');
ok((await doc('pay_config')).data.configSeq === 8 && (await doc('meta')).data.seq === 8, 'open runs marked stale');
ok((await doc('pay_profiles')).version === 2, 'version bumped');
ok((await doc('pay_profiles')).data.E2.salary === 30000, 'other employee untouched');
ok((await save({ pay: { bank: 'KBank' } })).unchanged, 'no-op does not write');
ok((await fails('select public.plfl_emp_pay_save($1,$2::jsonb,$3::jsonb)', ['T001', JSON.stringify(await prof()), '{"pay":{"taxId":"1234567890123"}}'])).includes('ไม่ถูกต้อง'), 'bad check digit');
ok(U.taxIdValid('1234567890121'), 'check digit agrees with payroll app');
for (const [patch, msg] of [['{"salary":25000}', 'วันที่'], ['{"salary":0}', 'มากกว่า 0'], ['{"pay":{"pvd":-1}}', 'ติดลบ'], ['{"pay":{"role":"admin"}}', 'ไม่รองรับ']])
  ok((await fails('select public.plfl_emp_pay_save($1,$2::jsonb,$3::jsonb)', ['T001', JSON.stringify(await prof()), patch])).includes(msg), 'rejects ' + patch);

// ประวัติอัตรา: ปรับตามลำดับ ย้อนแทรก และแก้วันเดิม ต้องได้ผลเท่ากับ Pay.setRate
const js = { salary: 20000, rates: [] };
for (const [salary, from, note] of [[22000, '2026-03-01', 'a'], [25000, '2026-09-01', 'b'], [23000, '2026-06-01', 'c'], [23500, '2026-06-01', 'd'], [21000, '2026-01-01', 'e']]) {
  Pay.setRate(js, salary, from, note);
  await save({ salary, rateFrom: from, note });
  p = await prof();
  const strip = (l) => JSON.stringify(l.map((h) => [h.from, Number(h.old), Number(h.salary), h.note]));
  ok(p.salary === js.salary && strip(p.rates) === strip(js.rates), `rate ${salary}@${from}: sql ${p.salary} ${strip(p.rates)} js ${js.salary} ${strip(js.rates)}`);
}
ok((await j(`select count(*)::int from public.plfl_audit where doc='pay_profiles' and user_name='HR ทดสอบ'`)) > 0, 'field audit written');
ok((await j(`select count(*)::int from public.plfl_activity where detail='T001'`)) > 0, 'activity written');

/* ---------- การจ้างและกะ ---------- */
await put('employees', { E1: { id: 'E1', code: 'T001', card: '', shift: 'D', pattern: 'SIX', team: 'A', payType: 'M', name: 'x' }, E2: { id: 'E2', code: 'T002', card: '555' } });
await put('config', { shifts: [{ code: 'D', type: 'WORK' }, { code: 'N', type: 'WORK' }, { code: 'OFF', type: 'OFF' }], depts: ['A'], settings: { cutoffDay: 25 } });
await put('period:2026-11', { stamps: { x: 1 }, locked: false });
const empBase = async () => (await doc('employees')).data.E1;
const setup = async (emp, base) => save({ emp, empBase: base ?? (await empBase()) });
const profVer = (await doc('pay_profiles')).version;
r = await setup({ payType: 'D', card: ' 777 ', shift: 'N', pattern: 'ROTATE', team: 'B' });
let em = await empBase();
ok(r.ok && em.payType === 'D' && em.card === '777' && em.shift === 'N' && em.pattern === 'ROTATE' && em.team === 'B' && em.name === 'x', 'employment setup saved: ' + JSON.stringify(em));
ok((await doc('pay_profiles')).version === profVer, 'pay profile untouched by employment-only change');
const sq = (await doc('meta')).data.seq;
ok((await doc('period:2026-11')).data.stamps.config === sq && (await doc('period:2026-11')).data.stamps.x === 1 && (await doc('pay_config')).data.configSeq === sq, 'periods + runs marked stale');
ok((await setup({ shift: 'D' }, { shift: 'D' })).conflict, 'stale employment base → conflict');
for (const [emp, msg] of [[{ shift: 'OFF' }, 'ไม่พบกะ'], [{ card: '555' }, 'ซ้ำ'], [{ payType: 'X' }, 'ไม่ถูกต้อง'], [{ name: 'hack' }, 'ไม่รองรับ']])
  ok((await fails('select public.plfl_emp_pay_save($1,$2::jsonb,$3::jsonb)', ['T001', JSON.stringify(await prof()), JSON.stringify({ emp, empBase: await empBase() })])).includes(msg), 'rejects ' + JSON.stringify(emp));
await pg.exec(`update public.plfl_profile set role='accountant' where user_id='${U2}'`);
await as(U2);
ok((await setup({ shift: 'D' })).denied_emp && (await empBase()).shift === 'N', 'accountant cannot change employment');
ok((await save({ pay: { bank: 'SCB' } })).ok, 'accountant can still edit pay');

/* ---------- เพิ่มพนักงานจากฐานข้อมูล HR ---------- */
const add = (c) => j('select public.plfl_emp_add($1)', [c]);
await pg.query('insert into public.hr_db values ($1,$2::jsonb)', ['main', JSON.stringify({ employees: [
  { empCode: 'T009', fullName: 'ใหม่ ทดสอบ', department: 'บัญชี', position: 'จนท.', company: 'cmn', startDate: '05/03/2568', status: 'Active' },
  { empCode: 'T010', fullName: 'ออกแล้ว', status: 'Inactive' }] })]);
ok((await add('T009')).denied, 'accountant cannot add employee');
await as(U1);
ok((await add('ZZZ')).not_in_hr && (await add('T010')).inactive, 'unknown / inactive refused');
ok((await add('t009')).ok, 'added');
const neu = (await doc('employees')).data.E0003;
const box2 = { employees: [], depts: [], shifts: [{ code: 'D', type: 'WORK' }] };
vm.runInContext(read('payroll/js/store.js'), box);
box.PL.Store.syncEmployees(box2, [{ emp_code: 'T009', name: 'ใหม่ ทดสอบ', department: 'บัญชี', position: 'จนท.', company: 'cmn', hire_date: '2025-03-05' }]);
const { id: _a, salary: _s, ...want } = box2.employees[0];
const { id: _b, ...got } = neu;
const sorted = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
ok(sorted(got) === sorted(want), `same record as payroll sync: ${sorted(got)} vs ${sorted(want)}`);
ok((await doc('pay_profiles')).data.E0003.salary === 0 && (await doc('config')).data.depts.includes('บัญชี'), 'profile + department created');
ok((await add('T009')).unchanged, 'adding twice does nothing');

/* ---------- รายการประจำงวด ---------- */
await put('pay_config', { configSeq: 1, stamps: {}, inputs: {}, items: [{ code: 'SAL', kind: 'EARN', sys: true }, { code: 'BONUS', kind: 'EARN', mode: 'ONCE', name: 'โบนัส' }, { code: 'ADV', kind: 'DED', mode: 'ONCE' }] });
await put('pay_run:2026-10', { status: 'APPROVED', rows: [] });
const wr = (pk, a, rm = null, code = 'T001') => j('select public.plfl_emp_input_write($1,$2,$3::jsonb,$4)', [code, pk, a && JSON.stringify(a), rm]);
const cfgNow = async () => (await doc('pay_config')).data;
ok((await wr('2026-10', { code: 'BONUS', amount: 100 })).closed, 'closed period refused');
ok((await wr('2026-12', { code: 'BONUS', amount: 5000.555, note: ' ปลายปี ', taxable: true })).ok, 'bonus added');
ok((await wr('2026-12', { code: 'ADV', amount: 300, taxable: true })).ok, 'deduction added');
let c = await cfgNow();
ok(JSON.stringify(c.inputs['2026-12'].map((x) => [x.id, x.e, x.code, x.amount, x.note, x.taxable])) === JSON.stringify([['PI-0001', 'E1', 'BONUS', 5000.56, 'ปลายปี', undefined], ['PI-0002', 'E1', 'ADV', 300, '', true]]), 'records like payroll app: ' + JSON.stringify(c.inputs));
ok(c.stamps['2026-12'] === (await doc('meta')).data.seq && c.configSeq === 1, 'only that period stale');
for (const a of [{ code: 'SAL', amount: 1 }, { code: 'BONUS', amount: 0 }, { code: 'BONUS', amount: '9' }])
  ok((await fails('select public.plfl_emp_input_write($1,$2,$3::jsonb,null)', ['T001', '2026-12', JSON.stringify(a)])) !== '', 'rejects ' + JSON.stringify(a));
let list = await j('select public.plfl_emp_inputs($1)', ['T001']);
ok(list.inputs.length === 2 && list.inputs[0].pk === '2026-12' && list.items.length === 2 && list.cutoff === 25 && list.closed[0] === '2026-10', 'list: ' + JSON.stringify(list));
ok((await wr('2026-12', null, 'PI-0001', 'T002')).conflict, 'cannot delete another employee entry');
ok((await wr('2026-12', null, 'PI-0001')).ok && (await cfgNow()).inputs['2026-12'].length === 1, 'deleted');
await pg.exec(`update public.plfl_profile set role='manager' where user_id='${U2}'`);
await as(U2);
ok((await wr('2026-12', { code: 'BONUS', amount: 1 })).denied && (await j('select public.plfl_emp_inputs($1)', ['T001'])).denied, 'manager denied');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
