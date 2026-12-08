/* ประเมินผลประจำปี — ฝั่ง HR: มอบหมายผู้ประเมิน, สถิติ/วินัย, ผลรวมและเกรด, บัญชีผู้ประเมิน, ย้ายข้อมูลจากหน้าเดิม
   ใช้ session ของ HR (client เดียวกับทั้งแอป) เรียกฟังก์ชัน pm.annual_hr_* (ดู supabase/migrations/20261204000100_annual_appraisal.sql)
   ?demo=1 = ข้อมูลสมมติในหน่วยความจำ (ไม่เชื่อมฐานข้อมูล) */
import { supabase } from "./supabase";
import { DEMO, cleanDemoForm, demoComps, demoKpis, normalizeForm, type AnnualForm, type AnnualInfo, type FormStatus, type SaveResult } from "./annual";
import { DISCIPLINE_DEFAULT, computeResult, type Att, type DisciplineRow } from "./annualScoring";
import type { PublishItem, Roster } from "./annualRoster";
import type { PayInfo } from "./annualRaise";
import { autoAttByCode, allAttendanceRecords, effectiveAtt, payrollAttendanceFromDocs, type AttCounts, type AttRecord, type PlDoc } from "./annualAttendance";

export interface HrSettings {
  cycle_start: string; cycle_end: string; deadline: string | null; pay_date: string | null; phase: 1 | 2 | 3 | 4; discipline_table: DisciplineRow[];
}
export interface HrForm { slot: 1 | 2; status: FormStatus; updated_at: string | null; updated_by: string | null; submitted_at: string | null; form: AnnualForm }
export interface HrPerson {
  plan_id: string; employee_id: string; emp_code: string; info: Partial<AnnualInfo> & { name?: string };
  evaluator_code: string | null; evaluator2_code: string | null; weight2: number;
  exempt: boolean; line_lead: boolean | null; special_raise: boolean; att: Att; disc_code: string; forms: HrForm[];
  /** สถานะตามทะเบียนพนักงาน: false = ลาออกแล้ว (ไม่มีค่า = ยังอยู่ — รองรับฐานข้อมูลที่ยังไม่ติดตั้งตัวซ่อนคนลาออก) */
  active?: boolean | null; end_date?: string | null; evaluator_active?: boolean | null; evaluator2_active?: boolean | null;
}
export interface HrOverview { cycle_id: string; year: number; settings: HrSettings; people: HrPerson[] }
export interface DirEmployee { code: string; name: string; nick: string }
export interface AttendanceSource { records: AttRecord[]; periods: string[]; error?: string }
export interface AccountRow { emp_code: string; name: string; must_change: boolean; reset_at: string | null; changed_at: string | null; last_sign_in_at: string | null }
export interface AccountResult { code: string; ok: boolean; note: string }
export interface ImportResult { year: number; cycle_id: string; items: number; skipped_items: number; flags: number; skipped_flags: number }
export type PersonPatch = Partial<{
  evaluator_code: string; evaluator2_code: string; weight2: number; exempt: boolean; line_lead: boolean | null; special_raise: boolean; att: Att; disc_code: string;
}>;
export type SettingsPatch = Partial<Omit<HrSettings, "phase" | "deadline" | "pay_date"> & { phase: number; deadline: string | null; pay_date: string | null }>;

