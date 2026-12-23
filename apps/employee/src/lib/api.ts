/* แอพพนักงาน — เชื่อมฐานข้อมูล (ฟังก์ชัน ess_* ใน supabase/migrations/20261209000100_ess.sql)
   ล็อกอินด้วยรหัสพนักงาน + รหัสผ่าน (บัญชีเดียวกับหน้าผู้ประเมิน: อีเมล <code>@appraisal.local)
   เก็บ session แยก (storageKey ของตัวเอง) ไม่ทับ session ของ HR ที่ล็อกอินในเบราว์เซอร์เดียวกัน
   ?demo=1 = ข้อมูลสมมติ ไม่เชื่อมฐานข้อมูล (ทดลอง/ฝึกใช้) */
import { createClient } from "@supabase/supabase-js";
import { addDays, dow, type Me, type Punch, type Req, type ReqKind, type Slip, type SlipSummary } from "./logic";

const URL_ = "https://zkqewnwulnugbhndtnkr.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InprcWV3bnd1bG51Z2JobmR0bmtyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTM5MjEsImV4cCI6MjEwMTQ4OTkyMX0.Rfo2492G7DtkhQuPfHCXCPX0jRIHUceRpDDd8AlHJh0";
const EMAIL_DOMAIN = "@appraisal.local";
const BUCKET = "ess-attachments";
export const DEMO = typeof location !== "undefined" && /[?&]demo=1\b/.test(location.search);

