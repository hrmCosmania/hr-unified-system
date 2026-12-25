import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Award, CalendarCheck, CircleCheck, ClipboardCheck, Clock, Eraser, Info, Lock, Pencil, Plus, Send, TriangleExclamationPoint, X } from "lucide-react";
import { Button, Card, Modal, cx } from "../../components/ui";
import { normalizeForm, getAnnualApi, groupComps, type AnnualForm, type AnnualItem, type CompRow, type KpiRow, type SaveResult } from "../../lib/annual";
import { RATING_LABELS, behaviorMax, competencyScore, kpiScore, round } from "../../lib/annualScoring";
import { PRELIM_NOTE, PRELIM_TITLE, prelimOf } from "../../lib/annualPrelim";
import { useAppraisal } from "./AppraisalApp";

const COMP_TONE: Record<string, string> = { Core: "bg-brand-500", Functional: "bg-leaf-600", Managerial: "bg-[#4b3bb5]" };
import { PersonName, StatusBadge, fmtDate, fmtN, initialOf } from "./helpers";

export default function AppraisalForm() {
  const { planId } = useParams();
  const { items, me, patch, toast } = useAppraisal();
  const api = useMemo(() => getAnnualApi(), []);
  const navigate = useNavigate();
  const item = items.find((x) => x.plan_id === planId);
  if (!item) return <Navigate to="/appraisal" replace />;
  const locked = item.status === "submitted" || !me.round?.open;
  return (
    <FormEditor key={item.plan_id} item={item} locked={locked}
      lockedNote={item.status === "submitted" ? `ส่งผลการประเมินแล้ว${item.submitted_at ? " เมื่อ " + fmtDate(item.submitted_at) : ""} — ถ้าต้องแก้ไขให้ติดต่อ HR` : "รอบการประเมินปิดแล้ว"}
      banner={item.role === 2 ? <>คุณเป็น <b>ผู้ประเมินคนที่ 2</b> ของพนักงานคนนี้ — ให้คะแนนตามความเห็นของคุณเอง ระบบจะรวมกับคะแนนของผู้ประเมินอีกท่านให้อัตโนมัติ {item.first?.submitted ? "(ดูผลของผู้ประเมินคนที่ 1 ประกอบได้ด้านล่าง ผู้ประเมินคนที่ 1 ไม่เห็นคะแนนของคุณ)" : item.first ? "(ผู้ประเมินคนที่ 1 ยังไม่ส่งผล — เมื่อส่งแล้วจะเห็นคะแนนและความเห็นที่หน้านี้)" : ""}</> : undefined}
      save={(form, submit) => api.save(item.plan_id, form, submit)}
      onSaved={(res) => patch(item.plan_id, { form: normalizeForm(res.form), status: res.status, updated_at: res.updated_at, submitted_at: res.submitted_at })}
      exit={() => navigate("/appraisal")} toast={toast} />
  );
}