export interface HrApi {
  overview(): Promise<HrOverview | null>;
  employees(): Promise<DirEmployee[]>;
  attendance(hrCodes: string[]): Promise<AttendanceSource>;
  setSettings(patch: SettingsPatch): Promise<void>;
  setPerson(planId: string, patch: PersonPatch): Promise<{ weight2: number }>;
  saveForm(planId: string, slot: 1 | 2, form: AnnualForm, submit: boolean): Promise<SaveResult>;
  reopen(planId: string, slot: 1 | 2): Promise<boolean>;
  /** ล้างคะแนนกลับเป็นแบบฟอร์มเปล่า (planId ว่าง = ทุกฉบับในรอบ, slot ว่าง = ทั้ง 2 ผู้ประเมิน) — คืนจำนวนฉบับที่ล้าง */
  resetForms(planId?: string | null, slot?: 1 | 2 | null): Promise<number>;
  importPortal(year?: number): Promise<ImportResult>;
  /** ทะเบียนพนักงาน + กรอบสมรรถนะ/KPI จากแอปหลัก (ใช้สร้างแบบฟอร์มของคนที่ดึงเข้ารอบ) */
  roster(): Promise<Roster>;
  addToRound(items: PublishItem[]): Promise<number>;
  /** อัตราค่าจ้างปัจจุบันของ 1 คนจากระบบเงินเดือน (สิทธิ์คุมฝั่งฐานข้อมูล) */
  payInfo(code: string): Promise<PayInfo>;
  /** ปรับอัตรา 1 คนเข้าระบบเงินเดือน — ฟังก์ชันเดียวกับปุ่มแก้ไขในโปรไฟล์พนักงาน */
  payRaise(code: string, base: unknown, salary: number, from: string, note: string): Promise<"ok" | "conflict" | "denied" | "missing">;
  accounts(): Promise<AccountRow[]>;
  accountAction(action: "create" | "reset", people: { code: string; name: string }[]): Promise<AccountResult[]>;
}

/* ---------- ตัวช่วยคำนวณ (ใช้ร่วมกันทุกหน้า) ---------- */
export const DEFAULT_W2 = 40;
export const PHASES: { id: 1 | 2 | 3 | 4; title: string; sub: string }[] = [
  { id: 1, title: "เปิดรอบการประเมิน", sub: "HR ประกาศรอบและเตรียมข้อมูล" },
  { id: 2, title: "ผู้ประเมินให้คะแนน", sub: "ผู้ประเมินกรอกแบบประเมิน" },
  { id: 3, title: "HR ตรวจสอบและปรับเทียบ", sub: "ตรวจสถิติ วินัย และผลรวม" },
  { id: 4, title: "สรุปและประกาศผล", sub: "ประกาศเกรด โบนัส ปรับเงินเดือน (ผู้ประเมินแก้ไม่ได้แล้ว)" },
];
export const PROBATION_DAYS = 120;

const addDaysIso = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** ผ่านทดลองงานหรือยัง ณ วันสิ้นรอบ (ทดลองงาน 120 วันนับจากวันเริ่มงาน — เหมือนแอปหลัก) */
export const isProbation = (hireDate: string | undefined, cycleEnd: string) => !!hireDate && addDaysIso(hireDate.slice(0, 10), PROBATION_DAYS) > cycleEnd;
/** หัวหน้าไลน์ผลิต: HR ติ๊กเอง ไม่งั้นเดาจากชื่อตำแหน่ง (เหมือนแอปหลัก) */
export const isLineLead = (p: Pick<HrPerson, "line_lead" | "info">) => (p.line_lead != null ? !!p.line_lead : /หัวหน้าไลน์/.test(p.info.position || ""));

