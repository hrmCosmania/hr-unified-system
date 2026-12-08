/* ปรับเงินเดือนตามผลประเมินประจำปี → ระบบเงินเดือน (เฟส 3) — ฟังก์ชันล้วน ทดสอบด้วย tests/annualRaise.test.ts
   ผลประเมินบอกแค่ "ใครมีสิทธิ์" ส่วนอัตราปรับ HR เป็นคนกรอก */
export interface PayRate { from: string; salary: number; note?: string }
export interface PayInfo {
  state: "ok" | "denied" | "missing";
  salary: number; daily: boolean; rates: PayRate[];
  /** ข้อมูลเงินเดือนตามที่อ่านมา ส่งกลับตอนบันทึกเพื่อกันบันทึกทับของใหม่กว่า */
  base: unknown;
}

/** หมายเหตุในประวัติอัตรา ใช้บอกด้วยว่าปีนี้ปรับไปแล้ว */
export const raiseNote = (year: number) => `ปรับตามผลประเมินประจำปี ${year}`;
export const appliedRaise = (info: Pick<PayInfo, "rates">, year: number) => info.rates.find((r) => r.note === raiseNote(year)) ?? null;

/** อัตราใหม่จาก % : รายเดือนปัดเป็นบาท รายวันเก็บ 2 ตำแหน่ง · 0 = ยังไม่กรอก/ไม่ปรับ */
export function raisedSalary(old: number, pct: string | number, daily: boolean): number {
  const p = Number(pct);
  if (!(old > 0) || !(p > 0)) return 0;
  const v = (old * (100 + p)) / 100;
  return daily ? Math.round(v * 100) / 100 : Math.round(v);
}

/** อัตราใหม่ที่จะส่ง: ตัวเลขที่พิมพ์ทับรายคนมาก่อน ไม่งั้นคิดจาก % ของเกรด */
export function targetSalary(info: PayInfo, gradePct: string | undefined, override: string | undefined): number {
  if (info.state !== "ok") return 0;
  if (override !== undefined && override !== "") { const n = Number(override); return n > 0 && n !== info.salary ? n : 0; }
  return raisedSalary(info.salary, gradePct ?? "", info.daily);
}