export interface History { punches: Punch[]; roster: Record<string, string> }
export interface PunchResult { weak?: boolean; needPhoto?: boolean; acc?: number; max?: number; ok?: boolean; duplicate?: boolean; outside?: boolean; t?: string; site?: string; distance?: number; radius?: number; anywhere?: boolean }
export interface ProfileData { phone: string; currentAddress: string; emergencyName: string; emergencyPhone: string; emergencyRelation: string; bank: string; acct: string }
export interface ProfileInfo { cur: ProfileData; requests: { id: number; data: Partial<ProfileData>; status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"; createdAt: string; decidedAt?: string | null; note?: string | null }[] }
export type MpStatus = "PENDING_SUP" | "PENDING_HR" | "CONVERTED" | "REJECTED" | "CANCELLED";
export interface Manpower {
  id: string; createdAt: string; requesterCode: string; requesterName: string; company?: string; department?: string;
  position: string; headcount: number; type?: string; reason?: string; priority?: string; neededBy?: string | null;
  duties: string; measures: string; qualifications?: string; note?: string; status: MpStatus;
  supName?: string | null; supDecidedAt?: string | null; supNote?: string | null; hrDecidedAt?: string | null; hrNote?: string | null; requisitionCode?: string | null;
}
export type MpInput = Pick<Manpower, "position" | "headcount" | "duties" | "measures"> & Partial<Pick<Manpower, "type" | "reason" | "priority" | "neededBy" | "qualifications" | "note">>;
export interface Team { members: { code: string; name: string; nick?: string; position?: string }[]; requests: Req[] }
export interface Api {
  session(): Promise<boolean>;
  login(code: string, password: string): Promise<void>;
  logout(): Promise<void>;
  account(): Promise<{ code: string; name: string; must_change: boolean }>;
  changePassword(password: string): Promise<void>;
  me(): Promise<Me>;
  /** เวลาสแกนและตารางกะของรอบเงินเดือนเก่า (ที่เกินช่วงซึ่ง me() ส่งมา) */
  history(pk: string): Promise<History>;
  punch(lat: number, lng: number, acc: number, photo?: string, at?: string): Promise<PunchResult>;
  request(kind: ReqKind, data: Record<string, unknown>): Promise<Req>;
  cancel(id: string): Promise<{ ok?: boolean; conflict?: boolean }>;
  /** แก้ไขคำขอที่รออนุมัติ (ลา/OT/แก้เวลา) — คำขอเดิมถูกยกเลิกและแทนด้วยฉบับใหม่ */
  edit(id: string, kind: ReqKind, data: Record<string, unknown>): Promise<Req | { conflict: true }>;
  /** ขอแก้ไข/ยกเลิก คำขอที่อนุมัติแล้ว (ต้องให้หัวหน้าอนุมัติอีกครั้ง) · ถอนคำขอแก้ไข · หัวหน้าพิจารณา */
  amend(id: string, type: "EDIT" | "CANCEL", data: Record<string, unknown>, reason: string): Promise<Req | { conflict: true }>;
  amendCancel(id: string): Promise<{ ok?: boolean; conflict?: boolean }>;
  amendDecide(id: string, approve: boolean, note: string): Promise<{ ok?: boolean; conflict?: boolean }>;
  team(): Promise<Team>;
  decide(id: string, approve: boolean, note: string): Promise<{ ok?: boolean; conflict?: boolean }>;
  /** รูปแนบคำขอ: อัปโหลด (คืนเส้นทางไฟล์) · ลิงก์ดูรูปชั่วคราว · ลบรูปที่ยังไม่ได้แนบกับคำขอ */
  payslips(): Promise<SlipSummary[]>;
  payslip(pk: string): Promise<Slip>;
  upload(code: string, blob: Blob): Promise<string>;
  photoUrl(path: string): Promise<string>;
  removePhoto(path: string): Promise<void>;
  /** ข้อมูลส่วนตัว + ขอแก้ (HR อนุมัติจึงมีผล) · แจ้งลืมรหัสผ่าน (ก่อนล็อกอิน) */
  profile(): Promise<ProfileInfo>;
  profileRequest(data: Partial<ProfileData>): Promise<void>;
  forgot(code: string): Promise<void>;
  /** ขออัตรากำลัง (หัวหน้างาน): ส่งคำขอ · ของฉัน · ของลูกทีมที่รอเรา · ยกเลิก · หัวหน้าพิจารณา */
  mpCreate(d: MpInput): Promise<Manpower>;
  mpMine(): Promise<Manpower[]>;
  mpTeam(): Promise<Manpower[]>;
  mpCancel(id: string): Promise<{ ok?: boolean; conflict?: boolean }>;
  mpDecide(id: string, approve: boolean, note: string): Promise<{ ok?: boolean; conflict?: boolean }>;
  /** ประเมินประจำปี: ผลงานของตนเองในปีที่ผ่านมา (ข้อความอิสระ ไม่มีคะแนน) */
  selfGet(): Promise<SelfReview>;
  selfSave(body: string): Promise<void>;
  /** แจ้งเตือน Web Push: ลงทะเบียน/ยกเลิกเครื่องนี้ */
  pushSub(sub: { endpoint: string; p256dh: string; auth: string; ua?: string }): Promise<void>;
  pushUnsub(endpoint: string): Promise<void>;
}
export interface SelfReview { eligible: boolean; year?: number; open?: boolean; deadline?: string | null; body?: string; updated_at?: string | null }

/** ข้อความผิดพลาดจากฐานข้อมูลที่ผู้ใช้อ่านเข้าใจ */
export const friendly = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/Failed to fetch|NetworkError|network/i.test(m)) return "เชื่อมต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง";
  if (/JWT|token/i.test(m)) return "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่";
  return m;
};
export const isAuthError = (e: unknown) => /ไม่ใช่บัญชี|ตั้งใหม่ กรุณาเข้าสู่ระบบ|JWT|token|เปลี่ยนรหัสผ่านก่อน/i.test(e instanceof Error ? e.message : String(e));

