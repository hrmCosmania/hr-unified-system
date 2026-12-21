/*
  ทดสอบ 20261209000100_ess.sql (แอพพนักงาน) บน Postgres จำลอง (PGlite) — ไม่แตะฐานข้อมูลจริง
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node ess.test.mjs
  ข้อมูลที่เขียนลงระบบเงินเดือนตรวจกับโค้ดจริงของแอพเงินเดือน (payroll/js: E.reqIndex, E.leaveDays, U.periodOf)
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

/* ---------- สิทธิ์ ---------- */
await as('');
ok((await fails('select public.ess_me()')).includes('ไม่ใช่บัญชี'), 'anonymous refused');
await as(UN);
ok((await fails('select public.ess_me()')).includes('เปลี่ยนรหัสผ่าน'), 'must change password first');
await as(U1);
let me = await j('select public.ess_me()');
ok(me.code === 'T001' && me.inPayroll && me.emp.shift === 'O' && me.manager.code === 'M001' && me.teamSize === 0, 'me: ' + JSON.stringify({ code: me.code, m: me.manager, t: me.teamSize }));
ok(me.quotaOverride['ลาพักร้อน'] === 10 && me.sites.length === 1 && me.today === today, 'quota override + sites');

/* ---------- ลงเวลา ---------- */
let r = await j('select public.ess_punch(13.7600, 100.5018, 10)');            // ~410 m
ok(r.outside && r.distance > 380 && r.distance < 440, 'outside radius refused: ' + JSON.stringify(r));
ok(!(await doc('punches:' + today.slice(0, 7))), 'nothing written when outside');
r = await j('select public.ess_punch(13.7570, 100.5020, 15)');               // ~80 m
ok(r.ok && r.site === 'สำนักงาน' && r.distance < 120, 'punch inside: ' + JSON.stringify(r));
let pd = await doc('punches:' + today.slice(0, 7));
ok(pd.data.length === 1 && pd.data[0].c === 'T001' && pd.data[0].src === 'app' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(pd.data[0].t), 'punch record: ' + JSON.stringify(pd.data[0]));
ok((await doc('period:' + today.slice(0, 7))).data.stamps.punches === 11 && (await doc('meta')).data.seq === 11, 'period marked: punches changed');
ok((await j('select public.ess_punch(13.7570, 100.5020, 15)')).duplicate && (await doc('punches:' + today.slice(0, 7))).data.length === 1, 'double tap ignored');
const ix = E.idx({ shifts: [], holidays: [], leaveTypes: [], employees: [{ id: 'E1', code: 'T001', card: '' }] });
ok(E.resolveCode(ix, pd.data[0].c) === 'E1', 'payroll matches the punch to the employee');
me = await j('select public.ess_me()');
ok(me.punches.length === 1, 'my punches listed');

/* ---------- คำขอ ---------- */
const req = (k, d) => j('select public.ess_request($1,$2::jsonb)', [k, JSON.stringify(d)]);
const d1 = shift(today, 7), d2 = shift(today, 9);
r = await req('LEAVE', { date: d1, dateTo: d2, leaveType: 'VACATION', reason: 'เที่ยว', part: 'AM' });
ok(r.ok && r.request.id === 'LV-0005' && r.request.part === 'FULL' && r.request.status === 'PENDING', 'leave created: ' + JSON.stringify(r.request));
ok((await fails('select public.ess_request($1,$2::jsonb)', ['LEAVE', JSON.stringify({ date: d2, dateTo: d2, leaveType: 'SICK' })])).includes('อยู่แล้ว'), 'overlapping leave refused');
ok((await fails('select public.ess_request($1,$2::jsonb)', ['LEAVE', JSON.stringify({ date: d2, leaveType: 'NOPE' })])).includes('ไม่พบประเภท'), 'unknown leave type refused');
r = await req('OT', { date: today, start: '18:00', end: '01:00', reason: 'ปิดงบ' });
ok(r.request.id === 'OT-0001' && r.request.otStart === today + ' 18:00' && r.request.otEnd === shift(today, 1) + ' 01:00', 'overnight OT: ' + JSON.stringify(r.request));
ok((await fails('select public.ess_request($1,$2::jsonb)', ['ADJ', JSON.stringify({ date: today, inT: '08:30' })])).includes('เหตุผล'), 'adjust needs reason');
{
  // กะข้ามเที่ยงคืน: เวลาหลังเที่ยงคืนเป็นวันถัดไป แม้กรอกแค่เวลาออก
  const conf0 = (await doc('config')).data, d2 = shift(today, -2), d3 = shift(today, -1);
  const meta0 = (await doc('meta')).data, reqs0 = (await doc('requests')).data;
  await put('config', { ...conf0, shifts: [...conf0.shifts, { code: 'N', type: 'WORK', start: '20:00', end: '05:00' }] });
  await put('roster', { ['E1|' + d2]: 'N' });
  const adj = async (o) => { const q = (await req('ADJ', { date: d2, reason: 'ลืมสแกน', ...o })).request; return [q.adjIn, q.adjOut]; };
  const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' ได้ ' + JSON.stringify(a));
  eq(await adj({ outT: '05:00' }), ['', d3 + ' 05:00'], 'night shift: out only → next day');
  eq(await adj({ outT: '23:00' }), ['', d2 + ' 23:00'], 'night shift: left before midnight stays');
  eq(await adj({ inT: '19:55', outT: '05:00' }), [d2 + ' 19:55', d3 + ' 05:00'], 'night shift: in and out');
  eq(await adj({ inT: '00:30', outT: '05:00' }), [d3 + ' 00:30', d3 + ' 05:00'], 'night shift: both after midnight');
  await put('roster', { ['E1|' + d2]: 'O' });
  eq(await adj({ outT: '17:30' }), ['', d2 + ' 17:30'], 'day shift: out only same day');
  eq(await adj({ outT: '02:00' }), ['', d3 + ' 02:00'], 'day shift: out after midnight (OT) → next day');
  await put('roster', { ['E1|' + d2]: 'OFF' });
  eq(await adj({ inT: '08:30' }), [d2 + ' 08:30', ''], 'off day uses regular shift');
  await put('config', conf0); await put('roster', {}); await put('meta', meta0); await put('requests', reqs0);
}
r = await req('ADJ', { date: today, inT: '08:30', outT: '17:30', reason: 'ลืมสแกน' });
ok(r.request.id === 'AJ-0001' && r.request.adjIn === today + ' 08:30' && r.request.adjOut === today + ' 17:30', 'adjust: ' + JSON.stringify(r.request));
const reqs = (await doc('requests')).data;
ok(Object.keys(reqs).join() === 'AJ-0001,LV-0005,OT-0001' && (await doc('meta')).data.counters.LV === 5, 'stored like the payroll app');
const lv = reqs['LV-0005'];
ok(E.reqDates(lv).length === 3 && E.leaveDays({ roster: {} }, lv, { shifts: {} }) >= 2, 'payroll can read the leave');

