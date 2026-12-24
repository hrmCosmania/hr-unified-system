/*
  ทดสอบ 20261224000100_hr_certificates.sql บน Postgres จำลอง (PGlite) + ฉบับพิมพ์ shared/work-cert.js
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node hr_certificates.test.mjs
*/
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const read = (f) => fs.readFileSync(fileURLToPath(new URL('../../' + f, import.meta.url)), 'utf8');
const pg = new PGlite();
await pg.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  insert into auth.users values ('00000000-0000-0000-0000-000000000001', 'hr@example.test');
  create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
  create function public.plfl_role() returns text language sql as $$ select nullif(current_setting('test.role', true), '') $$;
  grant usage on schema public, auth to authenticated;
`);
await pg.exec(read('supabase/migrations/20261224000100_hr_certificates.sql'));
const role = (r) => pg.query("select set_config('test.role', $1, false)", [r]);
const issue = async (p) => (await pg.query('select * from public.hr_cert_issue($1)', [p])).rows[0];
const req = { company: 'CMN', empCode: 'T001', empName: 'ทดสอบ ระบบ', purpose: 'ยื่นวีซ่า', hasSalary: true, snap: { position: 'ช่าง', salary: 99999 } };
const year = new Date(Date.now() + 7 * 3600000).getUTCFullYear() + 543;

await role('manager');
await assert.rejects(issue(req), /ฝ่ายบุคคล/);
await role('');
await assert.rejects(issue(req), /ฝ่ายบุคคล/);
await role('hr');
const a = await issue(req), b = await issue(req), c = await issue({ ...req, company: 'CIL' });
assert.deepStrictEqual([a.doc_no, b.doc_no, c.doc_no], [`CMN-HR 001/${year}`, `CMN-HR 002/${year}`, `CIL-HR 001/${year}`]);
assert.strictEqual(a.snap.salary, undefined, 'salary never stored');
assert.strictEqual(a.issued_by_name, 'hr@example.test');
await assert.rejects(pg.query('select public.hr_cert_void($1, $2)', [a.id, ' ']), /เหตุผล/);
await pg.query('select public.hr_cert_void($1, $2)', [a.id, 'พิมพ์ผิด']);
await assert.rejects(pg.query('select public.hr_cert_void($1, $2)', [a.id, 'ซ้ำ']), /ยกเลิกไปแล้ว/);
assert.strictEqual((await issue(req)).doc_no, `CMN-HR 003/${year}`, 'voided number is not reused');
await pg.exec('set role authenticated');
await assert.rejects(pg.query("delete from public.hr_certificates"), /permission denied/);
await assert.rejects(pg.query("update public.hr_certificates set doc_no = 'x'"), /permission denied/);
await assert.rejects(pg.query('select * from public.hr_cert_counters'), /permission denied/);
await pg.exec('reset role');

const W = createRequire(import.meta.url)('../../shared/work-cert.js');
assert.strictEqual(W.bahtText('25,000'), 'สองหมื่นห้าพันบาทถ้วน');
assert.strictEqual(W.bahtText(1000001.25), 'หนึ่งล้านหนึ่งบาทยี่สิบห้าสตางค์'.replace('ล้านหนึ่ง', 'ล้านหนึ่ง'));
const html = W.page({ doc_no: a.doc_no, company: 'CMN', emp_code: 'T001', emp_name: '<b>x</b>', snap: { startDate: '2022-03-01', position: 'ช่าง', date: '2026-12-24' } }, '25000');
assert.ok(html.includes(a.doc_no) && html.includes('1 มีนาคม 2565') && html.includes('25,000.00 บาท') && html.includes('จนถึงปัจจุบัน'));
assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'), 'name escaped');
console.log('hr_certificates: ผ่านทั้งหมด');
