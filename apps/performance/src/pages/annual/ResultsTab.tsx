import { useMemo, useState } from "react";
import { Banknote, Check, FileText, Search, TriangleExclamationPoint, X } from "lucide-react";
import { Button, Card, Empty, Modal, Stat } from "../../components/ui";
import { ATTENDANCE_RULES, GRADES, groupOf, type AttKey } from "../../lib/annualScoring";
import { isLineLead, isResigned, type HrPerson, type PersonResult } from "../../lib/annualHr";
import { printForms, type PrintPerson } from "../../lib/annualPrint";
import { PRELIM_NOTE, PRELIM_TITLE } from "../../lib/annualPrelim";
import { PersonName, fmtN } from "../appraisal/helpers";
import { nameLabel, useHr } from "./ctx";
import { ReportButtons } from "../../components/ReportButtons";
import RaiseModal from "./RaiseModal";

const PAGE = 25;
const pctText = (n: number) => `${fmtN(n)}%`;
type Ready = "all" | "ready" | "waiting";

function GradeChip({ r }: { r: PersonResult }) {
  if (!r.ready) return <span className="text-ink-3">—</span>;
  return <span className="inline-flex items-center justify-center min-w-[34px] h-7 px-2 rounded-lg text-white text-sm font-semibold" style={{ background: r.grade.color }} title={r.grade.level}>{r.grade.grade}</span>;
}
const Yes = ({ ok, why }: { ok: boolean; why: string[] }) => ok
  ? <span className="inline-flex items-center gap-1 text-[#087a08]"><Check size={15} />ได้</span>
  : <span className="inline-flex items-center gap-1 text-ink-3" title={why.join(" · ")}><X size={15} />ไม่ได้</span>;

function waitText(p: HrPerson, r: PersonResult) {
  if (r.ready) return "ครบ";
  if (!r.readyPrimary && p.evaluator2_code && !(r.second?.complete)) return "รอผู้ประเมินทั้งสองคน";
  if (!r.readyPrimary) return p.evaluator2_code ? "รอผู้ประเมินหลัก" : "รอผู้ประเมิน";
  return "รอผู้ประเมินคนที่ 2";
}


/** พิมพ์แบบฟอร์มทางการ (บันทึกเป็น PDF) — เฉพาะคนที่ประเมินครบ และโหลดสถิติการมาทำงานได้แล้ว */
function usePrint() {
  const { ov, allPeople, dir, attSrc, results, toast } = useHr();
  const signer = (code: string | null) => ({ name: dir.find((d) => d.code === code)?.name ?? code ?? "", position: allPeople.find((x) => x.emp_code === code)?.info.position });
  const blocked = !attSrc ? "กำลังโหลดสถิติการมาทำงาน" : attSrc.error ? "โหลดสถิติการมาทำงานไม่สำเร็จ จึงยังพิมพ์ไม่ได้" : "";
  const print = (list: HrPerson[]) => {
    const rows: PrintPerson[] = list.filter((p) => results.get(p.plan_id)?.ready).map((p) => ({ p, r: results.get(p.plan_id)!, ev1: signer(p.evaluator_code), ev2: p.evaluator2_code ? signer(p.evaluator2_code) : null }));
    if (!rows.length) return;
    if (!printForms(rows, { year: ov.year, start: ov.settings.cycle_start, end: ov.settings.cycle_end, final: ov.settings.phase === 4 })) toast("เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาต pop-up แล้วกดอีกครั้ง", "crit");
  };
  return { print, blocked };
}

