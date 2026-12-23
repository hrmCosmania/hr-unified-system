/*
  ทดสอบ 20261223000100_recruit_application_links.sql (ลิงก์ใบสมัครออนไลน์ + เอกสารแนบ) บน Postgres จำลอง (PGlite)
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node recruit_app.test.mjs
  ตรวจ: สิทธิ์ตาราง (HR เท่านั้น), token ผิด/หมดอายุ/ยกเลิก/ส่งแล้ว, ลิงก์ใหม่ยกเลิกลิงก์เก่า, บันทึกร่าง/ส่ง,
        เอกสารบังคับ, policy อัปโหลดไฟล์ของ anon (เฉพาะโฟลเดอร์ token ที่ยังเปิด, ชนิดไฟล์, จำนวน), HR อ่าน/ลบไฟล์
  (ข้อมูลทดสอบเป็นข้อมูลปลอมทั้งหมด)
*/
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const pg = new PGlite();
await pg.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create table public.plfl_profile (user_id uuid primary key, role text);
  create function public.plfl_role() returns text language sql stable security definer set search_path = public as $$
    select role from public.plfl_profile where user_id = auth.uid() $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id bigserial primary key, bucket_id text, name text, metadata jsonb);
  alter table storage.objects enable row level security;
  grant usage on schema storage, public, auth to anon, authenticated;
  grant select, insert, delete on storage.objects to anon, authenticated;
  grant usage on sequence storage.objects_id_seq to anon, authenticated;