function realApi(): Api {
  const sb = createClient(URL_, KEY, { auth: { storageKey: "hr-employee-auth", persistSession: true } });
  const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  };
  return {
    async session() { const { data } = await sb.auth.getSession(); return !!data.session; },
    async login(code, password) {
      const { error } = await sb.auth.signInWithPassword({ email: code.trim().toLowerCase() + EMAIL_DOMAIN, password });
      if (error) throw new Error(/invalid/i.test(error.message) ? "รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง" : friendly(error));
    },
    async logout() { await sb.auth.signOut(); },
    account: () => rpc("appr_me"),
    async changePassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw new Error(/should be different/i.test(error.message) ? "รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม" : friendly(error));
      if (!(await rpc<boolean>("appr_password_changed"))) throw new Error("ระบบยังไม่พบการเปลี่ยนรหัสผ่าน กรุณาลองอีกครั้ง");
    },
    me: async () => ({ ...(await rpc<Me>("ess_me")), clientAt: Date.now() }),
    history: (pk) => rpc<History>("ess_history", { p_pk: pk }),
    punch: (lat, lng, acc, photo, at) => rpc<PunchResult>("ess_punch", { p_lat: lat, p_lng: lng, p_acc: acc, ...(photo ? { p_photo: photo } : {}), ...(at ? { p_at: at } : {}) }),
    request: async (kind, data) => (await rpc<{ request: Req }>("ess_request", { p_kind: kind, p_data: data })).request,
    cancel: (id) => rpc("ess_cancel", { p_id: id }),
    edit: async (id, _kind, data) => { const x = await rpc<{ request?: Req; conflict?: boolean }>("ess_edit", { p_id: id, p_data: data }); return x.request ?? { conflict: true as const }; },
    amend: async (id, type, data, reason) => { const x = await rpc<{ request?: Req; conflict?: boolean }>("ess_amend", { p_id: id, p_type: type, p_data: data, p_reason: reason }); return x.request ?? { conflict: true as const }; },
    amendCancel: (id) => rpc("ess_amend_cancel", { p_id: id }),
    amendDecide: (id, approve, note) => rpc("ess_amend_decide", { p_id: id, p_approve: approve, p_note: note }),
    team: () => rpc<Team>("ess_team"),
    payslips: () => rpc<SlipSummary[]>("ess_payslips"),
    payslip: (pk) => rpc<Slip>("ess_payslip", { p_pk: pk }),
    decide: (id, approve, note) => rpc("ess_decide", { p_id: id, p_approve: approve, p_note: note }),
    async upload(code, blob) {
      const path = `${code.trim().toUpperCase()}/${crypto.randomUUID()}.jpg`;
      const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw new Error(/exceeded|too large|size/i.test(error.message) ? "รูปใหญ่เกินไป (ไม่เกิน 3 MB)" : friendly(error));
      return path;
    },
    async photoUrl(path) {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 600);
      if (error || !data) throw new Error("เปิดรูปไม่ได้");
      return data.signedUrl;
    },
    async removePhoto(path) { await sb.storage.from(BUCKET).remove([path]); },
    profile: () => rpc<ProfileInfo>("ess_profile_get"),
    async profileRequest(data) { await rpc("ess_profile_request", { p_data: data }); },
    async forgot(code) { await rpc("ess_forgot_password", { p_code: code.trim() }); },
    mpCreate: async (d) => (await rpc<{ request: Manpower }>("ess_mp_create", { p_data: d })).request,
    mpMine: () => rpc<Manpower[]>("ess_mp_mine"),
    mpTeam: () => rpc<Manpower[]>("ess_mp_team"),
    mpCancel: (id) => rpc("ess_mp_cancel", { p_id: id }),
    mpDecide: (id, approve, note) => rpc("ess_mp_decide", { p_id: id, p_approve: approve, p_note: note }),
    selfGet: () => rpc<SelfReview>("ess_self_get"),
    async selfSave(body) { await rpc("ess_self_save", { p_body: body }); },
    async pushSub(s) { await rpc("ess_push_sub", { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth, p_ua: s.ua ?? null }); },
    async pushUnsub(endpoint) { await rpc("ess_push_unsub", { p_endpoint: endpoint }); },
  };
}

