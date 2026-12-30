import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, ChevronDown, Download, Eye, EyeOff, HandCoins, Wallet } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly } from "../lib/api";
import { baht, bahtText, thDate, thMonth, issuerOf, lineName, type Slip, type SlipSummary, type TaxInfo } from "../lib/logic";
import { Empty, Header, Spinner, useToast } from "../ui";

/* สลิปเงินเดือน: ตัวเลขถูกซ่อนไว้ก่อน (กันคนข้างๆ เห็นบนหน้าจอ) แตะรูปตาเพื่อเปิดดู
   แตะงวดไหน งวดนั้นคลี่แสดงรายละเอียดต่อท้ายทันที (เงินได้ · รายการหัก · ประกันสังคม · เงินได้สุทธิ) */
const mask = (shown: boolean, text: string) => (shown ? text : "•••••");

type Issuer = ReturnType<typeof issuerOf>;

export function Payslip({ me }: Ctx) {
  const toast = useToast();
  const [list, setList] = useState<SlipSummary[] | null>(null);
  const [shown, setShown] = useState(false);
  const [openPk, setOpenPk] = useState<string>("");
  const [slips, setSlips] = useState<Record<string, Slip>>({});
  const [busy, setBusy] = useState("");
  const [pdf, setPdf] = useState<Slip | null>(null);
  const [ann, setAnn] = useState<Slip | null>(null);

  /* ดาวน์โหลด PDF = เปิดหน้าต่างพิมพ์ของเครื่อง แล้วเลือก "บันทึกเป็น PDF" (ชื่อไฟล์ตั้งให้อัตโนมัติ) */
  const printing = pdf || ann;
  useEffect(() => {
    if (!printing) return;
    const prevTitle = document.title;
    document.title = pdf ? `สลิปเงินเดือน ${pdf.code} ${pdf.pk}` : `สรุปรายได้รายปี ${ann!.code} ${ann!.pk.slice(0, 4)}`;
    document.body.classList.add("printing-slip");
    const done = () => { document.title = prevTitle; document.body.classList.remove("printing-slip"); setPdf(null); setAnn(null); };
    window.addEventListener("afterprint", done, { once: true });
    // รอโลโก้โหลดก่อนเปิดหน้าต่างพิมพ์
    const t = window.setTimeout(() => {
      Promise.all([...document.querySelectorAll<HTMLImageElement>("#slip-print img")].map((i) => i.decode().catch(() => {}))).then(() => window.print());
    }, 80);
    return () => { window.clearTimeout(t); window.removeEventListener("afterprint", done); };
  }, [printing]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { api.payslips().then(setList).catch((e) => { setList([]); toast(friendly(e), "bad"); }); }, [toast]);

  const toggle = async (pk: string) => {
    if (openPk === pk) return setOpenPk("");
    setOpenPk(pk);
    if (slips[pk]) return;
    setBusy(pk);
    try { const s = await api.payslip(pk); setSlips((m) => ({ ...m, [pk]: s })); }
    catch (e) { toast(friendly(e), "bad"); setOpenPk(""); }
    finally { setBusy(""); }
  };

  return (
    <>
      <Header title="เงินเดือน" sub="สลิปเงินเดือนของคุณ (แสดงหลังถึงวันที่จ่าย)"
        right={<button aria-label={shown ? "ซ่อนตัวเลข" : "แสดงตัวเลข"} onClick={() => setShown((v) => !v)} className="rounded-full bg-white/80 p-2.5 text-navy-800 shadow-sm">{shown ? <EyeOff size={20} /> : <Eye size={20} />}</button>} />
      <main className="mx-auto -mt-12 max-w-md space-y-3 px-4">
        {list === null && <Spinner />}
        {list?.length === 0 && <div className="card"><Empty icon={<Wallet size={22} />} text="ยังไม่มีสลิปเงินเดือน — สลิปจะแสดงหลังฝ่ายเงินเดือนปิดงวดและถึงวันที่จ่าย" /></div>}
        {!!list?.length && (
          <div className="card flex flex-wrap items-center gap-2 p-3">
            <FileText size={18} className="text-ink-3" /><span className="flex-1 text-sm font-medium">สรุปรายได้-ภาษีรายปี</span>
            {[...new Set(list.map((x) => x.pk.slice(0, 4)))].map((y) => (
              <button key={y} className="rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700" disabled={busy === "ann"}
                onClick={async () => {
                  setBusy("ann");
                  try { const last = list.filter((x) => x.pk.startsWith(y) && !x.preview).sort((a, b) => b.pk.localeCompare(a.pk))[0]; if (!last) throw new Error("ปีนี้ยังไม่มีสลิปที่ปิดงวดแล้ว"); setAnn(slips[last.pk] || (await api.payslip(last.pk))); }
                  catch (e) { toast(friendly(e), "bad"); } finally { setBusy(""); }
                }}>พ.ศ. {+y + 543}</button>
            ))}
          </div>
        )}
        {list?.map((s) => {
          const on = openPk === s.pk, slip = slips[s.pk];
          return (
            <div key={s.pk} className="card overflow-hidden">
              <button onClick={() => toggle(s.pk)} aria-expanded={on} className="flex w-full items-center gap-3 p-4 text-left">
                <span className="rounded-2xl bg-orange-50 p-3 text-amber-500"><HandCoins size={22} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display font-semibold">{thMonth(s.pk)}{s.preview && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 align-middle text-[10px] font-medium text-amber-800">ตัวอย่างก่อนปิดงวด</span>}</span>
                  <span className="block text-xs text-ink-3">จ่ายวันที่ {thDate(s.payDate)}</span>
                </span>
                <span className="text-right">
                  <span className="block text-[11px] text-ink-3">เงินได้สุทธิ</span>
                  <span className="block font-display text-lg font-bold text-navy-900">{mask(shown, baht(s.net))}</span>
                </span>
                <ChevronDown size={18} className={`shrink-0 text-ink-3 transition-transform ${on ? "rotate-180" : ""}`} />
              </button>
              {on && (
                <div className="border-t border-line px-4 pb-4 pt-3 text-sm">
                  {busy === s.pk && !slip && <Spinner />}
                  {slip && <Detail slip={slip} shown={shown} onPdf={() => setPdf(slip)} />}
                </div>
              )}
            </div>
          );
        })}
      </main>
      {pdf && createPortal(<div id="slip-print"><PrintSlip s={pdf} co={issuerOf(me.company, pdf.company)} /></div>, document.body)}
      {ann && createPortal(<div id="slip-print"><PrintAnnual s={ann} co={issuerOf(me.company, ann.company)} /></div>, document.body)}
    </>
  );
}