/* ---------- ยกเลิก / อนุมัติ ---------- */
await as(UX);
ok((await fails(`select public.ess_cancel('LV-0005')`)).includes('ไม่พบ'), 'cannot cancel someone else');
ok((await fails(`select public.ess_decide('LV-0005', true, '')`)).includes('ไม่ใช่หัวหน้า'), 'non-manager cannot approve');
await as(UM);
me = await j('select public.ess_me()');
ok(me.teamSize === 3 && me.pendingApprovals === 3, 'manager sees team (incl. approvers[]) + pending: ' + me.teamSize + '/' + me.pendingApprovals);
let team = await j('select public.ess_team()');
ok(team.members.length === 3 && team.requests.length === 3 && team.requests[0].name === 'พนักงาน ทดสอบ' && team.requests[0].code === 'T001', 'team list');
r = await j(`select public.ess_decide('OT-0001', true, 'ok')`);
ok(r.ok && r.request.status === 'APPROVED' && r.request.decidedBy === 'หัวหน้า ทดสอบ', 'approved');
ok((await j(`select public.ess_decide('OT-0001', false, '')`)).conflict, 'second decision refused');
await j(`select public.ess_decide('AJ-0001', false, 'ไม่ตรงกล้อง')`);
await as(U1);
ok((await j(`select public.ess_cancel('OT-0001')`)).conflict, 'cannot cancel decided');
ok((await j(`select public.ess_cancel('LV-0005')`)).ok, 'cancelled own pending');
const after = (await doc('requests')).data;
ok(after['LV-0005'].status === 'CANCELLED' && after['AJ-0001'].status === 'REJECTED' && after['OT-0001'].status === 'APPROVED', 'statuses');
const I = E.reqIndex({ requests: Object.values(after) });
ok(!Object.keys(I.pending).length && Object.keys(I.OT).length === 1 && !Object.keys(I.LEAVE).length, 'payroll ignores cancelled/rejected: ' + JSON.stringify(Object.keys(I.pending)));
ok(E.leaveUsed({ requests: Object.values(after), roster: {}, shifts: [], holidays: [], leaveTypes: [], employees: [] }, 'E1', +d1.slice(0, 4), 'VACATION') === 0, 'cancelled leave not counted as used');

/* ---------- รอบที่ล็อก ---------- */
await put('period:' + today.slice(0, 7), { stamps: {}, locked: true });
ok((await j('select public.ess_punch(13.7570, 100.5020, 15)')).ok, 'locked period: punch still recorded');
ok((await fails('select public.ess_request($1,$2::jsonb)', ['ADJ', JSON.stringify({ date: today, inT: '08:00', reason: 'x' })])).includes('ส่งให้ฝ่ายเงินเดือนแล้ว'), 'locked period: request refused');
ok((await j(`select public.plfl_period_of('2026-12-26', 25)`)) === U.periodOf('2026-12-26', 25) && (await j(`select public.plfl_period_of('2026-12-25', 25)`)) === U.periodOf('2026-12-25', 25), 'period math agrees with payroll');

/* ---------- ไม่มีจุดลงเวลา ---------- */
await put('period:' + today.slice(0, 7), { stamps: {}, locked: false });
const cfg = (await doc('config')).data; cfg.settings.sites = []; await put('config', cfg);
ok((await fails('select public.ess_punch(13.7570, 100.5020, 15)')).includes('ยังไม่ได้ตั้งจุด'), 'no sites configured');
ok((await j(`select count(*)::int from public.plfl_activity where action like '%แอพพนักงาน%'`)) >= 4, 'activity logged');


/* ---------- แนบรูปประกอบคำขอ ---------- */
await as(U1);
await pg.exec(`insert into storage.objects (bucket_id, name) values ('ess-attachments','T001/a1.jpg'),('ess-attachments','T001/a2.jpg'),('ess-attachments','T001/a3.jpg'),('ess-attachments','T001/a4.jpg'),('ess-attachments','X001/b1.jpg')`);
const dA = shift(today, 20);
r = await req('LEAVE', { date: dA, dateTo: dA, leaveType: 'SICK', reason: 'ไข้', files: ['T001/a1.jpg', 'T001/a2.jpg'] });
ok(r.ok && JSON.stringify(r.request.files) === '["T001/a1.jpg","T001/a2.jpg"]', 'files stored on the request: ' + JSON.stringify(r.request.files));
ok(JSON.stringify((await doc('requests')).data[r.request.id].files) === '["T001/a1.jpg","T001/a2.jpg"]', 'files saved in the payroll requests doc');
ok((await j('select public.ess_me()')).requests.find((x) => x.id === r.request.id).files.length === 2, 'my requests include the files');
r = await req('OT', { date: shift(today, 21), start: '18:00', end: '20:00', reason: 'งานด่วน' });
ok(!('files' in r.request), 'no files key when none attached');
ok((await fails('select public.ess_request($1,$2::jsonb)', ['OT', JSON.stringify({ date: shift(today, 22), start: '18:00', end: '20:00', files: ['T001/a1.jpg', 'T001/a2.jpg', 'T001/a3.jpg', 'T001/a4.jpg'] })])).includes('ไม่เกิน 3'), 'more than 3 files refused');
ok((await fails('select public.ess_request($1,$2::jsonb)', ['OT', JSON.stringify({ date: shift(today, 22), start: '18:00', end: '20:00', files: ['X001/b1.jpg'] })])).includes('รูปแนบไม่ถูกต้อง'), "someone else's file refused");
ok((await fails('select public.ess_request($1,$2::jsonb)', ['OT', JSON.stringify({ date: shift(today, 22), start: '18:00', end: '20:00', files: ['T001/missing.jpg'] })])).includes('รูปแนบไม่ถูกต้อง'), 'file that was never uploaded refused');
ok((await fails('select public.ess_request($1,$2::jsonb)', ['OT', JSON.stringify({ date: shift(today, 22), start: '18:00', end: '20:00', files: ['T001/../x.jpg'] })])).includes('รูปแนบไม่ถูกต้อง'), 'path tricks refused');
ok((await fails('select public.ess_request($1,$2::jsonb)', ['OT', JSON.stringify({ date: shift(today, 22), start: '18:00', end: '20:00', files: ['T001/a3.exe'] })])).includes('รูปแนบไม่ถูกต้อง'), 'non-image refused');
/* ฟังก์ชันตรวจสิทธิ์ของ Storage (policy เรียกใช้) */
ok(await j(`select public.ess_att_can_write('T001/new.jpg')`) === true && await j(`select public.ess_att_can_write('X001/new.jpg')`) === false, 'upload only into own folder');
ok(await j(`select public.ess_att_can_write('T001/new.gif')`) === false, 'upload only images');
ok(await j(`select public.ess_att_can_read('T001/a1.jpg')`) === true && await j(`select public.ess_att_can_read('X001/b1.jpg')`) === false, 'read own, not others');
ok(await j(`select public.ess_att_can_delete('T001/a1.jpg')`) === false && await j(`select public.ess_att_can_delete('T001/a3.jpg')`) === true, 'cannot delete a file already attached to a request');
await as(UM);
ok(await j(`select public.ess_att_can_read('T001/a1.jpg')`) === true && await j(`select public.ess_att_can_read('X001/b1.jpg')`) === true, 'manager reads reports files (incl. approvers[])');
ok(await j(`select public.ess_att_can_write('T001/new.jpg')`) === false, 'manager cannot upload into an employee folder');
await as(UN);
ok(await j(`select public.ess_att_can_write('T002/new.jpg')`) === false, 'must change password first');
await as(UX);
ok(await j(`select public.ess_att_can_read('T001/a1.jpg')`) === false, 'unrelated employee cannot read');

