/* ประเมินผลประจำปี — ฝั่งผู้ประเมิน: ล็อกอินด้วยรหัสพนักงาน + รหัสผ่าน แล้วเรียกฟังก์ชัน pm.annual_* (ดู supabase/migrations/20261204000100_annual_appraisal.sql)
   ใช้ Supabase client แยก (storageKey เดียวกับหน้า /appraisal/ เดิม) เพื่อไม่ทับ session ของ HR ที่ล็อกอินอยู่ในเบราว์เซอร์เดียวกัน
   ?demo=1 = ตัวอย่างด้วยข้อมูลสมมติ ไม่เชื่อมฐานข้อมูล (ใช้ฝึก/ทดสอบหน้าจอ) */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE } from "./supabase";
import type { PrelimSource } from "./annualPrelim";

export const EMAIL_DOMAIN = "@appraisal.local";
export const DEMO = typeof location !== "undefined" && /[?&]demo=1\b/.test(location.search);

export interface AnnualRound { year: number; phase: number; open: boolean; deadline: string | null }
export interface AnnualMe { code: string; name: string; must_change: boolean; linked: boolean; round: AnnualRound | null }
export interface AnnualInfo {
  name: string; nick?: string; position?: string; dept?: string; company?: string; level: string; levelName?: string;
  hireDate?: string; jobId?: string; compMax: number; kpiMax: number; behaviorMax: number;
  /** สถิติการมาทำงานในรอบประเมิน + คะแนนส่วนนี้ (HR ส่งมาพร้อมรายชื่อ) */
  att?: AttStats;
}
export interface AttStats {
  /* null = HR ยังไม่ได้บันทึกช่องนั้น */
  late: number | null; sick: number | null; personal: number | null; absent: number | null;
  score: { late: number | null; sick: number | null; personal: number | null; absent: number | null; total: number | null; max: number };
  from?: string; to?: string; at?: string;
}
export interface CompRow { id?: string; type?: string; name: string; weight: number | string; expected?: number | string; rating: number | string; def?: string; lv?: string[] }
export interface KpiRow { code?: string; name: string; weight: number | string; rating: number | string; target?: string; formula?: string; r?: string[] }
export interface AnnualForm { comps: CompRow[]; kpi: KpiRow[]; strengths: string; develop: string; comment: string }
export type FormStatus = "none" | "draft" | "submitted";
export interface AnnualItem {
  plan_id: string; year: number; emp_code: string; info: AnnualInfo; role: 1 | 2;
  /** ข้อมูลประกอบเกรดเบื้องต้น (ไม่มี = ฐานข้อมูลรุ่นเก่า ไม่แสดงเกรด) */
  prelim?: PrelimSource;
  /** เฉพาะผู้ประเมินคนที่ 2: ผลของผู้ประเมินคนที่ 1 (มี form เมื่อคนที่ 1 ส่งแล้วเท่านั้น) */
  first?: { submitted: boolean; at?: string | null; form?: AnnualForm } | null;
  form: AnnualForm; self?: string; status: FormStatus | null; updated_at: string | null; submitted_at: string | null;
}
export interface SaveResult { status: FormStatus; updated_at: string; submitted_at: string | null; form: AnnualForm }

export interface AnnualApi {
  session(): Promise<boolean>;
  login(code: string, password: string): Promise<void>;
  logout(): Promise<void>;
  me(): Promise<AnnualMe>;
  changePassword(password: string): Promise<void>;
  items(): Promise<AnnualItem[]>;
  save(planId: string, form: AnnualForm, submit: boolean): Promise<SaveResult>;
}

/** แบบฟอร์มที่ได้จากฐานข้อมูลอาจไม่ครบทุกคีย์ — เติมค่าเริ่มต้นให้หน้าจอ */
export function normalizeForm(f: Partial<AnnualForm> | null | undefined): AnnualForm {
  const x = JSON.parse(JSON.stringify(f ?? {})) as Partial<AnnualForm>;
  return {
    comps: Array.isArray(x.comps) ? x.comps : [], kpi: Array.isArray(x.kpi) ? x.kpi : [],
    strengths: x.strengths ?? "", develop: x.develop ?? "", comment: x.comment ?? "",
  };
}