function Detail({ slip, shown, onPdf }: { slip: Slip; shown: boolean; onPdf: () => void }) {
  // ยอดหักประกันสังคมงวดนี้ = รายการหักที่ชื่อมีคำว่า ประกันสังคม
  const sso = slip.deductions.filter((l) => /ประกันสังคม/.test(l.name)).reduce((a, l) => a + (+l.amount || 0), 0);
  return (
    <div className="space-y-3">
      {slip.preview && <div className="rounded-2xl bg-amber-50 p-3 text-xs text-amber-900"><b>ตัวอย่างก่อนปิดงวด</b> — ตัวเลขอาจเปลี่ยนแปลงก่อน HR อนุมัติปิดงวด หากพบรายการไม่ถูกต้อง โปรดติดต่อ HR</div>}
      <div className="rounded-2xl bg-canvas p-3 text-xs text-ink-2">
        <div className="font-semibold text-ink">{slip.name} · {slip.code}</div>
        <div>{[slip.position, slip.dept].filter(Boolean).join(" · ")}</div>
        <div className="mt-1">งวด {thDate(slip.start)} – {thDate(slip.end)} · จ่ายวันที่ {thDate(slip.payDate)}</div>
        {slip.acct && <div>โอนเข้า {slip.bank || "บัญชี"} {slip.acct}</div>}
      </div>
      <Block title="รายได้" lines={slip.earn} total={slip.gross} totalLabel="รวมเงินได้" shown={shown} />
      <Block title="รายละเอียดเงินหัก" lines={slip.deductions} total={slip.totalDed} totalLabel="รวมรายการหัก" shown={shown} />
      {slip.tax && <TaxBlock t={slip.tax} shown={shown} />}
      <div className="grid grid-cols-2 gap-2 text-center text-xs">
        <div className="rounded-2xl border border-line p-2.5"><div className="text-ink-3">ยอดหักประกันสังคม</div><div className="mt-0.5 font-display text-base font-semibold text-ink">{mask(shown, baht(sso))}</div></div>
        <div className="rounded-2xl border border-line p-2.5"><div className="text-ink-3">รวมเงินหักทั้งหมด</div><div className="mt-0.5 font-display text-base font-semibold text-ink">{mask(shown, baht(slip.totalDed))}</div></div>
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-gradient-to-br from-brand-500 to-navy-800 px-4 py-3.5 text-white">
        <span className="font-medium">เงินได้สุทธิ</span>
        <span className="font-display text-2xl font-bold">{mask(shown, "฿" + baht(slip.net))}</span>
      </div>
      {slip.time && <p className="text-xs text-ink-3">วันทำงาน {slip.time.sched} · มาทำงาน {slip.time.present} · ขาด {slip.time.absent} · ลา {slip.time.leaveDays}</p>}
      {!slip.preview && (
        <div className="rounded-2xl border border-line p-3 text-xs">
          <div className="mb-1.5 font-semibold text-ink">สะสมทั้งปี {+slip.pk.slice(0, 4) + 543} (ถึงงวดนี้ {slip.ytd.months} งวด)</div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
            <dt className="text-ink-3">เงินได้</dt><dd className="text-right">{mask(shown, baht(slip.ytd.gross))}</dd>
            <dt className="text-ink-3">ภาษีหัก ณ ที่จ่าย</dt><dd className="text-right">{mask(shown, baht(slip.ytd.tax))}</dd>
            <dt className="text-ink-3">ประกันสังคม</dt><dd className="text-right">{mask(shown, baht(slip.ytd.sso))}</dd>
            {+slip.ytd.pvd > 0 && <><dt className="text-ink-3">กองทุนสำรองเลี้ยงชีพ</dt><dd className="text-right">{mask(shown, baht(slip.ytd.pvd))}</dd></>}
          </dl>
        </div>
      )}
      <button onClick={onPdf} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-brand-500 py-2.5 text-sm font-medium text-brand-600"><Download size={16} /> ดาวน์โหลดสลิป (PDF)</button>
      <p className="text-[11px] text-ink-3">ข้อมูลส่วนบุคคล โปรดเก็บเป็นความลับ · สงสัยรายการใด สอบถามฝ่ายบุคคล/เงินเดือน</p>
    </div>
  );
}

