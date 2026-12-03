// Edge Function: appr-accounts — HR สร้างบัญชีผู้ประเมิน / คืนค่ารหัสผ่าน (หน้า /appraisal/)
// - เรียกได้เฉพาะ HR/แอดมิน (ตรวจด้วย appr_is_admin() ตาม JWT ของผู้เรียก)
// - รหัสผ่านเริ่มต้นอยู่ใน secret APPRAISAL_DEFAULT_PASSWORD ของ Supabase (ไม่อยู่ในโค้ด เพราะ repo เป็นสาธารณะ)
// - ทุกครั้งหลังตั้งรหัส: appr_mark_reset บังคับให้เปลี่ยนรหัสผ่านตอนล็อกอินครั้งถัดไป และตัด session เดิมทิ้ง
// body: { action: 'create' | 'reset', people: [{ code, name }] }
import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const EMAIL_DOMAIN = '@appraisal.local';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
  const { data: isAdmin, error: adminErr } = await caller.rpc('appr_is_admin');
  if (adminErr || isAdmin !== true) return json({ error: 'เฉพาะ HR/แอดมินเท่านั้น' }, 403);

  const defaultPassword = Deno.env.get('APPRAISAL_DEFAULT_PASSWORD') || '';
  if (defaultPassword.length < 6) return json({ error: 'ยังไม่ได้ตั้ง secret APPRAISAL_DEFAULT_PASSWORD (อย่างน้อย 6 ตัว) ใน Supabase' }, 500);

  let body: { action?: string; people?: { code?: string; name?: string }[] };
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const action = body.action;
  if (action !== 'create' && action !== 'reset') return json({ error: 'action ต้องเป็น create หรือ reset' }, 400);
  const people = (body.people || []).slice(0, 200);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const results: { code: string; ok: boolean; note: string }[] = [];

  for (const p of people) {
    const code = String(p.code || '').trim().toUpperCase();
    const name = String(p.name || '').slice(0, 200);
    if (!/^[A-Z0-9_-]{1,30}$/.test(code)) { results.push({ code, ok: false, note: 'รหัสพนักงานไม่ถูกต้อง' }); continue; }
    const email = code.toLowerCase() + EMAIL_DOMAIN;
    try {
      if (action === 'create') {
        const { error } = await admin.auth.admin.createUser({ email, password: defaultPassword, email_confirm: true, user_metadata: { emp_code: code, appraisal: true } });
        if (error) {
          if (/already|exists|registered/i.test(error.message)) { results.push({ code, ok: true, note: 'มีบัญชีอยู่แล้ว (ไม่เปลี่ยนรหัสผ่าน)' }); continue; }
          throw error;
        }
      } else {
        const { data: row, error: findErr } = await admin.from('appr_accounts').select('user_id').eq('emp_code', code).maybeSingle();
        if (findErr) throw findErr;
        let uid = row?.user_id as string | undefined;
        if (!uid) {   // บัญชีมีใน Auth แต่ยังไม่ผูกกับรหัสพนักงาน (เช่น สร้างค้างไว้ครึ่งทาง)
          const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
          if (listErr) throw listErr;
          uid = list.users.find((u) => (u.email || '').toLowerCase() === email)?.id;
        }
        if (!uid) { results.push({ code, ok: false, note: 'ยังไม่มีบัญชี — กดสร้างบัญชีก่อน' }); continue; }
        const { error } = await admin.auth.admin.updateUserById(uid, { password: defaultPassword });
        if (error) throw error;
      }
      const { error: markErr } = await admin.rpc('appr_mark_reset', { p_email: email, p_code: code, p_name: name });
      if (markErr) throw markErr;
      results.push({ code, ok: true, note: action === 'create' ? 'สร้างบัญชีแล้ว' : 'คืนค่ารหัสผ่านแล้ว' });
    } catch (e) {
      results.push({ code, ok: false, note: (e as Error).message || String(e) });
    }
  }
  return json({ results });
});