`);
await pg.exec(read('supabase/migrations/20261223000100_recruit_application_links.sql'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const j = async (sql, p) => Object.values((await pg.query(sql, p)).rows[0])[0];
const fails = async (sql, p) => { try { await pg.query(sql, p); return ''; } catch (e) { return e.message; } };
const HR = '00000000-0000-0000-0000-0000000000a1', EV = '00000000-0000-0000-0000-0000000000b2';
await pg.exec(`insert into public.plfl_profile values ('${HR}','hr'), ('${EV}','employee')`);
const as = async (role, uid = '') => { await pg.exec(`reset role; select set_config('request.uid','${uid}',false)`); if (role) await pg.exec(`set role ${role}`); };
const asAdmin = () => as(null);

/* ---------- HR สร้างลิงก์ ---------- */
await as('authenticated', HR);
const t1 = await j(`insert into public.recruit_app_links (candidate_id, company, position, candidate_name) values ('cand_1','CMN','เจ้าหน้าที่ทดสอบ','ทดสอบ ใจดี') returning token`);
ok(/^[0-9a-f]{64}$/.test(t1), 'token is 64 hex: ' + t1);
ok((await j(`select count(*)::int from public.recruit_app_links`)) === 1, 'HR sees own links');
ok((await fails(`insert into public.recruit_app_links (candidate_id, expires_at) values ('cand_x', now() + interval '90 days')`)).length > 0, 'expiry over 60 days refused');
await as('authenticated', EV);
ok((await j(`select count(*)::int from public.recruit_app_links`)) === 0, 'non-HR account sees no links');
ok((await fails(`insert into public.recruit_app_links (candidate_id) values ('cand_9')`)).length > 0, 'non-HR account cannot create links');
await as('anon');
ok((await fails(`select * from public.recruit_app_links`)).includes('permission denied'), 'anon cannot read the table');

/* ---------- ผู้สมัครเปิดลิงก์ ---------- */
await as('anon');
ok((await j(`select public.recruit_app_open($1)`, ['x'.repeat(64)])).status === 'invalid', 'bad token → invalid');
ok((await j(`select public.recruit_app_open($1)`, ['0'.repeat(64)])).status === 'invalid', 'unknown token → invalid');
let o = await j(`select public.recruit_app_open($1)`, [t1]);
ok(o.status === 'open' && o.position === 'เจ้าหน้าที่ทดสอบ' && o.candidate_name === 'ทดสอบ ใจดี', 'open link returns greeting info: ' + JSON.stringify(o));
await asAdmin();
ok((await j(`select open_count from public.recruit_app_links where token=$1`, [t1])) === 1, 'open count recorded');

/* ---------- PDPA: ต้องยอมรับก่อนเก็บข้อมูล ---------- */
const up = async (name, size = 1000, mime = 'application/pdf') => fails(`insert into storage.objects (bucket_id, name, metadata) values ('recruit-app-docs', $1, $2::jsonb)`, [name, JSON.stringify({ size, mimetype: mime })]);
const consent = (tok) => j(`select public.recruit_app_consent($1,'pdpa-test-v1')`, [tok]);
await as('anon');
ok(!o.consent_at, 'no consent yet');
ok((await up(`${t1}/id_card/a0.pdf`)).length > 0, 'upload refused before PDPA consent');
ok((await fails(`select public.recruit_app_save($1,'{}'::jsonb,'[]'::jsonb,false,false)`, [t1])).includes('ยอมรับ'), 'draft refused before PDPA consent');
const c1 = await consent(t1);
ok(c1.ok && c1.consent_at, 'applicant accepts PDPA');
ok((await consent(t1)).consent_at === c1.consent_at, 'first consent time kept');
ok((await fails(`select public.recruit_app_consent($1,'v')`, ['0'.repeat(64)])).includes('ใช้ไม่ได้'), 'consent with unknown token refused');
ok((await j(`select public.recruit_app_open($1)`, [t1])).consent_at, 'open returns consent time');

/* ---------- อัปโหลดไฟล์ (policy storage) ---------- */
await as('anon');
ok((await up(`${t1}/id_card/a1.pdf`)) === '', 'anon uploads into own open token folder');
ok((await up(`${t1}/house_reg/b1.jpg`, 2000, 'image/jpeg')) === '', 'anon uploads jpg');
ok((await up(`${t1}/education/c1.png`, 3000, 'image/png')) === '', 'anon uploads png');
ok((await up(`${t1}/id_card/evil.exe`)).length > 0, 'wrong extension refused');
ok((await up(`${t1}/other/x.pdf`)).length > 0, 'unknown document type refused');
ok((await up(`${'0'.repeat(64)}/id_card/x.pdf`)).length > 0, 'unknown token folder refused');
ok((await up(`${t1}/../x/id_card/x.pdf`)).length > 0, 'path trick refused');
ok((await j(`select count(*)::int from storage.objects`)) === 0, 'anon cannot list files');
ok((await fails(`delete from storage.objects where name like '${t1}%'`)) === '' && (await (async () => { await asAdmin(); return j(`select count(*)::int from storage.objects`); })()) === 3, 'anon delete removes nothing');

/* ---------- บันทึกร่าง / ส่ง ---------- */
const form = { titleName: 'นาย', firstName: 'ทดสอบ', lastName: 'ใจดี', idNumber: '1-1111-11111-11-1', birthDate: '1995-01-31', mobile: '081-234-5678',
  education: [{ level: 'ปริญญาตรี', institution: 'มหาวิทยาลัยตัวอย่าง', major: 'เคมี', from: '2013', to: '2017' }] };
const save = (tok, f, docs, submit = false, consent = false) => j(`select public.recruit_app_save($1,$2::jsonb,$3::jsonb,$4,$5)`, [tok, JSON.stringify(f), JSON.stringify(docs), submit, consent]);
const D = (type, file) => ({ type, path: `${t1}/${type}/${file}`, name: file });
await as('anon');
let r = await save(t1, { firstName: 'ทด' }, [D('id_card', 'a1.pdf')]);
ok(r.ok && r.status === 'open' && r.docs.length === 1 && r.docs[0].size === 1000 && r.docs[0].mime === 'application/pdf', 'draft saved with size/mime from storage: ' + JSON.stringify(r));
o = await j(`select public.recruit_app_open($1)`, [t1]);
ok(o.form.firstName === 'ทด' && o.docs.length === 1 && o.draft_saved_at, 'draft comes back when reopened');
ok((await fails(`select public.recruit_app_save($1,$2::jsonb,$3::jsonb,false,false)`, [t1, '{}', JSON.stringify([D('id_card', 'nope.pdf')])])).includes('ไม่พบไฟล์'), 'unknown file refused');
ok((await fails(`select public.recruit_app_save($1,$2::jsonb,$3::jsonb,false,false)`, [t1, '{}', JSON.stringify([{ type: 'house_reg', path: `${t1}/id_card/a1.pdf` }])])).includes('ไม่ถูกต้อง'), 'type/path mismatch refused');
ok((await fails(`select public.recruit_app_save($1,$2::jsonb,'[]'::jsonb,false,false)`, [t1, JSON.stringify({ x: 'ก'.repeat(30000) })])).includes('ยาวเกิน'), 'oversized form refused');
ok((await fails(`select public.recruit_app_save($1,'[]'::jsonb,'[]'::jsonb,false,false)`, [t1])).includes('ไม่ถูกต้อง'), 'non-object form refused');
let e = await fails(`select public.recruit_app_save($1,$2::jsonb,$3::jsonb,true,true)`, [t1, JSON.stringify(form), JSON.stringify([D('id_card', 'a1.pdf'), D('house_reg', 'b1.jpg'), D('education', 'c1.png')])]);
ok(e.includes('ยังขาด') && e.includes('ไทยพาณิชย์') && !e.includes('ทะเบียนบ้าน'), 'submit lists the missing required document: ' + e);
e = await fails(`select public.recruit_app_save($1,$2::jsonb,'[]'::jsonb,true,true)`, [t1, JSON.stringify({ ...form, idNumber: '123', mobile: '' })]);
ok(e.includes('13 หลัก') && e.includes('มือถือ'), 'submit checks ID number and mobile: ' + e);
ok((await up(`${t1}/bank_book/d1.pdf`)) === '', 'upload bank book');
ok((await up(`${t1}/driving/e1.jpg`, 500, 'image/jpeg')) === '', 'upload optional driving licence');
const allDocs = [D('id_card', 'a1.pdf'), D('house_reg', 'b1.jpg'), D('education', 'c1.png'), D('bank_book', 'd1.pdf'), D('driving', 'e1.jpg'), D('id_card', 'a1.pdf')];
r = await save(t1, form, allDocs, true, true);
ok(r.ok && r.status === 'submitted' && r.docs.length === 5, 'submit succeeds (duplicate path counted once): ' + JSON.stringify(r).slice(0, 200));
o = await j(`select public.recruit_app_open($1)`, [t1]);
ok(o.status === 'submitted' && !o.form && !o.docs, 'submitted link no longer returns the data');
ok((await fails(`select public.recruit_app_save($1,'{}'::jsonb,'[]'::jsonb,false,false)`, [t1])).includes('ใช้ไม่ได้'), 'cannot save after submit');
ok((await up(`${t1}/work_cert/f1.pdf`)).length > 0, 'cannot upload after submit');

/* ---------- HR ดู / เปิดให้แก้ / ยกเลิก / ลิงก์ใหม่ ---------- */
await as('authenticated', HR);
let row = (await pg.query(`select form, docs, submitted_at, consent_at, consent_version from public.recruit_app_links where token=$1`, [t1])).rows[0];
ok(row.form.idNumber === form.idNumber && row.docs.length === 5 && row.submitted_at && row.consent_at && row.consent_version === 'pdpa-test-v1', 'HR sees submitted form, docs and consent');
ok((await j(`select count(*)::int from storage.objects where bucket_id='recruit-app-docs'`)) === 5, 'HR can list the files (for signed URLs)');
await as('authenticated', EV);
ok((await j(`select count(*)::int from storage.objects where bucket_id='recruit-app-docs'`)) === 0, 'non-HR account cannot see files');
await as('authenticated', HR);
await pg.query(`update public.recruit_app_links set submitted_at = null where token=$1`, [t1]);
await as('anon');
ok((await j(`select public.recruit_app_open($1)`, [t1])).status === 'open', 'HR reopen → applicant can edit again');
await as('authenticated', HR);
const t2 = await j(`insert into public.recruit_app_links (candidate_id, expires_at) values ('cand_1', now() + interval '7 days') returning token`);
await as('anon');
ok((await j(`select public.recruit_app_open($1)`, [t1])).status === 'revoked', 'new link for same candidate revokes the old open one');
ok((await j(`select public.recruit_app_open($1)`, [t2])).status === 'open', 'new link works');
await as('authenticated', HR);
await pg.query(`update public.recruit_app_links set revoked_at = now() where token=$1`, [t2]);
await as('anon');
ok((await j(`select public.recruit_app_open($1)`, [t2])).status === 'revoked', 'HR revoke works');
await as('authenticated', HR);
const t3 = await j(`insert into public.recruit_app_links (candidate_id, created_at, expires_at) values ('cand_2', now() - interval '10 days', now() - interval '1 day') returning token`);
await as('anon');
ok((await j(`select public.recruit_app_open($1)`, [t3])).status === 'expired', 'expired link');
ok((await up(`${t3}/id_card/z.pdf`)).length > 0, 'cannot upload to an expired link');

/* ---------- จำกัด 40 ไฟล์ต่อลิงก์ ---------- */
await as('authenticated', HR);
const t4 = await j(`insert into public.recruit_app_links (candidate_id) values ('cand_3') returning token`);
await as('anon');
await consent(t4);
let n = 0; for (let i = 0; i < 42; i++) if ((await up(`${t4}/education/f${i}.pdf`)) === '') n++;
ok(n === 40, 'max 40 uploads per link: ' + n);
await as('authenticated', HR);
await pg.exec(`delete from storage.objects where name like '${t4}/%'`);
ok((await j(`select count(*)::int from storage.objects where name like '${t4}/%'`)) === 0, 'HR can delete files');
ok((await j(`delete from public.recruit_app_links where token='${t4}' returning 1`)) === 1, 'HR can delete the application');

console.log(`recruit_app: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