function TaxBlock({ t, shown }: { t: TaxInfo; shown: boolean }) {
  // แบบย่อ: แสดงภาษีงวดนี้บรรทัดเดียว แตะเพื่อดูที่มา 4 รายการหลัก
  const n = (v?: number) => mask(shown, baht(v ?? 0));
  const ytd = t.method === "YTD" || t.method === "TRUEUP";
  const rows: [string, string][] = ytd
    ? [["เงินได้ทั้งปี" + (t.method === "TRUEUP" ? " (จริง)" : " (ประมาณการ)"), n(t.annualIncome)], ["ค่าลดหย่อนทั้งปี", n(t.allowances)], ["ภาษีทั้งปี", n(t.annualTaxAll)], ["หักไปแล้วก่อนงวดนี้", n(t.priorTax)]]
    : [["เงินได้ทั้งปี (ประมาณการ)", n((t.regular ?? 0) * 12)], ["ค่าลดหย่อนทั้งปี", n(t.allowances)], ["ภาษีทั้งปี", n(t.annualTax)], ["ภาษีต่อเดือน (÷ 12)", n((t.annualTax ?? 0) / 12)]];
  if (!ytd && t.irrTax) rows.push(["ภาษีส่วนเพิ่ม (OT/โบนัส)", n(t.irrTax)]);
  return (
    <details className="group rounded-2xl border border-line text-xs">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-semibold">
        <span>ภาษีหัก ณ ที่จ่ายงวดนี้ <span className="font-normal text-ink-3">· ดูที่มา</span></span>
        <span>{n(t.tax)}</span>
      </summary>
      <ul className="divide-y divide-line border-t border-line">
        {rows.map(([l, v], i) => <li key={i} className="flex justify-between gap-3 px-3 py-1.5"><span className="text-ink-2">{l}</span><span className="font-medium">{v}</span></li>)}
      </ul>
      {t.method === "TRUEUP" && <p className="px-3 pb-2 text-[11px] text-ink-3">ปรับภาษีปลายปี: ภาษีงวดนี้ = ภาษีทั้งปี − ที่หักไปแล้ว</p>}
    </details>
  );
}

