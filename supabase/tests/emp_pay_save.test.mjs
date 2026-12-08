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
  grab(/create or replace function public\.plfl_can_write[\s\S]*?\$\$;/),
  grab(/create table if not exists public\.plfl_doc \([\s\S]*?\n\);/),
  grab(/create table if not exists public\.plfl_audit \([\s\S]*?\n\);/),
  grab(/create or replace function public\.plfl_jdiff[\s\S]*?end \$\$;/),
  grab(/create or replace function public\.plfl_doc_audit\(\)[\s\S]*?end \$\$;/),
  grab(/create trigger plfl_doc_audit[\s\S]*?;/),
  grab(/create table if not exists public\.plfl_activity \([\s\S]*?\n\);/),
].join('\n'));
await pg.exec(read('supabase/migrations/20261208000200_plfl_emp_pay_save.sql'));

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
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
