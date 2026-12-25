/*
  ทดสอบ 20261225000500_plfl_emp_pay_list.sql บน Postgres จำลอง (PGlite) — ไม่แตะฐานข้อมูลจริง
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node emp_pay_list.test.mjs
*/
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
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
  grab(/create table if not exists public\.plfl_doc \([\s\S]*?\n\);/),
  grab(/create table if not exists public\.plfl_audit \([\s\S]*?\n\);/),
].join('\n'));
await pg.exec(read('supabase/migrations/20261225000500_plfl_emp_pay_list.sql'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const val = async (sql, p) => Object.values((await pg.query(sql, p)).rows[0])[0];
const as = (u) => pg.exec(`select set_config('request.uid','${u}',false)`);
const id = (n) => `00000000-0000-0000-0000-00000000000${n}`;
const roles = ['admin', 'hr', 'accountant', 'manager', 'pending'];
for (const [i, r] of roles.entries()) {
  await pg.exec(`insert into auth.users values ('${id(i + 1)}'); insert into public.plfl_profile (user_id,email,name,role) values ('${id(i + 1)}','${r}@example.test','${r}','${r}')`);
}
const put = (key, data) => pg.query('insert into public.plfl_doc (key,data) values ($1,$2::jsonb)', [key, JSON.stringify(data)]);
await put('employees', {
  E1: { code: 'T001', payType: 'M' }, E2: { code: 'T002', payType: 'D' }, E3: { code: 'T003' },
  E4: { code: 'T004', active: false }, E5: { code: 'T004', active: true }, E6: { code: 'T006' },
});
await put('pay_profiles', {
  E1: { salary: 20000, pay: { acct: '1112223334', taxId: '1234567890123' } }, E2: { salary: 400 }, E3: { salary: 0 },
  E4: { salary: 1 }, E5: { salary: 25000 },
});
const list = (codes) => val('select public.plfl_emp_pay_list($1::text[])', [codes]);
const ALL = ['T001', 'T002', 'T003', 'T004', 'T006', 'NOPE'];
const audits = () => val('select count(*)::int from public.plfl_audit');

await as('');
ok((await list(ALL)).denied && !(await list(ALL)).list, 'ไม่ได้ล็อกอิน → ไม่เห็น');
for (const i of [4, 5]) { await as(id(i)); const r = await list(ALL); ok(r.denied && !r.list, roles[i - 1] + ' → ไม่เห็น'); }
ok((await audits()) === 0, 'ถูกปฏิเสธ → ไม่มีประวัติเปิดดู');
for (const i of [1, 2, 3]) { await as(id(i)); ok((await list(ALL)).list?.T001?.salary === 20000, roles[i - 1] + ' → เห็น'); }
await as(id(2));
const r = await list(ALL);
ok(r.list.T002.payType === 'D' && r.list.T002.salary === 400, 'รายวัน');
ok(r.list.T003.salary === 0 && r.list.T003.payType === 'M', 'ยังไม่กรอกเงินเดือน = 0');
ok(r.list.T006.salary === 0, 'ไม่มีโปรไฟล์เงินเดือน = 0');
ok(r.list.T004.salary === 25000, 'รหัสซ้ำ → ใช้คนที่ยังใช้งาน');
ok(!('NOPE' in r.list), 'ไม่อยู่ในระบบเงินเดือน → ไม่ส่งกลับ');
ok(!/1112223334|1234567890123/.test(JSON.stringify(r)), 'ไม่มีบัญชี/เลขภาษีหลุดออกมา');
ok(Object.keys((await list(['T001'])).list).join() === 'T001', 'คืนเฉพาะรหัสที่ขอ');
ok(Object.keys((await list(null)).list).length === 0, 'ไม่ส่งรหัส → ว่าง');
ok((await audits()) === 3, 'บันทึกการเปิดดู 1 ครั้ง/ผู้ใช้/10 นาที');
ok((await val(`select path from public.plfl_audit where user_id='${id(2)}'`)) === 'ทะเบียนพนักงาน (5 คน)', 'ข้อความประวัติ');
ok(!(await val("select has_function_privilege('anon','public.plfl_emp_pay_list(text[])','execute')")), 'anon เรียกไม่ได้');
ok(await val("select has_function_privilege('authenticated','public.plfl_emp_pay_list(text[])','execute')"), 'authenticated เรียกได้');
console.log(`ผ่าน ${pass} · ไม่ผ่าน ${fail}`);
process.exit(fail ? 1 : 0);