function Block({ title, lines, total, totalLabel, shown }: { title: string; lines: { name: string; amount: number }[]; total: number; totalLabel: string; shown: boolean }) {
  return (
    <section>
      <h3 className="mb-1.5 font-display font-semibold text-ink">{title}</h3>
      <ul className="divide-y divide-line rounded-2xl border border-line">
        {lines.length === 0 && <li className="px-3 py-2 text-ink-3">ไม่มี</li>}
        {lines.map((l, i) => <li key={i} className="flex items-start justify-between gap-3 px-3 py-2"><span className="text-ink-2">{lineName(l.name)}</span><span className="shrink-0 font-medium">{mask(shown, baht(l.amount))}</span></li>)}
        <li className="flex justify-between bg-canvas px-3 py-2 font-semibold"><span>{totalLabel}</span><span>{mask(shown, baht(total))}</span></li>
      </ul>
    </section>
  );
}

/* สลิปฉบับพิมพ์ — โครงเดียวกับสลิปฝั่ง HR (Payroll › สลิปเงินเดือน) */
function PrintSlip({ s, co }: { s: Slip; co: Issuer }) {
  const n = Math.max(s.earn.length, s.deductions.length, 5);
  const line = (x?: { name: string; amount: number }) => (x ? [lineName(x.name), baht(x.amount)] : ["", ""]);
  const t = s.time;
  const num = (v: number) => (v % 1 ? v.toFixed(1) : String(v));
  return (
    <div className="slip">
      <div className="slip-head">
        <div className="slip-brand">{co.logo && <img className="slip-logo" src={co.logo} alt="" />}<div><div className="slip-co">{co.name}</div><div className="slip-sub">เลขประจำตัวผู้เสียภาษี {co.taxId}</div></div></div>
        <div className="slip-title">สลิปเงินเดือน<span>PAY SLIP</span></div>
      </div>
      <div className="slip-info">
        <div><span>รหัสพนักงาน</span><b>{s.code}</b></div><div><span>ชื่อ-สกุล</span><b>{s.name}</b></div>
        <div><span>แผนก / ตำแหน่ง</span><b>{s.dept}{s.position ? " · " + s.position : ""}</b></div>
        <div><span>งวด</span><b>{thMonth(s.pk)} ({thDate(s.start)} – {thDate(s.end)})</b></div>
        <div><span>วันที่จ่าย</span><b>{thDate(s.payDate)}</b></div>
        <div><span>โอนเข้าบัญชี</span><b>{s.acct ? `${s.bank || ""} ${s.acct}` : "–"}</b></div>
      </div>
      <table className="slip-tbl">
        <thead><tr><th>รายได้ (Earnings)</th><th className="r">จำนวนเงิน</th><th>รายการหัก (Deductions)</th><th className="r">จำนวนเงิน</th></tr></thead>
        <tbody>{Array.from({ length: n }, (_, i) => { const [a, b] = line(s.earn[i]), [c, d] = line(s.deductions[i]); return <tr key={i}><td>{a}</td><td className="r">{b}</td><td>{c}</td><td className="r">{d}</td></tr>; })}</tbody>
        <tfoot><tr><td>รวมเงินได้</td><td className="r">{baht(s.gross)}</td><td>รวมรายการหัก</td><td className="r">{baht(s.totalDed)}</td></tr></tfoot>
      </table>
      <div className="slip-bottom">
        <div>
          {!s.preview && <div className="slip-box"><b>สะสมทั้งปี {+s.pk.slice(0, 4) + 543}</b>
            <div className="slip-kv"><span>เงินได้</span><span>{baht(s.ytd.gross)}</span><span>ภาษีหัก ณ ที่จ่าย</span><span>{baht(s.ytd.tax)}</span><span>ประกันสังคม</span><span>{baht(s.ytd.sso)}</span>{+s.ytd.pvd > 0 && <><span>กองทุนสำรองเลี้ยงชีพ</span><span>{baht(s.ytd.pvd)}</span></>}</div></div>}
          {t && <div className="slip-time">วันทำงาน {t.sched} · มาทำงาน {num(t.present)} · ขาด {num(t.absent)} · ลา {num(t.leaveDays)}{t.lateCnt ? ` · สาย ${t.lateCnt} ครั้ง (${t.lateMin || 0} นาที)` : ""}</div>}
        </div>
        <div className="slip-net"><span>เงินได้สุทธิ (Net Pay)</span><b>{baht(s.net)}</b><small>({bahtText(s.net)})</small></div>
      </div>
      <div className="slip-foot">ออกโดยแอพพนักงาน · ข้อมูลส่วนบุคคล โปรดเก็บเป็นความลับ</div>
    </div>
  );
}

