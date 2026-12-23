/*
  ทดสอบ 20261222000200_ess_push.sql (แจ้งเตือน Web Push ในแอพพนักงาน) บน Postgres จำลอง (PGlite)
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node push.test.mjs
  ตรวจเฉพาะฝั่งฐานข้อมูล: สมัคร/ยกเลิก, คิวแจ้งเตือนเมื่อมีคำขอใหม่/ตัดสินแล้ว, ไม่แจ้งคนที่ไม่ได้สมัคร, ไม่แจ้งซ้ำ
  (การส่งจริงผ่าน Edge Function push-send ทดสอบกับเซิร์ฟเวอร์ push ปลอมใน push-send.test.mjs)
*/
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const box = { console }; box.window = box; vm.createContext(box);
['payroll/js/util.js', 'payroll/js/engine.js'].forEach((f) => vm.runInContext(read(f), box));
const { Engine: E, U } = box.PL;

const pg = new PGlite();
await pg.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, encrypted_password text, last_sign_in_at timestamptz);
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('email','t@example.test','iat', extract(epoch from now())::bigint + 10) $$;
  create table public.hr_db (id text primary key, data jsonb not null);
`);
const schema = read('payroll/supabase/001_plfl_schema.sql');
const grab = (src, re) => src.match(re)[0];
await pg.exec([
  grab(schema, /create table if not exists public\.plfl_profile \([\s\S]*?\n\);/),
  grab(schema, /create or replace function public\.plfl_role\(\)[\s\S]*?\$\$;/),
  grab(schema, /create or replace function public\.plfl_doc_class[\s\S]*?\$\$;/),
  grab(schema, /create or replace function public\.plfl_can_read[\s\S]*?\$\$;/),
  grab(schema, /create or replace function public\.plfl_can_write[\s\S]*?\$\$;/),
  grab(schema, /create table if not exists public\.plfl_doc \([\s\S]*?\n\);/),
  grab(schema, /create table if not exists public\.plfl_audit \([\s\S]*?\n\);/),
  grab(schema, /create or replace function public\.plfl_jdiff[\s\S]*?end \$\$;/),
  grab(schema, /create or replace function public\.plfl_doc_audit\(\)[\s\S]*?end \$\$;/),
  grab(schema, /create trigger plfl_doc_audit[\s\S]*?;/),
  grab(schema, /create table if not exists public\.plfl_activity \([\s\S]*?\n\);/),
].join('\n'));
const appr = read('appraisal_setup.sql');
await pg.exec([
  grab(appr, /create table if not exists public\.appr_accounts \([\s\S]*?\n\);/),
  grab(appr, /create or replace function public\.appr_account\(\)[\s\S]*?end \$\$;/),
].join('\n'));
await pg.exec(read('supabase/migrations/20261208000200_plfl_emp_pay_save.sql'));
await pg.exec(read('supabase/migrations/20261208000300_plfl_emp_setup.sql'));
await pg.exec(read('supabase/migrations/20261209000100_ess.sql'));
await pg.exec(`create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;`);
await pg.exec(read('supabase/migrations/20261210000200_ess_attachments.sql'));
await pg.exec(read('supabase/migrations/20261214000100_ess_payslip.sql'));
await pg.exec(read('supabase/migrations/20261214000200_ess_adj_overnight.sql'));
await pg.exec(read('supabase/migrations/20261214000300_ess_shift_change.sql'));
await pg.exec(read('supabase/migrations/20261214000400_ess_punch_anywhere.sql'));
await pg.exec(read('supabase/migrations/20261214000600_ess_punch_anywhere_by_employee.sql'));
await pg.exec(read('supabase/migrations/20261214000700_ess_payslip_preview.sql'));
await pg.exec(read('supabase/migrations/20261214000800_ess_payslip_tax.sql'));
await pg.exec(read('supabase/migrations/20261214000900_ess_payslip_company.sql'));
await pg.exec(read('supabase/migrations/20261214001000_ess_punch_quality.sql'));
await pg.exec(read('supabase/migrations/20261215000100_ess_punch_locked_period.sql'));
await pg.exec(`alter table public.hr_db add column updated_at timestamptz not null default now();
  create function public.appr_is_admin() returns boolean language sql stable as $$ select auth.uid() = '00000000-0000-0000-0000-000000000002'::uuid $$;`);
await pg.exec(`create schema pm;   -- ตารางผู้ประเมินประจำปีของ GrowTogether (ว่าง = ใช้ parentId/approvers ตามเดิม)
  create table pm.employees (id int primary key, employee_code text);
  create table pm.performance_plans (id int primary key, employee_id int, cycle_id int);
  create table pm.annual_people (plan_id int, evaluator_id int);
  create function pm.annual_cycle() returns int language sql as $$ select 1 $$;`);
await pg.exec(read('supabase/migrations/20261215000300_ess_approvers_from_annual.sql'));
await pg.exec(read('supabase/migrations/20261216000100_ess_punch_offline.sql'));
await pg.exec(read('supabase/migrations/20261216000200_ess_profile_and_pw_requests.sql'));
await pg.exec(read('supabase/migrations/20261216000300_ess_holidays_company.sql'));
await pg.exec(read('supabase/migrations/20261216000400_ess_week_template.sql'));
await pg.exec(read('supabase/migrations/20261216000500_ess_edit.sql'));
await pg.exec(read('supabase/migrations/20261216000600_ess_amend.sql'));
await pg.exec(read('supabase/migrations/20261221000100_ess_manpower.sql'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const j = async (sql, p) => Object.values((await pg.query(sql, p)).rows[0])[0];
const fails = async (sql, p) => { try { await pg.query(sql, p); return ''; } catch (e) { return e.message; } };
const put = (key, data) => pg.query('insert into public.plfl_doc (key,data) values ($1,$2::jsonb) on conflict (key) do update set data=excluded.data', [key, JSON.stringify(data)]);
const doc = async (key) => (await pg.query('select data, version from public.plfl_doc where key=$1', [key])).rows[0];
const as = (u) => pg.exec(`select set_config('request.uid','${u}',false)`);

const U1 = '00000000-0000-0000-0000-000000000001', UM = '00000000-0000-0000-0000-000000000002', UX = '00000000-0000-0000-0000-000000000003', UN = '00000000-0000-0000-0000-000000000004';
await pg.exec(`insert into auth.users (id) values ('${U1}'),('${UM}'),('${UX}'),('${UN}');
  insert into public.appr_accounts (user_id, emp_code, display_name, must_change, reset_at) values
    ('${U1}','T001','พนักงาน',false, now() - interval '1 day'), ('${UM}','M001','หัวหน้า',false, now() - interval '1 day'),
    ('${UX}','X001','คนอื่น',false, now() - interval '1 day'), ('${UN}','T002','ยังไม่เปลี่ยนรหัส',true, now() - interval '1 day')`);
await pg.query('insert into public.hr_db values ($1,$2::jsonb)', ['main', JSON.stringify({
  employees: [
    { empCode: 'T001', fullName: 'พนักงาน ทดสอบ', nickname: 'ที', parentId: 'M001', department: 'บัญชี', status: 'Active' },
    { empCode: 'T002', fullName: 'คนที่สอง', parentId: 'M001', status: 'Active' },
    { empCode: 'M001', fullName: 'หัวหน้า ทดสอบ', status: 'Active' },
    { empCode: 'X001', fullName: 'คนอื่น', parentId: 'Z', approvers: ['M001'], status: 'Active' },
  ],
  leaveEntitlementOverrides: [{ employeeCode: 'T001', year: +new Date().toISOString().slice(0, 4), leaveType: 'ลาพักร้อน', days: 10 }],
})]);
const today = (await pg.query(`select to_char(now() at time zone 'Asia/Bangkok','YYYY-MM-DD') d`)).rows[0].d;
const shift = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
await put('employees', { E1: { id: 'E1', code: 'T001', card: '', shift: 'O', pattern: 'OFFICE5' }, E2: { id: 'E2', code: 'M001' }, E3: { id: 'E3', code: 'X001' } });
await put('config', { shifts: [{ code: 'O', type: 'WORK', start: '08:30', end: '17:30' }, { code: 'OFF', type: 'OFF' }], holidays: [],
  leaveTypes: [{ code: 'SICK', name: 'ลาป่วย', quota: 30 }, { code: 'VACATION', name: 'ลาพักร้อน', quota: 6 }],
  settings: { cutoffDay: 0, sites: [{ name: 'สำนักงาน', lat: 13.7563, lng: 100.5018, radius: 200 }] } });
await put('meta', { seq: 10, counters: { LV: 4 } });
await put('requests', {});
await put('period:' + today.slice(0, 7), { stamps: {}, locked: false });

await pg.exec(read('supabase/migrations/20261221000100_ess_manpower.sql'));
await pg.exec(read('supabase/migrations/20261222000200_ess_push.sql').replace(/^create extension.*$/gm, ''));
await pg.exec(`grant usage on schema public to authenticated`).catch(() => {});

/* ---------- สมัครรับแจ้งเตือน ---------- */
const EP = (n) => 'https://push.example.test/send/' + n;
const sub = (n) => j('select public.ess_push_sub($1,$2,$3,$4)', [EP(n), 'p'.repeat(87), 'a'.repeat(22), 'UA-test']);
await as('');
ok((await fails('select public.ess_push_sub($1,$2,$3,$4)', [EP(0), 'p'.repeat(87), 'a'.repeat(22), 'x'])).includes('ไม่ใช่บัญชี'), 'anonymous cannot subscribe');
await as(U1);
ok((await fails('select public.ess_push_sub($1,$2,$3,$4)', ['http://insecure', 'p'.repeat(87), 'a'.repeat(22), 'x'])).includes('ไม่ถูกต้อง'), 'non-https endpoint refused');
ok((await sub(1)).ok, 'T001 subscribes');
await sub(1);
ok((await j(`select count(*)::int from public.push_subs where code='T001'`)) === 1, 'same endpoint is not duplicated');
for (let i = 2; i <= 7; i++) { await pg.exec(`select pg_sleep(0.01)`); await sub(i); }
ok((await j(`select count(*)::int from public.push_subs where code='T001'`)) === 5, 'max 5 devices per person');
await as(UM); await sub(20);
await as(U1);
ok((await j('select public.ess_push_unsub($1)', [EP(20)])).ok && (await j(`select count(*)::int from public.push_subs where code='M001'`)) === 1, 'cannot remove someone else’s device');

/* ---------- คิวแจ้งเตือน ---------- */
const outbox = async () => (await pg.query('select code, tag, title, body, url from public.push_outbox order by id')).rows;
const req = (k, d) => j('select public.ess_request($1,$2::jsonb)', [k, JSON.stringify(d)]);
const d1 = shift(today, 7);
await as(U1);
let r = await req('LEAVE', { date: d1, dateTo: shift(today, 8), leaveType: 'VACATION', reason: 'เที่ยว' });
let ob = await outbox();
ok(ob.length === 1 && ob[0].code === 'M001' && ob[0].title === 'มีคำขอรออนุมัติ' && ob[0].url === '/me/#approve' && ob[0].body.startsWith('ที · ลาพักร้อน '), 'approver gets a push for a new leave: ' + JSON.stringify(ob));
ob = null;
await as(UM);
await j(`select public.ess_decide('${r.request.id}', true, 'สนุกนะ')`);
ob = await outbox();
ok(ob.length === 2 && ob[1].code === 'T001' && ob[1].title === 'คำขอได้รับอนุมัติ' && ob[1].url === '/me/#leave' && ob[1].body.includes('โดย หัวหน้า ทดสอบ') && ob[1].body.includes('สนุกนะ'),
  'requester gets the approval with who + note: ' + JSON.stringify(ob[1]));
/* ไม่แจ้งซ้ำเมื่อบันทึกเอกสารเดิมอีกครั้ง */
await pg.query(`update public.plfl_doc set data = data where key = 'requests'`);
await pg.query(`update public.plfl_doc set data = data || '{"X":{"status":"APPROVED"}}'::jsonb where key = 'requests'`);
ok((await outbox()).length === 2, 'saving the doc again does not enqueue duplicates');
/* ไม่ปฏิเสธ → แจ้ง "ไม่ได้รับอนุมัติ" */
await as(U1);
const r2 = await req('OT', { date: today, start: '18:00', end: '20:00', reason: 'ปิดงบ' });
await as(UM);
await j(`select public.ess_decide('${r2.request.id}', false, 'งานไม่เร่ง')`);
ob = await outbox();
ok(ob.length === 4 && ob[3].title === 'คำขอไม่ได้รับอนุมัติ' && ob[3].body.startsWith('ทำงานล่วงเวลา (OT) '), 'rejection push: ' + JSON.stringify(ob[3]));
/* คนที่ไม่ได้สมัคร (X001) ไม่มีแถวในคิว แต่คำขอของ X001 ไปถึง M001 (ผู้อนุมัติ) */
await as(UX);
await req('LEAVE', { date: shift(today, 20), leaveType: 'SICK', reason: 'ป่วย' });
ob = await outbox();
ok(ob.length === 5 && ob[4].code === 'M001' && ob[4].body.startsWith('คนอื่น · ลาป่วย '), 'approver notified for a person who has no subscription: ' + JSON.stringify(ob[4]));
/* นำเข้าย้อนหลัง (createdAt เก่า / ตัดสินแล้วตั้งแต่ต้น) ต้องไม่แจ้ง */
const before = (await outbox()).length;
const old = new Date(Date.now() - 5 * 864e5).toISOString();
await pg.query(`update public.plfl_doc set data = data || $1::jsonb where key = 'requests'`, [JSON.stringify({
  OLD1: { id: 'OLD1', kind: 'LEAVE', e: 'E1', date: shift(today, -30), status: 'PENDING', createdAt: old },
  OLD2: { id: 'OLD2', kind: 'LEAVE', e: 'E1', date: shift(today, -30), status: 'APPROVED', createdAt: old, decidedAt: old } })]);
ok((await outbox()).length === before, 'old / already-decided imports are ignored');
/* เก็บแจ้งเตือนซ้ำด้วย tag เดียวกันไม่ได้ */
ok(!(await j(`select public.push_enqueue('T001', 'dec:${r.request.id}:APPROVED', 'x', 'y', '/me/')`)), 'same tag never queued twice');
ok(!(await j(`select public.push_enqueue('NOBODY', 'k1', 'x', 'y', '/me/')`)), 'no row for a person without a subscription');

/* ตัวส่งหยิบงานจากคิว: หยิบครั้งเดียว ไม่หยิบซ้ำภายใน 2 นาที ไม่เกิน 5 ครั้ง */
const c1 = (await pg.query('select * from public.push_claim(2)')).rows;
ok(c1.length === 2 && c1.every((x) => x.tries === 1 && x.claimed_at), 'claim takes at most n and counts the try');
const c2 = (await pg.query('select * from public.push_claim(50)')).rows;
ok(c2.length === (await outbox()).length - 2, 'a claimed row is not handed out again');
await pg.query(`update public.push_outbox set sent_at = now()`);
ok((await pg.query('select * from public.push_claim(50)')).rows.length === 0, 'sent rows are never claimed');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
