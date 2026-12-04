/* พนักงานที่ยังไม่อยู่ในรอบประเมิน (เช่น อายุงานยังไม่ครบ 1 ปี ณ วันสิ้นรอบ) + ปุ่มดึงเข้ารอบ */
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Loader2, Search, UserPlus } from "lucide-react";
import { Button, Card, Modal } from "../../components/ui";
import { buildItem, candidates, type Candidate, type Roster } from "../../lib/annualRoster";
import { fmtDate } from "../appraisal/helpers";
import { EvaluatorSelect } from "./PeopleTab";
import { inCompany } from "../../lib/annualHr";
import { hrCache, useHr, useWorkingCompany } from "./ctx";

const msgOf = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
const reasonText = (c: Candidate) =>
  c.reason === "nohire" ? "ไม่มีวันเริ่มงานในทะเบียน"
  : c.reason === "short" ? `อายุงานไม่ครบ 1 ปี — ครบวันที่ ${fmtDate(c.oneYear)} (ขาดอีก ${c.daysShort} วัน)`
  : "ผ่านเกณฑ์อายุงาน แต่ยังไม่ได้อยู่ในรอบ";

export default function RosterCard() {
  const { api, ov, toast, reload } = useHr();
  const company = useWorkingCompany();
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<Candidate | null>(null);
  const [evaluator, setEvaluator] = useState("");
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    const next = !open; setOpen(next);
    if (next && !roster && !loading) {
      setLoading(true); setErr("");
      try { setRoster(await api.roster()); } catch (e) { setErr(msgOf(e)); } finally { setLoading(false); }
    }
  };
  const list = useMemo(() => {
    if (!roster) return [] as Candidate[];
    // รหัสที่มีแถวในรอบแล้ว (ทุกบริษัท) — ดูจากข้อมูลเต็ม ไม่ใช่ชุดที่กรองบริษัทแล้ว
    const inRound = new Set((hrCache.ov?.people ?? ov.people).map((p) => p.emp_code.toUpperCase()));
    const t = q.trim().toLowerCase();
    return candidates(roster.employees.filter((e) => inCompany(e.company, company)), inRound, ov.settings.cycle_end)
      .filter((c) => !t || `${c.emp.empCode} ${c.emp.fullName ?? ""} ${c.emp.nickname ?? ""} ${c.emp.position ?? ""} ${c.emp.department ?? ""}`.toLowerCase().includes(t));
  }, [roster, ov.people, ov.settings.cycle_end, q, company]);
  const counts = useMemo(() => ({ short: list.filter((c) => c.reason === "short").length, other: list.filter((c) => c.reason !== "short").length }), [list]);

  const add = async () => {
    if (!pick || !roster) return;
    setBusy(true);
    try {
      const n = await api.addToRound([buildItem(pick, roster.fw, evaluator)]);
      if (n < 1) throw new Error("ไม่พบพนักงานคนนี้ใน GrowTogether — ให้ซิงก์ทะเบียนพนักงานก่อน (เมนูตั้งค่า > เชื่อมต่อระบบ HR)");
      toast(`ดึง ${pick.emp.fullName ?? pick.emp.empCode} เข้ารอบแล้ว`);
      setPick(null); setEvaluator(""); await reload();
    } catch (e) { toast(msgOf(e), "crit"); } finally { setBusy(false); }
  };

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={toggle} aria-expanded={open} className="w-full flex items-center gap-2 px-5 py-3.5 text-left hover:bg-canvas">
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <b className="text-[15px] text-ink">พนักงานที่ยังไม่อยู่ในรอบประเมิน</b>
        <span className="text-sm text-ink-3">— อายุงานไม่ครบ 1 ปี ณ {fmtDate(ov.settings.cycle_end)} หรือยังไม่ได้ส่งเข้ารอบ · กดเพื่อดู/ดึงเข้ารอบ</span>
      </button>
      {open && (
        <div className="border-t border-line p-4 space-y-3">
          {loading && <p className="flex items-center gap-2 text-sm text-ink-3"><Loader2 size={14} className="animate-spin" />กำลังโหลดทะเบียนพนักงาน…</p>}
          {err && <p className="rounded-lg border border-[#f1d9a0] bg-warn-bg px-3 py-2 text-sm text-warn" role="alert">โหลดทะเบียนพนักงานไม่ได้: {err}</p>}
          {roster && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                  <input className="input pl-9" placeholder="ค้นหาชื่อ / รหัส / ตำแหน่ง" aria-label="ค้นหาคนที่ยังไม่อยู่ในรอบ" value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                <span className="text-sm text-ink-3">{list.length} คน · อายุงานไม่ครบ {counts.short} · อื่น ๆ {counts.other} (เรียงคนที่ขาดน้อยวันก่อน)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-ink-3 bg-canvas"><tr><th className="text-left px-3 py-2 font-medium">พนักงาน</th><th className="text-left px-3 py-2 font-medium">เริ่มงาน</th><th className="text-left px-3 py-2 font-medium">เหตุผล</th><th className="px-3 py-2" /></tr></thead>
                  <tbody>
                    {list.slice(0, 100).map((c) => (
                      <tr key={c.emp.empCode} className="border-t border-line align-top">
                        <td className="px-3 py-2.5 min-w-[200px]"><div className="font-medium text-ink">{c.emp.fullName || c.emp.empCode}{c.emp.nickname ? <span className="text-ink-3 font-normal"> ({c.emp.nickname})</span> : null}</div>
                          <div className="text-xs text-ink-3">{c.emp.empCode} · {c.emp.position || "-"}{c.emp.department ? ` · ${c.emp.department}` : ""}</div></td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{c.hireDate ? fmtDate(c.hireDate) : "—"}</td>
                        <td className="px-3 py-2.5"><span className={`inline-block rounded-full px-2.5 py-0.5 text-xs ${c.reason === "short" ? "bg-warn-bg text-warn" : "bg-[#eef1f5] text-ink-2"}`}>{reasonText(c)}</span></td>
                        <td className="px-3 py-2.5 text-right"><Button size="sm" variant="secondary" aria-label={`ดึง ${c.emp.fullName ?? c.emp.empCode} เข้ารอบ`} onClick={() => { setPick(c); setEvaluator(""); }}><UserPlus size={14} />ดึงเข้ารอบ</Button></td>
                      </tr>
                    ))}
                    {list.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-ink-3">ไม่มีพนักงานที่ยังไม่อยู่ในรอบ</td></tr>}
                  </tbody>
                </table>
              </div>
              {list.length > 100 && <p className="text-xs text-ink-3">แสดง 100 คนแรก — พิมพ์ค้นหาเพื่อดูคนอื่น</p>}
            </>
          )}
        </div>
      )}
      <Modal open={!!pick} onClose={() => !busy && setPick(null)} title="ดึงเข้ารอบประเมิน"
        footer={<><Button variant="secondary" disabled={busy} onClick={() => setPick(null)}>ยกเลิก</Button><Button disabled={busy} onClick={add}><UserPlus size={15} />{busy ? "กำลังดึง…" : "ดึงเข้ารอบ"}</Button></>}>
        {pick && (
          <div className="space-y-3 text-sm">
            <p><b>{pick.emp.fullName || pick.emp.empCode}</b> ({pick.emp.empCode}) — {pick.emp.position || "-"}</p>
            {pick.reason !== "missing" && (
              <p className="rounded-lg bg-warn-bg px-3 py-2 text-warn">{pick.reason === "short" ? `อายุงานยังไม่ครบ 1 ปี ณ วันสิ้นรอบ (ขาดอีก ${pick.daysShort} วัน)` : "ไม่มีวันเริ่มงานในทะเบียน"} — ประเมินและคิดเกรดได้ แต่ตามเกณฑ์จะ<b>ไม่ได้สิทธิ์โบนัสและปรับเงินเดือน</b>รอบนี้ (ระบบคิดจากวันเริ่มงานในทะเบียน)</p>
            )}
            <div><span className="label">ผู้ประเมินหลัก (เลือกทีหลังก็ได้)</span>
              <EvaluatorSelect label="ผู้ประเมินหลักของคนที่จะดึงเข้ารอบ" value={evaluator || null} none="— ยังไม่เลือก —" disabled={busy} onChange={setEvaluator} /></div>
            <p className="text-ink-3 text-[13px]">แบบประเมินสร้างจากกรอบสมรรถนะและ KPI ตามรหัสตำแหน่งในทะเบียน (ถ้าไม่มี ใช้สมรรถนะหลัก 6 ข้อและให้ผู้ประเมินกรอก KPI เอง)</p>
          </div>
        )}
      </Modal>
    </Card>
  );
}
