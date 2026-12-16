/* คิวลงเวลาออฟไลน์: เก็บในเครื่อง (พิกัด + เวลา) แล้วส่งเมื่อมีเน็ต
   เวลาที่ลงในคิวคำนวณจากเวลาเซิร์ฟเวอร์ที่ได้ตอนโหลดล่าสุด + เวลาที่ผ่านไป (ไม่เชื่อนาฬิกาเครื่องตรงๆ)
   เซิร์ฟเวอร์ตรวจซ้ำทั้งหมด: รัศมี, ความแม่น GPS, รอบล็อก, ไม่เกิน 24 ชม. */
export interface QItem { lat: number; lng: number; acc: number; at: string; photo?: string }
const KEY = (code: string) => `ess-punch-queue-${code}`;
export const loadQ = (code: string): QItem[] => { try { return JSON.parse(localStorage.getItem(KEY(code)) || "[]"); } catch { return []; } };
const saveQ = (code: string, q: QItem[]) => { try { localStorage.setItem(KEY(code), JSON.stringify(q)); } catch { /* เต็ม */ } };
export const enqueue = (code: string, it: QItem) => { const q = loadQ(code); if (!q.some((x) => x.at === it.at)) q.push(it); saveQ(code, q); return q.length; };

/** เวลาไทย 'YYYY-MM-DD HH:MM' ตอนนี้ จากเวลาเซิร์ฟเวอร์ล่าสุดของแอพ */
export function bkkNow(me: { now: string; clientAt?: number }, nowMs = Date.now()) {
  const base = Date.parse(me.now.slice(0, 19) + "Z");
  const t = new Date(base + (me.clientAt ? nowMs - me.clientAt : 0));
  return t.toISOString().slice(0, 16).replace("T", " ");
}
export const isNetworkError = (m: string) => /Failed to fetch|NetworkError|network|เชื่อมต่ออินเทอร์เน็ต/i.test(m);

export interface FlushResult { sent: number; dup: number; rejected: { at: string; why: string }[]; left: number }
type Punch = (lat: number, lng: number, acc: number, photo?: string, at?: string) => Promise<{ ok?: boolean; duplicate?: boolean; weak?: boolean; needPhoto?: boolean; outside?: boolean }>;
/** ส่งคิวตามลำดับเวลา: หยุดเมื่อเน็ตหลุด · รายการที่เซิร์ฟเวอร์ปฏิเสธจะถูกเอาออกพร้อมเหตุผล */
export async function flushQ(code: string, punch: Punch): Promise<FlushResult> {
  const res: FlushResult = { sent: 0, dup: 0, rejected: [], left: 0 };
  let q = loadQ(code).sort((a, b) => a.at.localeCompare(b.at));
  while (q.length) {
    const it = q[0];
    try {
      const r = await punch(it.lat, it.lng, it.acc, it.photo, it.at);
      if (r.ok) { if (r.duplicate) res.dup++; else res.sent++; }
      else res.rejected.push({ at: it.at, why: r.weak ? "สัญญาณ GPS ไม่แม่นพอ" : r.outside ? "อยู่นอกพื้นที่ลงเวลา" : r.needPhoto ? "ต้องแนบรูปถ่าย" : "ไม่ผ่านการตรวจสอบ" });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (isNetworkError(m)) break;
      res.rejected.push({ at: it.at, why: m });
    }
    q = q.slice(1); saveQ(code, q);
  }
  res.left = q.length;
  return res;
}