/* ---------- คุณภาพการลงเวลา: GPS คลาดเคลื่อน / รูปถ่าย ---------- */
{
  await as(U1);
  const setS = async (o) => { const c0 = (await doc('config')).data; c0.settings = { ...c0.settings, ...o }; await put('config', c0); };
  await setS({ sites: [{ name: 'สำนักงาน', lat: 13.7563, lng: 100.5018, radius: 200 }] });
  const near = 'select public.ess_punch(13.7570, 100.5020, $1, $2)';
  const w = await j(near, [250, null]);
  ok(w.weak === true && +w.acc === 250 && +w.max === 100, 'GPS accuracy worse than default 100 m is refused: ' + JSON.stringify(w));
  ok((await j(near, [0, null])).weak === true, 'accuracy 0 (typical of fake GPS apps) is refused');
  await setS({ punchSelfie: true });
  ok((await j(near, [15, null])).needPhoto === true, 'selfie required when HR turns it on');
  ok((await fails(near, [15, 'X001/11111111-1111-1111-1111-111111111111.jpg'])).includes('รูปไม่ถูกต้อง'), "cannot use another employee's photo path");
  const okPhoto = 'T001/11111111-1111-1111-1111-111111111111.jpg';
  await put('punches:' + today.slice(0, 7), []);
  const pr = await j(near, [15, okPhoto]);
  ok(pr.ok === true, 'punch with own photo accepted');
  const pun = (await doc('punches:' + today.slice(0, 7))).data;
  ok(pun[pun.length - 1].photo === okPhoto, 'photo path stored on the punch');
  await setS({ punchSelfie: false, punchMaxAcc: 0 });
  await put('punches:' + today.slice(0, 7), []);
  ok((await j(near, [900, null])).ok === true, 'maxAcc 0 turns the GPS accuracy check off');
  await put('punches:' + today.slice(0, 7), []);
  await setS({ punchMaxAcc: undefined });
}
/* ---------- สลิปเงินเดือน ---------- */
await as(U1);
const eidT = (await j('select public.ess_ctx()')).eid, eidX = (await (async () => { await as(UX); return (await j('select public.ess_ctx()')).eid; })());
const slipRow = (e, name, net) => ({ e, code: e === eidT ? 'T001' : 'X001', name, dept: 'บัญชี', position: 'เจ้าหน้าที่', bank: 'KBank', acct: '123-4-56789-0',
  earn: [{ code: 'BASE', name: 'เงินเดือน', amount: net + 500 }], deductions: [{ code: 'SSO', name: 'ประกันสังคม', amount: 500 }],
  gross: net + 500, totalDed: 500, net, tax: 100, taxIncome: net + 500, taxCalc: { method: 'ANNUAL12', regular: net + 500, irregular: 0, allowances: 90000, annualNet: 50000, annualTax: 1200, irrTax: 0, pending: ['x'], secret: 1 }, sso: 500, pvd: 0, time: { sched: 22, present: 22, absent: 0, leaveDays: 0 } });
