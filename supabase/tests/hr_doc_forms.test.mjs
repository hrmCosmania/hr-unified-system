/*
  ทดสอบตารางของระบบเอกสาร (20261224000300_hr_doc_forms.sql) บน PGlite
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node hr_doc_forms.test.mjs
*/
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const sql = fs.readFileSync(fileURLToPath(new URL('../migrations/20261224000300_hr_doc_forms.sql', import.meta.url)), 'utf8');
const U = { hr: '00000000-0000-0000-0000-000000000001', mgr: '00000000-0000-0000-0000-000000000002' };
const pg = new PGlite();
await pg.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.plfl_profile (id uuid primary key, role text);
  create function public.plfl_role() returns text language sql security definer as $$ select role from public.plfl_profile where id = auth.uid() $$;
  create table public.hr_db (id text primary key, data jsonb);
  grant usage on schema public, auth to authenticated, anon;
  insert into public.plfl_profile values ('${U.hr}', 'hr'), ('${U.mgr}', 'manager');
`);
await pg.query('insert into public.hr_db values ($1, $2)', ['main', {
  fmDocs: [{ id: 'fm1', code: 'FM-HR-0027', company: 'CIL', data: { name: 'ทดสอบ' } }, { code: 'no-id' }],
  settings: { certSigners: { CMN: { name: 'ก', title: 'ข' } }, certAssets: { CMN: { stamp: 'data:x', sign: '' } } },
}]);
await pg.exec(sql);
await pg.exec(sql); // รันซ้ำได้

const as = async (who) => { await pg.exec('reset role'); await pg.query("select set_config('test.uid', $1, false)", [U[who] || '']); await pg.exec(who === 'anon' ? 'set role anon' : 'set role authenticated'); };
const all = async (q, a) => (await pg.query(q, a)).rows;

await as('hr');
assert.deepStrictEqual((await all('select id, code, company from public.hr_fm_docs')), [{ id: 'fm1', code: 'FM-HR-0027', company: 'CIL' }]);
const set = await all('select company, data from public.hr_doc_settings order by company');
assert.strictEqual(set.length, 2);
assert.strictEqual(set[1].data.signer.name, 'ก');
assert.strictEqual(set[1].data.stamp, 'data:x');
await pg.query("insert into public.hr_fm_docs (id, code, company, doc, updated_by) values ('fm2', 'FM-HR-0005', 'CMN', '{}', $1)", [U.mgr]);
assert.strictEqual((await all("select updated_by from public.hr_fm_docs where id = 'fm2'"))[0].updated_by, U.hr, 'ผู้แก้เป็นคนจริง');
await assert.rejects(pg.query("delete from public.hr_fm_docs where id = 'fm2'"), 'ลบจริงไม่ได้');

await as('mgr');
assert.strictEqual((await all('select * from public.hr_fm_docs')).length, 0);
assert.strictEqual((await all('select * from public.hr_doc_settings')).length, 0);
await assert.rejects(pg.query("insert into public.hr_fm_docs (id, code, company, doc) values ('x', 'FM', 'CMN', '{}')"));
await as('anon');
await assert.rejects(pg.query('select * from public.hr_fm_docs'));

console.log('✅ ตารางของระบบเอกสาร: ย้ายของเดิม สิทธิ์ admin/hr และห้ามลบจริง ผ่าน');