/** ตัวเลือกคะแนน 1-5 (ปุ่มวิทยุ) — เส้นประ = ระดับที่คาดหวังของสมรรถนะนั้น · anchors = เกณฑ์ KPI เรียงจากคะแนน 1 ไป 5 (rating1…rating5 ตามทะเบียน) */
function RatingChoice({ name, label, value, order, expected, anchors, disabled, onChange }: {
  name: string; label: string; value: number | string; order: number[]; expected?: number; anchors?: string[]; disabled: boolean; onChange: (v: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-1.5">
      {order.map((v) => (
        <label key={v} className={cx("block", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
          <input type="radio" className="peer sr-only" name={name} value={v} checked={Number(value) === v} disabled={disabled} onChange={() => onChange(String(v))} />
          <span className={cx(
            "block h-full text-center rounded-[10px] border px-1 py-2 text-[12px] leading-snug text-ink-2 transition-colors",
            "hover:border-brand-500 hover:bg-brand-50 peer-checked:bg-brand-600 peer-checked:border-brand-600 peer-checked:text-white peer-checked:[&_b]:text-white",
            // ตัวที่เลือกแล้วต้องคงสีเดิมแม้เมาส์ค้างอยู่ / ฟอร์มถูกล็อก (hover ห้ามทับ)
            "peer-checked:hover:bg-brand-600 peer-checked:hover:border-brand-600 peer-checked:peer-disabled:hover:bg-brand-600 peer-checked:peer-disabled:hover:border-brand-600",
            "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-navy-700 peer-disabled:opacity-70 peer-disabled:hover:bg-white peer-disabled:hover:border-[#d5dfeb]",
            expected === v ? "border-dashed border-brand-500" : "border-[#d5dfeb]")}>
            <b className="block font-display text-[17px] text-ink">{v}</b>
            {RATING_LABELS[v]}
            {anchors?.[v - 1] ? <small className="block mt-0.5 text-[11px] opacity-80">{anchors[v - 1]}</small> : null}
          </span>
        </label>
      ))}
    </div>
  );
}

const Badge = ({ children, tone = "gray" }: { children: ReactNode; tone?: "gray" | "blue" }) => (
  <span className={cx("inline-flex rounded-full px-2.5 py-[3px] text-xs font-medium whitespace-nowrap", tone === "blue" ? "bg-brand-50 text-brand-700" : "bg-[#eef1f5] text-ink-2")}>{children}</span>
);
const Section = ({ no, title, sub, children }: { no: number; title: string; sub?: string; children: ReactNode }) => (
  <Card className="p-5">
    <h3 className="font-display text-[15px] font-semibold text-ink flex items-center gap-2 mb-3">
      <span className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs flex items-center justify-center">{no}</span>{title}
      {sub && <span className="text-[13px] font-normal text-ink-3">{sub}</span>}
    </h3>
    {children}
  </Card>
);
const Note = ({ icon, tone = "info", children }: { icon: ReactNode; tone?: "info" | "warn"; children: ReactNode }) => (
  <div className={cx("flex gap-2 rounded-xl border p-3 text-[13px]", tone === "warn" ? "border-[#f1d9a0] bg-warn-bg text-warn" : "border-brand-100 bg-brand-50 text-brand-700")}>
    <span className="shrink-0 mt-0.5">{icon}</span><span>{children}</span>
  </div>
);

export interface FormEditorProps {
  item: Pick<AnnualItem, "plan_id" | "emp_code" | "info" | "form" | "self" | "prelim" | "first" | "status" | "submitted_at">;
  locked: boolean;
  lockedNote?: ReactNode;
  /** ข้อความแจ้งเหนือแบบฟอร์ม (เช่น เป็นผู้ประเมินคนที่ 2 / HR กรอกแทน) */
  banner?: ReactNode;
  save: (form: AnnualForm, submit: boolean) => Promise<SaveResult>;
  onSaved?: (res: SaveResult) => void;
  exit: () => void;
  toast: (text: string, tone?: "good" | "crit") => void;
  /** HR กรอกแทน: ข้อความยืนยัน/คำอธิบายต่างจากผู้ประเมิน */
  asHr?: boolean;
  backLabel?: string;
}

/** มีคะแนนหรือความเห็นกรอกไว้อย่างน้อย 1 ช่องหรือไม่ */
const hasInput = (f: AnnualForm) =>
  f.comps.some((c) => String(c.rating ?? "") !== "") || f.kpi.some((k) => String(k.rating ?? "") !== "")
  || [f.strengths, f.develop, f.comment].some((t) => String(t ?? "").trim() !== "");
/** ล้างคะแนนทุกข้อและความเห็นทั้งหมด (โครงแบบฟอร์มเดิม: รายการสมรรถนะ, KPI, ชื่อ/น้ำหนัก KPI ที่กรอกเองยังอยู่) */
const blankForm = (f: AnnualForm): AnnualForm => ({
  ...f, comps: f.comps.map((c) => ({ ...c, rating: "" })), kpi: f.kpi.map((k) => ({ ...k, rating: "" })), strengths: "", develop: "", comment: "",
});

/** แบบประเมิน 1 ฉบับ — ใช้ทั้งหน้าผู้ประเมิน (#/appraisal/:id) และ HR กรอกแทน (#/annual/form/:id/:slot) */
const ATT_ROWS: ["late" | "sick" | "personal" | "absent", string, string, number][] = [
  ["late", "มาสาย", "ครั้ง", 10], ["sick", "ลาป่วย", "วัน", 10], ["personal", "ลากิจ", "วัน", 10], ["absent", "ขาดงาน", "วัน", 20],
];

export function FormEditor({ item, locked, lockedNote, banner, save: saveForm, onSaved, exit, toast, asHr = false, backLabel = "กลับรายชื่อ" }: FormEditorProps) {
  const info = item.info;
  const att = info.att;
  const manualKpi = (f: AnnualForm) => !f.kpi.some((k) => k.code);

  const initial = useMemo(() => {
    const f = normalizeForm(item.form);
    // ตำแหน่งที่ไม่มี KPI ในระบบ: เริ่มด้วยแถวว่าง 1 แถวให้กรอก
    if (!locked && manualKpi(f) && f.kpi.length === 0) f.kpi = [{ code: "", name: "", weight: "", rating: "" }];
    return f;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState<AnnualForm>(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"submit" | "leave" | "clear" | null>(null);
  const dirty = !locked && JSON.stringify(form) !== saved;
  const canClear = hasInput(form) || hasInput(JSON.parse(saved) as AnnualForm);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  // ---- คะแนน (สูตรประจำปีเดิม: Σ(น้ำหนัก × ระดับ/5) ÷ Σน้ำหนัก × คะแนนเต็ม) ----
  const level = info.level || "O1";
  const c = competencyScore(level, form.comps), k = kpiScore(level, form.kpi);
  const raw = round(c.score + k.score), max = info.behaviorMax || behaviorMax(level);
  const ready = c.complete && k.complete;
  const pct = max ? Math.min(100, (raw / max) * 100) : 0, ring = 2 * Math.PI * 54;
  const attPct = att?.score.total != null && att.score.max ? Math.min(100, (att.score.total / att.score.max) * 100) : 0;
  const manual = manualKpi(form);
  // ผลของผู้ประเมินคนที่ 1 (เห็นเฉพาะผู้ประเมินคนที่ 2 หลังคนที่ 1 ส่งแล้ว)
  const first = useMemo(() => (item.first?.submitted && item.first.form ? normalizeForm(item.first.form) : null), [item.first]);
  const fc = first && competencyScore(level, first.comps), fk = first && kpiScore(level, first.kpi);
  const firstTag = (r: number | string | undefined) => (r ? <Badge>คนที่ 1 ให้ {r}</Badge> : null);
  const firstComp = (row: CompRow, i: number) => firstTag((row.id ? first?.comps.find((x) => x.id === row.id) : first?.comps[i])?.rating);
  const firstKpi = (row: KpiRow) => firstTag(row.code ? first?.kpi.find((x) => x.code === row.code)?.rating : undefined);
  const prelim = item.prelim ? prelimOf({ level, comps: form.comps, kpi: form.kpi, attTotal: att?.score.total, src: item.prelim }) : null;

  const setComp = (i: number, patchRow: Partial<CompRow>) => setForm((f) => ({ ...f, comps: f.comps.map((x, n) => (n === i ? { ...x, ...patchRow } : x)) }));
  const setKpi = (i: number, patchRow: Partial<KpiRow>) => setForm((f) => ({ ...f, kpi: f.kpi.map((x, n) => (n === i ? { ...x, ...patchRow } : x)) }));
  const setText = (key: "strengths" | "develop" | "comment", v: string) => setForm((f) => ({ ...f, [key]: v }));

  const save = async (submit: boolean, then?: () => void) => {
    setBusy(true);
    try {
      const res = await saveForm(form, submit);
      const f = normalizeForm(res.form);
      onSaved?.(res);
      setForm(f); setSaved(JSON.stringify(f)); setConfirm(null);
      toast(submit ? "ส่งผลการประเมินแล้ว" : "บันทึกร่างแล้ว");
      if (submit) exit(); else then?.();
    } catch (e) { setConfirm(null); toast(e instanceof Error ? e.message : String(e), "crit"); }
    finally { setBusy(false); }
  };
  /** ล้างข้อมูลเพื่อเริ่มประเมินใหม่: ถ้าเคยบันทึกร่างไว้ จะบันทึกฉบับว่างทับทันที (สถานะยังเป็น "กำลังประเมิน")
      ถ้ายังไม่เคยบันทึก แค่ล้างบนหน้าจอ (ไม่เรียกฐานข้อมูล → สถานะยังเป็น "ยังไม่เริ่ม") */
  const clearAll = async () => {
    const fresh = blankForm(form);
    const done = () => { setConfirm(null); toast("ล้างข้อมูลแล้ว เริ่มประเมินใหม่ได้"); window.scrollTo({ top: 0, behavior: "smooth" }); };
    if (!hasInput(JSON.parse(saved) as AnnualForm)) { setForm(fresh); done(); return; }
    setBusy(true);
    try {
      const res = await saveForm(fresh, false);
      const f = normalizeForm(res.form);
      onSaved?.(res);
      setForm(f); setSaved(JSON.stringify(f)); done();
    } catch (e) { setConfirm(null); toast(e instanceof Error ? e.message : String(e), "crit"); }
    finally { setBusy(false); }
  };
  const back = () => { if (dirty) setConfirm("leave"); else exit(); };
  const trySubmit = () => {
    if (!ready) { toast("ยังให้คะแนนไม่ครบ (สมรรถนะทุกข้อ + KPI ทุกตัว และน้ำหนัก KPI รวม 100%) — บันทึกร่างไว้ก่อนได้", "crit"); return; }
    setConfirm("submit");
  };

  const fullName = info.name + (info.nick && info.nick !== info.name ? ` (${info.nick})` : "");
  const check = (ok: boolean, text: string) => (
    <li className="flex items-center gap-2 text-[13px] text-ink-2">{ok ? <CircleCheck size={14} className="text-leaf-500 shrink-0" /> : <Clock size={14} className="text-ink-3 shrink-0" />}<span>{text}</span></li>
  );

  return (
    <div className="fade-up">
      <Button variant="ghost" size="sm" className="mb-3" onClick={back}><ArrowLeft size={15} />{backLabel}</Button>
      <div className="grid lg:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="space-y-4 min-w-0">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <span className="w-12 h-12 rounded-full bg-brand-600 text-white font-display text-lg font-semibold flex items-center justify-center shrink-0" aria-hidden>{initialOf(info.name)}</span>
              <div className="flex-1 min-w-0">
                <h2 className="font-display text-[19px] font-semibold text-navy-800 leading-tight"><PersonName name={info.name} nick={info.nick} /></h2>
                <p className="text-sm text-ink-3">{info.position || "-"} · {info.dept || "-"}</p>
              </div>
              <StatusBadge status={item.status} />
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-sm">
              {([["รหัสพนักงาน", item.emp_code], ["ระดับ", info.level], ["เริ่มงาน", fmtDate(info.hireDate)], ["คะแนนเต็มด้านผลงาน", fmtN(max)]] as [string, string][]).map(([t, v]) => (
                <div key={t} className="rounded-lg bg-[#f6f9fc] px-3 py-2"><dt className="text-[11px] text-ink-3">{t}</dt><dd className="font-medium text-ink">{v}</dd></div>
              ))}
            </dl>
            {banner && <div className="mt-4"><Note icon={<Info size={16} />}>{banner}</Note></div>}
            {locked && lockedNote && <div className="mt-4"><Note icon={<Lock size={16} />}>{lockedNote}</Note></div>}
          </Card>

          {item.self?.trim() && (
            <Card className="p-5">
              <h3 className="font-display text-[15px] font-semibold text-navy-800">ผลงานของพนักงานในปีที่ผ่านมา <span className="text-xs font-normal text-ink-3">(พนักงานเขียนเอง · ข้อมูลประกอบ ไม่มีคะแนน)</span></h3>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-2">{item.self.split(/(https?:\/\/[^\s]+)/g).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noopener noreferrer" className="text-brand-600 underline">{t}</a> : t))}</p>
            </Card>
          )}
          {first && fc && fk && (
            <Card className="p-5">
              <h3 className="font-display text-[15px] font-semibold text-navy-800">ผลของผู้ประเมินคนที่ 1 <span className="text-xs font-normal text-ink-3">(ใช้ประกอบการพิจารณา{item.first?.at ? ` · ส่งเมื่อ ${fmtDate(item.first.at)}` : ""})</span></h3>
              <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
                {([["สมรรถนะ", fc.score, fc.max], ["KPI", fk.score, fk.max], ["รวมด้านผลงาน", round(fc.score + fk.score), max]] as [string, number, number][]).map(([t, v, mx]) => (
                  <div key={t} className="rounded-lg bg-[#f6f9fc] px-3 py-2"><p className="text-[11px] text-ink-3">{t}</p><b className="text-ink">{fmtN(v)} / {fmtN(mx)}</b></div>
                ))}
              </div>
              <details className="mt-3 text-[13px] text-ink-2">
                <summary className="cursor-pointer text-brand-700">ดูคะแนนรายข้อ</summary>
                {([["สมรรถนะ", first.comps], ["KPI", first.kpi]] as [string, (CompRow | KpiRow)[]][]).map(([t, rows]) => (
                  <div key={t} className="mt-2"><p className="font-medium text-ink">{t}</p>
                    {rows.map((r, i) => <div key={i} className="flex justify-between gap-3 border-t border-line py-1"><span>{r.name} <span className="text-ink-3">({fmtN(Number(r.weight))}%)</span></span><b className="whitespace-nowrap">{r.rating || "-"}{RATING_LABELS[Number(r.rating)] ? ` · ${RATING_LABELS[Number(r.rating)]}` : ""}</b></div>)}
                  </div>
                ))}
              </details>
              {([["จุดเด่น", first.strengths], ["ข้อควรพัฒนา", first.develop], ["ความเห็นเพิ่มเติม", first.comment]] as [string, string][]).filter(([, v]) => v.trim()).map(([t, v]) => (
                <p key={t} className="mt-2 text-sm text-ink-2 whitespace-pre-wrap break-words"><b>{t}:</b> {v}</p>
              ))}
            </Card>
          )}
          <Section no={1} title="สมรรถนะและพฤติกรรม" sub={`เต็ม ${fmtN(info.compMax)} คะแนน`}>
            <div className="space-y-5">
              {groupComps(form.comps).map((g) => (
                <div key={g.type}>
                  <div className="flex items-center gap-2 mb-2.5">
                    <span className={cx("h-4 w-1 rounded-full", COMP_TONE[g.type] ?? "bg-ink-3")} aria-hidden />
                    <h3 className="text-[15px] font-semibold text-navy-800">{g.label}</h3>
                    <span className="text-xs text-ink-3">{g.rows.length} ข้อ · น้ำหนักรวม {fmtN(g.rows.reduce((s, { row }) => s + (Number(row.weight) || 0), 0))}%</span>
                  </div>
                  <div className="space-y-3">
              {g.rows.map(({ row, i }) => (
                <div key={row.id ?? i} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{row.name}</span>
                    <span className="flex gap-1.5"><Badge>น้ำหนัก {fmtN(Number(row.weight))}%</Badge><Badge tone="blue">คาดหวังระดับ {row.expected || "-"}</Badge>{firstComp(row, i)}</span>
                  </div>
                  <p className="text-[13.5px] text-ink-3 mt-1.5 mb-2.5">{row.def}</p>
                  <RatingChoice name={`comp${i}`} label={row.name} value={row.rating} order={[1, 2, 3, 4, 5]} expected={Number(row.expected)} disabled={locked} onChange={(v) => setComp(i, { rating: v })} />
                  {row.lv?.some(Boolean) && (
                    <details className="mt-2.5 text-[13px] text-ink-2">
                      <summary className="cursor-pointer text-brand-700">ดูพฤติกรรมที่คาดหวังแต่ละระดับ</summary>
                      <ol className="list-decimal pl-5 mt-1.5 space-y-0.5">{row.lv.map((t, n) => <li key={n}>{t || "-"}</li>)}</ol>
                    </details>
                  )}
                </div>
              ))}
                  </div>
                </div>
              ))}
              {form.comps.length === 0 && <p className="text-sm text-ink-3">ยังไม่มีรายการสมรรถนะ — ติดต่อ HR</p>}
            </div>
          </Section>

          <Section no={2} title="ผลการปฏิบัติงานตาม KPI" sub={`เต็ม ${fmtN(info.kpiMax)} คะแนน`}>
            {manual ? (
              <div className="space-y-2">
                <Note tone="warn" icon={<TriangleExclamationPoint size={16} />}>ตำแหน่งนี้ยังไม่มี KPI ในระบบ กรุณากรอกตัวชี้วัดและน้ำหนักเอง (รวมต้อง 100%)</Note>
                {form.kpi.map((row, i) => (
                  <div key={i} className="grid grid-cols-[1fr_88px] sm:grid-cols-[1fr_96px_190px_auto] gap-2 items-center">
                    <input className="input" aria-label={`ตัวชี้วัดที่ ${i + 1}`} placeholder="ตัวชี้วัด เช่น ผลผลิตตามแผน" value={row.name} disabled={locked} onChange={(e) => setKpi(i, { name: e.target.value })} />
                    <input className="input" type="number" min={0} max={100} aria-label="น้ำหนัก" placeholder="น้ำหนัก %" value={row.weight} disabled={locked} onChange={(e) => setKpi(i, { weight: e.target.value })} />
                    <select className="input" aria-label="คะแนน" value={String(row.rating ?? "")} disabled={locked} onChange={(e) => setKpi(i, { rating: e.target.value })}>
                      <option value="">ให้คะแนน</option>
                      {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v} · {RATING_LABELS[v]}</option>)}
                    </select>
                    <Button variant="ghost" size="sm" aria-label="ลบแถว" disabled={locked || form.kpi.length <= 1} onClick={() => setForm((f) => ({ ...f, kpi: f.kpi.filter((_, n) => n !== i) }))}><X size={15} /></Button>
                  </div>
                ))}
                {!locked && form.kpi.length < 20 && (
                  <Button variant="secondary" size="sm" onClick={() => setForm((f) => ({ ...f, kpi: [...f.kpi, { code: "", name: "", weight: "", rating: "" }] }))}><Plus size={14} />เพิ่มตัวชี้วัด</Button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {form.kpi.map((row, i) => (
                  <div key={row.code ?? i} className="rounded-xl border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-ink">{row.name}</span><span className="flex gap-1.5"><Badge>น้ำหนัก {fmtN(Number(row.weight))}%</Badge>{firstKpi(row)}</span></div>
                    <p className="text-[13.5px] text-ink-3 mt-1.5 mb-2.5">
                      {row.target ? <><b>เป้าหมาย:</b> {row.target} </> : null}{row.formula ? <>· <b>วิธีวัด:</b> {row.formula}</> : null}
                    </p>
                    <RatingChoice name={`kpi${i}`} label={row.name} value={row.rating} order={[1, 2, 3, 4, 5]} anchors={row.r} disabled={locked} onChange={(v) => setKpi(i, { rating: v })} />
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section no={3} title="ความเห็นของผู้ประเมิน">
            <div className="space-y-3">
              {([["strengths", "จุดเด่น"], ["develop", "ข้อควรพัฒนา"], ["comment", "ความเห็นเพิ่มเติม"]] as const).map(([key, label]) => (
                <label key={key} className="block"><span className="label">{label}</span>
                  <textarea className="input" rows={3} maxLength={4000} disabled={locked} value={form[key]} onChange={(e) => setText(key, e.target.value)} /></label>
              ))}
            </div>
            {!locked && (
              <div className="flex flex-wrap gap-2 justify-end mt-4">
                <Button variant="danger" className="sm:mr-auto" disabled={busy || !canClear} onClick={() => setConfirm("clear")}><Eraser size={15} />ล้างข้อมูล</Button>
                <Button variant="secondary" disabled={busy || !dirty} onClick={() => save(false)}><Pencil size={15} />บันทึกร่าง</Button>
                <Button variant="leaf" disabled={busy} onClick={trySubmit}><Send size={15} />ส่งผลการประเมิน</Button>
              </div>
            )}
          </Section>
        </div>

        <aside className="lg:sticky lg:top-20 min-w-0 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          <div className="grid gap-3 items-start">
          {prelim && (
            <Card className="p-5">
              <h3 className="font-display text-[15px] font-semibold text-ink flex items-center gap-2"><Award size={18} className="text-brand-600" />{PRELIM_TITLE}</h3>
              {prelim.state === "ready" ? (
                <>
                  <div className="flex items-center gap-3 my-3">
                    <span className="min-w-[56px] h-14 px-3 rounded-xl text-white font-display text-[26px] font-semibold flex items-center justify-center" style={{ background: prelim.grade.color }}>{prelim.grade.grade}</span>
                    <div><b className="block font-display text-[24px] leading-none text-navy-800">{fmtN(prelim.total)}%</b><span className="text-[13px] text-ink-2">{prelim.grade.level}</span></div>
                  </div>
                  {([["ผลงาน/พฤติกรรม", prelim.behaviorPct, prelim.weights.behavior], ["สถิติการมาทำงาน", prelim.attendancePct, prelim.weights.attendance], ["ระเบียบวินัย", prelim.regulationPct, prelim.weights.regulation]] as [string, number, number][]).map(([t, v, mx]) => (
                    <div key={t} className="flex justify-between text-sm py-1.5 border-t border-line"><span className="text-ink-2">{t}</span><b className="tabular-nums">{fmtN(v)}% / {mx}%</b></div>
                  ))}
                  {item.prelim?.two && <p className="text-xs text-ink-3 mt-2">คิดจากคะแนนในแบบประเมินฉบับนี้เท่านั้น ยังไม่รวมผู้ประเมินอีกท่าน</p>}
                  <div className="mt-3"><Note tone="warn" icon={<TriangleExclamationPoint size={16} />}>{PRELIM_NOTE}</Note></div>
                </>
              ) : (
                <p className="text-[13px] text-ink-3 mt-2">{prelim.state === "waiting" ? "ให้คะแนนครบแล้ว รอ HR บันทึกสถิติการมาทำงานให้ครบ จึงจะแสดง % และเกรด" : "จะแสดง % และเกรดเมื่อให้คะแนนสมรรถนะและ KPI ครบทุกข้อ"}</p>
              )}
            </Card>
          )}
          <Card className="p-5">
            <h3 className="font-display text-[15px] font-semibold text-ink flex items-center gap-2 mb-3"><ClipboardCheck size={18} className="text-brand-600" />สรุปคะแนนด้านผลงาน</h3>
            <div className="flex justify-center my-2">
              <div className="relative w-[132px] h-[132px]">
                <svg width="132" height="132" viewBox="0 0 132 132" className="-rotate-90" aria-hidden>
                  <circle cx="66" cy="66" r="54" fill="none" stroke="#e8eef6" strokeWidth="12" />
                  <circle cx="66" cy="66" r="54" fill="none" stroke={ready ? "var(--color-leaf-500)" : "var(--color-brand-500)"} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${((ring * pct) / 100).toFixed(1)} ${ring.toFixed(1)}`} />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center"><b className="font-display text-[26px] text-navy-800 leading-none">{fmtN(raw)}</b><small className="text-xs text-ink-3 mt-1">จาก {fmtN(max)} คะแนน</small></div>
              </div>
            </div>
            <div className="flex justify-between text-sm py-1.5 border-t border-line mt-2"><span className="text-ink-2">สมรรถนะ (Competency)</span><b>{fmtN(c.score)} / {fmtN(c.max)}</b></div>
            <div className="flex justify-between text-sm py-1.5 border-t border-line"><span className="text-ink-2">ผลงานตาม KPI</span><b>{fmtN(k.score)} / {fmtN(k.max)}</b></div>
            <ul className="mt-3 space-y-1.5">
              {check(c.total > 0 && c.answered === c.total, `สมรรถนะ ${c.answered}/${c.total} ข้อ`)}
              {check(k.total > 0 && k.answered === k.total, `KPI ${k.answered}/${k.total} ตัว`)}
              {check(Math.abs(k.weightSum - 100) < 0.001, `น้ำหนัก KPI รวม ${fmtN(k.weightSum)}%`)}
            </ul>
            {!asHr && <p className="text-xs text-ink-3 mt-3">{att ? "คะแนนวินัย" : "คะแนนสถิติการมาทำงานและวินัย"} HR เป็นผู้บันทึก · เกรดสุดท้ายประกาศโดย HR</p>}
          </Card>
          {!asHr && (
            <Card className="p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-[14px] font-semibold text-ink flex items-center gap-2"><CalendarCheck size={16} className="text-brand-600" />สถิติการมาทำงาน</h3>
                <span className="text-[11px] text-ink-3">{att?.from && att.to ? `${fmtDate(att.from)} – ${fmtDate(att.to)}` : "ตามรอบประเมิน"}</span>
              </div>
              <div className="flex items-center gap-4 mt-2">
                <div className="relative w-[84px] h-[84px] shrink-0">
                  <svg width="84" height="84" viewBox="0 0 132 132" className="-rotate-90" aria-hidden>
                    <circle cx="66" cy="66" r="54" fill="none" stroke="#e8eef6" strokeWidth="14" />
                    <circle cx="66" cy="66" r="54" fill="none" stroke="var(--color-leaf-500)" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${((ring * attPct) / 100).toFixed(1)} ${ring.toFixed(1)}`} />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center"><b className="font-display text-[19px] text-navy-800 leading-none">{att?.score.total != null ? fmtN(att.score.total) : "–"}</b><small className="text-[10px] text-ink-3 mt-0.5">จาก {att ? fmtN(att.score.max) : 50}</small></div>
                </div>
                <div className="flex-1 min-w-0">
                  {ATT_ROWS.map(([k, label, unit, mx], i) => (
                    <div key={k} className={cx("flex justify-between items-baseline gap-2 text-[12.5px] py-1", i > 0 && "border-t border-line")}>
                      <span className="text-ink-2 truncate">{label}{att && <small className="text-ink-3 ml-1">{att[k] == null ? "รอข้อมูล" : `${fmtN(att[k]!)} ${unit}`}</small>}</span>
                      <b className="tabular-nums whitespace-nowrap">{att?.score[k] != null ? fmtN(att.score[k]!) : "–"}/{mx}</b>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-ink-3 mt-2">{att ? `${att.at ? `ข้อมูล ณ ${fmtDate(att.at)} · ` : ""}HR เป็นผู้บันทึก ใช้ประกอบการพิจารณาเท่านั้น` : "ยังไม่มีข้อมูลสถิติ — รอ HR ส่งรายชื่อใหม่จากหน้าประเมินประจำปี"}</p>
            </Card>
          )}
          </div>
        </aside>
      </div>

      <Modal open={confirm === "submit"} onClose={() => setConfirm(null)} title="ยืนยันส่งผลการประเมิน"
        footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>ยกเลิก</Button><Button variant="leaf" disabled={busy} onClick={() => save(true)}><Send size={15} />ยืนยันส่งผล</Button></>}>
        <p className="text-sm text-ink-2">ส่งผลการประเมินของ <b>{fullName}</b>?</p>
        {prelim?.state === "ready" && <p className="text-sm text-ink-2 mt-2">{PRELIM_TITLE}: <b>{fmtN(prelim.total)}% · เกรด {prelim.grade.grade}</b></p>}
        <p className="text-sm text-ink-3 mt-1">{asHr ? "ส่งแล้วผู้ประเมินจะแก้ไม่ได้ (HR เปิดให้แก้ได้อีกครั้งจากหน้าผู้ประเมิน)" : "ส่งแล้วแก้ไขไม่ได้ ถ้าต้องแก้ให้ติดต่อ HR"}</p>
      </Modal>
      <Modal open={confirm === "clear"} onClose={() => setConfirm(null)} title="ล้างข้อมูลเพื่อประเมินใหม่"
        footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>ยกเลิก</Button><Button variant="danger" disabled={busy} onClick={clearAll}><Eraser size={15} />ล้างข้อมูล</Button></>}>
        <p className="text-sm text-ink-2">ล้างคะแนนสมรรถนะ คะแนน KPI และความเห็นทั้งหมดของ <b>{fullName}</b> เพื่อเริ่มประเมินใหม่?</p>
        {manual && <p className="text-sm text-ink-3 mt-1">ชื่อตัวชี้วัดและน้ำหนัก KPI ที่กรอกไว้จะยังอยู่ — ลบแถวเองได้ถ้าไม่ต้องการ</p>}
        <p className="text-sm text-crit mt-2">ข้อมูลที่ล้างแล้วกู้คืนไม่ได้</p>
      </Modal>
      <Modal open={confirm === "leave"} onClose={() => setConfirm(null)} title="ยังไม่ได้บันทึก"
        footer={<>
          <Button variant="ghost" onClick={exit}>ออกโดยไม่บันทึก</Button>
          <Button variant="secondary" onClick={() => setConfirm(null)}>อยู่ต่อ</Button>
          <Button disabled={busy} onClick={() => save(false, exit)}>บันทึกร่างแล้วออก</Button>
        </>}>
        <p className="text-sm text-ink-2">มีการแก้ไขที่ยังไม่ได้บันทึก ต้องการบันทึกร่างก่อนออกหรือไม่?</p>
      </Modal>
    </div>
  );
}