const mkRun = (pk, status, payDate, base) => put('pay_run:' + pk, { pk, status, payDate, rows: [slipRow(eidT, 'พนักงาน ทดสอบ', base), slipRow(eidX, 'คนอื่น', base * 2)] });
await mkRun('2026-08', 'APPROVED', shift(today, -40), 10000);
await mkRun('2026-09', 'APPROVED', shift(today, -10), 11000);
await mkRun('2026-10', 'APPROVED', shift(today, 5), 12000);   // ยังไม่ถึงวันจ่าย
await mkRun('2026-11', 'DRAFT', shift(today, -1), 13000);     // ยังไม่ปิดงวด
await as(U1);
const lst = await j('select public.ess_payslips()');
ok(lst.length === 2 && lst[0].pk === '2026-09' && lst[1].pk === '2026-08', 'payslip list: only approved runs already paid, newest first: ' + JSON.stringify(lst.map((x) => x.pk)));
ok(+lst[0].net === 11000, 'payslip list shows my own net');
const sl = await j(`select public.ess_payslip('2026-09')`);
ok(sl.name === 'พนักงาน ทดสอบ' && +sl.net === 11000 && sl.earn.length === 1 && sl.deductions.length === 1, 'payslip detail is mine');
ok(sl.tax && +sl.tax.tax === 100 && sl.tax.method === 'ANNUAL12' && +sl.tax.annualTax === 1200 && !('secret' in sl.tax) && !('pending' in sl.tax), 'tax breakdown is passed through (whitelisted keys only): ' + JSON.stringify(sl.tax));
ok(sl.company && typeof sl.company === 'object' && 'name' in sl.company && 'taxId' in sl.company, 'payslip carries company name / tax id: ' + JSON.stringify(sl.company));
ok(sl.acct === '•••-•-•••89-0', 'bank account masked the same way as Payroll: ' + sl.acct);
ok(+sl.ytd.months === 2 && +sl.ytd.net === 21000 && +sl.ytd.tax === 200, 'year-to-date counts approved runs up to this period: ' + JSON.stringify(sl.ytd));
ok(!JSON.stringify(sl).includes('คนอื่น') && !JSON.stringify(lst).includes('22000'), 'no other employee data in the payslip');
ok((await fails(`select public.ess_payslip('2026-10')`)).includes('ยังไม่มีสลิป'), 'payslip hidden before pay date');
ok((await fails(`select public.ess_payslip('2026-11')`)).includes('ยังไม่มีสลิป'), 'payslip hidden until period is approved');
ok((await fails(`select public.ess_payslip('2026-07')`)).includes('ยังไม่มีสลิป'), 'no run = no payslip');
ok((await fails(`select public.ess_payslip('x; drop table')`)).includes('งวดไม่ถูกต้อง'), 'bad period rejected');
ok(/^2026-09-01/.test(sl.start) && /^2026-09-30/.test(sl.end), 'period range without cutoff: ' + sl.start + ' – ' + sl.end);
const cfgP = (await doc('config')).data; cfgP.settings.cutoffDay = 25; await put('config', cfgP);
const sc = await j(`select public.ess_payslip('2026-09')`);
ok(/^2026-08-26/.test(sc.start) && /^2026-09-25/.test(sc.end), 'period range with cutoff 25: ' + sc.start + ' – ' + sc.end);
await as(UX);
const lx = await j('select public.ess_payslips()');
ok(+lx[0].net === 22000 && !JSON.stringify(lx).includes('11000'), 'another employee sees only their own slip');
await as(UN);
ok((await fails('select public.ess_payslips()')).includes('เปลี่ยนรหัสผ่าน'), 'must change password first');
await as('');
ok((await fails('select public.ess_payslips()')).length > 0, 'not signed in is refused');
/* ---------- สลิปร่างก่อนปิดงวด (HR เปิดเป็นรายงวด) ---------- */
await as(U1);
await put('pay_run:2026-12', { pk: '2026-12', status: 'DRAFT', payDate: shift(today, 20), essPreview: true, rows: [slipRow(eidT, 'พนักงาน ทดสอบ', 14000), slipRow(eidX, 'คนอื่น', 28000)] });
const lp = await j('select public.ess_payslips()');
ok(lp.length === 3 && lp[0].pk === '2026-12' && lp[0].preview === true && lp[1].preview === false, 'preview run listed, flagged preview, approved runs are not: ' + JSON.stringify(lp.map((x) => [x.pk, x.preview])));
ok(!lp.some((x) => x.pk === '2026-11'), 'draft without the HR switch stays hidden');
const sp = await j(`select public.ess_payslip('2026-12')`);
ok(sp.preview === true && +sp.net === 14000 && sp.name === 'พนักงาน ทดสอบ', 'preview slip is mine and flagged');
ok(+sp.ytd.months === 3 && +sp.ytd.net === 33000, 'year-to-date counts approved runs only, not the preview: ' + JSON.stringify(sp.ytd));
ok(!JSON.stringify(sp).includes('คนอื่น') && !JSON.stringify(lp).includes('28000'), 'no other employee data in the preview');
ok((await j(`select public.ess_payslip('2026-09')`)).preview === false, 'approved slip is not a preview');
await put('pay_run:2026-12', { pk: '2026-12', status: 'DRAFT', payDate: shift(today, 20), essPreview: false, rows: [slipRow(eidT, 'พนักงาน ทดสอบ', 14000)] });
ok((await fails(`select public.ess_payslip('2026-12')`)).includes('ยังไม่มีสลิป'), 'switching it off hides the preview again');
await as(UX);
await put('pay_run:2026-12', { pk: '2026-12', status: 'DRAFT', payDate: shift(today, 20), essPreview: true, rows: [slipRow(eidT, 'พนักงาน ทดสอบ', 14000)] });
ok((await fails(`select public.ess_payslip('2026-12')`)).includes('ไม่พบสลิป'), 'employee not in the run cannot see it');
/* ---------- คำขอเปลี่ยนกะ / สลับวันหยุด ---------- */
{
  const d1 = shift(today, 14), d2 = shift(today, 15);
  await put('config', { ...(await doc('config')).data, shifts: [{ code: 'O', name: 'กะสำนักงาน', type: 'WORK', start: '08:30', end: '17:30' }, { code: 'OFF', name: 'วันหยุด', type: 'OFF' }, { code: 'HOL', type: 'HOLIDAY' }] });
  await put('roster', { ['E1|' + d1]: 'O', ['E1|' + d2]: 'OFF' });
  await as(U1);
  const sreq = (d) => j('select public.ess_request($1,$2::jsonb)', ['SHIFT', JSON.stringify(d)]);
  const bad = (d) => fails('select public.ess_request($1,$2::jsonb)', ['SHIFT', JSON.stringify(d)]);
  ok((await bad({ date: d1, shift: 'HOL', reason: 'x' })).includes('เลือกกะ'), 'holiday code refused');
  ok((await bad({ date: d1, shift: 'OFF', date2: d1, shift2: 'O', reason: 'x' })).includes('วันเดียวกัน'), 'same day swap refused');
  ok((await bad({ date: d1, shift: 'OFF' })).includes('เหตุผล'), 'shift change needs reason');
  const q = (await sreq({ date: d1, shift: 'OFF', date2: d2, shift2: 'O', reason: 'สลับวันหยุด' })).request;
  ok(q.id.startsWith('SC-') && q.shiftName === 'วันหยุด' && q.shift2Name === 'กะสำนักงาน', 'shift request: ' + JSON.stringify(q));
  ok((await bad({ date: d2, shift: 'O', reason: 'x' })).includes('รออนุมัติอยู่แล้ว'), 'duplicate pending refused');
  ok((await doc('roster')).data['E1|' + d1] === 'O', 'pending does not change roster');
  await as(UM);
  const dr = await j(`select public.ess_decide('${q.id}', true, 'ok')`);
  const ro = (await doc('roster')).data;
  ok(dr.ok && ro['E1|' + d1] === 'OFF' && ro['E1|' + d2] === 'O', 'approval swaps roster: ' + JSON.stringify(ro));
  ok(dr.request.applied === true && dr.request.prev[d1] === 'O' && dr.request.prev[d2] === 'OFF', 'keeps previous codes');
  // ระบบเงินเดือนย้อนกลับได้จากข้อมูลที่ฐานข้อมูลเขียน
  const st0 = { roster: { ...ro } };
  E.revertShift(st0, JSON.parse(JSON.stringify(dr.request)));
  ok(st0.roster['E1|' + d1] === 'O' && st0.roster['E1|' + d2] === 'OFF', 'payroll can revert');
  await as(U1);
  const q2 = (await sreq({ date: shift(today, 20), shift: 'OFF', reason: 'x' })).request;
  ok((await j(`select public.ess_cancel('${q2.id}')`)).ok, 'cancel shift request');
}