export const formOf = (p: HrPerson, slot: 1 | 2): HrForm | undefined => p.forms.find((f) => f.slot === slot);
/** สถานะรวมของคน 1 คน: ส่งครบทุกฉบับ = done, ยังไม่เริ่มสักฉบับ = none, ที่เหลือ = draft */
export function overallStatus(p: HrPerson): "none" | "draft" | "done" {
  const slots: (1 | 2)[] = p.evaluator2_code ? [1, 2] : [1];
  const st = slots.map((s) => formOf(p, s)?.status ?? "none");
  if (st.every((x) => x === "submitted")) return "done";
  return st.every((x) => x === "none") ? "none" : "draft";
}
/** คนที่อยู่ในรอบจริง (ไม่ยกเว้น และมีโครงแบบประเมิน) */
/** กรองตามบริษัทที่ทำงาน (ปุ่มเลือกบริษัท CMN/CIL ของระบบ HR รวมศูนย์) — ว่าง = ทุกบริษัท · ไม่มีบริษัทในข้อมูล = แสดงไว้ (ไม่ซ่อนใครเงียบ ๆ) */
export const inCompany = (company: string | null | undefined, selected: string) => !selected || !company || company.trim().toUpperCase() === selected.toUpperCase();
export const isResigned = (p: Pick<HrPerson, "active">) => p.active === false;
/** อยู่นอกรอบ: ยกเว้นโดย HR หรือลาออกแล้ว */
export const isOut = (p: Pick<HrPerson, "active" | "exempt">) => p.exempt || isResigned(p);
export const inRound = (p: HrPerson) => !isOut(p) && p.forms.length > 0;
/** รหัสผู้ประเมินที่ลาออกแล้ว (ดูจากแถวที่อ้างถึงเขา) */
export const resignedEvaluators = (people: HrPerson[]) => {
  const s = new Set<string>();
  people.forEach((p) => { if (p.evaluator_code && p.evaluator_active === false) s.add(p.evaluator_code); if (p.evaluator2_code && p.evaluator2_active === false) s.add(p.evaluator2_code); });
  return s;
};

export function resultOf(p: HrPerson, s: HrSettings, auto: AttCounts | undefined) {
  const info = p.info;
  const att = effectiveAtt(auto || { late: 0, sick: 0, personal: 0, absent: 0 }, p.att);
  const ev = formOf(p, 1)?.form, ev2 = p.evaluator2_code ? formOf(p, 2)?.form : null;
  const r = computeResult({
    emp: { level: info.level || "O1", hireDate: info.hireDate, status: isProbation(info.hireDate, s.cycle_end) ? "probation" : "permanent", specialRaise: p.special_raise, productionLineLead: isLineLead(p) },
    ev, ev2, w2: p.evaluator2_code ? p.weight2 : 0, att, discCode: p.disc_code, discTable: s.discipline_table, cycleEnd: s.cycle_end,
  });
  return { ...r, attValues: att, autoAtt: auto };
}
export type PersonResult = ReturnType<typeof resultOf>;

