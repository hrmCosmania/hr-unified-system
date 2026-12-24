/*
  ทดสอบทะเบียน/อนุมัติเอกสาร (20261224000200_hr_documents.sql) บน PGlite + shared/cert-register.js
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node hr_documents.test.mjs
*/
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const read = (f) => fs.readFileSync(fileURLToPath(new URL('../../' + f, import.meta.url)), 'utf8');
const U = { hr: '00000000-0000-0000-0000-000000000001', boss: '00000000-0000-0000-0000-000000000002', admin: '00000000-0000-0000-0000-000000000003', mgr: '00000000-0000-0000-0000-000000000004' };
const pg = new PGlite();
await pg.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.plfl_profile (id uuid primary key, role text);
  create function public.plfl_role() returns text language sql security definer as $$ select role from public.plfl_profile where id = auth.uid() $$;
  create function public.plfl_can_read(k text) returns boolean language sql security definer as $$ select coalesce(public.plfl_role() in ('admin','hr','accountant'), false) and current_setting('test.nopay', true) is distinct from '1' $$;
  grant usage on schema public, auth to authenticated;
`);
for (const [k, role] of [['hr', 'hr'], ['boss', 'hr'], ['admin', 'admin'], ['mgr', 'manager']]) {
  await pg.query('insert into auth.users values ($1, $2)', [U[k], k + '@example.test']);
  await pg.query('insert into public.plfl_profile values ($1, $2)', [U[k], role]);
}
await pg.exec(read('supabase/migrations/20261224000100_hr_certificates.sql'));
await pg.exec(read('supabase/migrations/20261224000200_hr_documents.sql'));
const as = (k) => pg.query("select set_config('test.uid', $1, false)", [U[k]]);
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
const submit = (p, pay = null, id = null) => one('select * from public.hr_doc_submit($1, $2, $3)', [p, pay, id]);
const decide = (d, ok, why = '') => one('select * from public.hr_doc_decide($1, $2, $3, $4)', [d.id, d.rev, ok, why]);
const year = new Date(Date.now() + 7 * 3600000).getUTCFullYear() + 543;

const Reg = createRequire(import.meta.url)('../../shared/cert-register.js');
const form = { kind: 'salary', company: 'CMN', empCode: 'T001', empName: 'ทดสอบ ระบบ', position: 'ช่าง', startDate: '2022-03-01', baseSalary: '25000', travel: '', extras: [{ label: '', amount: '' }], signer: { name: 'ก', title: 'ข' }, useStamp: true, useSign: true };
const { p, pay } = Reg.split(form);
assert.ok(!JSON.stringify(p).includes('25000'), 'salary not in document body');
assert.deepStrictEqual(pay, { baseSalary: '25000', travel: '', extras: [] });

await as('mgr');
await assert.rejects(submit(p, pay), /ฝ่ายบุคคล/);
await as('hr');
await assert.rejects(one('select public.hr_doc_approver_set($1, true)', ['boss@example.test']), /ผู้ดูแลระบบ/);
let d = await submit({ ...p, snap: { ...p.snap, baseSalary: '999' } }, pay);
assert.strictEqual(d.status, 'pending');
assert.strictEqual(d.doc_no, null, 'no number before approval');
assert.strictEqual(d.snap.baseSalary, undefined, 'salary stripped from body');
await assert.rejects(decide(d, true), /ไม่ใช่ผู้อนุมัติ/);

await as('admin');
await assert.rejects(one('select public.hr_doc_approver_set($1, true)', ['mgr@example.test']), /ไม่พบบัญชี HR/);
await one('select public.hr_doc_approver_set($1, true)', ['boss@example.test']);
await as('boss');
await assert.rejects(decide(d, false, ' '), /เหตุผล/);
const rejected = await decide(d, false, 'ตำแหน่งผิด');
assert.strictEqual(rejected.status, 'rejected');
await as('hr');
const again = await submit(p, { ...pay, baseSalary: '26000' }, d.id);
assert.deepStrictEqual([again.status, again.rev, again.reason], ['pending', 2, null]);
await assert.rejects(submit(p, pay, d.id), /ตีกลับ/);
await as('boss');
await assert.rejects(decide(d, true), /เปลี่ยนไปแล้ว/); // rev เก่า
await pg.exec("set test.nopay = '1'");
await assert.rejects(decide(again, true), /ไม่มีสิทธิ์ดูเงินเดือน/);
await pg.exec("set test.nopay = ''");
const ok = await decide(again, true);
assert.deepStrictEqual([ok.status, ok.doc_no, ok.decided_by_name], ['approved', `CMN-HR 001/${year}`, 'boss@example.test']);
await assert.rejects(decide(ok, true), /เปลี่ยนไปแล้ว/);

await as('hr');
await assert.rejects(one('select public.hr_doc_close($1, $2)', [ok.id, 'x']), /เฉพาะผู้อนุมัติ/);
await assert.rejects(one('select public.hr_cert_issue($1)', [{}]).then(async () => { await pg.exec('set role authenticated'); }), /./);
await pg.exec('set role authenticated');
await assert.rejects(pg.query("update public.hr_documents set status = 'approved'"), /permission denied/);
await assert.rejects(pg.query('delete from public.hr_documents'), /permission denied/);
await assert.rejects(pg.query('select public.hr_cert_issue($1)', [{}]), /permission denied/);
assert.strictEqual((await pg.query('select * from public.hr_document_pay')).rows.length, 1);
await as('mgr');
assert.strictEqual((await pg.query('select * from public.hr_documents')).rows.length, 0, 'non-HR sees nothing');
assert.strictEqual((await pg.query('select * from public.hr_document_pay')).rows.length, 0);
await pg.exec('reset role');
await as('boss');
assert.strictEqual((await one('select * from public.hr_doc_close($1, $2)', [ok.id, 'พิมพ์ผิด'])).status, 'void');
await as('hr');
const next = await submit(p, pay);
await as('boss');
assert.strictEqual((await decide(next, true)).doc_no, `CMN-HR 002/${year}`, 'voided number is not reused');

// ฉบับพิมพ์: ร่างไม่มีตรา/ลายเซ็น มีลายน้ำ · อนุมัติแล้วมีเลขที่และตรา
const C = createRequire(import.meta.url)('../../shared/cert-print.js');
const assets = { CMN: { stamp: 'data:image/png;base64,STAMP', sign: 'data:image/png;base64,SIGN' } };
const draft = C.page(Reg.toDoc(again, pay, assets));
assert.ok(draft.includes('ยังไม่อนุมัติ') && !draft.includes('STAMP') && !draft.includes('SIGN') && draft.includes('25,000'));
const final = C.page(Reg.toDoc(ok, pay, assets));
assert.ok(!final.includes('ยังไม่อนุมัติ') && final.includes('STAMP') && final.includes(`CMN-HR 001/${year}`));
console.log('hr_documents: ผ่านทั้งหมด');