/* ---------- พนักงานที่ลงเวลาได้ทุกที่ (รายคน) ---------- */
{
  const mk = 'punches:' + today.slice(0, 7);
  const conf0 = (await doc('config')).data;
  const setConf = (codes, sites = [{ name: 'สำนักงาน', lat: 13.7563, lng: 100.5018, radius: 200 }], extra = {}) => put('config', { ...conf0, settings: { ...conf0.settings, sites, punchAnywhereEmp: codes, ...extra } });
  const punchFar = () => j('select public.ess_punch(18.7880, 98.9850, 20)'); // เชียงใหม่
  await put('period:' + today.slice(0, 7), { stamps: {}, locked: false });
  await as(U1);

  await setConf(['M001']);
  await put(mk, []);
  ok((await punchFar()).outside && (await doc(mk)).data.length === 0, 'anywhere: someone not ticked is refused outside');
  ok((await j('select public.ess_me()')).anywhere === false, 'anywhere: me flag off');

  await setConf([], undefined, { punchAnywhere: ['บัญชี'] });
  ok((await punchFar()).outside, 'anywhere: the old position list no longer counts');

  await setConf(['M001', ' t001 ']);
  ok((await j('select public.ess_me()')).anywhere === true, 'anywhere: me flag on (case/space insensitive)');
  let p = await punchFar();
  ok(p.ok && p.anywhere && p.site === null && p.distance > 500000, 'anywhere: punch far away accepted: ' + JSON.stringify(p));
  const rec = (await doc(mk)).data[0];
  ok(rec.c === 'T001' && rec.dv === 'แอพพนักงาน · นอกสถานที่' && +rec.geo.lat === 18.788 && +rec.geo.lng === 98.985 && +rec.geo.d > 500000, 'anywhere: coordinates kept: ' + JSON.stringify(rec));
  ok((await fails('select public.ess_punch(null, null, 0)')).includes('พิกัด'), 'anywhere: GPS still required');

  await put(mk, []);
  p = await j('select public.ess_punch(13.7570, 100.5020, 15)');
  ok(p.ok && !p.anywhere && p.site === 'สำนักงาน' && (await doc(mk)).data[0].dv === 'แอพพนักงาน · สำนักงาน', 'anywhere: inside a site is recorded as the site');

  await put(mk, []);
  await setConf(['T001'], []);
  p = await punchFar();
  ok(p.ok && p.anywhere && p.distance === null && (await doc(mk)).data[0].geo.d === null, 'anywhere: works with no sites: ' + JSON.stringify(p));
  await setConf([''], []);
  ok((await fails('select public.ess_punch(13.7570, 100.5020, 15)')).includes('ยังไม่ได้ตั้งจุด'), 'anywhere: others still need sites');

  await setConf(['T001']);
  await put('period:' + today.slice(0, 7), { stamps: {}, locked: true });
  ok((await j('select public.ess_punch(18.7880, 98.9850, 20)')).ok, 'anywhere: locked period punch still recorded');

  await as(UN);
  ok((await fails('select public.ess_punch(18.7880, 98.9850, 20)')).includes('เปลี่ยนรหัสผ่าน'), 'anywhere: must change password first');
}

