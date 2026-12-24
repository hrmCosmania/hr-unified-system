/* ข้อมูลกลางของหน้า HR ประเมินประจำปี: โหลดครั้งเดียว ใช้ร่วมทุกแท็บ · เก็บแคชไว้ให้กลับจากหน้ากรอกแทนแล้วเห็นทันที */
import { createContext, useContext, useEffect, useState } from "react";
import type { AttCounts } from "../../lib/annualAttendance";
import type { AttendanceSource, DirEmployee, HrApi, HrOverview, HrPerson, PersonPatch, PersonResult } from "../../lib/annualHr";

export interface HrCtx {
  api: HrApi;
  ov: HrOverview;
  /** ทุกคนในรอบทั้ง 2 บริษัท (ov ถูกกรองตามบริษัทที่เลือกไว้) — ใช้กับงานที่มีผลทั้งรอบ */
  allPeople: HrPerson[];
  dir: DirEmployee[];
  attSrc: AttendanceSource | null;           // null = ยังโหลดไม่เสร็จ
  autoAtt: Record<string, AttCounts>;
  results: Map<string, PersonResult>;         // plan_id → ผลคะแนน (เฉพาะคนที่อยู่ในรอบ)
  toast: (text: string, tone?: "good" | "crit") => void;
  /** บันทึกข้อมูลรายคน แล้วอัปเดตหน้าจอ (reload = true เมื่อการแก้อาจเปลี่ยนโครงแบบฟอร์ม เช่น เปลี่ยนผู้ประเมิน) */
  updatePerson: (p: HrPerson, patch: PersonPatch, opts?: { reload?: boolean }) => Promise<boolean>;
  reload: () => Promise<void>;
  setOv: (fn: (o: HrOverview) => HrOverview) => void;
}
export const HrCtxProvider = createContext<HrCtx | null>(null);
export function useHr() {
  const c = useContext(HrCtxProvider);
  if (!c) throw new Error("useHr outside provider");
  return c;
}

/** บริษัทที่ทำงานตอนนี้ (CMN/CIL จากปุ่มเลือกบริษัทของระบบ HR รวมศูนย์) — ว่าง = ทุกบริษัท */
export function useWorkingCompany(): string {
  const [c, setC] = useState(() => window.HRUCompany?.get() ?? "");
  useEffect(() => window.HRUCompany?.onChange((x) => setC(x)), []);
  return c;
}

export const hrCache: { ov: HrOverview | null; dir: DirEmployee[] | null; att: AttendanceSource | null } = { ov: null, dir: null, att: null };

export const nameLabel = (e?: Pick<DirEmployee, "name" | "nick"> | null, code?: string | null) =>
  e ? `${e.name}${e.nick && e.nick !== e.name ? ` (${e.nick})` : ""}` : code || "—";