function Detail({ p, r, onClose }: { p: HrPerson; r: PersonResult; onClose: () => void }) {
  const { print, blocked } = usePrint();
  const { dir, ov } = useHr();
  const nm = (code: string | null) => nameLabel(dir.find((d) => d.code === code), code);
  const w = r.weights;
  const row = (t: string, v: React.ReactNode) => <div className="flex justify-between gap-3 py-1.5 border-t border-line first:border-t-0"><span className="text-ink-2">{t}</span><b className="text-right">{v}</b></div>;
  return (
    <Modal open onClose={onClose} wide title={`ผลการประเมิน — ${p.info.name ?? p.emp_code}`} footer={<><Button variant="secondary" onClick={onClose}>ปิด</Button><Button onClick={() => print([p])} disabled={!r.ready || !!blocked} title={blocked || (r.ready ? "เลือก \"บันทึกเป็น PDF\" ในหน้าต่างพิมพ์" : "ยังประเมินไม่ครบ")}><FileText size={15} />แบบฟอร์ม PDF</Button></>}>
      <div className="grid sm:grid-cols-2 gap-5 text-sm">
        <div>
          <p className="font-semibold text-ink mb-1">ผลงาน/พฤติกรรม (เต็ม {fmtN(r.behaviorMax)} → {w.behavior}%)</p>
          {row(`ผู้ประเมินหลัก${p.evaluator_code ? " · " + nm(p.evaluator_code) : ""}`, `สมรรถนะ ${fmtN(r.primary.comp.score)}/${fmtN(r.primary.comp.max)} · KPI ${fmtN(r.primary.kpi.score)}/${fmtN(r.primary.kpi.max)}`)}
          {r.second && row(`ผู้ประเมินคนที่ 2 · ${nm(p.evaluator2_code)} (${r.second.weight}%)`, r.second.complete ? `สมรรถนะ ${fmtN(r.second.comp.score)} · KPI ${fmtN(r.second.kpi.score)}` : "ยังไม่ครบ")}
          {row("คะแนนที่ใช้" + (r.blended ? " (เฉลี่ยตามน้ำหนัก)" : ""), `สมรรถนะ ${fmtN(r.comp.score)} + KPI ${fmtN(r.kpi.score)} = ${fmtN(r.behaviorRaw)}`)}
          {row(`ส่วนพฤติกรรม (${w.behavior}%)`, pctText(r.behaviorPct))}
        </div>
        <div>
          <p className="font-semibold text-ink mb-1">สถิติการมาทำงาน (เต็ม 50 → {w.attendance}%)</p>
          {(Object.keys(ATTENDANCE_RULES) as AttKey[]).map((k) => row(`${ATTENDANCE_RULES[k].label} (${ATTENDANCE_RULES[k].unit})`, `${fmtN(r.attValues[k])} → ${r.attendance.parts[k]}/${ATTENDANCE_RULES[k].max}`))}
          {row(`ส่วนสถิติ (${w.attendance}%)`, `${r.attendance.total}/50 → ${pctText(r.attendancePct)}`)}
          <p className="font-semibold text-ink mt-3 mb-1">วินัย (เต็ม 40 → {w.regulation}%)</p>
          {row(r.discipline.label, `${r.discipline.score}/40 → ${pctText(r.regulationPct)}`)}
        </div>
      </div>
      <div className="mt-4 rounded-xl bg-[#f6f9fc] p-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span>คะแนนรวม <b className="text-lg text-navy-800">{pctText(r.total)}</b></span>
        <span className="flex items-center gap-2">{ov.settings.phase === 4 ? "เกรด" : "เกรดเบื้องต้น"} <GradeChip r={r} />{r.ready ? <span className="text-ink-2">{r.grade.level}</span> : <span className="text-ink-3">(ยังไม่ครบ ยังไม่ตัดเกรด)</span>}</span>
        <span>อายุงาน <b>{r.tenure}</b> ปี ({groupOf({ level: p.info.level || "O1", productionLineLead: isLineLead(p) }) === "ops" ? "กลุ่มปฏิบัติการ" : "กลุ่มเจ้าหน้าที่ขึ้นไป"})</span>
      </div>
      <div className="mt-3 grid sm:grid-cols-2 gap-3 text-sm">
        <div><b>โบนัส:</b> {r.bonusEligible ? <span className="text-[#087a08]">ได้รับสิทธิ์</span> : <span className="text-ink-2">ไม่ได้ — {r.bonusReasons.join(" · ")}</span>}</div>
        <div><b>ปรับเงินเดือน:</b> {r.raiseEligible ? <span className="text-[#087a08]">ได้รับสิทธิ์</span> : <span className="text-ink-2">ไม่ได้ — {r.raiseReasons.join(" · ")}</span>}</div>
      </div>
      {r.ready && ov.settings.phase !== 4 && <p className="mt-3 text-[13px] text-warn">{PRELIM_NOTE}</p>}
      {r.ready && <p className="mt-3 text-[13px] text-ink-3">{r.grade.desc}</p>}
      <p className="mt-2 text-xs text-ink-3">วันสิ้นสุดรอบ {ov.settings.cycle_end} · เกณฑ์โบนัสและปรับเงินเดือนตามประกาศหลักเกณฑ์ประจำปี</p>
    </Modal>
  );
}