/* ---------- ส่งย้อน (ออฟไลน์) / ขอแก้ข้อมูลส่วนตัว / ลืมรหัสผ่าน ---------- */
{
  const bkk = async (min) => (await pg.query(`select to_char(now() at time zone 'Asia/Bangkok' + ($1 || ' minutes')::interval, 'YYYY-MM-DD HH24:MI') t`, [String(min)])).rows[0].t;
  await pg.query(`update public.plfl_doc set data = jsonb_set(data, '{settings,sites}', '[{"name":"สำนักงาน","lat":13.7563,"lng":100.5018,"radius":200}]') where key='config'`);
  await pg.query(`update public.plfl_doc set data = jsonb_set(data, '{settings}', (data->'settings') - 'punchAnywhereEmp' - 'punchSelfie') where key='config'`);
  await put('period:' + today.slice(0, 7), { stamps: {}, locked: false });
  await pg.exec(`update public.plfl_doc set data='[]' where key like 'punches:%'`);
  await as(U1);
  const at = await bkk(-90);
  let r = await j('select public.ess_punch(13.7570, 100.5020, 15, null, $1)'.replace('$1', `'${at}'`));
  ok(r.ok && r.t === at, 'offline: backfill keeps client time ' + JSON.stringify(r));
  const rec = (await doc('punches:' + at.slice(0, 7))).data.find((x) => x.t === at);
  ok(rec && rec.late === true && /ส่งย้อน/.test(rec.dv) && rec.rcv, 'offline: row marked late + rcv');
  r = await j('select public.ess_punch(13.7570, 100.5020, 15, null, $1)'.replace('$1', `'${at}'`));
  ok(r.duplicate, 'offline: resend is duplicate');
  ok((await fails('select public.ess_punch(13.7570, 100.5020, 15, null, $1)'.replace('$1', `'${await bkk(30)}'`))).includes('อนาคต'), 'offline: future refused');
  ok((await fails('select public.ess_punch(13.7570, 100.5020, 15, null, $1)'.replace('$1', `'${await bkk(-60 * 30)}'`))).includes('24 ชั่วโมง'), 'offline: >24h refused');
  ok((await fails(`select public.ess_punch(13.7570, 100.5020, 15, null, 'abc')`)).includes('รูปแบบ'), 'offline: bad format');
  r = await j('select public.ess_punch(13.7600, 100.5018, 10, null, $1)'.replace('$1', `'${await bkk(-80)}'`));
  ok(r.outside, 'offline: still geofenced');

  /* ขอแก้ข้อมูลส่วนตัว */
  await put('pay_profiles', { E1: { bank: 'KBANK', acct: '1234567890' } });
  const g = await j('select public.ess_profile_get()');
  ok(g.cur.acct === '1234567890' && g.cur.phone === '', 'profile: current values');
  ok((await fails(`select public.ess_profile_request('{"phone":"abc"}')`)).includes('เบอร์'), 'profile: bad phone');
  ok((await fails(`select public.ess_profile_request('{"salary":"1"}')`)).includes('ไม่รองรับ'), 'profile: unknown field refused');
  ok((await fails(`select public.ess_profile_request('{"acct":"1234567890"}')`)).includes('ไม่มีข้อมูลที่เปลี่ยน'), 'profile: no change refused');
  const q = await j(`select public.ess_profile_request('{"phone":"081-234-5678","acct":"9876543210","emergencyName":"ญาติ"}')`);
  ok(q.ok, 'profile: request created');
  ok((await fails('select public.ess_profile_list()')).includes('เฉพาะ HR'), 'profile: employee cannot list');
  await as(UM);
  const lst = await j('select public.ess_profile_list()');
  ok(lst.length === 1 && lst[0].old.acct === '1234567890' && lst[0].data.acct === '9876543210', 'profile: HR sees diff');
  const d = await j('select public.ess_profile_decide($1, true, null)', [q.id]);
  ok(d.ok, 'profile: approved ' + JSON.stringify(d));
  const emp = (await pg.query(`select x from public.hr_db d, jsonb_array_elements(d.data->'employees') x where x->>'empCode'='T001'`)).rows[0].x;
  ok(emp.phone === '081-234-5678' && emp.emergencyName === 'ญาติ' && emp.fullName, 'profile: hr_db updated, other fields kept');
  ok((await doc('pay_profiles')).data.E1.acct === '9876543210' && (await doc('pay_profiles')).data.E1.bank === 'KBANK', 'profile: pay profile updated');
  ok((await j('select public.ess_profile_decide($1, true, null)', [q.id])).conflict, 'profile: decided twice -> conflict');
  await as(U1);
  const q2 = await j(`select public.ess_profile_request('{"phone":"0999999999"}')`);
  const q3 = await j(`select public.ess_profile_request('{"phone":"0888888888"}')`);
  ok((await pg.query(`select status from public.ess_profile_requests where id=$1`, [q2.id])).rows[0].status === 'CANCELLED', 'profile: newer request replaces pending');
  await as(UM);
  await j('select public.ess_profile_decide($1, false, $2)', [q3.id, 'ไม่ตรงเอกสาร']);
  ok((await pg.query(`select status, note from public.ess_profile_requests where id=$1`, [q3.id])).rows[0].status === 'REJECTED', 'profile: rejected');

  /* วันหยุดเฉพาะบริษัท */
  await pg.query(`update public.plfl_doc set data = jsonb_set(data, '{holidays}', '[{"date":"2026-12-31","name":"ทั่วไป"},{"date":"2026-10-31","name":"เฉพาะ CMN","co":"CMN"},{"date":"2026-10-30","name":"เฉพาะ CIL","co":"CIL"}]') where key='config'`);
  await pg.query(`update public.plfl_doc set data = jsonb_set(data, '{E1,company}', '"CMN"') where key='employees'`);
  await as(U1);
  const hm = await j('select public.ess_me()');
  ok(hm.holidays.length === 2 && hm.holidays.some((h) => h.name === 'เฉพาะ CMN') && !hm.holidays.some((h) => h.name === 'เฉพาะ CIL') && !hm.holidays.some((h) => 'co' in h), 'holidays: company filter ' + JSON.stringify(hm.holidays));

  /* แม่แบบรายสัปดาห์: ess_me ต้องได้ตารางกะเท่ากับ E.codeOn ของเอนจินเงินเดือนจริง ทุกรูปแบบ */
  {
    const shiftsT = [{ code: 'D', type: 'WORK', start: '08:00', end: '17:00' }, { code: 'N', type: 'WORK', start: '20:00', end: '05:00' }, { code: 'O', type: 'WORK', start: '08:30', end: '17:30' }, { code: 'OFF', type: 'OFF' }, { code: 'HOL', type: 'HOLIDAY' }];
    const hols = [{ date: shift(today, 3), name: 'ทั่วไป' }, { date: shift(today, 5), name: 'เฉพาะ CMN', co: 'CMN' }, { date: shift(today, 6), name: 'เฉพาะ CIL', co: 'CIL' }];
    await pg.query(`update public.plfl_doc set data = jsonb_set(jsonb_set(data, '{shifts}', $1::jsonb), '{holidays}', $2::jsonb) where key='config'`, [JSON.stringify(shiftsT), JSON.stringify(hols)]);
    const cases = [
      { pattern: 'SIX', shift: 'O' }, { pattern: 'OFFICE5', shift: 'O' }, { pattern: 'ROTATE', shift: 'D', team: 'A' }, { pattern: 'ROTATE', shift: 'D', team: 'B' },
      { pattern: 'PC3', shift: 'O' }, { pattern: 'SIX', shift: 'O', week: ['OFF', 'D', 'D', 'D', 'D', 'D', 'OFF'] },
      { pattern: 'ROTATE', shift: 'D', team: 'A', week: ['OFF', 'D', 'D', 'D', 'D', 'D', 'D'], weekAlt: ['OFF', 'N', 'N', 'N', 'N', 'N', 'N'] },
    ];
    for (const c of cases) {
      const emp = { id: 'E1', code: 'T001', card: '', company: 'CMN', ...c };
      await put('employees', { E1: emp, E2: { id: 'E2', code: 'M001' }, E3: { id: 'E3', code: 'X001' } });
      await put('roster', { ['E1|' + shift(today, 1)]: 'N' });   // ข้อยกเว้นหนึ่งวัน
      await as(U1);
      const me2 = await j('select public.ess_me()');
      const sim = { shifts: shiftsT, holidays: hols, leaveTypes: [], employees: [emp], roster: { ['E1|' + shift(today, 1)]: 'N' }, requests: [] };
      const ix = E.idx(sim);
      let bad = 0, n = 0;
      for (let k = -60; k <= 60; k++) { const d = shift(today, k); n++; if ((me2.roster[d] || '') !== E.codeOn(sim, ix, emp, d)) { bad++; if (bad < 3) console.log('   diff', c.pattern, c.team || '', d, me2.roster[d], E.codeOn(sim, ix, emp, d)); } }
      ok(bad === 0 && n === 121, `week template ${c.pattern}${c.team || ''}${c.week ? ' custom' : ''}${c.weekAlt ? '+alt' : ''}: ess_me = E.codeOn (${bad} diffs)`);
    }
    await put('roster', {});
  }

  /* แก้ไขคำขอที่รออนุมัติ */
  {
    await put('roster', {});
    await as(U1);
    const dE = shift(today, 40), dE2 = shift(today, 41);
    const ot = (await j(`select public.ess_request('OT', '{"date":"${dE}","start":"18:00","end":"20:00","reason":"งานด่วน"}')`)).request;
    let ed = await j(`select public.ess_edit('${ot.id}', '{"date":"${dE}","start":"18:00","end":"21:00","reason":"งานด่วน แก้เวลา"}')`);
    const rq = (await doc('requests')).data;
    ok(ed.ok && ed.request.otEnd.endsWith('21:00') && ed.replaced === ot.id && rq[ot.id].status === 'CANCELLED' && rq[ot.id].replacedBy === ed.request.id && rq[ed.request.id].status === 'PENDING', 'edit OT: old cancelled + replacedBy, new pending');
    const lv = (await j(`select public.ess_request('LEAVE', '{"date":"${dE}","dateTo":"${dE}","leaveType":"VACATION","part":"FULL"}')`)).request;
    ed = await j(`select public.ess_edit('${lv.id}', '{"date":"${dE}","dateTo":"${dE2}","leaveType":"VACATION","part":"FULL"}')`);
    ok(ed.ok && ed.request.dateTo === dE2, 'edit leave: extend to 2 days (overlap with itself allowed)');
    const lv2 = (await j(`select public.ess_request('LEAVE', '{"date":"${shift(today, 50)}","dateTo":"${shift(today, 50)}","leaveType":"VACATION","part":"FULL"}')`)).request;
    const msg = await fails(`select public.ess_edit('${lv2.id}', '{"date":"${dE}","dateTo":"${dE}","leaveType":"VACATION","part":"FULL"}')`);
    ok(msg.includes('มีคำขอลา') && (await doc('requests')).data[lv2.id].status === 'PENDING', 'edit into an overlapping leave refused and the original is untouched');
    ok((await fails(`select public.ess_edit('${lv2.id}', '{"date":"${shift(today, 50)}","dateTo":"${shift(today, 50)}","leaveType":"NOPE"}')`)).includes('ประเภทการลา') && (await doc('requests')).data[lv2.id].status === 'PENDING', 'invalid edit rolls back');
    await as(UM);
    await j(`select public.ess_decide('${ed.request.id}', true, '')`);
    await as(U1);
    ok((await j(`select public.ess_edit('${ed.request.id}', '{"date":"${dE}","dateTo":"${dE}","leaveType":"VACATION"}')`)).conflict, 'cannot edit a decided request');
    await as(UX);
    ok((await fails(`select public.ess_edit('${lv2.id}', '{"date":"${shift(today, 50)}","leaveType":"VACATION"}')`)).includes('ไม่พบ'), 'cannot edit someone else');
    await as(U1);
    const sc = (await j(`select public.ess_request('SHIFT', '{"date":"${shift(today, 45)}","shift":"D","reason":"x"}')`)).request;
    ok((await fails(`select public.ess_edit('${sc.id}', '{"date":"${shift(today, 45)}","shift":"D"}')`)).includes('แก้ไขไม่ได้'), 'shift requests: cancel and re-file instead');
  }

  /* ขอแก้ไข/ยกเลิก คำขอที่อนุมัติแล้ว */
  {
    await put('roster', {});
    await as(U1);
    const a1 = shift(today, 60), a2 = shift(today, 61), a3 = shift(today, 62);
    const mk = async (k, d) => { const q = (await j(`select public.ess_request('OT', '{"date":"${d}","start":"18:00","end":"20:00","reason":"งาน"}')`)).request; await as(UM); await j(`select public.ess_decide('${q.id}', true, '')`); await as(U1); return q; };
    const o1 = await mk('OT', a1);
    ok((await fails(`select public.ess_amend('${o1.id}', 'EDIT', '{"date":"${a1}","start":"18:00","end":"21:00"}', '')`)).includes('เหตุผล'), 'amend: reason required');
    let am = await j(`select public.ess_amend('${o1.id}', 'EDIT', '{"date":"${a1}","start":"18:00","end":"21:00","reason":"x"}', 'ทำเกินเวลา')`);
    let rq = (await doc('requests')).data;
    ok(am.ok && rq[o1.id].status === 'APPROVED' && rq[o1.id].amend.status === 'PENDING' && rq[o1.id].otEnd.endsWith('20:00'), 'amend: original stays APPROVED and unchanged while pending');
    ok((await fails(`select public.ess_amend('${o1.id}', 'CANCEL', '{}', 'อีกที')`)).includes('รออนุมัติอยู่แล้ว'), 'amend: only one pending at a time');
    await as(UM);
    ok((await j('select public.ess_me()')).pendingApprovals >= 1, 'amend counts in pendingApprovals');
    ok((await j('select public.ess_team()')).requests.some((r) => r.id === o1.id && r.amend.status === 'PENDING'), 'amend visible to supervisor');
    await as(UX);
    ok((await fails(`select public.ess_amend_decide('${o1.id}', true, '')`)).includes('ไม่ใช่หัวหน้า'), 'amend: non-supervisor cannot decide');
    await as(UM);
    const dd = await j(`select public.ess_amend_decide('${o1.id}', true, 'ok')`);
    rq = (await doc('requests')).data;
    const nw = rq[rq[o1.id].replacedBy];
    ok(dd.ok && rq[o1.id].status === 'CANCELLED' && nw && nw.status === 'APPROVED' && nw.otEnd.endsWith('21:00') && nw.amendOf === o1.id && nw.e === o1.e, 'amend EDIT approved: old cancelled, new APPROVED');
    ok((await j(`select public.ess_amend_decide('${o1.id}', true, '')`)).conflict, 'amend: second decision refused');
    await as(U1);
    // ยกเลิก
    const o2 = await mk('OT', a2);
    await j(`select public.ess_amend('${o2.id}', 'CANCEL', '{}', 'ไม่ได้ทำ')`);
    await as(UM);
    await j(`select public.ess_amend_decide('${o2.id}', true, '')`);
    rq = (await doc('requests')).data;
    ok(rq[o2.id].status === 'CANCELLED' && !rq[o2.id].replacedBy, 'amend CANCEL approved: request cancelled');
    // ไม่อนุมัติ + ถอน
    await as(U1);
    const o3 = await mk('OT', a3);
    await j(`select public.ess_amend('${o3.id}', 'CANCEL', '{}', 'ลองดู')`);
    await as(UM);
    await j(`select public.ess_amend_decide('${o3.id}', false, 'ต้องใช้')`);
    rq = (await doc('requests')).data;
    ok(rq[o3.id].status === 'APPROVED' && rq[o3.id].amend.status === 'REJECTED' && rq[o3.id].amend.decideNote === 'ต้องใช้', 'amend rejected: request stays approved with note');
    await as(U1);
    await j(`select public.ess_amend('${o3.id}', 'CANCEL', '{}', 'ขออีกครั้ง')`);
    ok((await j(`select public.ess_amend_cancel('${o3.id}')`)).ok && !(await doc('requests')).data[o3.id].amend, 'amend withdrawn by employee');
    // แก้ไขที่ซ้อนกับลาเดิมต้องถูกปฏิเสธและไม่แตะของเดิม
    const l1 = (await j(`select public.ess_request('LEAVE', '{"date":"${shift(today, 70)}","dateTo":"${shift(today, 70)}","leaveType":"VACATION","part":"FULL"}')`)).request;
    await as(UM); await j(`select public.ess_decide('${l1.id}', true, '')`); await as(U1);
    ok((await j(`select public.ess_amend('${l1.id}', 'EDIT', '{"date":"${shift(today, 70)}","dateTo":"${shift(today, 71)}","leaveType":"VACATION","part":"FULL"}', 'ต่อวัน')`)).ok && (await doc('requests')).data[l1.id].status === 'APPROVED', 'amend leave: extend validates against itself and rolls back test state');
    ok((await fails(`select public.ess_amend('${l1.id}', 'EDIT', '{"date":"${shift(today, 70)}","leaveType":"NOPE"}', 'x')`)).length > 0, 'amend: invalid data refused');
    // นำเข้า HumanSoft / ไม่ใช่ของตัวเอง / ไม่ใช่ APPROVED
    await as(UX);
    ok((await fails(`select public.ess_amend('${l1.id}', 'CANCEL', '{}', 'x')`)).includes('ไม่พบ'), 'amend: not someone else’s');
    await as(U1);
    const pend = (await j(`select public.ess_request('OT', '{"date":"${shift(today, 80)}","start":"18:00","end":"19:00"}')`)).request;
    ok((await j(`select public.ess_amend('${pend.id}', 'CANCEL', '{}', 'x')`)).conflict, 'amend: pending requests use cancel/edit instead');
    await pg.query(`update public.plfl_doc set data = jsonb_set(data, '{${pend.id},status}', '"APPROVED"') || jsonb_build_object('${pend.id}', jsonb_set(jsonb_set(data -> '${pend.id}', '{status}', '"APPROVED"'), '{src}', '"humansoft"')) where key='requests'`);
    ok((await fails(`select public.ess_amend('${pend.id}', 'CANCEL', '{}', 'x')`)).includes('นำเข้า'), 'amend: HumanSoft imports refused');
  }

  /* ลืมรหัสผ่าน */
  await as('');
  ok((await j(`select public.ess_forgot_password('T001')`)).ok && (await j(`select public.ess_forgot_password('NOPE9')`)).ok, 'forgot: same answer for known/unknown');
  await as(UM);
  const pw = await j('select public.ess_pw_requests_list()');
  ok(pw.length === 1 && pw[0].code === 'T001' && pw[0].name === 'พนักงาน ทดสอบ', 'forgot: only real accounts listed');
  await as(U1);
  ok((await fails('select public.ess_pw_requests_list()')).includes('เฉพาะ HR'), 'forgot: employee cannot list');
  await as(UM);
  ok((await j(`select public.ess_pw_requests_done(array['t001'])`)) === 1 && (await j('select public.ess_pw_requests_list()')).length === 0, 'forgot: closed');
}