/* สรุปรายได้-ภาษีสะสมของปี (เอกสารสรุปสำหรับพนักงาน ไม่ใช่หนังสือรับรองการหักภาษี ณ ที่จ่าย 50 ทวิ ที่ออกโดยบริษัท) */
function PrintAnnual({ s, co }: { s: Slip; co: Issuer }) {
  const y = s.ytd, yr = +s.pk.slice(0, 4) + 543;
  const rows: [string, number][] = [["เงินได้รวมสะสม", y.gross], ["ภาษีหัก ณ ที่จ่ายสะสม", y.tax], ["ประกันสังคมสะสม", y.sso], ["เงินสะสมกองทุนสำรองเลี้ยงชีพสะสม", y.pvd], ["เงินได้สุทธิสะสม", y.net]];
  return (
    <div className="slip-page" style={{ padding: 24, fontFamily: "inherit" }}>
      <h1 style={{ fontSize: 20, fontWeight: 700 }}>สรุปรายได้และภาษีสะสม ปี พ.ศ. {yr}</h1>
      <div className="slip-brand" style={{ margin: "8px 0 16px", fontSize: 12 }}>{co.logo && <img className="slip-logo" src={co.logo} alt="" />}<span>{co.name} · เลขประจำตัวผู้เสียภาษี {co.taxId}</span></div>
      <p style={{ fontSize: 13 }}>พนักงาน: <b>{s.name}</b> ({s.code}) · {s.position}</p>
      <p style={{ fontSize: 13, marginBottom: 12 }}>สะสมถึงงวด {thMonth(s.pk)} ({y.months} งวด)</p>
      <table className="slip-tbl" style={{ width: "100%", fontSize: 14 }}><tbody>
        {rows.map(([k, v]) => <tr key={k}><td style={{ padding: "6px 4px", borderBottom: "1px solid #ddd" }}>{k}</td><td style={{ padding: "6px 4px", borderBottom: "1px solid #ddd", textAlign: "right" }}>{baht(v)}</td></tr>)}
      </tbody></table>
      <p style={{ marginTop: 16, fontSize: 11, color: "#555" }}>เอกสารนี้เป็นการสรุปจากสลิปเงินเดือนในระบบ เพื่อใช้อ้างอิงส่วนตัว ไม่ใช่หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) — หากต้องการฉบับทางการ ให้ขอจากฝ่ายบุคคล/บัญชี</p>
    </div>
  );
}
