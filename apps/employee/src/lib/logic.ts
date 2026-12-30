/* กติกาที่ต้องตรงกับแอพเงินเดือน (payroll/js/engine.js) — ทดสอบใน tests/logic.test.ts
   ไม่มี import จาก React เพื่อให้รันทดสอบด้วย node ได้ */

export interface Shift { code: string; name?: string; type?: string; start?: string; end?: string; brS?: string; brE?: string; grace?: number; color?: string }
export interface LeaveType { code: string; name: string; quota?: number; paid?: boolean; calendar?: boolean; tiers?: { years: number; days: number }[]; notice?: string; proof?: string; note?: string }
export interface Punch { c: string; t: string; dv?: string; src?: string; geo?: { lat: number; lng: number; acc: number; d: number } }
export type ReqKind = "LEAVE" | "OT" | "ADJ" | "SHIFT";
export type ReqStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
/** ขอแก้ไข/ยกเลิก คำขอที่อนุมัติแล้ว — คำขอเดิมยังมีผลจนกว่าหัวหน้าจะอนุมัติ */
export interface Amend { type: "EDIT" | "CANCEL"; reason: string; status: "PENDING" | "REJECTED"; createdAt?: string; decideNote?: string; rec?: Partial<Req> }
export interface Req {
  id: string; kind: ReqKind; e: string; date: string; dateTo?: string; leaveType?: string; part?: "FULL" | "AM" | "PM" | "HOUR"; lvStart?: string; lvEnd?: string;
  otStart?: string; otEnd?: string; adjIn?: string; adjOut?: string;
  shift?: string; shiftName?: string; date2?: string; shift2?: string; shift2Name?: string; reason?: string; status: ReqStatus;
  createdAt?: string; createdBy?: string; decidedAt?: string | null; decidedBy?: string | null; decideNote?: string; src?: string; files?: string[]; replacedBy?: string; amendOf?: string; amend?: Amend;
  /* ฝั่งหัวหน้า */ code?: string; name?: string; nick?: string; position?: string; dept?: string;
}
export interface Site { name: string; lat: number; lng: number; radius: number }
export interface Me {
  code: string; name: string; nick?: string; position?: string; dept?: string; division?: string; company?: string; startDate?: string; email?: string;
  today: string; now: string; inPayroll: boolean;
  /** เวลาเครื่อง (ms) ตอนได้ข้อมูลนี้ — ใช้เทียบนาฬิกากับเวลาเซิร์ฟเวอร์ */
  clientAt?: number;
  emp: { id: string; shift?: string; pattern?: string; team?: string; payType?: string; start?: string; end?: string } | null;
  shifts: Shift[]; holidays: { date: string; name: string }[]; leaveTypes: LeaveType[]; cutoff: number; sites: Site[];
  /** HR ให้พนักงานคนนี้ลงเวลาได้ทุกที่ (ฐานข้อมูลตรวจซ้ำใน ess_punch) */
  anywhere?: boolean;
  roster: Record<string, string>; punches: Punch[]; requests: Req[]; quotaOverride: Record<string, number>; locked: string[];
  manager: { code: string; name: string } | null; teamSize: number; pendingApprovals: number;
}

/* ---------- วันที่ (เก็บเป็น 'YYYY-MM-DD' เหมือนแอพเงินเดือน) ---------- */
const pad = (n: number) => String(n).padStart(2, "0");
export const dnum = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000);
export const fromNum = (n: number) => { const x = new Date(n * 86400000); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; };
export const addDays = (d: string, k: number) => fromNum(dnum(d) + k);
export const dow = (d: string) => (dnum(d) + 4) % 7; // 0 = อาทิตย์ (1970-01-01 เป็นวันพฤหัส)
export const daysBetween = (a: string, b: string) => { const out: string[] = []; for (let n = dnum(a); n <= dnum(b); n++) out.push(fromNum(n)); return out; };
export const tmin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

