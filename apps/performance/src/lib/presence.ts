/* สถานะออนไลน์ของผู้ประเมินประจำปี (Supabase Realtime Presence — ไม่เก็บอะไรลงฐานข้อมูล)
   ผู้ประเมินที่เปิดหน้า #/appraisal ค้างอยู่ = "ออนไลน์" · ปิดแท็บ/ออกจากระบบ/เน็ตหลุด = หายไปเองภายในไม่กี่วินาที */
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE } from "./supabase";

const CHANNEL = "appraisal-online";
const client = (): SupabaseClient<any, any, any> =>
  createClient(SUPABASE.url, SUPABASE.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

/** ผู้ประเมินเรียกเมื่อเข้าหน้าใช้งานแล้ว — คืนฟังก์ชันหยุดแจ้งสถานะ */
export function announceOnline(code: string): () => void {
  const sb = client();
  const ch = sb.channel(CHANNEL, { config: { presence: { key: code.toUpperCase() } } });
  ch.subscribe((s: string) => { if (s === "SUBSCRIBED") void ch.track({ code: code.toUpperCase(), since: new Date().toISOString() }); });
  return () => { void ch.untrack(); void sb.removeChannel(ch); };
}

export type OnlineMap = Map<string, string>; // รหัสพนักงาน → เวลาที่เข้ามา (ISO)

/** HR เรียกเพื่อดูว่าใครออนไลน์ — ไม่แจ้งตัวเอง */
export function watchOnline(onChange: (m: OnlineMap) => void): () => void {
  const sb = client();
  const ch: RealtimeChannel = sb.channel(CHANNEL, { config: { presence: { key: `hr-${Math.random().toString(36).slice(2, 8)}` } } });
  const sync = () => {
    const m: OnlineMap = new Map();
    const st = ch.presenceState() as Record<string, { code?: string; since?: string }[]>;
    Object.values(st).forEach((arr) => arr.forEach((p) => { if (p?.code) { const prev = m.get(p.code); if (!prev || (p.since ?? "") < prev) m.set(p.code, p.since ?? ""); } }));
    onChange(m);
  };
  ch.on("presence", { event: "sync" }, sync).subscribe();
  return () => { void sb.removeChannel(ch); };
}
