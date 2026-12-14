import { useEffect, useState } from "react";
import { ChevronDown, Eye, EyeOff, HandCoins, Wallet } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly } from "../lib/api";
import { baht, thDate, thMonth, type Slip, type SlipSummary, type TaxInfo } from "../lib/logic";
import { Empty, Header, Spinner, useToast } from "../ui";

/* สลิปเงินเดือน: ตัวเลขถูกซ่อนไว้ก่อน (กันคนข้างๆ เห็นบนหน้าจอ) แตะรูปตาเพื่อเปิดดู
   แตะงวดไหน งวดนั้นคลี่แสดงรายละเอียดต่อท้ายทันที (เงินได้ · รายการหัก · ประกันสังคม · เงินได้สุทธิ) */
const mask = (shown: boolean, text: string) => (shown ? text : "•••••");

export function Payslip(_ctx: Ctx) {
  const toast = useToast();
  const [list, setList] = useState<SlipSummary[] | null>(null);
  const [shown, setShown] = useState(false);
  const [openPk, setOpenPk] = useState<string>("");
  const [slips, setSlips] = useState<Record<string, Slip>>({});
  const [busy, setBusy] = useState("");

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
                  {slip && <Detail slip={slip} shown={shown} />}
                </div>
              )}
            </div>
          );
        })}
      </main>
    </>
  );
}

function Detail({ slip, shown }: { slip: Slip; shown: boolean }) {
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
      <p className="text-[11px] text-ink-3">ข้อมูลส่วนบุคคล โปรดเก็บเป็นความลับ · สงสัยรายการใด สอบถามฝ่ายบุคคล/เงินเดือน</p>
    </div>
  );
}

function TaxBlock({ t, shown }: { t: TaxInfo; shown: boolean }) {
  const n = (v?: number) => mask(shown, baht(v ?? 0));
  const rows: [string, string][] = [];
  const add = (label: string, v?: number, show = true) => { if (show && v !== undefined && v !== null) rows.push([label, n(v)]); };
  if (t.method === "YTD" || t.method === "TRUEUP") {
    const tu = t.method === "TRUEUP";
    add("เงินได้สะสมก่อนงวดนี้", t.priorIncome, !!t.priorIncome);
    add("เงินได้ประจำงวดนี้" + (tu ? "" : ` (คิด ${(t.left ?? 0) + 1} เดือน)`), t.regular);
    add("เงินได้ไม่ประจำงวดนี้ (OT โบนัส ฯลฯ)", t.irregular, !!t.irregular);
    add(tu ? "เงินได้ทั้งปีจริง" : "ประมาณการเงินได้ทั้งปี", t.annualIncome);
    add("ค่าลดหย่อนทั้งปี (รวมประกันสังคม/กองทุน)", t.allowances);
    add("ภาษีทั้งปี", t.annualTaxAll);
    add("ภาษีที่หักไปแล้วก่อนงวดนี้", t.priorTax);
  } else {
    add("เงินได้ประจำต่อเดือน", t.regular);
    add("เงินได้ไม่ประจำเดือนนี้ (OT โบนัส ฯลฯ)", t.irregular, !!t.irregular);
    add("ประมาณการเงินได้ทั้งปี (× 12)", t.regular !== undefined ? t.regular * 12 : undefined);
    add("ค่าลดหย่อนทั้งปี (รวมประกันสังคม/กองทุน)", t.allowances);
    add("เงินได้สุทธิทั้งปี (หลังหักค่าใช้จ่าย)", t.annualNet);
    add("ภาษีทั้งปี ÷ 12", t.annualTax !== undefined ? t.annualTax / 12 : undefined);
    add("ภาษีส่วนเพิ่มของเงินได้ไม่ประจำ", t.irrTax, !!t.irrTax);
  }
  add("เงินได้ที่ไม่คิดภาษี", t.nonTaxEarn, !!t.nonTaxEarn);
  add("เงินหักก่อนภาษี", t.taxDed, !!t.taxDed);
  return (
    <section>
      <h3 className="mb-1.5 font-display font-semibold text-ink">รายละเอียดการหักภาษี</h3>
      <ul className="divide-y divide-line rounded-2xl border border-line text-xs">
        {t.taxIncome !== undefined && <li className="flex justify-between gap-3 px-3 py-2"><span className="text-ink-2">เงินได้ที่นำมาคิดภาษีงวดนี้</span><span className="font-medium">{n(t.taxIncome)}</span></li>}
        {rows.map(([l, v], i) => <li key={i} className="flex items-start justify-between gap-3 px-3 py-2"><span className="text-ink-2">{l}</span><span className="shrink-0 font-medium">{v}</span></li>)}
        <li className="flex justify-between bg-canvas px-3 py-2 text-sm font-semibold"><span>ภาษีหัก ณ ที่จ่ายงวดนี้</span><span>{n(t.tax)}</span></li>
      </ul>
      {t.method === "TRUEUP" && <p className="mt-1 text-[11px] text-ink-3">งวดนี้เป็นการปรับภาษีปลายปี: ภาษีงวดนี้ = ภาษีทั้งปี − ภาษีที่หักไปแล้ว</p>}
    </section>
  );
}

function Block({ title, lines, total, totalLabel, shown }: { title: string; lines: { name: string; amount: number }[]; total: number; totalLabel: string; shown: boolean }) {
  return (
    <section>
      <h3 className="mb-1.5 font-display font-semibold text-ink">{title}</h3>
      <ul className="divide-y divide-line rounded-2xl border border-line">
        {lines.length === 0 && <li className="px-3 py-2 text-ink-3">ไม่มี</li>}
        {lines.map((l, i) => <li key={i} className="flex items-start justify-between gap-3 px-3 py-2"><span className="text-ink-2">{l.name}</span><span className="shrink-0 font-medium">{mask(shown, baht(l.amount))}</span></li>)}
        <li className="flex justify-between bg-canvas px-3 py-2 font-semibold"><span>{totalLabel}</span><span>{mask(shown, baht(total))}</span></li>
      </ul>
    </section>
  );
}
