import { useEffect, useState } from "react";
import { CalendarClock, CircleCheck, Download, Eraser, Lock, Save, TriangleExclamationPoint, Users } from "lucide-react";
import { Button, Card, CardTitle, Modal, Progress, Stat, Stepper } from "../../components/ui";
import { PHASES, inRound, isOut, isResigned, overallStatus, type HrApi, type HrPerson, type HrSettings, type ImportResult } from "../../lib/annualHr";
import { fmtDate } from "../appraisal/helpers";
import { useHr } from "./ctx";

const msgOf = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));

/** นำเข้าจากหน้าผู้ประเมินเดิม (/appraisal/ + โมดูลในแอปหลัก) → GrowTogether */
function ImportCard({ api, toast, reload, hasData }: { api: HrApi; toast: (t: string, tone?: "good" | "crit") => void; reload: () => Promise<void>; hasData: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ImportResult | null>(null);
  const run = async () => {
    setBusy(true);
    try { const r = await api.importPortal(); setRes(r); setConfirm(false); toast(`นำเข้าแล้ว ${r.items} คน`); await reload(); }
    catch (e) { setConfirm(false); toast(msgOf(e), "crit"); }
    finally { setBusy(false); }
  };
  return (
    <Card className="p-5">
      <CardTitle icon={<Download size={18} className="text-brand-600" />}>นำเข้าจากหน้าผู้ประเมินเดิม</CardTitle>
      <p className="text-sm text-ink-2">ดึงตั้งค่ารอบ รายชื่อ ผู้ประเมิน (หลัก/คนที่ 2 + น้ำหนัก) แบบประเมินที่กรอกไว้แล้ว สถิติและวินัยที่ HR แก้เอง จากระบบเดิม (หน้า /appraisal/ + โมดูลในแอปหลัก) มาไว้ใน GrowTogether</p>
      <ul className="mt-2 text-[13px] text-ink-3 list-disc pl-5 space-y-0.5">
        <li>แบบประเมินที่ผู้ประเมินกรอกไว้แล้ว ไม่ถูกเขียนทับด้วยของเก่าที่เก่ากว่า</li>
        <li>ตั้งค่ารอบ ผู้ประเมิน น้ำหนัก และตัวเลือกรายคน <b>จะถูกเขียนทับด้วยค่าจากระบบเดิมทุกครั้งที่นำเข้า</b> — ถ้าแก้ในหน้านี้ไปแล้ว อย่านำเข้าซ้ำ</li>
        <li>ตารางเดิมไม่ถูกแก้หรือลบ</li>
      </ul>
      <div className="mt-3"><Button variant={hasData ? "secondary" : "primary"} onClick={() => setConfirm(true)} disabled={busy}><Download size={15} />{hasData ? "นำเข้าซ้ำ…" : "นำเข้าจากระบบเดิม"}</Button></div>
      {res && (
        <p className="mt-3 rounded-lg bg-good-bg px-3 py-2 text-sm text-[#087a08]" role="status">
          <CircleCheck size={14} className="inline mr-1" />นำเข้า {res.items} คน{res.skipped_items ? ` · ข้าม ${res.skipped_items} (ไม่พบพนักงานใน GrowTogether)` : ""} · ตัวเลือกรายคน {res.flags} คน{res.skipped_flags ? ` (ข้าม ${res.skipped_flags})` : ""}
        </p>
      )}
      <Modal open={confirm} onClose={() => !busy && setConfirm(false)} title={hasData ? "นำเข้าซ้ำ?" : "นำเข้าจากระบบเดิม?"}
        footer={<><Button variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>ยกเลิก</Button><Button disabled={busy} onClick={run}><Download size={15} />{busy ? "กำลังนำเข้า…" : "นำเข้า"}</Button></>}>
        {hasData
          ? <p className="text-sm text-ink-2 flex gap-2"><TriangleExclamationPoint size={16} className="text-warn shrink-0 mt-0.5" /><span>มีข้อมูลในรอบนี้แล้ว การนำเข้าจะเขียนทับ <b>ตั้งค่ารอบ ผู้ประเมิน น้ำหนัก และตัวเลือกรายคน</b> ด้วยค่าจากระบบเดิม ถ้าคุณแก้ไขในหน้านี้ไปแล้ว การแก้ไขนั้นจะหายไป</span></p>
          : <p className="text-sm text-ink-2">ระบบจะสร้างแผนประเมินและแบบฟอร์มของแต่ละคนจากข้อมูลเดิม ทำครั้งเดียวพอ (ทำซ้ำได้ ไม่ทำให้ข้อมูลซ้ำ)</p>}
      </Modal>
    </Card>
  );
}

/** ล้างคะแนนทั้งรอบ (หลังทดสอบระบบ) — ต้องพิมพ์คำยืนยัน */
function ResetAllCard() {
  const { api, ov, allPeople, toast, reload } = useHr();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const WORD = "ล้างคะแนน";
  // api.resetForms() ล้างทุกฉบับในรอบทั้ง 2 บริษัท จึงต้องนับจาก allPeople ไม่ใช่ ov.people ที่กรองบริษัทไว้
  const filledOf = (people: HrPerson[]) => people.reduce((n, p) => n + p.forms.filter((f) => f.status !== "none" || f.updated_at).length, 0);
  const touched = filledOf(allPeople);
  const cmn = filledOf(allPeople.filter((p) => p.info.company?.trim().toUpperCase() === "CMN"));
  const cil = filledOf(allPeople.filter((p) => p.info.company?.trim().toUpperCase() === "CIL"));
  const split = `CMN ${cmn} · CIL ${cil}${touched > cmn + cil ? ` · ไม่ระบุบริษัท ${touched - cmn - cil}` : ""}`;
  const locked = ov.settings.phase === 4;
  const close = () => { if (!busy) { setOpen(false); setText(""); } };
  const run = async () => {
    setBusy(true);
    try { const n = await api.resetForms(); toast(`ล้างคะแนนแล้ว ${n} ฉบับ`); setOpen(false); setText(""); await reload(); }
    catch (e) { toast(msgOf(e), "crit"); }
    finally { setBusy(false); }
  };
  return (
    <Card className="p-5">
      <CardTitle icon={<Eraser size={18} className="text-crit" />}>ล้างคะแนนทั้งรอบ (ทั้ง CMN และ CIL)</CardTitle>
      <p className="text-sm text-ink-2">ใช้หลังทดสอบระบบ: แบบประเมินทุกฉบับ<b>ของทั้ง 2 บริษัท (CMN และ CIL)</b> ที่มีการกรอก/ส่งแล้ว กลับเป็นแบบเปล่า สถานะ “ยังไม่เริ่ม” (มีผลแม้ตอนนี้จะเลือกดูบริษัทเดียว) · ไม่แตะผู้ประเมินที่มอบหมาย น้ำหนัก ตัวเลือกรายคน สถิติ วินัย และตั้งค่ารอบ · ล้างทีละคนได้ที่แท็บ ผู้ประเมิน › ตัวเลือก</p>
      <div className="mt-3 flex items-center gap-3">
        <Button variant="danger" disabled={busy || locked || touched === 0} onClick={() => setOpen(true)}><Eraser size={15} />ล้างคะแนนทั้งรอบ…</Button>
        <span className="text-[13px] text-ink-3">{locked ? "รอบนี้ประกาศผลแล้ว — เปลี่ยนขั้นตอนกลับก่อน" : touched ? `ทั้ง 2 บริษัทมีแบบที่กรอกแล้ว ${touched} ฉบับ (${split})` : "ยังไม่มีแบบที่กรอกทั้ง CMN และ CIL"}</span>
      </div>
      <Modal open={open} onClose={close} title="ล้างคะแนนทั้ง CMN และ CIL?"
        footer={<><Button variant="secondary" disabled={busy} onClick={close}>ยกเลิก</Button><Button variant="danger" disabled={busy || text.trim() !== WORD} onClick={run}><Eraser size={15} />{busy ? "กำลังล้าง…" : "ล้างคะแนน"}</Button></>}>
        <p className="text-sm text-ink-2 flex gap-2"><TriangleExclamationPoint size={16} className="text-crit shrink-0 mt-0.5" /><span>คะแนนและความเห็นของ<b>ทั้ง 2 บริษัท (CMN และ CIL)</b> รวม <b>{touched} ฉบับ</b> ({split}) จะถูกลบ ผู้ประเมินต้องกรอกใหม่ทั้งหมด (ระบบเก็บฉบับเดิมไว้ในประวัติ กู้คืนได้ถ้าจำเป็น)</span></p>
        <label className="block mt-3"><span className="label">พิมพ์คำว่า “{WORD}” เพื่อยืนยัน</span>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} autoFocus /></label>
      </Modal>
    </Card>
  );
}

