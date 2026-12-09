import { Award, Bell, BookOpen, CalendarDays, CheckCheck, ChevronRight, Clock, Gift, GraduationCap, HeartHandshake, Timer, Wallet } from "lucide-react";
import type { Ctx } from "../App";
import { balances, dayStatus, thDate, initial } from "../lib/logic";
import { PunchCard } from "./Attendance";
import { RequestRow } from "./Leave";

const SOON = [
  { label: "เงินเดือน", icon: Wallet, tone: "bg-emerald-50 text-emerald-600" },
  { label: "ผลงาน", icon: Award, tone: "bg-amber-50 text-amber-600" },
  { label: "การเรียนรู้", icon: GraduationCap, tone: "bg-sky-50 text-sky-600" },
  { label: "เส้นทางอาชีพ", icon: BookOpen, tone: "bg-indigo-50 text-indigo-600" },
  { label: "สวัสดิการ", icon: HeartHandshake, tone: "bg-rose-50 text-rose-600" },
];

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

  const quick = [
    { label: "ลงเวลา", icon: Clock, tone: "bg-leaf-500/10 text-leaf-600", on: () => ctx.go("time") },
    { label: "ขอลา", icon: CalendarDays, tone: "bg-sky-50 text-sky-600", on: () => ctx.go("leave", { new: "LEAVE" }) },
    { label: "ขอ OT", icon: Timer, tone: "bg-violet-50 text-violet-600", on: () => ctx.go("leave", { new: "OT" }) },
    ...(me.teamSize ? [{ label: "อนุมัติ", icon: CheckCheck, tone: "bg-rose-50 text-rose-600", on: () => ctx.go("approve"), badge: me.pendingApprovals }] : []),
  ];

  return (
    <>
      <header className="hero safe-t px-5 pb-20 text-white">
        <div className="mx-auto flex max-w-md items-center gap-3 pt-2">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white/15 font-display text-lg font-semibold ring-2 ring-white/30">{initial(me.nick || me.name)}</span>
          <div className="min-w-0 flex-1">
            <div className="text-sm text-white/70">{greet} 👋</div>
            <div className="truncate font-display text-lg font-semibold">{me.nick ? `คุณ${me.nick}` : me.name}</div>
            <div className="truncate text-xs text-white/60">{me.position || ""}{me.dept ? ` · ${me.dept}` : ""}</div>
          </div>
          <button aria-label={`การแจ้งเตือน ${notes} รายการ`} onClick={() => ctx.go(me.pendingApprovals ? "approve" : "leave")} className="relative rounded-full bg-white/10 p-2.5">
            <Bell size={20} />
            {notes > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[18px] rounded-full bg-rose-500 px-1 text-center text-[10px] leading-[18px]">{notes}</span>}
          </button>
        </div>
      </header>

      <main className="mx-auto -mt-16 max-w-md space-y-4 px-4">
        {!me.inPayroll && <div className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">ยังไม่พบรหัสของคุณในระบบเงินเดือน — ลงเวลาได้ แต่กะ/สิทธิ์ลาอาจไม่ถูกต้อง แจ้งฝ่ายบุคคล</div>}
        <PunchCard {...ctx} />

        <section className="card grid grid-cols-4 gap-2 p-4">
          {quick.map((q) => (
            <button key={q.label} onClick={q.on} className="relative flex flex-col items-center gap-1.5 text-xs font-medium text-ink-2">
              <span className={`rounded-2xl p-3 ${q.tone}`}><q.icon size={22} /></span>{q.label}
              {!!("badge" in q && q.badge) && <span className="absolute top-0 right-2 min-w-[18px] rounded-full bg-rose-500 px-1 text-[10px] leading-[18px] text-white">{"badge" in q ? q.badge : ""}</span>}
            </button>
          ))}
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

        <section>
          <h2 className="mb-2 px-1 font-display font-semibold">บริการอื่น <span className="text-xs font-normal text-ink-3">· เร็ว ๆ นี้</span></h2>
          <div className="card grid grid-cols-5 gap-1 p-3">
            {SOON.map((s) => (
              <div key={s.label} className="flex flex-col items-center gap-1 text-center text-[11px] text-ink-3 opacity-70" title="เร็ว ๆ นี้">
                <span className={`rounded-2xl p-2.5 ${s.tone}`}><s.icon size={20} /></span>{s.label}
              </div>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