/* ---------- ขออัตรากำลัง (hr_manpower) ---------- */
{
  const UH = '00000000-0000-0000-0000-000000000005';
  await pg.exec(`insert into auth.users (id) values ('${UH}');
    insert into public.appr_accounts (user_id, emp_code, display_name, must_change, reset_at) values ('${UH}','H001','หัวหน้าแผนก',false, now() - interval '1 day');
    update public.hr_db set data = jsonb_set(data, '{employees}', (data -> 'employees') || '[{"empCode":"H001","fullName":"หัวหน้าแผนก","parentId":"M001","department":"คลัง","company":"CIL","status":"Active"},{"empCode":"H002","fullName":"ลูกทีม","parentId":"H001","status":"Active"}]'::jsonb) where id = 'main'`);
  const ok_ = { position: 'เจ้าหน้าที่คลังสินค้า', headcount: 2, type: 'พนักงานประจำ', reason: 'ทดแทน', priority: 'ปกติ', neededBy: shift(today, 30), duties: 'รับ-จ่ายสินค้า', measures: 'ส่งตรงเวลา 98%' };
  const mk = (o) => `select public.ess_mp_create('${JSON.stringify(o).replace(/'/g, "''")}')`;
  await as(U1);
  ok((await fails(mk(ok_))).includes('เฉพาะหัวหน้างาน'), 'mp: non-head cannot request');
  await as(UH);
  ok((await fails(mk({ ...ok_, duties: '' }))).includes('หน้าที่หลัก'), 'mp: duties required');
  ok((await fails(mk({ ...ok_, measures: ' ' }))).includes('การวัดผล'), 'mp: measures required');
  ok((await fails(mk({ ...ok_, headcount: 0 }))).includes('1–99'), 'mp: headcount range');
  const a = (await j(mk(ok_))).request;
  ok(a.id === `MP-${today.slice(0, 4)}-001` && a.status === 'PENDING_SUP' && a.supName === 'หัวหน้า ทดสอบ' && a.company === 'CIL' && a.requesterCode === 'H001', 'mp: created, goes to direct supervisor');
  ok((await j('select public.ess_mp_mine()')).length === 1, 'mp: own list');
  await as(UX);
  ok((await j('select public.ess_mp_team()')).length === 0, 'mp: unrelated person sees nothing');
  ok((await fails(`select public.ess_mp_decide('${a.id}', true, '')`)).includes('ไม่ใช่ผู้อนุมัติ'), 'mp: only the approver decides');
  await as(UM);
  ok((await j('select public.ess_mp_team()')).length === 1, 'mp: supervisor sees it');
  ok((await j(`select public.ess_mp_decide('${a.id}', true, 'ok')`)).request.status === 'PENDING_HR', 'mp: supervisor approves → HR');
  ok((await j(`select public.ess_mp_decide('${a.id}', true, '')`)).conflict, 'mp: second decision conflicts');
  await as(UH);
  const b = (await j(mk({ ...ok_, position: 'พนักงานขับรถ' }))).request;
  await as(UM);
  const rj = (await j(`select public.ess_mp_decide('${b.id}', false, 'งบไม่พอ')`)).request;
  ok(rj.status === 'REJECTED' && rj.supNote === 'งบไม่พอ', 'mp: supervisor rejects with note');
  await as(UH);
  ok((await j(`select public.ess_mp_cancel('${a.id}')`)).ok && (await j(`select public.ess_mp_cancel('${b.id}')`)).conflict, 'mp: cancel pending, not a decided one');
  await as(UM);
  const c = (await j(mk({ ...ok_, position: 'หัวหน้าคลัง' }))).request;
  ok(c.status === 'PENDING_HR' && !c.supName, 'mp: head without supervisor goes straight to HR');
  ok((await pg.query(`select count(*)::int n from public.hr_manpower`)).rows[0].n === 3 && (await pg.query(`select id from public.hr_manpower order by id`)).rows.map((r) => r.id).join() === ['001', '002', '003'].map((x) => `MP-${today.slice(0, 4)}-${x}`).join(), 'mp: running numbers');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