/* ---------- ของจริง (Supabase) ---------- */
function realApi(): HrApi {
  const sb = supabase;
  if (!sb) throw new Error("ไม่ได้เชื่อมฐานข้อมูล");
  const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}, schema: "pm" | "public" = "pm"): Promise<T> => {
    const { data, error } = await (schema === "pm" ? sb : sb.schema(schema)).rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  };
  return {
    overview: () => rpc<HrOverview | null>("annual_hr_overview"),
    async employees() {
      const { data, error } = await sb.from("employees").select("employee_code, first_name_th, last_name_th, nickname, status").neq("status", "terminated").order("employee_code").limit(2000);
      if (error) throw new Error(error.message);
      return (data ?? []).map((e: any) => ({ code: e.employee_code, name: `${e.first_name_th ?? ""} ${e.last_name_th && e.last_name_th !== "-" ? e.last_name_th : ""}`.trim(), nick: e.nickname ?? "" }));
    },
    async attendance(hrCodes) {
      // อ่านจากระบบเงินเดือน (plfl_doc) และบันทึกที่ HR กรอกเองในแอปหลัก (hr_db) — สิทธิ์อ่านคุมด้วย RLS ของตารางเหล่านั้น (เหมือนแอปหลัก)
      try {
        const pub = sb.schema("public");
        const a = await pub.from("plfl_doc").select("key, data").or("key.eq.employees,key.eq.config");
        if (a.error) throw a.error;
        const b = await pub.from("plfl_doc").select("key, calc:data->calc").like("key", "period:%");
        if (b.error) throw b.error;
        const docs: PlDoc[] = [...(a.data ?? []), ...(b.data ?? []).map((x: any) => ({ key: x.key, data: { calc: x.calc || [] } }))];
        const payroll = payrollAttendanceFromDocs(docs, hrCodes);
        const m = await pub.from("hr_db").select("att:data->attendanceRecords").eq("id", "main").maybeSingle();
        const manual: AttRecord[] = !m.error && Array.isArray((m.data as any)?.att) ? (m.data as any).att : [];
        return { records: allAttendanceRecords(manual, payroll), periods: payroll.periods };
      } catch (e) {
        return { records: [], periods: [], error: e instanceof Error ? e.message : String((e as any)?.message ?? e) };
      }
    },
    async setSettings(patch) { await rpc("annual_hr_set_settings", { p_settings: patch }); },
    setPerson: (planId, patch) => rpc<{ weight2: number }>("annual_hr_set_person", { p_plan: planId, p_patch: patch }),
    saveForm: (planId, slot, form, submit) => rpc<SaveResult>("annual_hr_save_form", { p_plan: planId, p_slot: slot, p_form: form, p_submit: submit }),
    async reopen(planId, slot) { return !!(await rpc<{ reopened: boolean }>("annual_hr_reopen", { p_plan: planId, p_slot: slot })).reopened; },
    async resetForms(planId, slot) { return (await rpc<{ reset: number }>("annual_hr_reset_forms", { p_plan: planId ?? null, p_slot: slot ?? null })).reset; },
    importPortal: (year) => rpc<ImportResult>("annual_import_portal", { p_year: year ?? null }),
    async roster() {
      const { data, error } = await sb.schema("public").from("hr_db").select("employees:data->employees, comps:data->competencies, kpis:data->kpiDefinitions, dict:data->competencyDictionary").eq("id", "main").maybeSingle();
      if (error) throw new Error(error.message);
      const d = (data ?? {}) as any;
      const arr = (x: unknown) => (Array.isArray(x) ? x : []);
      return { employees: arr(d.employees), fw: { competencies: arr(d.comps), kpis: arr(d.kpis), dict: arr(d.dict) } };
    },
    async addToRound(items) { return (await rpc<{ items: number }>("annual_hr_publish", { p_items: items })).items; },
    async payInfo(code) {
      const d = (await rpc<any>("plfl_emp_pay", { p_code: code }, "public")) ?? {};
      return {
        state: d.denied ? "denied" : d.missing ? "missing" : "ok",
        salary: Number(d.prof?.salary) || 0, daily: d.emp?.payType === "D", rates: Array.isArray(d.prof?.rates) ? d.prof.rates : [], base: d.prof ?? {},
      };
    },
    async payRaise(code, base, salary, from, note) {
      const d = (await rpc<any>("plfl_emp_pay_save", { p_code: code, p_base: base, p_patch: { salary, rateFrom: from, note } }, "public")) ?? {};
      return d.ok ? "ok" : d.conflict ? "conflict" : d.denied ? "denied" : "missing";
    },
    async accounts() { return (await rpc<AccountRow[] | null>("appr_admin_accounts", {}, "public")) ?? []; },
    async accountAction(action, people) {
      const { data, error } = await sb.functions.invoke("appr-accounts", { body: { action, people } });
      if (error) {
        let m = error.message;
        try { m = (await (error as any).context.json()).error || m; } catch { /* ignore */ }
        throw new Error(m);
      }
      return (data?.results ?? []) as AccountResult[];
    },
  };
}

