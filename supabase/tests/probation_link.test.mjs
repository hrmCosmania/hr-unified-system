/*
  ทดสอบลิงก์ประเมินทดลองงานแบบสั้น (20261224000400_probation_link_prefill.sql) บน PGlite
    cd supabase/tests && npm install --no-save --no-package-lock @electric-sql/pglite && node probation_link.test.mjs
*/
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (f) => fs.readFileSync(fileURLToPath(new URL('../migrations/' + f, import.meta.url)), 'utf8');
const HR = '00000000-0000-0000-0000-000000000001';
const pg = new PGlite();
await pg.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.plfl_profile (id uuid primary key, role text);
  create function public.plfl_role() returns text language sql security definer as $$ select role from public.plfl_profile where id = auth.uid() $$;
  grant usage on schema public, auth to authenticated, anon;
  insert into public.plfl_profile values ('${HR}', 'hr');
`);
await pg.exec(read('20261210000100_probation_eval.sql'));
await pg.exec(read('20261224000400_probation_link_prefill.sql'));
await pg.exec(read('20261224000400_probation_link_prefill.sql')); // รันซ้ำได้

const token = 'a'.repeat(40);
const get = async (t) => (await pg.query('select public.probation_link_prefill($1) p', [t])).rows[0].p;
await pg.query("select set_config('test.uid', $1, false)", [HR]);
await pg.exec('set role authenticated');
await pg.query("insert into public.hr_probation_links (token, emp_code, emp_name) values ($1, 'T1', 'x')", [token]);
await pg.query('update public.hr_probation_links set prefill = $1 where token = $2', [{ emp_name: 'ทดสอบ' }, token]);
await assert.rejects(pg.query("update public.hr_probation_links set emp_code = 'T2'"), 'แก้ได้เฉพาะ prefill');

await pg.exec('reset role'); await pg.query("select set_config('test.uid', '', false)"); await pg.exec('set role anon');
assert.deepStrictEqual(await get(token), { emp_name: 'ทดสอบ' });
assert.strictEqual(await get('b'.repeat(40)), null);
await assert.rejects(pg.query('select * from public.hr_probation_links'), 'anon อ่านตารางไม่ได้');
await pg.exec('reset role'); await pg.exec("update public.hr_probation_links set used_at = now()"); await pg.exec('set role anon');
assert.strictEqual(await get(token), null, 'ใช้แล้วอ่านไม่ได้');
console.log('✅ ลิงก์ประเมินแบบสั้น ผ่าน');