/** ยังไม่มีการตั้งค่ารอบประเมินประจำปีในฐานข้อมูล */
export function EmptyRound({ api, toast, reload }: { api: HrApi; toast: (t: string, tone?: "good" | "crit") => void; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try { await api.setSettings({}); toast("สร้างรอบประเมินแล้ว"); await reload(); }
    catch (e) { toast(msgOf(e), "crit"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-4 max-w-3xl">
      <Card className="p-5">
        <CardTitle icon={<CalendarClock size={18} className="text-brand-600" />}>ยังไม่ได้ตั้งค่ารอบประเมินประจำปีใน GrowTogether</CardTitle>
        <p className="text-sm text-ink-2">เริ่มได้สองทาง: นำเข้าข้อมูลที่เตรียมไว้ในระบบเดิม (แนะนำ — ได้รายชื่อ ผู้ประเมิน และแบบประเมินครบ) หรือสร้างรอบเปล่าแล้วค่อยมอบหมายผู้ประเมิน</p>
        <div className="mt-3"><Button variant="secondary" onClick={create} disabled={busy}><CalendarClock size={15} />{busy ? "กำลังสร้าง…" : "สร้างรอบเปล่า"}</Button></div>
      </Card>
      <ImportCard api={api} toast={toast} reload={reload} hasData={false} />
    </div>
  );
}

function SettingsCard() {
  const { api, ov, toast, setOv } = useHr();
  const s = ov.settings;
  const [f, setF] = useState({ cycle_start: s.cycle_start, cycle_end: s.cycle_end, deadline: s.deadline ?? "", pay_date: s.pay_date ?? "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { setF({ cycle_start: s.cycle_start, cycle_end: s.cycle_end, deadline: s.deadline ?? "", pay_date: s.pay_date ?? "" }); }, [s.cycle_start, s.cycle_end, s.deadline, s.pay_date]);
  const dirty = f.cycle_start !== s.cycle_start || f.cycle_end !== s.cycle_end || f.deadline !== (s.deadline ?? "") || f.pay_date !== (s.pay_date ?? "");
  const bad = !f.cycle_start || !f.cycle_end || f.cycle_end < f.cycle_start;
  const save = async () => {
    setBusy(true);
    try {
      await api.setSettings({ cycle_start: f.cycle_start, cycle_end: f.cycle_end, deadline: f.deadline || null, pay_date: f.pay_date || null });
      setOv((o) => ({ ...o, settings: { ...o.settings, cycle_start: f.cycle_start, cycle_end: f.cycle_end, deadline: f.deadline || null, pay_date: f.pay_date || null } as HrSettings }));
      toast("บันทึกตั้งค่ารอบแล้ว");
    } catch (e) { toast(msgOf(e), "crit"); } finally { setBusy(false); }
  };
  const field = (key: keyof typeof f, label: string, hint?: string) => (
    <label className="block"><span className="label">{label}</span>
      <input type="date" className="input" value={f[key]} onChange={(e) => setF((x) => ({ ...x, [key]: e.target.value }))} />
      {hint && <span className="text-xs text-ink-3">{hint}</span>}</label>
  );
  return (
    <Card className="p-5">
      <CardTitle icon={<CalendarClock size={18} className="text-brand-600" />} action={<Button size="sm" disabled={!dirty || bad || busy} onClick={save}><Save size={14} />บันทึก</Button>}>ตั้งค่ารอบ</CardTitle>
      <div className="grid sm:grid-cols-2 gap-3">
        {field("cycle_start", "เริ่มรอบประเมิน", "ใช้นับสถิติสาย/ลา/ขาด")}
        {field("cycle_end", "สิ้นสุดรอบประเมิน", "ใช้นับสถิติ และคิดอายุงาน/ทดลองงาน")}
        {field("deadline", "กำหนดส่งแบบประเมิน", "แสดงให้ผู้ประเมินเห็น")}
        {field("pay_date", "วันจ่ายโบนัส/ปรับเงินเดือน")}
      </div>
      {bad && <p className="mt-2 text-sm text-crit" role="alert">วันสิ้นสุดต้องไม่ก่อนวันเริ่ม</p>}
    </Card>
  );
}

function PhaseCard() {
  const { api, ov, toast, setOv } = useHr();
  const cur = ov.settings.phase;
  const [target, setTarget] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (phase: number) => {
    setBusy(true);
    try { await api.setSettings({ phase }); setOv((o) => ({ ...o, settings: { ...o.settings, phase: phase as HrSettings["phase"] } })); toast("เปลี่ยนขั้นตอนเป็น: " + PHASES[phase - 1].title); setTarget(null); }
    catch (e) { setTarget(null); toast(msgOf(e), "crit"); } finally { setBusy(false); }
  };
  const pick = (phase: number) => { if (phase === cur) return; if (phase === 4 || cur === 4) setTarget(phase); else go(phase); };
  return (
    <Card className="p-5">
      <CardTitle icon={<Lock size={18} className="text-brand-600" />}>ขั้นตอนของรอบ (ปิด/เปิดการแก้แบบประเมิน)</CardTitle>
      <Stepper current={cur - 1} steps={PHASES.map((p) => ({ label: p.title, sub: p.sub }))} />
      <div className="mt-4 flex flex-wrap gap-2">
        {PHASES.map((p) => (
          <Button key={p.id} size="sm" variant={p.id === cur ? "primary" : "secondary"} disabled={busy} aria-pressed={p.id === cur} onClick={() => pick(p.id)}>{p.id}. {p.title}</Button>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-ink-3">ขั้นตอน 1–3: ผู้ประเมินกรอก/แก้แบบประเมินได้ · ขั้นตอน 4: <b>ล็อก</b> ผู้ประเมินแก้ไม่ได้ (HR ยังกรอกแทนและเปิดให้แก้เป็นรายคนได้)</p>
      <Modal open={target !== null} onClose={() => !busy && setTarget(null)} title={target === 4 ? "ปิดรอบ / ประกาศผล?" : "เปิดรอบให้ผู้ประเมินแก้ไขอีกครั้ง?"}
        footer={<><Button variant="secondary" disabled={busy} onClick={() => setTarget(null)}>ยกเลิก</Button><Button disabled={busy} onClick={() => target && go(target)}>ยืนยัน</Button></>}>
        <p className="text-sm text-ink-2">{target === 4
          ? "ผู้ประเมินทุกคนจะกรอก/แก้/ส่งแบบประเมินไม่ได้อีก (แบบที่ยังเป็นฉบับร่างจะไม่ถูกส่งให้)"
          : "ผู้ประเมินจะกลับมากรอก/แก้/ส่งแบบประเมินได้อีกครั้ง"}</p>
      </Modal>
    </Card>
  );
}

export default function OverviewTab() {
  const { api, ov, toast, reload } = useHr();
  const round = ov.people.filter(inRound);
  const st = { done: 0, draft: 0, none: 0 };
  round.forEach((p) => { st[overallStatus(p)]++; });
  const exempt = ov.people.filter((p) => p.exempt && !isResigned(p)).length;
  const resigned = ov.people.filter(isResigned).length;
  const unassigned = ov.people.filter((p) => !isOut(p) && !p.evaluator_code).length;
  const pct = round.length ? Math.round((st.done / round.length) * 100) : 0;
  const days = ov.settings.deadline ? Math.ceil((+new Date(ov.settings.deadline + "T23:59:59") - Date.now()) / 86400000) : null;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="กำหนดส่งแบบประเมิน" value={fmtDate(ov.settings.deadline)} sub={days == null ? "ยังไม่กำหนด" : days >= 0 ? `เหลืออีก ${days} วัน` : `เลยกำหนด ${-days} วัน`} tone={days != null && days < 0 ? "crit" : days != null && days <= 7 ? "warn" : undefined} />
        <Stat label="อยู่ในรอบประเมิน" value={`${round.length} คน`} sub={exempt || resigned ? [exempt ? `ไม่อยู่ในเกณฑ์ ${exempt}` : "", resigned ? `ลาออกแล้ว ${resigned} (ไม่แสดงชื่อ)` : ""].filter(Boolean).join(" · ") + " คน" : undefined} />
        <Stat label="ประเมินครบแล้ว" value={`${st.done} คน`} sub={`กำลังประเมิน ${st.draft} · ยังไม่เริ่ม ${st.none}`} tone="good" />
        <Stat label="ยังไม่มีผู้ประเมิน" value={`${unassigned} คน`} sub={unassigned ? "ไปมอบหมายที่แท็บ ผู้ประเมิน" : "ครบทุกคน"} tone={unassigned ? "warn" : "good"} />
      </div>
      <Card className="p-5">
        <div className="flex items-center justify-between text-sm mb-2"><span className="flex items-center gap-1.5 font-medium text-ink"><Users size={16} className="text-brand-600" />ความคืบหน้าทั้งรอบ</span><b>{pct}%</b></div>
        <Progress value={pct} tone="leaf" />
      </Card>
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <SettingsCard />
        <PhaseCard />
      </div>
      <ImportCard api={api} toast={toast} reload={reload} hasData />
      <ResetAllCard />
    </div>
  );
}