/* ---------- ของจริง (Supabase) ---------- */
function realApi(): AnnualApi {
  const sb: SupabaseClient<any, any, any> = createClient(SUPABASE.url, SUPABASE.key, { db: { schema: "pm" }, auth: { storageKey: "hr-appraisal-auth", persistSession: true } });
  const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}, schema: "pm" | "public" = "pm"): Promise<T> => {
    const { data, error } = await (schema === "pm" ? sb : sb.schema(schema)).rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  };
  return {
    async session() { const { data } = await sb.auth.getSession(); return !!data.session; },
    async login(code, password) {
      const { error } = await sb.auth.signInWithPassword({ email: code.trim().toLowerCase() + EMAIL_DOMAIN, password });
      if (error) throw new Error(/invalid/i.test(error.message) ? "รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง" : error.message);
    },
    async logout() { await sb.auth.signOut(); },
    me: () => rpc<AnnualMe>("annual_me"),
    async changePassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw new Error(/should be different/i.test(error.message) ? "รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม" : error.message);
      // ยืนยันจากฝั่งฐานข้อมูลว่ารหัสผ่านเปลี่ยนจริง (ฟังก์ชันเดิมของหน้า /appraisal/)
      if (!(await rpc<boolean>("appr_password_changed", {}, "public"))) throw new Error("ระบบยังไม่พบการเปลี่ยนรหัสผ่าน กรุณาลองอีกครั้ง");
    },
    items: () => rpc<AnnualItem[]>("annual_my_items"),
    save: (planId, form, submit) => rpc<SaveResult>("annual_save", { p_plan: planId, p_form: form, p_submit: submit }),
  };
}

/** กลุ่มสมรรถนะตามลำดับที่แสดง: Core → Functional → Managerial (ระดับจัดการขึ้นไป) → อื่น ๆ · คงลำดับเดิมในกลุ่มและเก็บ index เดิมไว้ใช้บันทึก */
const COMP_GROUPS = ["Core", "Functional", "Managerial"] as const;
export const COMP_GROUP_LABEL: Record<string, string> = { Core: "Core Competency", Functional: "Functional Competency", Managerial: "Managerial Competency" };
export function groupComps(comps: CompRow[]): { type: string; label: string; rows: { row: CompRow; i: number }[] }[] {
  const key = (t?: string) => COMP_GROUPS.find((g) => g.toLowerCase() === String(t ?? "").trim().toLowerCase()) ?? (String(t ?? "").trim() || "อื่น ๆ");
  const map = new Map<string, { row: CompRow; i: number }[]>();
  comps.forEach((row, i) => { const k = key(row.type); map.set(k, [...(map.get(k) ?? []), { row, i }]); });
  const rank = (k: string) => { const n = COMP_GROUPS.indexOf(k as (typeof COMP_GROUPS)[number]); return n < 0 ? COMP_GROUPS.length : n; };
  return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([type, rows]) => ({ type, label: COMP_GROUP_LABEL[type] ?? type, rows }));
}

/* ---------- ตัวอย่าง (?demo=1) ---------- */
export const demoComps = (n: number): CompRow[] => ["การมุ่งผลสัมฤทธิ์", "การทำงานเป็นทีม", "การสื่อสาร", "ความรับผิดชอบ", "การเรียนรู้และพัฒนาตนเอง", "การบริการลูกค้า"].slice(0, n).map((name, i) => ({
  id: "C0" + (i + 1), type: i < 3 ? "Core" : i < 5 ? "Functional" : "Managerial", name, weight: i < 4 ? 17 : 16, expected: 3, rating: "", def: "ตัวอย่างคำอธิบายสมรรถนะ " + name,
  lv: ["ต่ำกว่ามาตรฐาน", "ต้องปรับปรุง", "ตามมาตรฐาน", "ดีมาก", "ดีเยี่ยม"],
}));
export const demoKpis: KpiRow[] = [
  { code: "K-SALES", name: "ยอดขายเทียบเป้า", weight: 60, rating: "", target: "100% ของเป้า", formula: "ยอดขายจริง ÷ เป้าหมาย", r: ["< 90%", "90–99%", "100–109%", "110–119%", "≥ 120%"] },
  { code: "K-QUAL", name: "คุณภาพงาน", weight: 40, rating: "", target: "ข้อผิดพลาด < 2%", formula: "จำนวนงานที่ต้องแก้ ÷ งานทั้งหมด" },
];

/** ตรวจ/ล้างแบบฟอร์มแบบเดียวกับฟังก์ชันฝั่งฐานข้อมูล (annual_clean_form) — ใช้ในโหมดตัวอย่าง */
export function cleanDemoForm(baseForm: AnnualForm, f: AnnualForm, submit: boolean): AnnualForm {
  const base = normalizeForm(baseForm), out = normalizeForm(f);
  const manual = !base.kpi.some((k) => k.code);
  const rate = (v: unknown) => (["1", "2", "3", "4", "5"].includes(String(v)) ? String(v) : "");
  const comps = base.comps.map((c, i) => ({ ...c, rating: rate(out.comps[i]?.rating) }));
  const kpi = manual ? out.kpi.slice(0, 20).map((k) => ({ code: "", name: String(k.name ?? "").trim(), weight: k.weight, rating: rate(k.rating) })) : base.kpi.map((k, i) => ({ ...k, rating: rate(out.kpi[i]?.rating) }));
  const wsum = kpi.reduce((s, k) => s + (Number(k.weight) || 0), 0);
  const missing = comps.some((c) => c.rating === "") || kpi.length === 0 || kpi.some((k) => k.rating === "" || !String(k.name).trim());
  if (submit && (missing || Math.abs(wsum - 100) > 0.001)) throw new Error("ยังให้คะแนนไม่ครบ (สมรรถนะทุกข้อ + KPI ทุกตัว และน้ำหนัก KPI รวม 100%)");
  return { comps, kpi, strengths: out.strengths, develop: out.develop, comment: out.comment };
}

