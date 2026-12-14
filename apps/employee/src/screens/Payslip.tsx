import { useEffect, useState } from "react";
import { Eye, EyeOff, HandCoins, Wallet } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly } from "../lib/api";
import { baht, thDate, thMonth, type Slip, type SlipSummary } from "../lib/logic";
import { Empty, Header, Sheet, Spinner, useToast } from "../ui";

/* สลิปเงินเดือน: ตัวเลขถูกซ่อนไว้ก่อน (กันคนข้างๆ เห็นบนหน้าจอ) แตะรูปตาเพื่อเปิดดู */
const mask = (shown: boolean, text: string) => (shown ? text : "•••••");

export function Payslip(_ctx: Ctx) {
  const toast = useToast();
  const [list, setList] = useState<SlipSummary[] | null>(null);
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState<Slip | null>(null), [busy, setBusy] = useState("");

  useEffect(() => { api.payslips().then(setList).catch((e) => { setList([]); toast(friendly(e), "bad"); }); }, [toast]);
  const show = async (pk: string) => {
    setBusy(pk);
    try { setOpen(await api.payslip(pk)); } catch (e) { toast(friendly(e), "bad"); } finally { setBusy(""); }
  };

  return (
    <>
      <Header title="เงินเดือน" sub="สลิปเงินเดือนของคุณ (แสดงหลังถึงวันที่จ่าย)"
        right={<button aria-label={shown ? "ซ่อนตัวเลข" : "แสดงตัวเลข"} onClick={() => setShown((v) => !v)} className="rounded-full bg-white/80 p-2.5 text-navy-800 shadow-sm">{shown ? <EyeOff size={20} /> : <Eye size={20} />}</button>} />
      <main className="mx-auto -mt-12 max-w-md space-y-3 px-4">
        {list === null && <Spinner />}
        {list?.length === 0 && <div className="card"><Empty icon={<Wallet size={22} />} text="ยังไม่มีสลิปเงินเดือน — สลิปจะแสดงหลังฝ่ายเงินเดือนปิดงวดและถึงวันที่จ่าย" /></div>}
        {list?.map((s) => (
          <button key={s.pk} onClick={() => show(s.pk)} disabled={!!busy} className="card flex w-full items-center gap-3 p-4 text-left">
            <span className="rounded-2xl bg-orange-50 p-3 text-amber-500"><HandCoins size={22} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-display font-semibold">{thMonth(s.pk)}{s.preview && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 align-middle text-[10px] font-medium text-amber-800">ตัวอย่างก่อนปิดงวด</span>}</span>
              <span className="block text-xs text-ink-3">จ่ายวันที่ {thDate(s.payDate)}</span>
            </span>
            <span className="text-right">
              <span className="block text-[11px] text-ink-3">เงินได้สุทธิ</span>
              <span className="block font-display text-lg font-bold text-navy-900">{busy === s.pk ? "…" : mask(shown, baht(s.net))}</span>
            </span>
          </button>
        ))}
      </main>

      {open && (
        <Sheet title={`สลิปเงินเดือน ${thMonth(open.pk)}`} onClose={() => setOpen(null)}>
          <div className="space-y-4 pb-4 text-sm">
            {open.preview && <div className="rounded-2xl bg-amber-50 p-3 text-xs text-amber-900"><b>ตัวอย่างก่อนปิดงวด</b> — ตัวเลขอาจเปลี่ยนแปลงก่อน HR อนุมัติปิดงวด หากพบรายการไม่ถูกต้อง โปรดติดต่อ HR</div>}
            <div className="rounded-2xl bg-canvas p-3 text-xs text-ink-2">
              <div className="font-semibold text-ink">{open.name} · {open.code}</div>
              <div>{[open.position, open.dept].filter(Boolean).join(" · ")}</div>
              <div className="mt-1">งวด {thDate(open.start)} – {thDate(open.end)} · จ่ายวันที่ {thDate(open.payDate)}</div>
              {open.acct && <div>โอนเข้า {open.bank || "บัญชี"} {open.acct}</div>}
            </div>
            <Block title="รายได้" lines={open.earn} total={open.gross} totalLabel="รวมเงินได้" shown={shown} />
            <Block title="รายการหัก" lines={open.deductions} total={open.totalDed} totalLabel="รวมรายการหัก" shown={shown} />
            <div className="flex items-center justify-between rounded-2xl bg-gradient-to-br from-brand-500 to-navy-800 px-4 py-3.5 text-white">
              <span className="font-medium">เงินได้สุทธิ</span>
              <span className="font-display text-2xl font-bold">{mask(shown, "฿" + baht(open.net))}</span>
            </div>
            {open.time && <p className="text-xs text-ink-3">วันทำงาน {open.time.sched} · มาทำงาน {open.time.present} · ขาด {open.time.absent} · ลา {open.time.leaveDays}</p>}
            {!open.preview && <div className="rounded-2xl border border-line p-3 text-xs">
              <div className="mb-1.5 font-semibold text-ink">สะสมทั้งปี {+open.pk.slice(0, 4) + 543} (ถึงงวดนี้ {open.ytd.months} งวด)</div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                <dt className="text-ink-3">เงินได้</dt><dd className="text-right">{mask(shown, baht(open.ytd.gross))}</dd>
                <dt className="text-ink-3">ภาษีหัก ณ ที่จ่าย</dt><dd className="text-right">{mask(shown, baht(open.ytd.tax))}</dd>
                <dt className="text-ink-3">ประกันสังคม</dt><dd className="text-right">{mask(shown, baht(open.ytd.sso))}</dd>
                {+open.ytd.pvd > 0 && <><dt className="text-ink-3">กองทุนสำรองเลี้ยงชีพ</dt><dd className="text-right">{mask(shown, baht(open.ytd.pvd))}</dd></>}
              </dl>
            </div>}
            <p className="text-[11px] text-ink-3">ข้อมูลส่วนบุคคล โปรดเก็บเป็นความลับ · สงสัยรายการใด สอบถามฝ่ายบุคคล/เงินเดือน</p>
          </div>
        </Sheet>
      )}
    </>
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