export default function ResultsTab() {
  const { ov, results, dir } = useHr();
  const { print, blocked } = usePrint();
  const prelim = ov.settings.phase !== 4;   // ขั้นตอน 4 = ประกาศผลแล้ว
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("");
  const [ready, setReady] = useState<Ready>("all");
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<string | null>(null);
  const [raising, setRaising] = useState(false);

  const people = useMemo(() => ov.people.filter((p) => !isResigned(p) && results.has(p.plan_id)), [ov.people, results]);
  const readyCount = people.filter((p) => results.get(p.plan_id)!.ready).length;
  const dist = GRADES.map((g) => ({ g, n: people.filter((p) => { const r = results.get(p.plan_id)!; return r.ready && r.grade.grade === g.grade; }).length }));
  const bonus = people.filter((p) => { const r = results.get(p.plan_id)!; return r.ready && r.bonusEligible; }).length;
  const raisePeople = useMemo(() => people.filter((p) => { const r = results.get(p.plan_id)!; return r.ready && r.raiseEligible; }), [people, results]);
  const raise = raisePeople.length;
  const maxN = Math.max(1, ...dist.map((d) => d.n));

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return people.filter((p) => {
      const r = results.get(p.plan_id)!;
      if (t && !`${p.emp_code} ${p.info.name ?? ""} ${p.info.nick ?? ""} ${p.info.dept ?? ""}`.toLowerCase().includes(t)) return false;
      if (ready === "ready" && !r.ready) return false;
      if (ready === "waiting" && r.ready) return false;
      if (grade && !(r.ready && r.grade.grade === grade)) return false;
      return true;
    });
  }, [people, results, q, grade, ready]);
  const printable = rows.filter((p) => results.get(p.plan_id)!.ready);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), cur = Math.min(page, pages - 1);

  const reportSpec = (kind: HRReportKind): HRReportSpec => {
    const nm = (c: string | null) => { const d = dir.find((x) => x.code === c); return d ? d.name : c ?? ""; };
    const head = ["รหัสพนักงาน", "ชื่อ", "ชื่อเล่น", "บริษัท", "ฝ่าย", "ตำแหน่ง", "ระดับ", "ผู้ประเมินหลัก", "ผู้ประเมินคนที่ 2", "น้ำหนักคนที่ 2 (%)", "สถานะการประเมิน", "คะแนนพฤติกรรม", "คะแนนเต็มพฤติกรรม", "%พฤติกรรม", "%สถิติ", "%ระเบียบ", "%รวม", prelim ? "เกรดเบื้องต้น (ไม่เป็นทางการ)" : "เกรด", "ระดับผลงาน", "สิทธิ์โบนัส", "เหตุผลไม่ได้โบนัส", "สิทธิ์ปรับเงินเดือน", "เหตุผลไม่ได้ปรับ"];
    const table = rows.map((p) => {
      const r = results.get(p.plan_id)!;
      return [p.emp_code, p.info.name, p.info.nick, p.info.company, p.info.dept, p.info.position, p.info.level, nm(p.evaluator_code), nm(p.evaluator2_code), p.evaluator2_code ? p.weight2 : "", waitText(p, r),
        r.behaviorRaw, r.behaviorMax, r.behaviorPct, r.attendancePct, r.regulationPct, r.total, r.ready ? r.grade.grade : "", r.ready ? r.grade.level : "",
        r.ready ? (r.bonusEligible ? "ได้" : "ไม่ได้") : "", r.ready && !r.bonusEligible ? r.bonusReasons.join(" / ") : "", r.ready ? (r.raiseEligible ? "ได้" : "ไม่ได้") : "", r.ready && !r.raiseEligible ? r.raiseReasons.join(" / ") : ""];
    });
    // กระดาษ A4: ตัดคอลัมน์ข้อมูลประกอบออก · Excel/CSV ได้ครบทุกคอลัมน์
    const paper = ["รหัสพนักงาน", "ชื่อ", "ฝ่าย", "ตำแหน่ง", "ระดับ", "ผู้ประเมินหลัก", "ผู้ประเมินคนที่ 2", "สถานะการประเมิน", "%พฤติกรรม", "%สถิติ", "%ระเบียบ", "%รวม", head[17], "สิทธิ์โบนัส", "สิทธิ์ปรับเงินเดือน"];
    const cols = head.map((label, i) => ({ label, get: (r: (string | number | null | undefined)[]) => r[i] })).filter((c) => kind === "xlsx" || kind === "csv" || paper.includes(c.label));
    return { title: `ผลการประเมินประจำปี ${ov.year}`, sub: `${rows.length} คน · ประเมินครบ ${printable.length} คน`, note: prelim ? PRELIM_NOTE : undefined, file: `annual-appraisal-${ov.year}`, cols, rows: table };
  };

  const dp = detail ? people.find((p) => p.plan_id === detail) : null;
  return (
    <div className="space-y-4">
      {prelim && (
        <div className="flex gap-2 rounded-xl border border-[#f1d9a0] bg-warn-bg text-warn p-3 text-[13px]">
          <TriangleExclamationPoint size={16} className="shrink-0 mt-0.5" /><span><b>{PRELIM_TITLE}</b> — {PRELIM_NOTE}</span>
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="ประเมินครบ พร้อมตัดเกรด" value={`${readyCount} / ${people.length}`} sub={people.length - readyCount ? `ยังไม่ครบ ${people.length - readyCount} คน` : "ครบทุกคน"} tone={readyCount === people.length && people.length ? "good" : "warn"} />
        <Stat label="ได้รับสิทธิ์โบนัส" value={`${bonus} คน`} sub="เกรด C ขึ้นไป · ประจำ · อายุงาน ≥ 1 ปี" />
        <Stat label="ได้รับสิทธิ์ปรับเงินเดือน" value={`${raise} คน`} sub="เกรด D+ ขึ้นไป · ประจำ · ไม่ได้ปรับพิเศษ" />
        <Card className="p-4">
          <p className="text-[13px] text-ink-3 mb-2">การกระจายเกรด{prelim ? "เบื้องต้น" : ""}</p>
          <div className="space-y-1">
            {dist.map(({ g, n }) => (
              <div key={g.grade} className="flex items-center gap-2 text-xs">
                <span className="w-6 font-semibold" style={{ color: g.color }}>{g.grade}</span>
                <span className="h-2 rounded-full" style={{ width: `${(n / maxN) * 100}%`, minWidth: n ? 6 : 0, background: g.color }} />
                <span className="text-ink-3">{n}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input className="input pl-9" placeholder="ค้นหาชื่อ / รหัส / ฝ่าย" aria-label="ค้นหา" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </div>
        <select className="input w-auto" aria-label="เกรด" value={grade} onChange={(e) => { setGrade(e.target.value); setPage(0); }}>
          <option value="">ทุกเกรด</option>{GRADES.map((g) => <option key={g.grade} value={g.grade}>เกรด {g.grade} ({g.level})</option>)}
        </select>
        <select className="input w-auto" aria-label="สถานะ" value={ready} onChange={(e) => { setReady(e.target.value as Ready); setPage(0); }}>
          <option value="all">ทุกสถานะ</option><option value="ready">ประเมินครบ</option><option value="waiting">ยังไม่ครบ</option>
        </select>
        <ReportButtons className="ml-auto" spec={reportSpec} disabled={!rows.length} />
        <Button variant="secondary" onClick={() => print(printable)} disabled={!printable.length || !!blocked} title={blocked || "แบบฟอร์มทางการของทุกคนที่แสดงและประเมินครบ รวมเป็นไฟล์เดียว"}><FileText size={15} />แบบฟอร์ม PDF ({printable.length})</Button>
        <Button onClick={() => setRaising(true)} disabled={!raise}><Banknote size={15} />ปรับเงินเดือน ({raise})</Button>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3 bg-canvas">
            <tr>
              <th className="text-left px-3 py-2 font-medium">พนักงาน</th><th className="text-left px-3 py-2 font-medium">การประเมิน</th>
              <th className="px-3 py-2 font-medium text-right">พฤติกรรม</th><th className="px-3 py-2 font-medium text-right">สถิติ</th><th className="px-3 py-2 font-medium text-right">ระเบียบ</th>
              <th className="px-3 py-2 font-medium text-right">รวม</th><th className="px-3 py-2 font-medium text-center">{prelim ? "เกรดเบื้องต้น" : "เกรด"}</th><th className="px-3 py-2 font-medium text-left">โบนัส</th><th className="px-3 py-2 font-medium text-left">ปรับเงินเดือน</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(cur * PAGE, cur * PAGE + PAGE).map((p) => {
              const r = results.get(p.plan_id)!;
              return (
                <tr key={p.plan_id} className="border-t border-line hover:bg-[#f8fbff] cursor-pointer" onClick={() => setDetail(p.plan_id)}>
                  <td className="px-3 py-2.5 min-w-[190px]">
                    <button className="text-left cursor-pointer" aria-label={`ดูรายละเอียดของ ${p.info.name ?? p.emp_code}`} onClick={(e) => { e.stopPropagation(); setDetail(p.plan_id); }}>
                      <div className="font-medium text-ink"><PersonName name={p.info.name ?? p.emp_code} nick={p.info.nick} /></div>
                      <div className="text-xs text-ink-3">{p.emp_code} · ระดับ {p.info.level ?? "-"} · {p.info.dept || "-"}</div>
                    </button>
                  </td>
                  <td className="px-3 py-2.5"><span className={`text-xs rounded-full px-2 py-0.5 ${r.ready ? "bg-good-bg text-[#087a08]" : "bg-[#eef1f5] text-ink-2"}`}>{waitText(p, r)}</span></td>
                  <td className={`px-3 py-2.5 text-right ${r.ready ? "" : "text-ink-3"}`}>{pctText(r.behaviorPct)}</td>
                  <td className="px-3 py-2.5 text-right">{pctText(r.attendancePct)}</td>
                  <td className="px-3 py-2.5 text-right">{pctText(r.regulationPct)}</td>
                  <td className={`px-3 py-2.5 text-right font-semibold ${r.ready ? "text-navy-800" : "text-ink-3"}`}>{pctText(r.total)}</td>
                  <td className="px-3 py-2.5 text-center"><GradeChip r={r} /></td>
                  <td className="px-3 py-2.5">{r.ready ? <Yes ok={r.bonusEligible} why={r.bonusReasons} /> : <span className="text-ink-3">—</span>}</td>
                  <td className="px-3 py-2.5">{r.ready ? <Yes ok={r.raiseEligible} why={r.raiseReasons} /> : <span className="text-ink-3">—</span>}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={9}><Empty icon={<Search size={20} />} title="ไม่พบรายชื่อ" text={people.length ? "ลองเปลี่ยนตัวกรอง" : "ยังไม่มีผู้ที่อยู่ในรอบประเมิน"} /></td></tr>}
          </tbody>
        </table>
      </Card>
      <div className="flex items-center justify-between text-sm text-ink-3">
        <span>{rows.length} คน · คะแนนที่ยังไม่ครบแสดงเป็นสีเทา (ยังไม่ตัดเกรด)</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</Button>
          <span className="px-2">หน้า {cur + 1} / {pages}</span>
          <Button variant="ghost" size="sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</Button>
        </div>
      </div>
      {raising && <RaiseModal people={raisePeople} results={results} onClose={() => setRaising(false)} />}
      {dp && <Detail p={dp} r={results.get(dp.plan_id)!} onClose={() => setDetail(null)} />}
    </div>
  );
}