function demoApi(): AnnualApi {
  let signedIn = false, mustChange = true;
  const deadline = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
  const mk = (n: number, role: 1 | 2, name: string, nick: string, level: string, code: string, manual = false): AnnualItem => ({
    plan_id: "demo-" + n, year: new Date().getFullYear(), emp_code: code, role, status: "none", updated_at: null, submitted_at: null,
    info: { name, nick, position: ["เจ้าหน้าที่ขาย", "ผู้ช่วยผู้จัดการ", "เจ้าหน้าที่บัญชี"][n % 3], dept: ["ฝ่ายขาย", "ฝ่ายปฏิบัติการ", "ฝ่ายบัญชี"][n % 3], company: "CMN", level, levelName: level === "M1" ? "ผู้ช่วยผู้จัดการ/ผู้จัดการ" : "เจ้าหน้าที่",
      hireDate: "2021-04-01", jobId: "DEMO0" + n, compMax: level === "M1" ? 22.5 : 15, kpiMax: level === "M1" ? 52.5 : 35, behaviorMax: level === "M1" ? 75 : 50,
      att: { late: n * 2, sick: n, personal: n > 2 ? 3 : 0, absent: n > 3 ? 1 : 0, score: { late: n * 2 <= 3 ? 10 : 7, sick: 10, personal: n > 2 ? 7 : 10, absent: n > 3 ? 10 : 20, total: (n * 2 <= 3 ? 10 : 7) + 10 + (n > 2 ? 7 : 10) + (n > 3 ? 10 : 20), max: 50 },
        from: new Date().getFullYear() + "-01-01", to: new Date().getFullYear() + "-12-31", at: new Date().toISOString() } },
    prelim: { disc: n === 2 ? 30 : 40, line_lead: false, two: role === 2 },
    form: { comps: demoComps(level === "M1" ? 6 : 5), kpi: manual ? [] : JSON.parse(JSON.stringify(demoKpis)), strengths: "", develop: "", comment: "" },
  });
  let items: AnnualItem[] = [
    mk(1, 1, "สมหญิง ตัวอย่าง", "หญิง", "O1", "D001"),
    mk(2, 1, "สมชาย ทดลอง", "ชาย", "M1", "D002"),
    mk(3, 2, "วิชัย สมมติ", "ชัย", "O1", "D003"),
    mk(4, 1, "นภา ใจดี", "นภา", "O1", "D004", true),
  ];
  const f3 = items[2].form;
  items[2].first = { submitted: true, at: new Date(Date.now() - 3 * 86400000).toISOString(), form: { ...f3, comps: f3.comps.map((c, i) => ({ ...c, rating: String(3 + (i % 3)) })), kpi: f3.kpi.map((k, i) => ({ ...k, rating: String(4 + (i % 2)) })), strengths: "ตัวอย่าง: ทำงานตรงเวลา", develop: "", comment: "ตัวอย่าง: ควรมอบหมายงานที่ท้าทายขึ้น" } };
  const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
  return {
    async session() { return signedIn; },
    async login(code, password) { await wait(); if (!code.trim() || !password) throw new Error("รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง"); signedIn = true; },
    async logout() { signedIn = false; },
    async me() { await wait(100); return { code: "DEMO", name: "ผู้ประเมินตัวอย่าง", must_change: mustChange, linked: true, round: { year: new Date().getFullYear(), phase: 2, open: true, deadline } }; },
    async changePassword(password) { await wait(); if (password.length < 8) throw new Error("รหัสผ่านสั้นเกินไป"); mustChange = false; },
    async items() { await wait(150); return JSON.parse(JSON.stringify(items)); },
    async save(planId, form, submit) {
      await wait();
      const it = items.find((x) => x.plan_id === planId);
      if (!it) throw new Error("ไม่ได้รับมอบหมายให้ประเมินพนักงานคนนี้");
      if (it.status === "submitted") throw new Error("ส่งผลการประเมินแล้ว ถ้าต้องแก้ไขให้ติดต่อ HR");
      const now = new Date().toISOString();
      const f = cleanDemoForm(it.form, form, submit);
      items = items.map((x) => (x.plan_id === planId ? { ...x, form: f, status: submit ? "submitted" : "draft", updated_at: now, submitted_at: submit ? now : null } : x));
      return { status: submit ? "submitted" : "draft", updated_at: now, submitted_at: submit ? now : null, form: f };
    },
  };
}

/** สร้างครั้งแรกที่เปิดหน้าผู้ประเมิน (ไม่สร้าง client เพิ่มตอนเปิดหน้า HR ปกติ) */
let cached: AnnualApi | null = null;
export const getAnnualApi = (): AnnualApi => (cached ??= DEMO ? demoApi() : realApi());