/* ---------- ตัวอย่าง (?demo=1) ---------- */
function demoApi(): HrApi {
  const year = new Date().getFullYear();
  const dir: DirEmployee[] = [
    { code: "M01", name: "มานะ หัวหน้าตัวอย่าง", nick: "นะ" }, { code: "M02", name: "มาลี ผู้จัดการสมมติ", nick: "ลี" }, { code: "M03", name: "มนัส ผู้อำนวยการทดลอง", nick: "นัส" },
    { code: "D001", name: "สมหญิง ตัวอย่าง", nick: "หญิง" }, { code: "D002", name: "สมชาย ทดลอง", nick: "ชาย" }, { code: "D003", name: "วิชัย สมมติ", nick: "ชัย" },
    { code: "D004", name: "นภา ใจดี", nick: "นภา" }, { code: "D005", name: "ปราณี ไลน์ผลิต", nick: "นี" }, { code: "D006", name: "อนุชา เพิ่งเริ่มงาน", nick: "ชา" },
    { code: "D007", name: "พิมพ์ ไม่อยู่ในเกณฑ์", nick: "พิมพ์" }, { code: "D009", name: "ลาภ ลาออกแล้ว", nick: "ลาภ" }, { code: "D010", name: "ปรีชา ผู้ประเมินลาออก", nick: "ชา" }, { code: "D008", name: "ชาติ ยังไม่มีผู้ประเมิน", nick: "ชาติ" },
  ];
  const nameOf = (c: string) => dir.find((d) => d.code === c);
  const demoPay: Record<string, { salary: number; rates: { from: string; salary: number; note: string }[] }> = {};   // อัตราสมมติ
  const maxes = (level: string) => { const bm = ["M1", "M2", "D1", "D2", "C"].includes(level) ? 75 : 50; return { compMax: +(bm * 0.3).toFixed(2), kpiMax: +(bm * 0.7).toFixed(2), behaviorMax: bm }; };
  const skeleton = (level: string, manual = false): AnnualForm => ({ comps: demoComps(["M1", "M2"].includes(level) ? 6 : 5), kpi: manual ? [] : JSON.parse(JSON.stringify(demoKpis)), strengths: "", develop: "", comment: "" });
  const filled = (f: AnnualForm, r: number[]): AnnualForm => ({ ...f, comps: f.comps.map((c, i) => ({ ...c, rating: String(r[i % r.length]) })), kpi: f.kpi.map((k, i) => ({ ...k, rating: String(r[(i + 1) % r.length]) })), strengths: "ตัวอย่างจุดเด่น", comment: "ตัวอย่างความเห็น" });
  const at = (d: number) => new Date(Date.now() - d * 86400000).toISOString();

  const mkPerson = (n: number, code: string, level: string, position: string, hire: string, e1: string | null, e2: string | null, extra: Partial<HrPerson> = {}): HrPerson => {
    const d = nameOf(code)!;
    const sk = skeleton(level);
    return {
      plan_id: "demo-plan-" + n, employee_id: "demo-emp-" + n, emp_code: code,
      info: { name: d.name, nick: d.nick, position, dept: ["ฝ่ายขาย", "ฝ่ายปฏิบัติการ", "ฝ่ายบัญชี"][n % 3], company: "CMN", level, hireDate: hire, jobId: "DEMO0" + n, ...maxes(level) },
      evaluator_code: e1, evaluator2_code: e2, weight2: e2 ? DEFAULT_W2 : 0, exempt: false, line_lead: null, special_raise: false, att: {}, disc_code: "none",
      forms: e1 ? [{ slot: 1, status: "none", updated_at: null, updated_by: null, submitted_at: null, form: sk }, ...(e2 ? [{ slot: 2 as const, status: "none" as const, updated_at: null, updated_by: null, submitted_at: null, form: sk }] : [])] : [],
      ...extra,
    };
  };
  const sub = (p: HrPerson, slot: 1 | 2, ratings: number[], by = "evaluator:" + (slot === 1 ? p.evaluator_code : p.evaluator2_code)) => {
    const f = formOf(p, slot)!; f.form = filled(f.form, ratings); f.status = "submitted"; f.updated_at = at(6); f.submitted_at = at(5); f.updated_by = by;
  };
  const drf = (p: HrPerson, slot: 1 | 2, ratings: number[]) => {
    const f = formOf(p, slot)!; f.form = { ...filled(f.form, ratings), comps: f.form.comps.map((c, i) => ({ ...c, rating: i < 2 ? String(ratings[0]) : "" })), kpi: f.form.kpi.map((k) => ({ ...k, rating: "" })) }; f.status = "draft"; f.updated_at = at(2); f.updated_by = "evaluator:" + (slot === 1 ? p.evaluator_code : p.evaluator2_code);
  };

  let settings: HrSettings = { cycle_start: `${year}-01-01`, cycle_end: `${year}-12-31`, deadline: `${year + 1}-01-20`, pay_date: `${year + 1}-03-31`, phase: 2, discipline_table: JSON.parse(JSON.stringify(DISCIPLINE_DEFAULT)) };
  const people: HrPerson[] = [
    mkPerson(1, "D001", "O1", "เจ้าหน้าที่ขาย", "2021-04-01", "M01", null),
    mkPerson(2, "D002", "M1", "ผู้ช่วยผู้จัดการ", "2019-02-01", "M02", "M03"),
    mkPerson(3, "D003", "O1", "เจ้าหน้าที่ขาย", "2022-08-15", "M01", null),
    mkPerson(4, "D004", "O1", "เจ้าหน้าที่บัญชี", "2020-06-01", "M02", null),
    mkPerson(5, "D005", "S1", "พนักงานหัวหน้าไลน์ผลิต", "2018-01-10", "M03", null),
    mkPerson(6, "D006", "O2", "เจ้าหน้าที่อาวุโส", `${year}-03-01`, "M01", null),
    mkPerson(7, "D007", "O1", "เจ้าหน้าที่", "2023-01-01", null, null, { exempt: true }),
    mkPerson(8, "D008", "O1", "เจ้าหน้าที่", "2021-09-01", null, null),
    mkPerson(9, "D009", "O1", "เจ้าหน้าที่", "2020-05-01", "M01", null, { active: false, end_date: `${year}-11-15` }),
    mkPerson(10, "D010", "O1", "เจ้าหน้าที่", "2020-07-01", "R01", null, { evaluator_active: false }),
  ];
  sub(people[0], 1, [4, 5, 4, 4, 5]); sub(people[1], 1, [4, 4, 3, 5, 4, 4]); drf(people[1], 2, [3]); drf(people[3], 1, [4]); sub(people[4], 1, [5, 4, 5, 4, 5]); sub(people[5], 1, [3, 4, 3, 4, 4]);
  people[0].att = { late: 1 }; people[4].disc_code = "verbal";
  const records: AttRecord[] = [
    { employeeCode: "D001", date: `${year}-03-03`, type: "late" }, { employeeCode: "D001", date: `${year}-04-10`, type: "late" }, { employeeCode: "D001", date: `${year}-05-02`, type: "leave", leaveType: "ลาป่วย", days: 2 },
    { employeeCode: "D003", date: `${year}-06-01`, type: "absent", days: 1 }, { employeeCode: "D004", date: `${year}-07-01`, type: "leave", leaveType: "ลากิจ", days: 1 },
    ...Array.from({ length: 5 }, (_, i) => ({ employeeCode: "D005", date: `${year}-08-0${i + 1}`, type: "late" as const })),
  ];
  let accounts: AccountRow[] = [
    { emp_code: "M01", name: nameOf("M01")!.name, must_change: false, reset_at: at(30), changed_at: at(29), last_sign_in_at: at(1) },
    { emp_code: "M02", name: nameOf("M02")!.name, must_change: true, reset_at: at(3), changed_at: null, last_sign_in_at: null },
  ];
  let imported = false;
  const demoRoster: Roster = {
    fw: { competencies: [], kpis: [], dict: [] },
    employees: [
      { empCode: "D011", fullName: "เก่ง เพิ่งครบปี", nickname: "เก่ง", company: "CMN", department: "ฝ่ายขาย", position: "เจ้าหน้าที่ขาย", level: "O1", startDate: `${year}-01-10`, status: "Active" },
      { empCode: "D012", fullName: "ใหม่ เริ่มงานปีนี้", nickname: "ใหม่", company: "CMN", department: "ฝ่ายบัญชี", position: "เจ้าหน้าที่บัญชี", level: "O1", startDate: `${year}-03-01`, status: "Active" },
      { empCode: "D013", fullName: "ขาด วันเริ่มงาน", nickname: "ขาด", company: "CIL", department: "ฝ่ายผลิต", position: "พนักงาน", level: "S1", startDate: "", status: "Active" },
      { empCode: "D014", fullName: "เก่า ยังไม่เข้ารอบ", nickname: "เก่า", company: "CMN", department: "ฝ่ายขาย", position: "เจ้าหน้าที่ขาย", level: "O1", startDate: `${year - 3}-02-01`, status: "Active" },
    ],
  };
  const wait = (ms = 200) => new Promise((r) => setTimeout(r, ms));
  const find = (planId: string) => { const p = people.find((x) => x.plan_id === planId); if (!p) throw new Error("ไม่พบข้อมูลรายคนของแผนนี้"); return p; };
  const ensureForms = (p: HrPerson) => {
    const sk = skeleton(p.info.level || "O1");
    const want: [1 | 2, string | null][] = [[1, p.evaluator_code], [2, p.evaluator2_code]];
    want.forEach(([slot, code]) => {
      const cur = formOf(p, slot);
      if (code && !cur) p.forms.push({ slot, status: "none", updated_at: null, updated_by: null, submitted_at: null, form: JSON.parse(JSON.stringify(sk)) });
      if (!code && cur && cur.status === "none") p.forms = p.forms.filter((f) => f.slot !== slot);
    });
    p.forms.sort((a, b) => a.slot - b.slot);
  };

  return {
    async roster() { await wait(150); return JSON.parse(JSON.stringify(demoRoster)); },
    async addToRound(items) {
      await wait();
      items.forEach((it) => {
        const n = people.length + 1;
        people.push({
          plan_id: "demo-plan-" + n, employee_id: "demo-emp-" + n, emp_code: it.emp_code, info: it.info as HrPerson["info"],
          evaluator_code: it.evaluator_code || null, evaluator2_code: null, weight2: 0, exempt: false, line_lead: null, special_raise: false, att: {}, disc_code: "none",
          forms: it.evaluator_code ? [{ slot: 1, status: "none", updated_at: null, updated_by: null, submitted_at: null, form: it.plan as unknown as AnnualForm }] : [],
        });
      });
      return items.length;
    },
    async overview() { await wait(); return JSON.parse(JSON.stringify({ cycle_id: "demo-cycle", year, settings, people })); },
    async employees() { await wait(80); return dir; },
    async attendance() { await wait(120); return { records, periods: [`${year}-10`, `${year}-11`] }; },
    async setSettings(patch) { await wait(); settings = { ...settings, ...patch, phase: (patch.phase ?? settings.phase) as HrSettings["phase"], discipline_table: patch.discipline_table ?? settings.discipline_table } as HrSettings; },
    async setPerson(planId, patch) {
      await wait();
      const p = find(planId);
      if ("evaluator_code" in patch) p.evaluator_code = (patch.evaluator_code || "").toUpperCase() || null;
      if ("evaluator2_code" in patch) p.evaluator2_code = (patch.evaluator2_code || "").toUpperCase() || null;
      if (p.evaluator2_code && p.evaluator2_code === p.evaluator_code) p.evaluator2_code = null;
      p.weight2 = !p.evaluator2_code ? 0 : "weight2" in patch ? Math.min(99, Math.max(1, Number(patch.weight2) || DEFAULT_W2)) : p.weight2 > 0 ? p.weight2 : DEFAULT_W2;
      (["exempt", "line_lead", "special_raise", "att", "disc_code"] as const).forEach((k) => { if (k in patch) (p as any)[k] = (patch as any)[k]; });
      ensureForms(p);
      return { weight2: p.weight2 };
    },
    async saveForm(planId, slot, form, submit) {
      await wait();
      const p = find(planId), f = formOf(p, slot);
      if (!f) throw new Error("ยังไม่มีแบบฟอร์มของผู้ประเมินคนนี้");
      const clean = cleanDemoForm(f.form, form, submit);
      f.form = clean; f.status = submit ? "submitted" : "draft"; f.updated_at = new Date().toISOString(); f.updated_by = "hr"; f.submitted_at = submit ? f.updated_at : null;
      return { status: f.status, updated_at: f.updated_at, submitted_at: f.submitted_at, form: clean };
    },
    async reopen(planId, slot) {
      await wait();
      const f = formOf(find(planId), slot);
      if (!f || f.status !== "submitted") return false;
      f.status = "draft"; f.submitted_at = null; f.updated_at = new Date().toISOString(); f.updated_by = "hr";
      return true;
    },
    async resetForms(planId, slot) {
      await wait();
      if (settings.phase === 4) throw new Error("รอบนี้ประกาศผลแล้ว (ขั้นตอน 4) — เปลี่ยนขั้นตอนกลับก่อนจึงล้างคะแนนได้");
      let n = 0;
      people.filter((p) => !planId || p.plan_id === planId).forEach((p) => p.forms.forEach((f) => {
        if ((slot && f.slot !== slot) || (f.status === "none" && !f.updated_at)) return;
        f.form = JSON.parse(JSON.stringify(skeleton(p.info.level || "O1"))); f.status = "none"; f.updated_at = null; f.updated_by = null; f.submitted_at = null; n++;
      }));
      return n;
    },
    async importPortal() { await wait(500); imported = true; return { year, cycle_id: "demo-cycle", items: people.filter((p) => p.forms.length).length, skipped_items: 0, flags: 1, skipped_flags: 0 }; },
    async payInfo(code) {
      await wait();
      const n = Number(code.replace(/\D/g, "")) || 1;
      if (n === 5) return { state: "missing", salary: 0, daily: false, rates: [], base: {} };
      const p = (demoPay[code] ??= { salary: 18000 + n * 1500, rates: [] });
      return { state: "ok", salary: p.salary, daily: false, rates: [...p.rates], base: {} };
    },
    async payRaise(code, _base, salary, from, note) {
      await wait();
      const p = demoPay[code];
      if (!p) return "missing";
      p.salary = salary; p.rates.push({ from, salary, note });
      return "ok";
    },
    async accounts() { await wait(); void imported; return JSON.parse(JSON.stringify(accounts)); },
    async accountAction(action, ppl) {
      await wait(400);
      return ppl.map((p) => {
        const has = accounts.find((a) => a.emp_code === p.code);
        if (action === "create") {
          if (has) return { code: p.code, ok: true, note: "มีบัญชีอยู่แล้ว (ไม่เปลี่ยนรหัสผ่าน)" };
          accounts = [...accounts, { emp_code: p.code, name: p.name, must_change: true, reset_at: new Date().toISOString(), changed_at: null, last_sign_in_at: null }];
          return { code: p.code, ok: true, note: "สร้างบัญชีแล้ว" };
        }
        if (!has) return { code: p.code, ok: false, note: "ยังไม่มีบัญชี — กดสร้างบัญชีก่อน" };
        accounts = accounts.map((a) => (a.emp_code === p.code ? { ...a, must_change: true, reset_at: new Date().toISOString() } : a));
        return { code: p.code, ok: true, note: "คืนค่ารหัสผ่านแล้ว" };
      });
    },
  };
}

let cached: HrApi | null = null;
/** ใช้ข้อมูลสมมติเมื่อเปิดด้วย ?demo=1 (ไม่ต้องล็อกอิน HR) · ไม่งั้นต่อฐานข้อมูลจริง */
export const getHrApi = (): HrApi => (cached ??= DEMO ? demoApi() : realApi());
export { autoAttByCode, normalizeForm };
