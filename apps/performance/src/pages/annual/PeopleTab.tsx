import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Pencil, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Button, Card, Empty, Modal, Segmented } from "../../components/ui";
import { DEFAULT_W2, inRound, isLineLead, overallStatus, type HrPerson } from "../../lib/annualHr";
import { PersonName, StatusBadge } from "../appraisal/helpers";
import { nameLabel, useHr } from "./ctx";

const PAGE = 20;
type Filter = "all" | "todo" | "done" | "unassigned" | "exempt";

function EvaluatorSelect({ value, onChange, exclude, disabled, label, none }: { value: string | null; onChange: (code: string) => void; exclude?: string | null; disabled: boolean; label: string; none: string }) {
  const { dir } = useHr();
  const known = !value || dir.some((d) => d.code === value);
  return (
    <select className="input py-1.5 min-w-[150px] max-w-[210px] w-full" aria-label={label} disabled={disabled} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {!known && <option value={value!}>{value}</option>}
      {dir.filter((d) => d.code !== exclude).map((d) => <option key={d.code} value={d.code}>{nameLabel(d)} · {d.code}</option>)}
    </select>
  );
}

function PersonOptions({ p, onClose }: { p: HrPerson; onClose: () => void }) {
  const { api, updatePerson, setOv, toast } = useHr();
  const [busy, setBusy] = useState(false);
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
      </div>
    </Modal>
  );
}

export default function PeopleTab() {
  const { ov, dir, updatePerson } = useHr();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [company, setCompany] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [opt, setOpt] = useState<string | null>(null);

  const companies = useMemo(() => [...new Set(ov.people.map((p) => p.info.company).filter(Boolean) as string[])].sort(), [ov.people]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ov.people.filter((p) => {
      if (company && p.info.company !== company) return false;
      if (t && !`${p.emp_code} ${p.info.name ?? ""} ${p.info.nick ?? ""} ${p.info.position ?? ""} ${p.info.dept ?? ""}`.toLowerCase().includes(t)) return false;
      if (filter === "exempt") return p.exempt;
      if (p.exempt) return filter === "all" ? true : false;
      if (filter === "unassigned") return !p.evaluator_code;
      if (filter === "done") return overallStatus(p) === "done";
      if (filter === "todo") return !!p.evaluator_code && overallStatus(p) !== "done";
      return true;
    });
  }, [ov.people, q, filter, company]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const slice = rows.slice(cur * PAGE, cur * PAGE + PAGE);
  const edit = async (p: HrPerson, patch: Parameters<typeof updatePerson>[1], reload = false) => { setBusy(p.plan_id); await updatePerson(p, patch, { reload }); setBusy(null); };
  const optPerson = opt ? ov.people.find((p) => p.plan_id === opt) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input className="input pl-9" placeholder="ค้นหาชื่อ / รหัส / ตำแหน่ง" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="ค้นหา" />
        </div>
        {companies.length > 1 && (
          <select className="input w-auto" aria-label="บริษัท" value={company} onChange={(e) => { setCompany(e.target.value); setPage(0); }}>
            <option value="">ทุกบริษัท</option>{companies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <Segmented<Filter> value={filter} onChange={(v) => { setFilter(v); setPage(0); }} items={[
          { value: "all", label: "ทั้งหมด" }, { value: "todo", label: "ยังไม่ส่ง" }, { value: "done", label: "ส่งครบ" }, { value: "unassigned", label: "ไม่มีผู้ประเมิน" }, { value: "exempt", label: "ไม่อยู่ในเกณฑ์" },
        ]} />
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3 bg-canvas">
            <tr><th className="text-left px-3 py-2 font-medium">พนักงาน</th><th className="text-left px-3 py-2 font-medium">ผู้ประเมินหลัก</th><th className="text-left px-3 py-2 font-medium">ผู้ประเมินคนที่ 2 (ถ้ามี)</th><th className="text-left px-3 py-2 font-medium">แบบประเมิน / กรอกแทน</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody>
            {slice.map((p) => {
              const off = busy === p.plan_id;
              return (
                <tr key={p.plan_id} className={`border-t border-line align-top ${p.exempt ? "bg-[#fafbfd]" : ""}`}>
                  <td className="px-3 py-2.5 min-w-[200px]">
                    <div className="font-medium text-ink"><PersonName name={p.info.name ?? p.emp_code} nick={p.info.nick} /></div>
                    <div className="text-xs text-ink-3">{p.emp_code} · {p.info.position || "-"}{p.info.dept ? ` · ${p.info.dept}` : ""}{p.info.level ? ` · ระดับ ${p.info.level}` : ""}</div>
                    {isLineLead(p) && <span className="mt-0.5 inline-block rounded-full bg-[#eef1f5] px-2 text-[11px] text-ink-2">หัวหน้าไลน์</span>}
                  </td>
                  {p.exempt ? (
                    <td className="px-3 py-2.5 text-ink-3" colSpan={3}>ไม่อยู่ในเกณฑ์การประเมิน</td>
                  ) : (
                    <>
                      <td className="px-3 py-2.5">
                        <EvaluatorSelect label={`ผู้ประเมินหลักของ ${p.info.name ?? p.emp_code}`} value={p.evaluator_code} none="— ยังไม่มี —" exclude={null} disabled={off}
                          onChange={(c) => edit(p, { evaluator_code: c }, true)} />
                      </td>
                      <td className="px-3 py-2.5">
                        {p.evaluator_code ? (
                          <div className="flex items-center gap-2">
                            <EvaluatorSelect label={`ผู้ประเมินคนที่ 2 ของ ${p.info.name ?? p.emp_code}`} value={p.evaluator2_code} none="— ไม่มี —" exclude={p.evaluator_code} disabled={off}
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
                      <td className="px-3 py-2.5 space-y-1">
                        {inRound(p) ? p.forms.map((f) => (
                          <div key={f.slot} className="flex items-center gap-1.5">
                            {p.evaluator2_code && <span className="text-xs text-ink-3 w-8 shrink-0">คน {f.slot}</span>}
                            <StatusBadge status={f.status} />
                            <Link to={`/annual/form/${p.plan_id}/${f.slot}`} className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[12.5px] text-brand-700 hover:bg-brand-50 whitespace-nowrap" title={`ดู/กรอกแบบประเมินของผู้ประเมินคนที่ ${f.slot} แทน`}>
                              <Pencil size={12} />กรอกแทน
                            </Link>
                          </div>
                        )) : <span className="text-xs text-ink-3">—</span>}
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
      {optPerson && <PersonOptions key={optPerson.plan_id} p={optPerson} onClose={() => setOpt(null)} />}
    </div>
  );
}