/* ---------- โหมดตัวอย่าง ---------- */
/* สลิปตัวอย่างสำหรับโหมดทดลอง (ตัวเลขสมมติ) */
const DEMO_SLIPS: Slip[] = ["2026-11", "2026-10", "2026-09"].map((pk, i) => {
  const base = 28000 + i * 0, ot = [1850, 0, 920][i], late = [0, 150, 0][i], sso = 750, tax = [310, 310, 305][i];
  const gross = base + ot + 1500, totalDed = late + sso + tax;
  const m = +pk.slice(5, 7), y = +pk.slice(0, 4);
  return {
    pk, payDate: `${pk}-28`, start: `${pk}-01`, end: `${pk}-${new Date(y, m, 0).getDate()}`, code: "D001", name: "สมใจ ใจดี", dept: "ทรัพยากรบุคคล", position: "เจ้าหน้าที่บุคคล", bank: "กสิกรไทย", acct: "•••-•-•••89-0",
    earn: [{ name: "เงินเดือน", amount: base }, { name: "ค่าตำแหน่ง", amount: 1500 }, ...(ot ? [{ name: "ค่าล่วงเวลา 1.5 เท่า (8 ชม.)", amount: ot }] : [])],
    deductions: [...(late ? [{ name: "หักมาสาย 30 นาที", amount: late }] : []), { name: "ประกันสังคม 5%", amount: sso }, { name: "ภาษีหัก ณ ที่จ่าย", amount: tax }],
    gross, totalDed, net: gross - totalDed, time: { sched: 21, present: 21, absent: 0, leaveDays: 0 },
    ytd: { gross: gross * m, tax: tax * m, sso: sso * m, pvd: 0, net: (gross - totalDed) * m, months: m },
  };
});

