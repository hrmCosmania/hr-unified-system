import { useState } from "react";
import { ChevronLeft, ChevronRight, Repeat } from "lucide-react";
import type { Ctx } from "../App";
import { addDays, dayShift, dow, isWork, TH_DOW_S, TH_MONTH_FULL, thDateLong } from "../lib/logic";
import { Sheet } from "../ui";

/* ปฏิทินกะของฉัน: กะรายวันจากตารางที่ HR เผยแพร่ + วันหยุดบริษัท + คำขอเปลี่ยนกะ */
export function ShiftCalendar({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { me } = ctx;
  const [ym, setYm] = useState(me.today.slice(0, 7));
  const [pick, setPick] = useState<string | null>(null);
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7);
  const first = `${ym}-01`, last = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`, -1);
  const cells: (string | null)[] = Array.from({ length: dow(first) }, () => null);
  for (let d = first; d <= last; d = addDays(d, 1)) cells.push(d);
  const hol = (d: string) => me.holidays.find((h) => h.date === d);
  const swap = (d: string) => me.requests.find((r) => r.kind === "SHIFT" && (r.status === "PENDING" || r.status === "APPROVED") && (r.date === d || r.date2 === d));
  const step = (k: number) => { const n = m - 1 + k; setYm(`${y + Math.floor(n / 12)}-${String(((n % 12) + 12) % 12 + 1).padStart(2, "0")}`); setPick(null); };
  const sh = pick ? dayShift(me, pick) : null;
  return (
    <Sheet title="ปฏิทินกะของฉัน" onClose={onClose}>
      <div className="pb-4">
        <div className="mb-3 flex items-center justify-between">
          <button aria-label="เดือนก่อน" className="rounded-full p-2 hover:bg-canvas" onClick={() => step(-1)}><ChevronLeft size={18} /></button>
          <b className="font-display">{TH_MONTH_FULL[m - 1]} {y + 543}</b>
          <button aria-label="เดือนถัดไป" className="rounded-full p-2 hover:bg-canvas" onClick={() => step(1)}><ChevronRight size={18} /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-ink-3">{TH_DOW_S.map((d) => <div key={d}>{d}</div>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={i} />;
            const s = dayShift(me, d), h = hol(d), w = isWork(s), sw = swap(d), on = pick === d;
            return (
              <button key={d} onClick={() => setPick(on ? null : d)}
                className={`relative flex aspect-square flex-col items-center justify-center rounded-xl border text-xs ${on ? "border-brand-600 ring-2 ring-brand-200" : "border-transparent"} ${h ? "bg-rose-50 text-rose-700" : w ? "bg-sky-50 text-navy-900" : "bg-canvas text-ink-3"} ${d === me.today ? "font-bold outline outline-2 outline-brand-500" : ""}`}>
                <span>{+d.slice(8)}</span>
                <span className="text-[9px] leading-3">{h ? "หยุด" : s ? (w ? s.code : "หยุด") : dow(d) === 0 ? "หยุด" : "–"}</span>
                {sw && <i className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${sw.status === "PENDING" ? "bg-amber-500" : "bg-leaf-600"}`} />}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3">
          <span><i className="mr-1 inline-block h-2 w-2 rounded bg-sky-200" />วันทำงาน (รหัสกะ)</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded bg-rose-200" />วันหยุดบริษัท</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500" />ขอเปลี่ยนกะ (รออนุมัติ)</span>
        </div>
        {pick && (
          <div className="mt-4 space-y-2 rounded-2xl bg-canvas p-3 text-sm">
            <b>{thDateLong(pick)}</b>
            <div>{hol(pick) ? `วันหยุด: ${hol(pick)!.name}` : sh ? `${sh.name || sh.code}${isWork(sh) && sh.start ? ` · ${sh.start}–${sh.end} น.` : ""}` : "ยังไม่มีตารางกะวันนี้"}</div>
            {swap(pick) && <div className="text-xs text-amber-700">มีคำขอเปลี่ยนกะ {swap(pick)!.id} ({swap(pick)!.status === "PENDING" ? "รออนุมัติ" : "อนุมัติแล้ว"})</div>}
            {pick >= me.today && <button className="btn btn-ghost w-full" onClick={() => { onClose(); ctx.go("leave", { new: "SHIFT", date: pick }); }}><Repeat size={16} />ขอเปลี่ยนกะวันนี้</button>}
          </div>
        )}
      </div>
    </Sheet>
  );
}
