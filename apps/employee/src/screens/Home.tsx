import { Bell, CalendarCheck2, CheckCheck, ChevronRight, Clock, Gift, GraduationCap, HandCoins, HeartHandshake, LayoutGrid, Sprout, TrendingUp } from "lucide-react";
import type { Ctx } from "../App";
import { balances, dayStatus, thDate, initial } from "../lib/logic";
import { PunchCard } from "./Attendance";
import { RequestRow } from "./Leave";

/* เมนูตามแบบ: 8 ช่อง (ไทย + อังกฤษ) — รอบแรกเปิดใช้ การลา / การมาทำงาน / อนุมัติ ที่เหลือ "เร็ว ๆ นี้" */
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
  const notes = me.pendingApprovals + recent.length;

  const tiles: Tile[] = [
    { th: "การลา", en: "Leave", icon: CalendarCheck2, tile: "bg-sky-50", ic: "text-sky-500", on: () => ctx.go("leave") },
    { th: "การมาทำงาน", en: "Attendance", icon: Clock, tile: "bg-rose-50/70", ic: "text-brand-600", on: () => ctx.go("time") },
    { th: "เงินเดือน", en: "Payroll", icon: HandCoins, tile: "bg-orange-50", ic: "text-amber-500" },
    { th: "ประเมินผล", en: "Performance", icon: TrendingUp, tile: "bg-indigo-50", ic: "text-brand-600" },
    { th: "การเรียนรู้", en: "Learning", icon: GraduationCap, tile: "bg-teal-50", ic: "text-teal-600" },
    { th: "เส้นทางอาชีพ", en: "Career", icon: Sprout, tile: "bg-lime-50", ic: "text-leaf-600" },
    { th: "สวัสดิการ", en: "Welfare", icon: HeartHandshake, tile: "bg-rose-50", ic: "text-rose-500" },
    me.teamSize
      ? { th: "อนุมัติ", en: "Approval", icon: CheckCheck, tile: "bg-violet-50", ic: "text-violet-600", on: () => ctx.go("approve"), badge: me.pendingApprovals }
      : { th: "บริการอื่นๆ", en: "More", icon: LayoutGrid, tile: "bg-slate-100", ic: "text-brand-600" },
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
              <button aria-label={`การแจ้งเตือน ${notes} รายการ`} onClick={() => ctx.go(me.pendingApprovals ? "approve" : "leave")} className="relative rounded-full bg-white/70 p-2.5 text-navy-800 shadow-sm backdrop-blur">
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

      <main className="mx-auto -mt-16 max-w-md space-y-4 px-4">
        {!me.inPayroll && <div className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">ยังไม่พบรหัสของคุณในระบบเงินเดือน — ลงเวลาได้ แต่กะ/สิทธิ์ลาอาจไม่ถูกต้อง แจ้งฝ่ายบุคคล</div>}
        <PunchCard {...ctx} />

        <section className="grid grid-cols-4 gap-2.5">
          {tiles.map((t) => {
            const soon = !t.on;
            return (
              <button key={t.th} onClick={t.on} disabled={soon} title={soon ? "เร็ว ๆ นี้" : undefined}
                className={`relative flex aspect-[0.88] flex-col items-center justify-end gap-1.5 rounded-[1.25rem] border border-white/90 px-1 pb-3 text-center shadow-[0_6px_18px_rgb(13_70_105/.07)] ${t.tile} ${soon ? "cursor-default opacity-90" : "transition active:scale-95"}`}>
                <t.icon size={28} strokeWidth={1.9} className={`${t.ic} ${soon ? "opacity-60" : ""}`} />
                <span className={`whitespace-nowrap text-[11.5px] font-medium leading-tight tracking-tight ${soon ? "text-ink-3" : "text-ink"}`}>{t.th}<br /><span className="text-[10.5px] font-normal text-ink-3">{t.en}</span></span>
                {soon && <span className="absolute top-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/90 px-1.5 text-[9px] leading-4 font-medium text-ink-3">เร็วๆ นี้</span>}
                {!!t.badge && <span className="absolute top-1.5 right-1.5 min-w-[18px] rounded-full bg-rose-500 px-1 text-[10px] leading-[18px] text-white">{t.badge}</span>}
              </button>
            );
          })}
        </section>

        <section className="relative overflow-hidden rounded-[1.35rem] border border-white bg-gradient-to-r from-[#e7f8fb] via-white to-[#e8f2ff] px-4 py-3 shadow-[0_8px_22px_rgb(13_70_105/.06)]">
          <div className="relative z-10 flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-brand-600 shadow-sm"><HeartHandshake size={23} /></span>
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold text-navy-900">Your HR, Always with You</div>
              <p className="text-xs text-ink-2">บริการ HR ที่เชื่อมโยงทุกช่วงเวลาของการทำงาน</p>
            </div>
            <span className="ml-auto text-brand-500"><ChevronRight size={19} /></span>
          </div>
          <div className="pointer-events-none absolute -right-5 -top-8 h-24 w-24 rounded-full bg-cyan-100/60 blur-2xl" />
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
      </main>
    </>
  );
}