function demoApi(): Api {
  const now = new Date(Date.now() + 7 * 3600000);
  const today = now.toISOString().slice(0, 10);
  const nowT = now.toISOString().slice(11, 16);
  const punches: Punch[] = [];
  for (let i = 30; i >= 1; i--) {
    const d = addDays(today, -i);
    if (dow(d) === 0 || dow(d) === 6) continue;
    if (i === 11 || i === 6) continue; // วันที่ลืมสแกน / วันลาป่วย
    const late = i === 3 || i === 17 ? 22 : (i * 7) % 9;
    punches.push({ c: "D001", t: `${d} 08:${String(20 + late).padStart(2, "0")}`, src: "app", dv: "แอพพนักงาน · สำนักงานใหญ่" });
    if (i === 2) continue; // ลืมสแกนออก
    punches.push({ c: "D001", t: `${d} 17:${String(32 + i).padStart(2, "0")}`, src: "app", dv: "แอพพนักงาน · สำนักงานใหญ่" });
  }
  let n = 3;
  const mk = (r: Partial<Req>): Req => ({ id: "LV-000" + n++, kind: "LEAVE", e: "E1", date: today, status: "PENDING", createdAt: new Date().toISOString(), src: "app", ...r } as Req);
  const me: Me = {
    code: "D001", name: "สมใจ ใจดี", nick: "ใจ", position: "เจ้าหน้าที่บุคคล", dept: "ทรัพยากรบุคคล", division: "สำนักงาน", company: "CMN", startDate: "2022-01-01",
    today, now: today + "T" + nowT + ":00", inPayroll: true,
    emp: { id: "E1", shift: "O", pattern: "OFFICE5", team: "A", payType: "M" },
    shifts: [{ code: "O", name: "กะสำนักงาน", type: "WORK", start: "08:30", end: "17:30", brS: "12:00", brE: "13:00", grace: 10 }, { code: "OFF", name: "วันหยุด", type: "OFF" }, { code: "HOL", name: "วันหยุดนักขัตฤกษ์", type: "HOLIDAY" }],
    holidays: [{ date: today.slice(0, 4) + "-12-31", name: "วันสิ้นปี" }],
    leaveTypes: [{ code: "VACATION", name: "ลาพักร้อน", quota: 6 }, { code: "PERSONAL", name: "ลากิจ", quota: 6 }, { code: "SICK", name: "ลาป่วย", quota: 30 }, { code: "UNPAID", name: "ลาไม่รับค่าจ้าง", quota: 0 }],
    cutoff: 25, sites: [{ name: "สำนักงานใหญ่", lat: 13.7563, lng: 100.5018, radius: 200 }], roster: {}, punches,
    anywhere: /[?&]anywhere\b/.test(location.search),
    requests: [
      mk({ id: "LV-0002", leaveType: "VACATION", date: addDays(today, 12), dateTo: addDays(today, 13), reason: "พักผ่อนกับครอบครัว" }),
      mk({ id: "LV-0001", leaveType: "SICK", date: addDays(today, -6), status: "APPROVED", decidedBy: "หัวหน้า ตัวอย่าง", decidedAt: new Date(Date.now() - 4 * 86400000).toISOString(), reason: "ไข้หวัด" }),
      mk({ id: "OT-0001", kind: "OT", date: addDays(today, -2), otStart: addDays(today, -2) + " 18:00", otEnd: addDays(today, -2) + " 20:00", status: "REJECTED", decidedBy: "หัวหน้า ตัวอย่าง", decideNote: "งานเสร็จแล้ว", decidedAt: new Date(Date.now() - 86400000).toISOString() }),
    ],
    quotaOverride: {}, locked: [], manager: { code: "M001", name: "หัวหน้า ตัวอย่าง" }, teamSize: 3, pendingApprovals: 2,
  };
  const team: Team = {
    members: [{ code: "D002", name: "วิชัย ขยัน", nick: "ชัย", position: "พนักงานบัญชี" }, { code: "D003", name: "มาลี สุขใจ", nick: "ลี", position: "ธุรการ" }, { code: "D004", name: "ก้อง ตั้งใจ", position: "IT Support" }],
    requests: [
      { id: "LV-0101", kind: "LEAVE", e: "E2", code: "D002", name: "วิชัย ขยัน", nick: "ชัย", position: "พนักงานบัญชี", leaveType: "PERSONAL", date: addDays(today, 3), dateTo: addDays(today, 3), part: "PM", status: "PENDING", reason: "ติดต่อราชการ", createdAt: new Date().toISOString() },
      { id: "OT-0102", kind: "OT", e: "E3", code: "D003", name: "มาลี สุขใจ", nick: "ลี", position: "ธุรการ", date: today, otStart: today + " 17:30", otEnd: today + " 19:30", status: "PENDING", reason: "ปิดงานเอกสารสิ้นเดือน", createdAt: new Date().toISOString() },
      { id: "AJ-0103", kind: "ADJ", e: "E4", code: "D004", name: "ก้อง ตั้งใจ", position: "IT Support", date: addDays(today, -1), adjIn: addDays(today, -1) + " 08:30", adjOut: "", status: "APPROVED", reason: "ลืมสแกนเข้า", decidedBy: "สมใจ ใจดี", decidedAt: new Date().toISOString() },
    ],
  };
  let selfBody = "";
  const mpMine: Manpower[] = [];
  const mpTeam: Manpower[] = [{ id: "MP-2026-900", createdAt: new Date().toISOString(), requesterCode: "D777", requesterName: "หัวหน้าทีมตัวอย่าง", department: "คลังสินค้า", position: "เจ้าหน้าที่คลังสินค้า", headcount: 2, type: "Full-time", reason: "ทดแทนพนักงานเดิม", priority: "ปกติ", neededBy: addDays(today, 30), duties: "รับ-จ่ายสินค้า ตรวจนับสต็อก", measures: "ส่งสินค้าตรงเวลา 98% · สต็อกคลาดเคลื่อนไม่เกิน 0.5%", status: "PENDING_SUP" }];
  const prof: ProfileInfo = { cur: { phone: "081-000-0000", currentAddress: "123 ถ.ตัวอย่าง กรุงเทพฯ", emergencyName: "ญาติ ตัวอย่าง", emergencyPhone: "089-000-0000", emergencyRelation: "พี่สาว", bank: "กสิกรไทย", acct: "123-4-56789-0" }, requests: [] };
  const photos = new Map<string, string>();   // โหมดตัวอย่าง: เก็บรูปในหน่วยความจำของแท็บนี้เท่านั้น
  const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 250));
  let logged = sessionStorage.getItem("ess-demo") === "1";
  return {
    async session() { return logged; },
    async login(code) { if (!code.trim()) throw new Error("กรอกรหัสอะไรก็ได้"); logged = true; sessionStorage.setItem("ess-demo", "1"); },
    async logout() { logged = false; sessionStorage.removeItem("ess-demo"); },
    account: () => wait({ code: me.code, name: me.name, must_change: false }),
    async changePassword() { await wait(0); },
    me: () => { me.pendingApprovals = team.requests.filter((r) => r.status === "PENDING").length; me.now = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19); return wait(me).then((m) => ({ ...m, clientAt: Date.now() })); },
    history: () => wait({ punches: [], roster: {} }),
    async punch(lat, lng) {
      await wait(0);
      const near = Math.abs(lat - 13.7563) < 0.002 && Math.abs(lng - 100.5018) < 0.002;
      const inside = near || /[?&]inside\b/.test(location.search);
      if (!inside && !me.anywhere) return { outside: true, site: "สำนักงานใหญ่", distance: 1350, radius: 200 };
      const t = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ");
      me.punches.push({ c: me.code, t, src: "app", dv: `แอพพนักงาน · ${inside ? "สำนักงานใหญ่" : "นอกสถานที่"}` });
      return inside ? { ok: true, t, site: "สำนักงานใหญ่", distance: 42 } : { ok: true, t, distance: 1350, anywhere: true };
    },
    async request(kind, data) {
      await wait(0);
      const p = kind === "LEAVE" ? "LV" : kind === "OT" ? "OT" : kind === "SHIFT" ? "SC" : "AJ";
      const d = data as Record<string, string>;
      const r: Req = { id: `${p}-${String(n++).padStart(4, "0")}`, kind, e: "E1", date: d.date, status: "PENDING", reason: d.reason, createdAt: new Date().toISOString(), src: "app" };
      if (kind === "LEAVE") Object.assign(r, { dateTo: d.dateTo || d.date, leaveType: d.leaveType, part: d.date === (d.dateTo || d.date) ? d.part || "FULL" : "FULL" });
      if (kind === "OT") Object.assign(r, { otStart: `${d.date} ${d.start}`, otEnd: `${d.end < d.start ? addDays(d.date, 1) : d.date} ${d.end}` });
      if (kind === "ADJ") Object.assign(r, { adjIn: d.inT ? `${d.date} ${d.inT}` : "", adjOut: d.outT ? `${d.date} ${d.outT}` : "" });
      if (kind === "SHIFT") {
        const nm = (c?: string) => me.shifts.find((s) => s.code === c)?.name || c;
        Object.assign(r, { shift: d.shift, shiftName: nm(d.shift) }, d.date2 ? { date2: d.date2, shift2: d.shift2, shift2Name: nm(d.shift2) } : {});
      }
      const files = (data as { files?: string[] }).files;
      if (files?.length) r.files = files;
      me.requests.unshift(r);
      return r;
    },
    async cancel(id) { const r = me.requests.find((x) => x.id === id); if (r && r.status === "PENDING") { r.status = "CANCELLED"; return wait({ ok: true }); } return wait({ conflict: true }); },
    async edit(id, kind, data) {
      const r = me.requests.find((x) => x.id === id);
      if (!r || r.status !== "PENDING") return wait({ conflict: true as const });
      r.status = "CANCELLED";
      const nr = await (this as unknown as Api).request(kind, data);
      r.replacedBy = nr.id;
      return nr;
    },
    async amend(id, type, data, reason) {
      const r = me.requests.find((x) => x.id === id);
      if (!r || r.status !== "APPROVED") return wait({ conflict: true as const });
      if (!reason.trim()) throw new Error("กรุณาระบุเหตุผล");
      r.amend = { type, reason, status: "PENDING", createdAt: new Date().toISOString() };
      if (type === "EDIT") { const d = data as { date?: string; reason?: string }; r.amend.rec = { ...r, date: d.date || r.date, reason: d.reason ?? r.reason }; }
      return wait(r);
    },
    async amendCancel(id) { const r = me.requests.find((x) => x.id === id); if (r?.amend?.status === "PENDING") { delete r.amend; return wait({ ok: true }); } return wait({ conflict: true }); },
    async amendDecide(id, approve) {
      const r = team.requests.find((x) => x.id === id);
      if (!r?.amend || r.amend.status !== "PENDING") return wait({ conflict: true });
      if (approve) { r.status = "CANCELLED"; delete r.amend; } else r.amend.status = "REJECTED";
      return wait({ ok: true });
    },
    team: () => wait(team),
    payslips: () => wait(DEMO_SLIPS.map((x) => ({ pk: x.pk, payDate: x.payDate, net: x.net, gross: x.gross, totalDed: x.totalDed }))),
    async payslip(pk) { const x = DEMO_SLIPS.find((y) => y.pk === pk); if (!x) throw new Error("ยังไม่มีสลิปงวดนี้"); return wait(x); },
    async upload(code, blob) { await wait(0); const p = `${code}/demo-${photos.size + 1}.jpg`; photos.set(p, URL.createObjectURL(blob)); return p; },
    async photoUrl(p) { const u = photos.get(p); if (!u) throw new Error("ไม่พบรูป (โหมดตัวอย่างเก็บรูปไว้ชั่วคราวเท่านั้น)"); return u; },
    async removePhoto(p) { photos.delete(p); },
    async profile() { return wait(prof); },
    async profileRequest(d) { await wait(0); prof.requests.unshift({ id: prof.requests.length + 1, data: d, status: "PENDING", createdAt: new Date().toISOString() }); },
    async forgot() { await wait(0); },
    async mpCreate(d) {
      const r: Manpower = { id: `MP-2026-${String(mpMine.length + 1).padStart(3, "0")}`, createdAt: new Date().toISOString(), requesterCode: "D001", requesterName: me.name, position: d.position, headcount: d.headcount, type: d.type, reason: d.reason, priority: d.priority, neededBy: d.neededBy, duties: d.duties, measures: d.measures, qualifications: d.qualifications, note: d.note, status: "PENDING_SUP", supName: "ผู้บังคับบัญชาตัวอย่าง" };
      mpMine.unshift(r); return wait(r);
    },
    mpMine: () => wait(mpMine),
    mpTeam: () => wait(mpTeam),
    selfGet: () => wait({ eligible: true, year: new Date().getFullYear(), open: true, deadline: null, body: selfBody, updated_at: null }),
    async selfSave(body) { selfBody = body; await wait(0); },
    async pushSub() { await wait(0); },
    async pushUnsub() { await wait(0); },
    async mpCancel(id) { const r = mpMine.find((x) => x.id === id); if (!r || !/^PENDING/.test(r.status)) return wait({ conflict: true }); r.status = "CANCELLED"; return wait({ ok: true }); },
    async mpDecide(id, approve, note) { const r = mpTeam.find((x) => x.id === id); if (!r || r.status !== "PENDING_SUP") return wait({ conflict: true }); r.status = approve ? "PENDING_HR" : "REJECTED"; r.supNote = note; return wait({ ok: true }); },
    async decide(id, approve, note) {
      const r = team.requests.find((x) => x.id === id);
      if (!r || r.status !== "PENDING") return wait({ conflict: true });
      Object.assign(r, { status: approve ? "APPROVED" : "REJECTED", decidedBy: me.name, decidedAt: new Date().toISOString(), decideNote: note });
      return wait({ ok: true });
    },
  };
}

export const api: Api = DEMO ? demoApi() : realApi();
