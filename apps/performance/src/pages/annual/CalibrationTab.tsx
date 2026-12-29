/* เทียบเกรด (เฉพาะ HR): Mean / SD / Z-Score รายคน + Bias Detection รายผู้ประเมิน — สูตรอยู่ที่ src/lib/annualCalibration.ts
   อ่านอย่างเดียว ไม่แก้คะแนนหรือเกรด · ใช้เฉพาะแบบประเมินที่ส่งแล้ว */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChartNoAxesCombined, CircleCheck, Info, Lock, TriangleExclamationPoint } from "lucide-react";
import { Button, Card, CardTitle, Empty, Segmented, Stat } from "../../components/ui";
import { BIAS_LABEL, RULES, evaluatorStats, summarize, zScore, type EvaluatorStat, type FormScore, type Summary } from "../../lib/annualCalibration";
import { behaviorMax, competencyScore, kpiScore } from "../../lib/annualScoring";
import { formOf, inRound, overallStatus, resultOf } from "../../lib/annualHr";
import { PersonName, fmtN } from "../appraisal/helpers";
import { ReportButtons } from "../../components/ReportButtons";
import { nameLabel, useHr, useWorkingCompany } from "./ctx";
import { FilterRow, Pick, SearchBox, deptsOf, matchText } from "./filters";

