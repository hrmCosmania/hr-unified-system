import { Bell, CalendarCheck2, CheckCheck, ChevronRight, Clock, Gift, HandCoins, NotebookPen, UserPlus } from "lucide-react";
import { api } from "../lib/api";
import type { Ctx } from "../App";
import { balances, dayStatus, thDate, initial } from "../lib/logic";
import { PunchCard } from "./Attendance";
import { RequestRow } from "./Leave";
import { NotifySheet, useNotes } from "./Notify";
import { useEffect, useState } from "react";

/* เมนูเฉพาะงานบริการพนักงานที่เกี่ยวกับ ลา/เวลา/เงินเดือน/อนุมัติ — ตัดช่องที่ไม่เกี่ยว (ประเมินผล/การเรียนรู้/เส้นทางอาชีพ/สวัสดิการ) ออกแล้ว · ที่เดิม: 8 ช่อง (ไทย + อังกฤษ) — รอบแรกเปิดใช้ การลา / การมาทำงาน / อนุมัติ ที่เหลือ "เร็ว ๆ นี้" */
type Tile = { th: string; en: string; icon: typeof Clock; tile: string; ic: string; on?: () => void; badge?: number };

export function Home(ctx: Ctx) {
  const { me } = ctx;
  const hr = +me.now.slice(11, 13);
  const greet = hr < 12 ? "อรุณสวัสดิ์" : hr < 17 ? "สวัสดีตอนบ่าย" : "สวัสดีตอนเย็น";
  const pending = me.requests.filter((r) => r.status === "PENDING");
  const recent = me.requests.filter((r) => r.decidedAt && Date.now() - new Date(r.decidedAt).getTime() < 7 * 86400000);
  const vac = balances(me).find((b) => /พักร้อน/.test(b.type.name)) ?? balances(me)[0];
  const upcoming = me.holidays.filter((h) => h.date >= me.today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const late30 = Array.from({ length: 30 }, (_, i) => dayStatus(me, new Date(Date.parse(me.today) - (i + 1) * 86400000).toISOString().slice(0, 10)).status).filter((s) => s === "late").length;
  const nt = useNotes(ctx), [showNotes, setShowNotes] = useState(false);
  const [mpWait, setMpWait] = useState(0);
  useEffect(() => { if (me.teamSize) api.mpTeam().then((l) => setMpWait(l.filter((x) => x.status === "PENDING_SUP").length)).catch(() => {}); }, [me.teamSize]);
  const [selfOn, setSelfOn] = useState(false);
  useEffect(() => { api.selfGet().then((r) => setSelfOn(!!r.eligible && !!r.open)).catch(() => {}); }, []);
  const notes = nt.unread.length;
  const closeNotes = () => { setShowNotes(false); nt.markAll(); };

  const tiles: Tile[] = [
    { th: "การลา", en: "Leave", icon: CalendarCheck2, tile: "bg-sky-50", ic: "text-sky-500", on: () => ctx.go("leave") },
    { th: "การมาทำงาน", en: "Attendance", icon: Clock, tile: "bg-rose-50/70", ic: "text-brand-600", on: () => ctx.go("time") },
    { th: "เงินเดือน", en: "Payroll", icon: HandCoins, tile: "bg-orange-50", ic: "text-amber-500", on: () => ctx.go("pay") },
    ...(selfOn ? [{ th: "ผลงานของฉัน", en: "Self review", icon: NotebookPen, tile: "bg-teal-50", ic: "text-teal-600", on: () => ctx.go("self") } as Tile] : []),
    ...(me.teamSize ? [{ th: "อนุมัติ", en: "Approval", icon: CheckCheck, tile: "bg-violet-50", ic: "text-violet-600", on: () => ctx.go("approve"), badge: me.pendingApprovals } as Tile,
      { th: "ขออัตรากำลัง", en: "Manpower", icon: UserPlus, tile: "bg-emerald-50", ic: "text-emerald-600", on: () => ctx.go("mp"), badge: mpWait } as Tile] : []),
  ];

  return (
    <>
      <header className="hero safe-t px-5 pb-24">
        <div className="mx-auto max-w-md pt-2">
          <div className="flex items-start justify-between">
            <div>
              <div className="brand-lockup">
                <span className="brand-hr font-display text-[36px] font-bold tracking-tight">HR</span>
                <span className="font-display text-[15px] font-semibold leading-[1.02] text-navy-800">Unified<br />System</span>
              </div>
              <div className="brand-tagline mt-1">One Platform • One Experience • A Better You</div>
            </div>
            <div className="flex items-center gap-2">
              <button aria-label={`การแจ้งเตือน ${notes} รายการ`} onClick={() => setShowNotes(true)} className="relative rounded-full bg-white/70 p-2.5 text-navy-800 shadow-sm backdrop-blur">
                <Bell size={20} />
                {notes > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[18px] rounded-full bg-rose-500 px-1 text-center text-[10px] leading-[18px] text-white">{notes}</span>}
              </button>
              <button aria-label="โปรไฟล์" onClick={() => ctx.go("me")} className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-navy-800 font-display font-semibold text-white ring-2 ring-white shadow-sm">{initial(me.nick || me.name)}</button>
            </div>
          </div>
          <div className="mt-6 max-w-[72%]">
            <div className="font-display text-base font-medium text-navy-800">{greet}</div>
            <div className="truncate font-display text-[30px] font-bold leading-tight text-navy-900">{me.nick ? `คุณ${me.nick}` : me.name} 👋</div>
            <div className="mt-1 text-sm text-ink-2">พร้อมเติบโตและทำงานไปด้วยกันในวันนี้</div>
          </div>
        </div>
      </header>

      <main className="mx-auto -mt-16 max-w-md space-y-4 px-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0">
        <div className="space-y-4">
        {!me.inPayroll && <div className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">ยังไม่พบรหัสของคุณในระบบเงินเดือน — ลงเวลาได้ แต่กะ/สิทธิ์ลาอาจไม่ถูกต้อง แจ้งฝ่ายบุคคล</div>}
        <PunchCard {...ctx} />
        </div>
        <div className="space-y-4">

        <section aria-label="เมนูลัด" className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 lg:pb-0">
          {tiles.map((t) => {
            const soon = !t.on;
            return (
              <button key={t.th} onClick={t.on} disabled={soon} title={soon ? "เร็ว ๆ นี้" : undefined}
                className={`relative flex h-[7.5rem] w-[6.4rem] shrink-0 snap-start lg:h-28 lg:w-auto flex-col items-center justify-end gap-1.5 rounded-[1.25rem] border border-white/90 px-1 pb-3 text-center shadow-[0_6px_18px_rgb(13_70_105/.07)] ${t.tile} ${soon ? "cursor-default opacity-90" : "transition active:scale-95"}`}>
                <t.icon size={28} strokeWidth={1.9} className={`${t.ic} ${soon ? "opacity-60" : ""}`} />
                <span className={`whitespace-nowrap text-[11.5px] font-medium leading-tight tracking-tight ${soon ? "text-ink-3" : "text-ink"}`}>{t.th}<br /><span className="text-[10.5px] font-normal text-ink-3">{t.en}</span></span>
                {soon && <span className="absolute top-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/90 px-1.5 text-[9px] leading-4 font-medium text-ink-3">เร็วๆ นี้</span>}
                {!!t.badge && <span className="absolute top-1.5 right-1.5 min-w-[18px] rounded-full bg-rose-500 px-1 text-[10px] leading-[18px] text-white">{t.badge}</span>}
              </button>
            );
          })}
        </section>

        <section className="grid grid-cols-3 gap-3">
          <button className="card p-3 text-left" onClick={() => ctx.go("leave")}><div className="text-[11px] text-ink-3">{(vac?.type.name || "วันลา").replace(/^ลา/, "")}เหลือ</div><div className="mt-1 font-display text-2xl font-semibold text-brand-600">{vac ? vac.left : "–"}<span className="ml-0.5 text-xs font-normal text-ink-3">วัน</span></div></button>
          <button className="card p-3 text-left" onClick={() => ctx.go("leave")}><div className="text-[11px] text-ink-3">คำขอรออนุมัติ</div><div className="mt-1 font-display text-2xl font-semibold text-amber-600">{pending.length}</div></button>
          <button className="card p-3 text-left" onClick={() => ctx.go("time")}><div className="text-[11px] text-ink-3">มาสาย 30 วัน</div><div className="mt-1 font-display text-2xl font-semibold text-rose-600">{late30}<span className="ml-0.5 text-xs font-normal text-ink-3">ครั้ง</span></div></button>
        </section>

        {(pending.length > 0 || recent.length > 0) && (
          <section className="card px-5 pt-4 pb-1">
            <div className="flex items-center justify-between"><h2 className="font-display font-semibold">คำขอล่าสุด</h2><button className="flex items-center text-xs text-brand-600" onClick={() => ctx.go("leave")}>ดูทั้งหมด<ChevronRight size={14} /></button></div>
            <ul className="divide-y divide-line">{[...recent, ...pending].slice(0, 3).map((r) => <li key={r.id}><RequestRow r={r} ctx={ctx} onOpen={() => ctx.go("leave")} /></li>)}</ul>
          </section>
        )}

        {upcoming && (
          <section className="card flex items-center gap-3 p-4">
            <span className="rounded-2xl bg-rose-50 p-3 text-rose-500"><Gift size={20} /></span>
            <div><div className="text-xs text-ink-3">วันหยุดถัดไป</div><div className="text-sm font-semibold">{upcoming.name} · {thDate(upcoming.date)}</div></div>
          </section>
        )}
        </div>
      </main>
      {showNotes && <NotifySheet ctx={ctx} notes={nt.notes} seen={(n) => !nt.unread.some((u) => u.id === n.id)} onClose={closeNotes} />}
    </>
  );
}
