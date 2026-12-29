import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Eraser, Pencil, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Button, Card, Empty, Modal } from "../../components/ui";
import { DEFAULT_W2, inRound, isLineLead, isOut, isResigned, overallStatus, type HrPerson } from "../../lib/annualHr";
import { fmtDate } from "../appraisal/helpers";
import { PersonName, StatusBadge } from "../appraisal/helpers";
import { nameLabel, useHr } from "./ctx";
import RosterCard from "./RosterCard";
import { FilterRow, Pick, SearchBox, deptsOf, matchText } from "./filters";

const PAGE = 20;
type Filter = "all" | "todo" | "done" | "unassigned" | "exempt" | "resigned";

/** เลือกผู้ประเมินแบบค้นหาได้: พิมพ์ชื่อจริง นามสกุล ชื่อเล่น หรือรหัสพนักงาน */
export function EvaluatorSelect({ value, onChange, exclude, disabled, label, none, gone }: { value: string | null; onChange: (code: string) => void; exclude?: string | null; disabled: boolean; label: string; none: string; gone?: boolean }) {
  const { dir } = useHr();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const cur = value ? dir.find((d) => d.code === value) : undefined;
  const text = value ? `${cur ? nameLabel(cur) : value}${gone ? " (ลาออกแล้ว)" : ""}` : none;
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return dir.filter((d) => d.code !== exclude && (!t || `${d.name} ${d.nick} ${d.code}`.toLowerCase().includes(t))).slice(0, 50);
  }, [dir, q, exclude]);
  const pick = (code: string) => { setOpen(false); setQ(""); if (code !== (value ?? "")) onChange(code); };
  return (
    <div ref={box} className="relative min-w-[150px] max-w-[230px] w-full">
      <button type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)}
        className={`input py-1.5 w-full flex items-center justify-between gap-1 text-left ${gone ? "border-crit text-crit" : ""} ${value ? "" : "text-ink-3"}`}>
        <span className="truncate">{text}</span><ChevronDown size={14} className="shrink-0 text-ink-3" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-[290px] rounded-xl border border-line bg-white shadow-lg p-2">
          <div className="relative mb-1.5">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <input autoFocus className="input pl-8 py-1.5" placeholder="พิมพ์ชื่อ / ชื่อเล่น / รหัสพนักงาน" aria-label="ค้นหาผู้ประเมิน" value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); if (e.key === "Enter" && list.length === 1) pick(list[0].code); }} />
          </div>
          <ul role="listbox" className="max-h-60 overflow-y-auto">
            <li><button type="button" role="option" aria-selected={!value} className="w-full text-left px-2 py-1.5 rounded-lg text-sm text-ink-3 hover:bg-canvas" onClick={() => pick("")}>{none}</button></li>
            {list.map((d) => (
              <li key={d.code}><button type="button" role="option" aria-selected={d.code === value} className={`w-full text-left px-2 py-1.5 rounded-lg text-sm hover:bg-brand-50 ${d.code === value ? "bg-brand-50 font-medium" : ""}`} onClick={() => pick(d.code)}>
                {nameLabel(d)} <span className="text-ink-3">· {d.code}</span></button></li>
            ))}
            {list.length === 0 && <li className="px-2 py-3 text-sm text-ink-3">ไม่พบพนักงานที่ตรงกับ “{q}”</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function PersonOptions({ p, onClose }: { p: HrPerson; onClose: () => void }) {
  const { api, ov, updatePerson, setOv, toast, reload } = useHr();
  const [busy, setBusy] = useState(false);
  const [wipe, setWipe] = useState<1 | 2 | null>(null);
  const touched = p.forms.filter((f) => f.status !== "none" || f.updated_at);
  const resetForm = async (slot: 1 | 2) => {
    setBusy(true);
    try {
      const n = await api.resetForms(p.plan_id, slot);
      setWipe(null);
      toast(n ? "ล้างคะแนนแล้ว แบบประเมินกลับเป็นค่าเริ่มต้น" : "แบบนี้ยังไม่มีคะแนนให้ล้าง", n ? "good" : "crit");
      if (n) await reload();
    } catch (e) { setWipe(null); toast(e instanceof Error ? e.message : String(e), "crit"); }
    setBusy(false);
  };
  const set = async (patch: Parameters<typeof updatePerson>[1]) => { setBusy(true); await updatePerson(p, patch, { reload: "exempt" in patch }); setBusy(false); };
  const reopen = async (slot: 1 | 2) => {
    setBusy(true);
    try {
      const ok = await api.reopen(p.plan_id, slot);
      if (ok) setOv((o) => ({ ...o, people: o.people.map((x) => (x.plan_id === p.plan_id ? { ...x, forms: x.forms.map((f) => (f.slot === slot ? { ...f, status: "draft", submitted_at: null } : f)) } : x)) }));
      toast(ok ? "เปิดให้ผู้ประเมินแก้ไขแล้ว" : "แบบนี้ยังไม่ได้ส่ง", ok ? "good" : "crit");
    } catch (e) { toast(e instanceof Error ? e.message : String(e), "crit"); }
    setBusy(false);
  };
  const lineAuto = /หัวหน้าไลน์/.test(p.info.position || "");
  return (
    <Modal open onClose={onClose} title={`ตัวเลือก — ${p.info.name ?? p.emp_code}`} footer={<Button variant="secondary" onClick={onClose}>ปิด</Button>}>
      <div className="space-y-4 text-sm">
        {isResigned(p) && <p className="rounded-lg bg-crit-bg px-3 py-2 text-crit">ทะเบียนพนักงานระบุว่าลาออกแล้ว จึงไม่นับในรอบประเมิน (ถ้าตั้งสถานะกลับเป็น Active ในทะเบียน จะกลับมาเอง)</p>}
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={p.exempt} disabled={busy} onChange={(e) => set({ exempt: e.target.checked })} />
          <span><b>ไม่อยู่ในเกณฑ์การประเมิน</b><br /><span className="text-ink-3 text-[13px]">ไม่ต้องประเมิน ไม่คิดเกรด/โบนัส/ปรับเงินเดือน (เช่น ผู้บริหารสูงสุด)</span></span></label>
        <label className="block"><span className="label">หัวหน้าไลน์ผลิต (ใช้สัดส่วนคะแนนกลุ่มปฏิบัติการ 60/30/10)</span>
          <select className="input" disabled={busy} value={p.line_lead == null ? "auto" : p.line_lead ? "yes" : "no"} onChange={(e) => set({ line_lead: e.target.value === "auto" ? null : e.target.value === "yes" })}>
            <option value="auto">ให้ระบบเดา จากชื่อตำแหน่ง (ตอนนี้: {lineAuto ? "ใช่" : "ไม่ใช่"})</option><option value="yes">ใช่</option><option value="no">ไม่ใช่</option>
          </select></label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={p.special_raise} disabled={busy} onChange={(e) => set({ special_raise: e.target.checked })} />
          <span><b>ได้รับการปรับเงินเดือนพิเศษระหว่างปีแล้ว</b><br /><span className="text-ink-3 text-[13px]">ไม่ได้รับสิทธิ์ปรับเงินเดือนประจำปีซ้ำ</span></span></label>
        {p.forms.some((f) => f.status === "submitted") && (
          <div className="border-t border-line pt-3">
            <p className="label">เปิดแบบที่ส่งแล้วให้ผู้ประเมินแก้ไข</p>
            <div className="flex flex-wrap gap-2">
              {p.forms.filter((f) => f.status === "submitted").map((f) => (
                <Button key={f.slot} variant="secondary" size="sm" disabled={busy} onClick={() => reopen(f.slot)}><RotateCcw size={14} />ผู้ประเมินคนที่ {f.slot}</Button>
              ))}
            </div>
          </div>
        )}
        {touched.length > 0 && (
          <div className="border-t border-line pt-3">
            <p className="label">ล้างคะแนน (กลับเป็นแบบประเมินเปล่า สถานะยังไม่เริ่ม)</p>
            {ov.settings.phase === 4
              ? <p className="text-[13px] text-ink-3">รอบนี้ประกาศผลแล้ว — เปลี่ยนขั้นตอนกลับในแท็บภาพรวมก่อนจึงล้างได้</p>
              : wipe
                ? <div className="rounded-lg bg-crit-bg px-3 py-2.5" role="alert">
                    <p className="text-[13px] text-crit">ลบคะแนนและความเห็นของ <b>ผู้ประเมินคนที่ {wipe}</b> แบบประเมินกลับเป็นค่าเริ่มต้น ผู้ประเมินต้องกรอกใหม่ทั้งหมด (ระบบเก็บฉบับเดิมไว้ในประวัติ)</p>
                    <div className="mt-2 flex gap-2">
                      <Button variant="danger" size="sm" disabled={busy} onClick={() => resetForm(wipe)}><Eraser size={14} />{busy ? "กำลังล้าง…" : "ยืนยันล้างคะแนน"}</Button>
                      <Button variant="secondary" size="sm" disabled={busy} onClick={() => setWipe(null)}>ยกเลิก</Button>
                    </div>
                  </div>
                : <div className="flex flex-wrap gap-2">
                    {touched.map((f) => (
                      <Button key={f.slot} variant="secondary" size="sm" disabled={busy} onClick={() => setWipe(f.slot)}><Eraser size={14} />ผู้ประเมินคนที่ {f.slot}</Button>
                    ))}
                  </div>}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function PeopleTab() {
  const { ov, dir, updatePerson } = useHr();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [company, setCompany] = useState("");
  const [dept, setDept] = useState("");
  const [evalr, setEvalr] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [opt, setOpt] = useState<string | null>(null);

  const companies = useMemo(() => [...new Set(ov.people.map((p) => p.info.company).filter(Boolean) as string[])].sort(), [ov.people]);
  const depts = useMemo(() => deptsOf(ov.people), [ov.people]);
  const evaluators = useMemo(() => {
    const codes = [...new Set(ov.people.flatMap((p) => [p.evaluator_code, p.evaluator2_code]).filter(Boolean) as string[])];
    return codes.map((c) => ({ value: c, label: nameLabel(dir.find((d) => d.code === c), c) })).sort((x, y) => x.label.localeCompare(y.label, "th"));
  }, [ov.people, dir]);
  const rows = useMemo(() => {
    return ov.people.filter((p) => {
      if (isResigned(p) !== (filter === "resigned")) return false;   // ลาออกแล้ว = Archive: แสดงเฉพาะเมื่อเลือกตัวกรอง "ลาออกแล้ว"
      if (company && p.info.company !== company) return false;
      if (dept && (p.info.dept?.trim() ?? "") !== dept) return false;
      if (evalr && p.evaluator_code !== evalr && p.evaluator2_code !== evalr) return false;
      if (!matchText(p, q)) return false;
      if (filter === "resigned") return true;
      if (filter === "exempt") return isOut(p);
      if (isOut(p)) return filter === "all";
      if (filter === "unassigned") return !p.evaluator_code;
      if (filter === "done") return overallStatus(p) === "done";
      if (filter === "todo") return !!p.evaluator_code && overallStatus(p) !== "done";
      return true;
    });
  }, [ov.people, q, filter, company, dept, evalr]);
  const reset = (fn: () => void) => { fn(); setPage(0); };
  const active = !!(q || company || dept || evalr || filter !== "all");
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const slice = rows.slice(cur * PAGE, cur * PAGE + PAGE);
  const edit = async (p: HrPerson, patch: Parameters<typeof updatePerson>[1], reload = false) => { setBusy(p.plan_id); await updatePerson(p, patch, { reload }); setBusy(null); };
  const optPerson = opt ? ov.people.find((p) => p.plan_id === opt) : null;

  return (
    <div className="space-y-3">
      <FilterRow active={active} onClear={() => reset(() => { setQ(""); setCompany(""); setDept(""); setEvalr(""); setFilter("all"); })}>
        <SearchBox value={q} onChange={(v) => reset(() => setQ(v))} />
        {companies.length > 1 && <Pick label="บริษัท" value={company} onChange={(v) => reset(() => setCompany(v))} all="ทุกบริษัท" options={companies.map((c) => ({ value: c, label: c }))} />}
        <Pick label="ฝ่าย" value={dept} onChange={(v) => reset(() => setDept(v))} all="ทุกฝ่าย" options={depts.map((d) => ({ value: d, label: d }))} />
        <Pick label="ผู้ประเมิน" value={evalr} onChange={(v) => reset(() => setEvalr(v))} all="ทุกผู้ประเมิน" options={evaluators} />
        <select className={`input w-auto ${filter !== "all" ? "border-brand-500 bg-brand-50" : ""}`} aria-label="สถานะ" value={filter} onChange={(e) => reset(() => setFilter(e.target.value as Filter))}>
          <option value="all">ทุกสถานะ</option><option value="todo">ยังไม่ส่ง</option><option value="done">ส่งครบ</option><option value="unassigned">ไม่มีผู้ประเมิน</option><option value="exempt">ไม่อยู่ในเกณฑ์</option><option value="resigned">📦 ลาออกแล้ว (ดูย้อนหลัง)</option>
        </select>
      </FilterRow>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3 bg-canvas">
            <tr><th className="text-left px-3 py-2 font-medium">พนักงาน</th><th className="w-px whitespace-nowrap text-left px-3 py-2 font-medium">ผู้ประเมินหลัก</th><th className="w-px whitespace-nowrap text-left px-3 py-2 font-medium">ผู้ประเมินคนที่ 2 (ถ้ามี)</th><th className="w-px whitespace-nowrap text-left px-3 py-2 font-medium">แบบประเมิน / กรอกแทน</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody>
            {slice.map((p) => {
              const off = busy === p.plan_id;
              return (
                <tr key={p.plan_id} className={`border-t border-line align-top ${isOut(p) ? "bg-[#fafbfd]" : ""}`}>
                  {/* จอกว้าง: คอลัมน์ชื่อรับพื้นที่ที่เหลือ ตำแหน่งยาวตัดด้วย … (ชี้เมาส์ดูเต็ม) ทุกแถวจึงสูงเท่ากัน */}
                  <td className="px-3 py-2.5 min-w-[200px] min-[1800px]:w-full min-[1800px]:max-w-0">
                    <div className="font-medium text-ink"><PersonName name={p.info.name ?? p.emp_code} nick={p.info.nick} /></div>
                    <div className="text-xs text-ink-3 min-[1800px]:truncate" title={[p.info.position, p.info.dept, p.info.level && `ระดับ ${p.info.level}`].filter(Boolean).join(" · ")}>{p.emp_code}{p.info.level ? ` · ${p.info.level}` : ""} · {p.info.position || "-"}{p.info.dept ? ` · ${p.info.dept}` : ""}</div>
                    {isResigned(p) && <span className="mt-0.5 mr-1 inline-block rounded-full bg-crit-bg px-2 text-[11px] text-crit">ลาออกแล้ว</span>}
                    {isLineLead(p) && <span className="mt-0.5 inline-block rounded-full bg-[#eef1f5] px-2 text-[11px] text-ink-2">หัวหน้าไลน์</span>}
                  </td>
                  {isOut(p) ? (
                    <td className="px-3 py-2.5 text-ink-3" colSpan={3}>{isResigned(p) ? `ลาออกแล้ว${p.end_date ? ` (${fmtDate(p.end_date)})` : ""} — ไม่นับในรอบประเมิน และผู้ประเมินไม่เห็นรายการนี้` : "ไม่อยู่ในเกณฑ์การประเมิน"}</td>
                  ) : (
                    <>
                      <td className="px-3 py-2.5">
                        <EvaluatorSelect label={`ผู้ประเมินหลักของ ${p.info.name ?? p.emp_code}`} value={p.evaluator_code} none="— ยังไม่มี —" exclude={null} disabled={off} gone={p.evaluator_active === false}
                          onChange={(c) => edit(p, { evaluator_code: c }, true)} />
                      </td>
                      <td className="px-3 py-2.5">
                        {p.evaluator_code ? (
                          <div className="flex items-center gap-2">
                            <EvaluatorSelect label={`ผู้ประเมินคนที่ 2 ของ ${p.info.name ?? p.emp_code}`} value={p.evaluator2_code} none="— ไม่มี —" exclude={p.evaluator_code} disabled={off} gone={p.evaluator2_active === false}
                              onChange={(c) => edit(p, { evaluator2_code: c }, true)} />
                            {p.evaluator2_code && (
                              <label className="flex items-center gap-1 text-xs text-ink-2 whitespace-nowrap" title={`คนที่ 2 ${p.weight2}% · คนหลัก ${100 - p.weight2}%`}>น้ำหนัก
                                <input key={p.weight2} type="number" min={1} max={99} className="input py-1.5 w-16" aria-label="น้ำหนักผู้ประเมินคนที่ 2 (%)" defaultValue={p.weight2 || DEFAULT_W2} disabled={off}
                                  onBlur={(e) => { const v = Math.min(99, Math.max(1, Math.round(Number(e.target.value) || DEFAULT_W2))); if (v !== p.weight2) edit(p, { weight2: v }); else e.target.value = String(v); }} />%
                              </label>
                            )}
                          </div>
                        ) : <span className="text-ink-3 text-xs">เลือกผู้ประเมินหลักก่อน</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        {/* คนที่ 1 และ 2 เรียงแนวนอน (จอแคบจึงตัดขึ้นบรรทัดใหม่) · ช่องป้าย/สถานะ/ปุ่มกว้างคงที่ ให้ตรงแนวกันทุกแถว */}
                        {inRound(p) ? <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-h-9 min-[1800px]:flex-nowrap">{p.forms.map((f) => (
                          <div key={f.slot} className="grid grid-cols-[1.75rem_6.75rem_auto] items-center gap-1.5 whitespace-nowrap min-[1800px]:[&+&]:border-l min-[1800px]:[&+&]:border-line min-[1800px]:[&+&]:pl-4">
                            <span className="text-xs text-ink-3">{p.evaluator2_code ? `คน ${f.slot}` : ""}</span>
                            <span className="grid *:justify-center"><StatusBadge status={f.status} /></span>
                            <Link to={`/annual/form/${p.plan_id}/${f.slot}`} className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[12.5px] text-brand-700 hover:bg-brand-50 whitespace-nowrap" title={`ดู/กรอกแบบประเมินของผู้ประเมินคนที่ ${f.slot} แทน`}>
                              <Pencil size={12} />กรอกแทน
                            </Link>
                          </div>
                        ))}</div> : <span className="text-xs text-ink-3">—</span>}
                      </td>
                    </>
                  )}
                  <td className="px-2 py-2.5 text-right">
                    <Button variant="ghost" size="sm" aria-label={`ตัวเลือกของ ${p.info.name ?? p.emp_code}`} title="ตัวเลือกอื่น ๆ" onClick={() => setOpt(p.plan_id)}><SlidersHorizontal size={15} /></Button>
                  </td>
                </tr>
              );
            })}
            {slice.length === 0 && <tr><td colSpan={5}><Empty icon={<Search size={20} />} title="ไม่พบรายชื่อ" text="ลองเปลี่ยนคำค้นหาหรือตัวกรอง" /></td></tr>}
          </tbody>
        </table>
      </Card>

      <div className="flex items-center justify-between text-sm text-ink-3">
        <span>{rows.length} คน{dir.length ? "" : " · กำลังโหลดรายชื่อพนักงาน…"}</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label="หน้าก่อน"><ChevronLeft size={16} /></Button>
          <span className="px-2">หน้า {cur + 1} / {pages}</span>
          <Button variant="ghost" size="sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label="หน้าถัดไป"><ChevronRight size={16} /></Button>
        </div>
      </div>
      <RosterCard />
      {optPerson && <PersonOptions key={optPerson.plan_id} p={optPerson} onClose={() => setOpt(null)} />}
    </div>
  );
}