const PAGE = 25;
const d1 = (n: number | null) => (n == null ? "–" : n.toLocaleString("th-TH", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const signed = (n: number | null, d = 1) => (n == null ? "–" : `${n > 0 ? "+" : ""}${n.toLocaleString("th-TH", { minimumFractionDigits: d, maximumFractionDigits: d })}`);

/** ตำแหน่งของผู้ประเมินเทียบกลุ่ม: จุด = ค่าเฉลี่ย · เส้น = ±1 SD · แถบเทา = กลุ่ม ±1 SD */
function Strip({ e, g, name }: { e: EvaluatorStat; g: Summary; name: string }) {
  const pos = (v: number) => Math.max(0, Math.min(100, ((v - 20) / 80) * 100));   // คะแนนต่ำสุดที่เป็นไปได้ = ระดับ 1 ทุกข้อ = 20%
  const at = (v: number) => `${pos(v)}%`;
  const m = g.mean!, gs = g.sd ?? 0, lo = pos(e.mean! - (e.sd ?? 0)), hi = pos(e.mean! + (e.sd ?? 0));
  const tip = `${name}: เฉลี่ย ${d1(e.mean)}% · SD ${d1(e.sd)} · กลุ่มเฉลี่ย ${d1(m)}%`;
  return (
    <div className="group relative h-7 w-full min-w-[180px]" tabIndex={0} role="img" aria-label={tip}>
      <span className="absolute inset-y-1 rounded bg-[#e8eef6]" style={{ left: at(m - gs), width: `calc(${at(m + gs)} - ${at(m - gs)})` }} />
      <span className="absolute inset-y-0.5 w-px bg-ink-3" style={{ left: at(m) }} />
      {e.sd != null && <span className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded bg-brand-500" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />}
      <span className="absolute top-1/2 w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-500 ring-2 ring-white" style={{ left: at(e.mean!) }} />
      <span className="pointer-events-none absolute right-0 bottom-full z-20 hidden rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs text-ink shadow-lg whitespace-nowrap group-hover:block group-focus:block">{tip}</span>
    </div>
  );
}

export default function CalibrationTab() {
  const { ov, allPeople, dir, attSrc, autoAtt } = useHr();
  const company = useWorkingCompany();
  const [scope, setScope] = useState<"one" | "both">("one");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [evalr, setEvalr] = useState("");
  const [only, setOnly] = useState(false);
  const [page, setPage] = useState(0);

  const base = scope === "both" ? allPeople : ov.people;
  const { round, people, total, ev } = useMemo(() => {
    const round = base.filter(inRound);
    // แบบที่ส่งแล้วแต่ละฉบับนับเป็นของผู้ประเมินคนนั้น
    const forms: FormScore[] = round.flatMap((p) => ([1, 2] as const).flatMap((slot) => {
      const code = slot === 1 ? p.evaluator_code : p.evaluator2_code, f = formOf(p, slot);
      if (!code || f?.status !== "submitted") return [];
      const level = p.info.level || "O1", c = competencyScore(level, f.form.comps), k = kpiScore(level, f.form.kpi);
      if (!c.complete || !k.complete) return [];
      return [{ evaluator: code, pct: ((c.score + k.score) / behaviorMax(level)) * 100, ratings: [...c.list, ...k.list].map((r) => Number(r.rating)) }];
    }));
    const done = round.filter((p) => overallStatus(p) === "done").map((p) => ({ p, r: resultOf(p, ov.settings, autoAtt[p.emp_code]) })).filter((x) => x.r.ready);
    const total = summarize(done.map((x) => x.r.total));
    return { round, total, ev: evaluatorStats(forms), people: done.map((x) => ({ ...x, z: zScore(x.r.total, total) })).sort((a, b) => Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0)) };
  }, [base, ov.settings, autoAtt]);

  const nm = (code: string | null) => nameLabel(dir.find((x) => x.code === code), code);
  const isOutlier = (z: number | null) => z != null && Math.abs(z) >= RULES.zOutlier;
  const outliers = people.filter((x) => isOutlier(x.z)).length;
  const flagged = ev.list.filter((e) => e.flags.length).length;
  const rows = people.filter(({ p, z }) => matchText(p, q) && (!dept || p.info.dept?.trim() === dept) && (!evalr || p.evaluator_code === evalr || p.evaluator2_code === evalr) && (!only || isOutlier(z)));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), cur = Math.min(page, pages - 1);
  const reset = (fn: () => void) => { fn(); setPage(0); };

  const n1 = (n: number | null) => (n == null ? "" : Math.round(n * 100) / 100);
  const reportSpec = (): HRReportSpec => ({
    title: `เทียบเกรด ประเมินประจำปี ${ov.year} (เฉพาะ HR)`, sub: scope === "both" ? "CMN + CIL" : company || "", file: `annual-calibration-${ov.year}`,
    kv: [["Mean", `${d1(total.mean)}%`], ["SD", d1(total.sd)], ["ใช้คำนวณ", `${total.n} / ${round.length} คน`]],
    sections: [
      { title: "ผู้ประเมินแต่ละคน (Bias Detection)", sheet: "ผู้ประเมิน", rows: ev.list, cols: [
        { label: "ผู้ประเมิน", get: (e: EvaluatorStat) => nm(e.code) }, { label: "ผลตรวจ", get: (e: EvaluatorStat) => e.flags.map((x) => BIAS_LABEL[x]).join(" / ") || (e.enough ? "ไม่พบความผิดปกติ" : "ข้อมูลน้อย") },
        { label: "ส่งแล้ว", get: (e: EvaluatorStat) => e.n }, { label: "Mean", get: (e: EvaluatorStat) => n1(e.mean) }, { label: "SD", get: (e: EvaluatorStat) => n1(e.sd) }, { label: "ต่างจากกลุ่ม", get: (e: EvaluatorStat) => n1(e.diff) }] },
      { title: "Z-Score รายพนักงาน", sheet: "Z-Score", rows, cols: [
        { label: "รหัส", get: (x: (typeof rows)[number]) => x.p.emp_code }, { label: "ชื่อ", get: (x: (typeof rows)[number]) => x.p.info.name }, { label: "ฝ่าย", get: (x: (typeof rows)[number]) => x.p.info.dept },
        { label: "ผู้ประเมิน", get: (x: (typeof rows)[number]) => [x.p.evaluator_code, x.p.evaluator2_code].filter(Boolean).map((c) => nm(c ?? null)).join(" + ") },
        { label: "% รวม", get: (x: (typeof rows)[number]) => n1(x.r.total) }, { label: "เกรดเบื้องต้น", get: (x: (typeof rows)[number]) => x.r.grade.grade }, { label: "Z-Score", get: (x: (typeof rows)[number]) => n1(x.z) },
        { label: "หมายเหตุ", get: (x: (typeof rows)[number]) => (isOutlier(x.z) ? (x.z! > 0 ? "สูงกว่ากลุ่มมาก" : "ต่ำกว่ากลุ่มมาก") : "") }] },
    ],
  });

  if (!attSrc) return <p className="text-sm text-ink-3">กำลังโหลดสถิติการมาทำงาน…</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-[13px] text-brand-700"><Lock size={14} />เห็นเฉพาะ HR · ใช้ช่วยตรวจ ไม่เปลี่ยนคะแนนหรือเกรด</span>
        {company && <Segmented value={scope} onChange={(v) => { setScope(v); setPage(0); setDept(""); setEvalr(""); }} items={[{ value: "one", label: `เฉพาะ ${company}` }, { value: "both", label: "รวม CMN + CIL" }]} />}
        <ReportButtons className="ml-auto" spec={reportSpec} disabled={!ev.list.length} />
      </div>
      {attSrc.error && <p className="rounded-lg border border-red-200 bg-crit-bg px-3 py-2 text-sm text-crit" role="alert">โหลดสถิติการมาทำงานไม่สำเร็จ ({attSrc.error}) — % รวมและ Z-Score อาจไม่ถูกต้อง</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="ค่าเฉลี่ย (Mean) ของ % รวม" value={total.mean == null ? "–" : `${d1(total.mean)}%`} sub={total.n ? `ต่ำสุด ${d1(total.min)} · สูงสุด ${d1(total.max)}` : "ยังไม่มีข้อมูล"} />
        <Stat label="ส่วนเบี่ยงเบนมาตรฐาน (SD)" value={d1(total.sd)} sub="ยิ่งมาก คะแนนยิ่งกระจาย" />
        <Stat label="ส่งครบแล้ว ใช้คำนวณ" value={`${total.n} / ${round.length} คน`} sub={total.n < round.length ? "ค่าจะเปลี่ยนเมื่อส่งเพิ่ม" : "ครบทุกคน"} tone={total.n < round.length ? "warn" : "good"} />
        <Stat label="ควรตรวจสอบ" value={`${flagged} ผู้ประเมิน`} sub={`พนักงานที่ Z ห่างตั้งแต่ ±${RULES.zOutlier}: ${outliers} คน`} tone={flagged || outliers ? "warn" : "good"} />
      </div>

      {ev.list.length === 0 ? (
        <Card><Empty icon={<ChartNoAxesCombined size={22} />} title="ยังไม่มีแบบประเมินที่ส่งแล้ว" text="หน้านี้จะคำนวณให้เองเมื่อผู้ประเมินเริ่มส่งผล" /></Card>
      ) : (
        <>
          <Card className="p-5">
            <CardTitle icon={<ChartNoAxesCombined size={18} className="text-brand-600" />}>ผู้ประเมินแต่ละคน (Bias Detection)</CardTitle>
            <p className="text-[13px] text-ink-3 mb-3">ใช้เฉพาะคะแนนที่ผู้ประเมินให้เอง (สมรรถนะ + KPI คิดเต็ม 100%) · กลุ่มเฉลี่ย <b className="text-ink">{d1(ev.group.mean)}%</b> SD <b className="text-ink">{d1(ev.group.sd)}</b> จาก {ev.group.n} ฉบับ</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-ink-3 bg-canvas"><tr>
                  <th className="text-left px-3 py-2 font-medium">ผู้ประเมิน</th><th className="text-left px-3 py-2 font-medium">ผลตรวจ</th><th className="text-right px-3 py-2 font-medium whitespace-nowrap">ส่งแล้ว</th><th className="text-right px-3 py-2 font-medium">Mean</th><th className="text-right px-3 py-2 font-medium">SD</th><th className="text-right px-3 py-2 font-medium">ต่างจากกลุ่ม</th>
                  <th className="px-3 py-2 font-medium w-[30%]"><div className="flex justify-between"><span>20</span><span>ตำแหน่งเทียบกลุ่ม (%)</span><span>100</span></div></th>
                </tr></thead>
                <tbody>
                  {ev.list.map((e) => (
                    <tr key={e.code} className="border-t border-line">
                      <td className="px-3 py-2 min-w-[160px]"><button className="text-left font-medium text-ink cursor-pointer hover:text-brand-700" onClick={() => reset(() => setEvalr(e.code))} title="ดูพนักงานของผู้ประเมินคนนี้">{nm(e.code)}</button></td>
                      <td className="px-3 py-2"><div className="flex flex-wrap gap-1">
                        {e.flags.map((x) => <span key={x} className="inline-flex items-center gap-1 rounded-full bg-warn-bg px-2 py-0.5 text-xs text-warn whitespace-nowrap"><TriangleExclamationPoint size={12} />{BIAS_LABEL[x]}</span>)}
                        {!e.flags.length && (e.enough ? <span className="inline-flex items-center gap-1 text-xs text-[#087a08] whitespace-nowrap"><CircleCheck size={13} />ไม่พบความผิดปกติ</span> : <span className="text-xs text-ink-3 whitespace-nowrap">ข้อมูลน้อย ยังไม่ตัดสิน</span>)}
                      </div></td>
                      <td className="px-3 py-2 text-right tabular-nums">{e.n}</td><td className="px-3 py-2 text-right tabular-nums">{d1(e.mean)}</td><td className="px-3 py-2 text-right tabular-nums">{d1(e.sd)}</td><td className="px-3 py-2 text-right tabular-nums">{signed(e.diff)}</td>
                      <td className="px-3 py-2"><Strip e={e} g={ev.group} name={nm(e.code)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-ink-3">จุดน้ำเงิน = ค่าเฉลี่ยของผู้ประเมิน · เส้นน้ำเงิน = ±1 SD · แถบเทา = กลุ่ม ±1 SD · เส้นตั้ง = ค่าเฉลี่ยกลุ่ม</p>
          </Card>

          <Card className="p-5">
            <CardTitle>Z-Score รายพนักงาน</CardTitle>
            <FilterRow active={!!(q || dept || evalr || only)} onClear={() => reset(() => { setQ(""); setDept(""); setEvalr(""); setOnly(false); })}>
              <SearchBox value={q} onChange={(v) => reset(() => setQ(v))} />
              <Pick label="ฝ่าย" value={dept} onChange={(v) => reset(() => setDept(v))} all="ทุกฝ่าย" options={deptsOf(people.map((x) => x.p)).map((x) => ({ value: x, label: x }))} />
              <Pick label="ผู้ประเมิน" value={evalr} onChange={(v) => reset(() => setEvalr(v))} all="ทุกผู้ประเมิน" options={ev.list.map((e) => ({ value: e.code, label: nm(e.code) }))} />
              <label className="flex items-center gap-1.5 text-sm text-ink-2"><input type="checkbox" checked={only} onChange={(e) => reset(() => setOnly(e.target.checked))} />เฉพาะที่ห่างผิดปกติ</label>
            </FilterRow>
            <div className="overflow-x-auto mt-3">
              <table className="w-full text-sm">
                <thead className="text-xs text-ink-3 bg-canvas"><tr>
                  <th className="text-left px-3 py-2 font-medium">พนักงาน</th><th className="text-left px-3 py-2 font-medium">ผู้ประเมิน</th><th className="text-right px-3 py-2 font-medium">% รวม</th><th className="text-center px-3 py-2 font-medium">เกรดเบื้องต้น</th><th className="text-right px-3 py-2 font-medium">Z-Score</th><th className="text-left px-3 py-2 font-medium">ผลตรวจ</th>
                </tr></thead>
                <tbody>
                  {rows.slice(cur * PAGE, cur * PAGE + PAGE).map(({ p, r, z }) => (
                    <tr key={p.plan_id} className="border-t border-line">
                      <td className="px-3 py-2 min-w-[180px]"><Link to={`/annual/form/${p.plan_id}/1`} className="font-medium text-ink hover:text-brand-700"><PersonName name={p.info.name ?? p.emp_code} nick={p.info.nick} /></Link><div className="text-xs text-ink-3">{p.emp_code} · ระดับ {p.info.level ?? "-"} · {p.info.dept || "-"}</div></td>
                      <td className="px-3 py-2 text-ink-2">{nm(p.evaluator_code)}{p.evaluator2_code && <div className="text-xs text-ink-3">+ {nm(p.evaluator2_code)}</div>}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtN(r.total)}%</td><td className="px-3 py-2 text-center font-semibold">{r.grade.grade}</td><td className="px-3 py-2 text-right tabular-nums font-semibold">{signed(z, 2)}</td>
                      <td className="px-3 py-2">{isOutlier(z) ? <span className="inline-flex items-center gap-1 rounded-full bg-warn-bg px-2 py-0.5 text-xs text-warn whitespace-nowrap"><TriangleExclamationPoint size={12} />{z! > 0 ? "สูงกว่ากลุ่มมาก" : "ต่ำกว่ากลุ่มมาก"}</span> : <span className="text-xs text-ink-3">{z == null ? "ข้อมูลไม่พอ" : "อยู่ในช่วงปกติ"}</span>}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-ink-3">{people.length ? "ไม่พบรายชื่อ ลองเปลี่ยนตัวกรอง" : "ยังไม่มีพนักงานที่ผู้ประเมินส่งครบ"}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="mt-2 flex items-center justify-between text-sm text-ink-3">
              <span>{rows.length} คน · เรียงจากห่างกลุ่มมากที่สุด</span>
              {pages > 1 && <div className="flex items-center gap-1"><Button variant="ghost" size="sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</Button><span className="px-2">หน้า {cur + 1} / {pages}</span><Button variant="ghost" size="sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</Button></div>}
            </div>
          </Card>
        </>
      )}

      <details className="card p-4 text-[13px] text-ink-2">
        <summary className="cursor-pointer font-medium text-ink"><Info size={14} className="inline mr-1 text-brand-600" />อ่านค่าอย่างไร และใช้เกณฑ์อะไร</summary>
        <ul className="mt-2 list-disc pl-5 space-y-1">
          <li><b>Z-Score</b> = (% รวมของพนักงาน − ค่าเฉลี่ย) ÷ SD · 0 คือเท่าค่าเฉลี่ย · ตั้งแต่ ±{RULES.zOutlier} ถือว่าห่างจากกลุ่มมาก ควรดูเหตุผลประกอบ</li>
          <li><b>{BIAS_LABEL.high} / {BIAS_LABEL.low}</b>: ส่งอย่างน้อย {RULES.minForms} ฉบับ ค่าเฉลี่ยต่างจากกลุ่มอย่างน้อย {RULES.biasGap}% และต่างเกินกว่าที่จะเกิดโดยบังเอิญได้ง่าย (±{RULES.biasZ} เท่าของ SD กลุ่ม ÷ √จำนวนฉบับ)</li>
          <li><b>{BIAS_LABEL.narrow}</b>: ส่งอย่างน้อย {RULES.minNarrow} ฉบับ แต่คะแนนแทบไม่ต่างกัน (SD ไม่เกิน {RULES.narrowRatio * 100}% ของ SD ปกติในทีมของผู้ประเมินคนอื่น)</li>
          <li><b>{BIAS_LABEL.same}</b>: ส่งอย่างน้อย {RULES.minForms} ฉบับ และตั้งแต่ครึ่งหนึ่งขึ้นไปให้คะแนนเท่ากันทุกข้อ</li>
          <li>ผลตรวจเป็นเพียงสัญญาณ ทีมที่ทำงานดีจริงก็มีคะแนนสูงกว่ากลุ่มได้ ควรคุยกับผู้ประเมินก่อนแก้คะแนน</li>
        </ul>
      </details>
    </div>
  );
}