export const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const TH_MONTH_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
export const TH_DOW = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
export const TH_DOW_S = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
export const thDate = (d: string, withYear = true) => (d ? `${+d.slice(8, 10)} ${TH_MONTH[+d.slice(5, 7) - 1]}${withYear ? " " + (+d.slice(0, 4) + 543) : ""}` : "");
export const thDateLong = (d: string) => `${TH_DOW[dow(d)]}ที่ ${+d.slice(8, 10)} ${TH_MONTH[+d.slice(5, 7) - 1]} ${+d.slice(0, 4) + 543}`;
export const thRange = (a: string, b?: string) => {
  if (!b || a === b) return thDate(a);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8, 10)} – ${thDate(b)}`;
  return `${thDate(a, a.slice(0, 4) !== b.slice(0, 4))} – ${thDate(b)}`;
};

/* รอบของวันที่ (U.periodOf) */
export const periodOf = (d: string, cutoff: number) => {
  if (!cutoff || +d.slice(8, 10) <= cutoff) return d.slice(0, 7);
  const y = +d.slice(0, 4), m = +d.slice(5, 7);
  return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
};

/** ช่วงวันที่ของรอบเงินเดือน "YYYY-MM" เช่น ตัดวันที่ 25 → 26 เดือนก่อน ถึง 25 เดือนนั้น (cutoff 0 = เต็มเดือนปฏิทิน) */
export function periodRange(pk: string, cutoff: number) {
  const first = pk + "-01", last = addDays(shiftPeriod(pk, 1) + "-01", -1);
  if (!cutoff) return { start: first, end: last };
  const prevEnd = addDays(first, -1);
  return {
    start: +prevEnd.slice(8) > cutoff ? addDays(shiftPeriod(pk, -1) + "-01", cutoff) : first,
    end: cutoff < +last.slice(8) ? addDays(first, cutoff - 1) : last,
  };
}
/** เลื่อนรอบไป k เดือน (ลบ = ย้อนหลัง) */
export function shiftPeriod(pk: string, k: number) {
  const n = +pk.slice(0, 4) * 12 + +pk.slice(5, 7) - 1 + k;
  return `${Math.floor(n / 12)}-${pad((n % 12) + 1)}`;
}

/* ---------- กะของแต่ละวัน: ตารางกะที่ประกาศ ถ้าไม่มีใช้รูปแบบวันทำงาน (E.patternCode) ---------- */
export function dayCode(me: Pick<Me, "roster" | "shifts" | "holidays" | "emp">, d: string): string {
  if (me.roster[d]) return me.roster[d];
  const shifts = new Map(me.shifts.map((s) => [s.code, s]));
  if (me.holidays.some((h) => h.date === d) && shifts.has("HOL")) return "HOL";
  const emp = me.emp ?? { shift: "", pattern: "SIX", team: "A" };
  const w = dow(d), p = emp.pattern || "SIX";
  const work = emp.shift && shifts.has(emp.shift) ? emp.shift : me.shifts.find((s) => (s.type || "WORK") === "WORK")?.code || "";
  if (/^PC[1-5]$/.test(p)) return w === +p[2] ? "OFF" : work; // PC หยุดทุกวันจันทร์–ศุกร์
  if (p === "OFFICE5") return w === 0 || w === 6 ? "OFF" : work;
  if (p === "ROTATE") {
    if (w === 0) return "OFF";
    const wk = Math.floor((dnum(d) - 4) / 7);
    const teamA = (emp.team || "A") === "A";
    const day = shifts.has("D") ? "D" : work, night = shifts.has("N") ? "N" : work;
    return (wk % 2 === 0) === teamA ? day : night;
  }
  return w === 0 ? "OFF" : work;
}
export function dayShift(me: Pick<Me, "roster" | "shifts" | "holidays" | "emp">, d: string): Shift | null {
  const c = dayCode(me, d);
  return me.shifts.find((s) => s.code === c) ?? null;
}
export const isWork = (s: Shift | null) => !!s && (s.type || "WORK") === "WORK";

/* ---------- การลา ---------- */
/** จำนวนวันลา — เหมือน E.leaveDays: วันที่มีกะทำงานในตาราง (ไม่มีตาราง = ทุกวันยกเว้นอาทิตย์) ครึ่งวัน = 0.5 */
const hmin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
/** ลาเป็นชั่วโมง: นาทีลาที่ตกในเวลาทำงานของกะ ไม่นับเวลาพัก — เหมือน E.hourMinutes ของแอพเงินเดือน */
export function hourMinutes(sh: Shift | null | undefined, lvStart?: string, lvEnd?: string): { min: number; a: number; b: number } {
  const ok = (t?: string) => !!t && /^\d{1,2}:\d{2}$/.test(t);
  if (!sh?.start || !sh?.end || !ok(lvStart) || !ok(lvEnd)) return { min: 0, a: 0, b: 0 };
  const ps = hmin(sh.start.padStart(5, "0"));
  let pe = hmin(sh.end.padStart(5, "0")); if (pe <= ps) pe += 1440;
  const over = pe > 1440;
  let a = hmin(lvStart!.padStart(5, "0")); if (over && a < ps) a += 1440;
  let b = hmin(lvEnd!.padStart(5, "0")); if (over && b < ps) b += 1440;
  if (b <= a) b += 1440;
  const ov = (x1: number, x2: number, y1: number, y2: number) => Math.max(0, Math.min(x2, y2) - Math.max(x1, y1));
  const lo = Math.max(a, ps), hi = Math.min(b, pe);
  let min = hi > lo ? hi - lo : 0;
  if (min && sh.brS && sh.brE) {
    let bs = hmin(sh.brS.padStart(5, "0")); if (bs < ps) bs += 1440;
    let be = hmin(sh.brE.padStart(5, "0")); if (be <= bs) be += 1440;
    min -= ov(lo, hi, bs, be);
  }
  return { min: Math.max(0, min), a, b };
}
/** แสดงจำนวนวัน ไม่เกิน 2 ตำแหน่ง ตัดศูนย์ท้าย */
export const fmtDays = (n: number) => String(Math.round(n * 100) / 100);
export function leaveDays(me: Pick<Me, "roster" | "shifts">, r: Pick<Req, "date" | "dateTo" | "part" | "lvStart" | "lvEnd">, calendar = false): number {
  const days = daysBetween(r.date, r.dateTo && r.dateTo >= r.date ? r.dateTo : r.date);
  if (r.part === "HOUR" && days.length === 1) {
    const code = me.roster[days[0]], sh = code ? me.shifts.find((s) => s.code === code) : undefined;
    return sh && (sh.type || "WORK") === "WORK" ? Math.min(1, hourMinutes(sh, r.lvStart, r.lvEnd).min / 480) : 0;
  }
  /* ประเภทที่นับรวมวันหยุด (เช่น ลาคลอดตามกฎหมาย) */
  if (calendar) return days.length === 1 && r.part && r.part !== "FULL" ? 0.5 : days.length;
  let n = 0;
  for (const d of days) {
    const code = me.roster[d];
    const sh = code ? me.shifts.find((s) => s.code === code) : undefined;
    const work = sh ? (sh.type || "WORK") === "WORK" : dow(d) !== 0;
    if (work) n += days.length === 1 && r.part && r.part !== "FULL" ? 0.5 : 1;
  }
  return n;
}
export interface Balance { type: LeaveType; quota: number; used: number; pending: number; left: number }
/** สิทธิ์ตามอายุงาน (tiers) = ปีนี้ − ปีที่เริ่มงาน · ไม่มี tiers/ไม่รู้วันเริ่มงาน = null */
export function tierQuota(t: LeaveType, start: string | undefined, year: number): number | null {
  if (!t.tiers?.length || !start) return null;
  const y = year - +start.slice(0, 4);
  let d = 0;
  [...t.tiers].sort((a, b) => a.years - b.years).forEach((x) => { if (y >= x.years) d = +x.days; });
  return d;
}
export function balances(me: Me, year = me.today.slice(0, 4)): Balance[] {
  return me.leaveTypes.map((t) => {
    const quota = t.name in me.quotaOverride ? me.quotaOverride[t.name] : tierQuota(t, me.emp?.start || me.startDate, +year) ?? +(t.quota || 0);
    let used = 0, pending = 0;
    for (const r of me.requests) {
      if (r.kind !== "LEAVE" || r.leaveType !== t.code || r.date.slice(0, 4) !== year) continue;
      if (r.status === "APPROVED") used += leaveDays(me, r, t.calendar);
      else if (r.status === "PENDING") pending += leaveDays(me, r, t.calendar);
    }
    return { type: t, quota, used, pending, left: Math.max(0, quota - used - pending) };
  });
}

/* ---------- เวลาทำงาน ---------- */
export function punchesOn(me: Pick<Me, "punches">, d: string) { return me.punches.filter((p) => p.t.slice(0, 10) === d).sort((a, b) => a.t.localeCompare(b.t)); }
/** เข้างาน = สแกนแรกของวัน · ออกงาน = สแกนสุดท้าย (ถ้าห่างจากสแกนแรกอย่างน้อย 30 นาที เหมือน minPairGap) */
export function inOut(list: Punch[]) {
  if (!list.length) return { in: null as string | null, out: null as string | null };
  const first = list[0].t.slice(11, 16), last = list[list.length - 1].t.slice(11, 16);
  return { in: first, out: list.length > 1 && tmin(last) - tmin(first) >= 30 ? last : null };
}
export type DayStatus = "ontime" | "late" | "absent" | "off" | "leave" | "pending" | "future" | "nopunch-today";
export function dayStatus(me: Me, d: string): { status: DayStatus; lateMin: number; shift: Shift | null } {
  const sh = dayShift(me, d);
  const lv = me.requests.find((r) => r.kind === "LEAVE" && r.status === "APPROVED" && r.date <= d && (r.dateTo || r.date) >= d);
  if (lv && (!lv.part || lv.part === "FULL")) return { status: "leave", lateMin: 0, shift: sh };
  if (!isWork(sh)) return { status: "off", lateMin: 0, shift: sh };
  if (d > me.today) return { status: "future", lateMin: 0, shift: sh };
  const start = me.emp?.start || me.startDate;
  if (start && d < start) return { status: "off", lateMin: 0, shift: sh };
  const io = inOut(punchesOn(me, d));
  // คำขอแก้เวลาที่อนุมัติแล้ว ใช้เวลาที่แก้ (เหมือนแอพเงินเดือน) · ที่รออนุมัติ แสดงเป็น "รอแก้เวลา"
  const adj = me.requests.filter((r) => r.kind === "ADJ" && r.date === d && (r.status === "APPROVED" || r.status === "PENDING"));
  const ok = adj.find((r) => r.status === "APPROVED");
  if (ok?.adjIn) io.in = ok.adjIn.slice(11, 16);
  if (!io.in) return { status: adj.some((r) => r.status === "PENDING") ? "pending" : d === me.today ? "nopunch-today" : "absent", lateMin: 0, shift: sh };
  /* ลาเป็นชั่วโมงช่วงต้นกะ: เวลาเข้าที่ต้องมา = เวลาสิ้นสุดลา */
  const hl = me.requests.find((r) => r.kind === "LEAVE" && r.status === "APPROVED" && r.part === "HOUR" && r.date === d && r.lvStart && r.lvEnd && sh?.start && tmin(r.lvStart) <= tmin(sh.start));
  const late = sh?.start ? tmin(io.in) - tmin(hl?.lvEnd || sh.start) : 0;
  return { status: late > (sh?.grace || 0) ? "late" : "ontime", lateMin: Math.max(0, late), shift: sh };
}
/** เวลาเข้า-ออกที่ใช้จริงของวัน (คำขอแก้เวลาที่อนุมัติแล้วแทนเวลาสแกน) */
export function dayTimes(me: Me, d: string) {
  const io = inOut(punchesOn(me, d));
  const ok = me.requests.find((r) => r.kind === "ADJ" && r.date === d && r.status === "APPROVED");
  return { in: ok?.adjIn ? ok.adjIn.slice(11, 16) : io.in, out: ok?.adjOut ? ok.adjOut.slice(11, 16) : io.out };
}
/** เวลาไม่สมบูรณ์ของวันทำงานที่ผ่านมาแล้ว — null = ครบ หรือไม่ต้องสแกน (วันหยุด/ลา/วันนี้) */
export function dayIssue(me: Me, d: string): { label: string; waiting: boolean } | null {
  if (d >= me.today) return null;
  const st = dayStatus(me, d);
  if (st.status === "off" || st.status === "leave") return null;
  const io = dayTimes(me, d);
  const overnight = !!st.shift?.start && !!st.shift.end && st.shift.end <= st.shift.start;
  if (io.in && (io.out || overnight)) return null;
  const waiting = me.requests.some((r) => r.status === "PENDING" && ((r.kind === "ADJ" && r.date === d) || (r.kind === "LEAVE" && r.date <= d && (r.dateTo || r.date) >= d)));
  return { label: waiting ? "รออนุมัติ" : io.in ? "ไม่มีเวลาออก" : "ไม่มีเวลาเข้า-ออก", waiting };
}
/** นาทีที่ทำงานวันนี้ (จากสแกนแรกถึงตอนนี้/สแกนออก หักพักถ้าคร่อมช่วงพัก) */
export function workedMinutes(sh: Shift | null, inT: string | null, outT: string | null, nowT: string) {
  if (!inT) return 0;
  const a = tmin(inT), b = tmin(outT || nowT);
  let m = Math.max(0, b - a);
  if (sh?.brS && sh?.brE) { const bs = tmin(sh.brS), be = tmin(sh.brE); if (be > bs) m -= Math.max(0, Math.min(b, be) - Math.max(a, bs)); }
  return Math.max(0, m);
}
export const hm = (m: number) => `${Math.floor(m / 60)} ชม. ${pad(m % 60)} นาที`;

/* ---------- GPS ---------- */
export function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
export function nearestSite(sites: Site[], p: { lat: number; lng: number }) {
  let best: { site: Site; d: number } | null = null;
  for (const s of sites) { const d = distance(p, s); if (!best || d - s.radius < best.d - best.site.radius) best = { site: s, d }; }
  return best;
}

/* ชนิดของจุดลงเวลา — แสดงเป็นคำกลาง ไม่โชว์ชื่อสถานที่ (จัดกลุ่มจากชื่อที่ HR ตั้งใน Payroll) */
export const siteKind = (name: string) => (/โรงงาน/.test(name) ? "โรงงาน" : /สำนักงาน/.test(name) ? "สำนักงาน" : "สาขาในห้าง");
export const siteKinds = (sites: { name: string }[]) => ["สำนักงาน", "โรงงาน", "สาขาในห้าง"].filter((k) => sites.some((s) => siteKind(s.name) === k));

/* ---------- คำขอ ---------- */
export const STATUS: Record<ReqStatus, { label: string; cls: string }> = {
  PENDING: { label: "รออนุมัติ", cls: "bg-amber-100 text-amber-700" },
  APPROVED: { label: "อนุมัติ", cls: "bg-emerald-100 text-emerald-700" },
  REJECTED: { label: "ไม่อนุมัติ", cls: "bg-rose-100 text-rose-700" },
  CANCELLED: { label: "ยกเลิก", cls: "bg-slate-200 text-slate-600" },
};
export const KIND_LABEL: Record<ReqKind, string> = { LEAVE: "ลา", OT: "ทำงานล่วงเวลา (OT)", ADJ: "ขอแก้ไขเวลา", SHIFT: "ขอเปลี่ยนกะ" };
export function reqTitle(r: Req, types: LeaveType[]) {
  if (r.kind === "LEAVE") return types.find((t) => t.code === r.leaveType)?.name || "ลา";
  return KIND_LABEL[r.kind];
}
export function reqWhen(r: Req, me?: Pick<Me, "roster" | "shifts"> & { leaveTypes?: LeaveType[] }) {
  if (r.kind === "LEAVE") {
    const n = me ? leaveDays(me, r, me.leaveTypes?.find((t) => t.code === r.leaveType)?.calendar) : 0;
    const pt = r.part === "HOUR" ? ` (${r.lvStart}–${r.lvEnd} น.)` : r.part && r.part !== "FULL" ? (r.part === "AM" ? " (ครึ่งเช้า)" : " (ครึ่งบ่าย)") : "";
    return `${thRange(r.date, r.dateTo)}${pt}${n ? ` · ${fmtDays(n)} วัน` : ""}`;
  }
  if (r.kind === "OT") return `${thDate(r.date)} · ${r.otStart?.slice(11)} – ${r.otEnd?.slice(11)} น.`;
  if (r.kind === "SHIFT") {
    const one = (d: string, n?: string) => `${thDate(d)} → ${n || ""}`;
    return r.date2 ? `${one(r.date, r.shiftName || r.shift)} · ${one(r.date2, r.shift2Name || r.shift2)}` : one(r.date, r.shiftName || r.shift);
  }
  return `${thDate(r.date)} · เข้า ${r.adjIn ? r.adjIn.slice(11) : "–"} / ออก ${r.adjOut ? r.adjOut.slice(11) : "–"}`;
}
/** รอบที่ล็อกแล้ว ยื่นคำขอวันที่อยู่ในรอบนั้นไม่ได้ */
export const lockedOn = (me: Pick<Me, "locked" | "cutoff">, d: string) => me.locked.includes(periodOf(d, me.cutoff));

/** ตัวอักษรแรกสำหรับรูปโปรไฟล์ — ชื่อไทยที่ขึ้นต้นด้วยสระหน้า (เ แ โ ใ ไ) เอา 2 ตัว */
export const initial = (s: string) => (/^[เแโใไ]/.test(s) ? s.slice(0, 2) : s.slice(0, 1));

/* หัวสลิปตามบริษัทของพนักงาน — ค่าตรงกับ /shared/company.js (มีเทสกันคลาดกัน) */
export const COMPANIES: Record<string, { name: string; taxId: string }> = {
  CMN: { name: "บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด", taxId: "0655556000853" },
  CIL: { name: "บริษัท คอสซูติค อินโนเวชั่น แลบอราทอรี่ส์ จำกัด", taxId: "0105559047642" },
};
/* ชื่อรายการบนสลิป: ตัดข้อความบอกที่มาของข้อมูล (กติกาเดียวกับ PL.Payslip.lineName ฝั่งเงินเดือน) */
export const lineName = (name: string) => String(name || "").replace(/\s*\((?:นำเข้าจากไฟล์|[^()]*HumanSoft[^()]*)\)/g, "");
export function issuerOf(company: string | undefined, fallback?: { name?: string | null; taxId?: string | null }) {
  const c = COMPANIES[company || ""];
  return c ? { ...c, logo: `/doc-assets/logo-${company}.png` } : { name: fallback?.name || "—", taxId: fallback?.taxId || "–", logo: "" };
}

/* ---------- สลิปเงินเดือน (ฟังก์ชัน ess_payslips / ess_payslip) ---------- */
export interface SlipSummary { pk: string; preview?: boolean; payDate: string; net: number | string; gross: number | string; totalDed: number | string }
export interface SlipLine { name: string; amount: number }
export interface Slip {
  pk: string; preview?: boolean; payDate: string; start: string; end: string; code: string; name: string; dept: string; position: string; bank: string | null; acct: string | null;
  earn: SlipLine[]; deductions: SlipLine[]; gross: number; totalDed: number; net: number;
  time: { sched: number; present: number; absent: number; leaveDays: number; lateCnt?: number; lateMin?: number } | null;
  ytd: { gross: number; tax: number; sso: number; pvd: number; net: number; months: number };
  tax?: TaxInfo;
  company?: { name?: string | null; taxId?: string | null };
}
export interface TaxInfo {
  tax: number; taxIncome?: number; method?: "ANNUAL12" | "YTD" | "TRUEUP"; regular?: number; irregular?: number; nonTaxEarn?: number; taxDed?: number;
  allowances?: number; annualNet?: number; annualTax?: number; irrTax?: number;
  left?: number; annualIncome?: number; annualTaxAll?: number; priorIncome?: number; priorTax?: number; prevIncome?: number; prevTax?: number;
}
export const baht = (n: number | string) => (+n || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** "2026-11" → "พฤศจิกายน 2569" */
export const thMonth = (pk: string) => `${TH_MONTH_FULL[+pk.slice(5, 7) - 1]} ${+pk.slice(0, 4) + 543}`;

/* จำนวนเงินเป็นตัวอักษรภาษาไทย (เหมือน Pay.bahtText ของระบบเงินเดือน) */
const DIG = ["ศูนย์", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
const POS = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
const readInt = (n: number, higher?: boolean): string => {
  if (n >= 1e6) { const rest = n % 1e6; return readInt(Math.floor(n / 1e6), higher) + "ล้าน" + (rest ? readInt(rest, true) : ""); }
  const str = String(n); let out = "";
  for (let i = 0; i < str.length; i++) {
    const d = +str[i], p = str.length - i - 1;
    if (!d) continue;
    if (p === 1 && d === 1) out += "สิบ";
    else if (p === 1 && d === 2) out += "ยี่สิบ";
    else if (p === 0 && d === 1 && (str.length > 1 || higher)) out += "เอ็ด";
    else out += DIG[d] + POS[p];
  }
  return out;
};
export const bahtText = (amount: number | string): string => {
  let a = Math.round((+amount || 0) * 100); const neg = a < 0; a = Math.abs(a);
  const b = Math.floor(a / 100), st = a % 100;
  let t = b ? readInt(b) + "บาท" : st ? "" : "ศูนย์บาท";
  t += st ? readInt(st) + "สตางค์" : "ถ้วน";
  return (neg ? "ลบ" : "") + t;
};

/* ---------- เหตุผลรายวัน (หน้าประวัติ) ---------- */
/** อธิบายว่าวันนี้ทำไมสถานะเป็นแบบนี้ — ตัวเลขเงินที่หักจริงคิดตอนปิดรอบเงินเดือน */
export function dayReasons(me: Me, d: string): string[] {
  const out: string[] = [];
  const st = dayStatus(me, d), sh = st.shift, io = dayTimes(me, d);
  const lv = me.requests.find((r) => r.kind === "LEAVE" && r.status === "APPROVED" && r.date <= d && (r.dateTo || r.date) >= d);
  if (lv) out.push(`ลา: ${me.leaveTypes.find((t) => t.code === lv.leaveType)?.name || "ลา"}${lv.part === "AM" ? " (ครึ่งเช้า)" : lv.part === "PM" ? " (ครึ่งบ่าย)" : lv.part === "HOUR" ? ` (${lv.lvStart}–${lv.lvEnd} น.)` : ""} — อนุมัติแล้ว`);
  if (st.status === "off") { out.push(sh ? `วันหยุดตามตารางกะ (${sh.name || sh.code})` : "ไม่ใช่วันทำงาน"); return out; }
  if (st.status === "leave" || st.status === "future") return out;
  if (st.status === "absent") out.push("ไม่มีเวลาสแกนและไม่มีใบลา/คำขอแก้เวลา — ระบบนับเป็นขาดงาน");
  if (st.status === "pending") out.push("ยื่นคำขอแก้เวลาแล้ว รออนุมัติ — ยังไม่คิดเป็นขาดงานจนกว่าจะพิจารณา");
  if (st.status === "late") out.push(`เข้างาน ${io.in} น. สายกว่ากะ ${st.lateMin} นาที (กะเริ่ม ${sh?.start}${sh?.grace ? `, ผ่อนผัน ${sh.grace} นาที` : ""}) — คิดเป็นมาสาย`);
  if (st.status === "ontime" && io.in) out.push(`เข้างาน ${io.in} น. ตรงเวลา`);
  if (io.in && !io.out && d < me.today && !(sh?.start && sh.end && sh.end <= sh.start)) out.push("ไม่มีเวลาออก (ลืมสแกนออก) — ยื่นขอแก้เวลาก่อนปิดรอบ ไม่เช่นนั้นอาจถูกหักตามกติกาของบริษัท");
  if (io.out && sh?.end && !(sh.end <= (sh.start || "")) && tmin(io.out) < tmin(sh.end)) out.push(`ออกงาน ${io.out} น. ก่อนเวลาเลิกกะ ${tmin(sh.end) - tmin(io.out)} นาที (กะเลิก ${sh.end})`);
  const ot = me.requests.filter((r) => r.kind === "OT" && r.date === d && r.status === "APPROVED");
  for (const r of ot) out.push(`OT อนุมัติแล้ว ${r.otStart?.slice(11)}–${r.otEnd?.slice(11)} น.`);
  return out;
}

/* ---------- การแจ้งเตือนในแอพ (คำนวณจากข้อมูลที่โหลดมา ไม่ต้องมีตารางใหม่) ---------- */
export interface Note { id: string; at: string; tone: "ok" | "bad" | "info"; title: string; body: string; go: "leave" | "approve" | "time" | "pay" }
export function buildNotes(me: Me, nowMs = Date.now()): Note[] {
  const out: Note[] = [];
  for (const r of me.requests) {
    if (!r.decidedAt || (r.status !== "APPROVED" && r.status !== "REJECTED")) continue;
    if (nowMs - new Date(r.decidedAt).getTime() > 14 * 86400000) continue;
    const ok = r.status === "APPROVED";
    out.push({ id: `req:${r.id}:${r.status}`, at: r.decidedAt, tone: ok ? "ok" : "bad", go: "leave",
      title: `${reqTitle(r, me.leaveTypes)}${ok ? " ได้รับอนุมัติ" : " ไม่ได้รับอนุมัติ"}`,
      body: `${reqWhen(r, me)}${r.decidedBy ? ` · โดย ${r.decidedBy}` : ""}${r.decideNote ? ` · “${r.decideNote}”` : ""}` });
  }
  if (me.pendingApprovals > 0) out.push({ id: `appr:${me.pendingApprovals}:${me.today}`, at: me.now, tone: "info", go: "approve", title: `มีคำขอรออนุมัติ ${me.pendingApprovals} รายการ`, body: "คำขอของลูกทีมรอการพิจารณา" });
  /* เวลาไม่สมบูรณ์ 7 วันที่ผ่านมา (เฉพาะวันที่แก้ได้) */
  for (let i = 1; i <= 7; i++) {
    const d = addDays(me.today, -i), is = dayIssue(me, d);
    if (is && !is.waiting && !lockedOn(me, d)) out.push({ id: `issue:${d}`, at: d + "T23:59:00", tone: "bad", go: "time", title: `${thDate(d, false)} ${is.label}`, body: "แตะเพื่อยื่นขอแก้ไขเวลา ก่อนปิดรอบเงินเดือน" });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
