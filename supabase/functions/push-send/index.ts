// Edge Function: push-send — ส่งแจ้งเตือน Web Push ที่ค้างในคิว (public.push_outbox) ไปยังเครื่องของพนักงาน
// - ถูกปลุกโดย trigger ในฐานข้อมูล (pg_net) ทันทีที่มีคำขอใหม่/ผลอนุมัติ และโดย pg_cron ทุกนาทีเป็นตาข่ายสำรอง
// - ไม่รับข้อมูลจากผู้เรียกเลย: ส่งเฉพาะแถวที่อยู่ในคิว (verify_jwt ปิดได้อย่างปลอดภัย — ผู้เรียกทำได้แค่ "ปลุก")
// - คีย์ VAPID อยู่ใน secret ของ Supabase (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) ไม่อยู่ในโค้ด เพราะ repo เป็นสาธารณะ
import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const pub = Deno.env.get('VAPID_PUBLIC_KEY') || '', priv = Deno.env.get('VAPID_PRIVATE_KEY') || '';
  if (!pub || !priv) return json({ error: 'ยังไม่ได้ตั้ง secret VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY' }, 500);
  webpush.setVapidDetails('https://hr-unified-system.vercel.app', pub, priv);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: rows, error } = await admin.rpc('push_claim', { p_n: 50 });
  if (error) return json({ error: error.message }, 500);

  let sent = 0, failed = 0, gone = 0;
  for (const row of (rows || []) as { id: number; code: string; tag: string; title: string; body: string; url: string }[]) {
    const { data: subs } = await admin.from('push_subs').select('endpoint,p256dh,auth,fails').eq('code', row.code);
    let delivered = !subs || subs.length === 0;   // ไม่มีเครื่องที่สมัครไว้แล้ว = ไม่ต้องส่ง ปิดงาน
    const payload = JSON.stringify({ title: row.title, body: row.body, url: row.url, tag: row.tag });
    await Promise.all((subs || []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: 'high' });
        delivered = true; sent++;
        await admin.from('push_subs').update({ last_ok: new Date().toISOString(), fails: 0 }).eq('endpoint', s.endpoint);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) { gone++; await admin.from('push_subs').delete().eq('endpoint', s.endpoint); }
        else { failed++; await admin.from('push_subs').update({ fails: (s.fails || 0) + 1 }).eq('endpoint', s.endpoint); }
      }
    }));
    if (delivered) await admin.from('push_outbox').update({ sent_at: new Date().toISOString() }).eq('id', row.id);
  }
  // เครื่องที่ส่งไม่สำเร็จติดกัน 10 ครั้งถือว่าเลิกใช้
  await admin.from('push_subs').delete().gte('fails', 10);
  return json({ ok: true, claimed: (rows || []).length, sent, failed, gone });
});
