import { useEffect, useRef, useState } from "react";
import { ShiftCalendar } from "./ShiftCalendar";
import { AlertTriangle, Camera, CalendarDays, ChevronLeft, ChevronRight, ClipboardEdit, Clock, Fingerprint, LogIn, LogOut, MapPin, Timer } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly, type History } from "../lib/api";
import {
  addDays, dayIssue, dayReasons, dayShift, dayStatus, dayTimes, dow, hm, inOut, isWork, lockedOn, punchesOn, thDate, thDateLong, TH_DOW_S, workedMinutes, siteKind, siteKinds, daysBetween, periodOf, periodRange, shiftPeriod, TH_MONTH, type Me,
} from "../lib/logic";
import { compressImage } from "../lib/photo";
import { bkkNow, enqueue, isNetworkError } from "../lib/queue";
import { Header, Sheet, useToast } from "../ui";

/* นาฬิกาเดินตามเวลาไทย (เทียบเวลาเซิร์ฟเวอร์ตอนโหลด เพื่อไม่ขึ้นกับนาฬิกามือถือ) */
export function useClock(me: Me) {
  const off = new Date(me.now + "+07:00").getTime() - (me.clientAt ?? Date.now());
  const [t, setT] = useState(() => Date.now() + off);
  useEffect(() => { const i = setInterval(() => setT(Date.now() + off), 1000); return () => clearInterval(i); }, [off]);
  const s = new Date(t + 7 * 3600000).toISOString();
  return { hhmm: s.slice(11, 16), hhmmss: s.slice(11, 19), date: s.slice(0, 10) };
}

export function today(me: Me, nowT: string) {
  const list = punchesOn(me, me.today), io = inOut(list);
  const st = dayStatus(me, me.today);
  const worked = workedMinutes(st.shift, io.in, io.out, nowT);
  return { list, io, st, worked, next: io.in ? "out" : "in" } as const;
}

type Outcome = { kind: "outside"; site: string; distance: number; radius: number } | { kind: "weak"; acc: number; max: number } | { kind: "photo" } | { kind: "denied" } | { kind: "error"; msg: string };

/* ปุ่มลงเวลา: อ่าน GPS → ส่งให้ฐานข้อมูลตรวจรัศมี (ตรวจซ้ำที่เซิร์ฟเวอร์ ไม่เชื่อฝั่งมือถือ) */
export function usePunch(ctx: Ctx) {
  const toast = useToast();
  const [busy, setBusy] = useState<"" | "gps" | "save">("");
  const [problem, setProblem] = useState<Outcome | null>(null);
  const fix = useRef<{ lat: number; lng: number; acc: number } | null>(null), shot = useRef<HTMLInputElement>(null);
  const send = async (photo?: string) => {
    const f = fix.current;
    if (!f) return;
    setBusy("save");
    try {
      const r = await api.punch(f.lat, f.lng, f.acc, photo);
      if (r.needPhoto) setProblem({ kind: "photo" });
      else if (r.weak) setProblem({ kind: "weak", acc: r.acc || 0, max: r.max || 0 });
      else if (r.outside) setProblem({ kind: "outside", site: r.site || "", distance: r.distance || 0, radius: r.radius || 0 });
      else if (r.duplicate) { setProblem(null); toast("บันทึกเวลานี้ไว้แล้ว", "info"); }
      else { setProblem(null); toast(`ลงเวลา ${r.t?.slice(11)} น. สำเร็จ · ${r.anywhere ? "นอกสถานที่" : siteKind(r.site || "")}`); await ctx.reload(); }
    } catch (e) {
      /* ออฟไลน์: เก็บคิวในเครื่อง (พิกัด + เวลา) แล้วส่งให้เองเมื่อมีเน็ต */
      if (isNetworkError(friendly(e)) || !navigator.onLine) {
        const n = enqueue(ctx.me.code, { lat: f.lat, lng: f.lng, acc: f.acc, at: bkkNow(ctx.me), ...(photo ? { photo } : {}) });
        setProblem(null); toast(`ไม่มีอินเทอร์เน็ต — เก็บเวลา ${bkkNow(ctx.me).slice(11)} น. ไว้ในเครื่องแล้ว (รอส่ง ${n} รายการ) จะส่งให้อัตโนมัติเมื่อมีสัญญาณ`, "info");
        window.dispatchEvent(new Event("ess-queue"));
      } else setProblem({ kind: "error", msg: friendly(e) });
    }
    setBusy("");
  };
  /* ถ่ายรูปตัวเอง (เมื่อ HR เปิดให้ต้องแนบรูปตอนลงเวลา) → อัปโหลด → ส่งพิกัดเดิมซ้ำพร้อมรูป */
  const takeShot = async (file?: File | null) => {
    if (!file) return;
    setBusy("save");
    try { const blob = await compressImage(file, 1024, 0.7); await send(await api.upload(ctx.me.code, blob)); }
    catch (e) { setProblem({ kind: "error", msg: friendly(e) }); setBusy(""); }
    if (shot.current) shot.current.value = "";
  };
  const run = () => {
    if (!ctx.me.sites.length && !ctx.me.anywhere) return setProblem({ kind: "error", msg: "ฝ่ายบุคคลยังไม่ได้ตั้งจุดลงเวลา จึงลงเวลาผ่านแอพไม่ได้ — ใช้เครื่องสแกนหรือยื่นขอแก้ไขเวลา" });
    if (!navigator.geolocation) return setProblem({ kind: "error", msg: "มือถือ/เบราว์เซอร์นี้อ่านตำแหน่งไม่ได้" });
    setBusy("gps");
    navigator.geolocation.getCurrentPosition(
      async (p) => { fix.current = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }; await send(); },
      (e) => { setBusy(""); setProblem(e.code === e.PERMISSION_DENIED ? { kind: "denied" } : { kind: "error", msg: e.code === e.TIMEOUT ? "หาตำแหน่งไม่ทัน — ออกไปที่โล่งหรือเปิด Wi-Fi แล้วลองใหม่" : "อ่านตำแหน่งไม่ได้ ลองใหม่อีกครั้ง" }); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };
  const sheet = problem && (
    <Sheet title={problem.kind === "photo" ? "ถ่ายรูปยืนยันตัวตน" : problem.kind === "weak" ? "สัญญาณ GPS ไม่แม่นพอ" : problem.kind === "outside" ? "อยู่นอกพื้นที่ลงเวลา" : problem.kind === "denied" ? "ยังไม่อนุญาตตำแหน่ง" : "ลงเวลาไม่สำเร็จ"} onClose={() => setProblem(null)}>
      <div className="mb-5 flex gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
        <AlertTriangle className="shrink-0" size={20} />
        <div>
          {problem.kind === "outside" && <>คุณอยู่ห่างจาก <b>{siteKind(problem.site)}</b> ประมาณ <b>{problem.distance.toLocaleString()} ม.</b> (ลงเวลาได้ในรัศมี {problem.radius} ม.)<br />ถ้าอยู่ที่ทำงานจริง ลองรอให้ GPS นิ่งแล้วกดใหม่ หรือยื่นขอแก้ไขเวลาให้หัวหน้าอนุมัติ</>}
          {problem.kind === "denied" && <>{ctx.me.anywhere ? "แอพต้องบันทึกตำแหน่งทุกครั้งที่ลงเวลา" : "แอพต้องใช้ตำแหน่งเพื่อยืนยันว่าอยู่ที่ทำงาน"} — เปิดที่ การตั้งค่า › เบราว์เซอร์ (Safari/Chrome) › ตำแหน่ง › อนุญาต แล้วกดลงเวลาอีกครั้ง</>}
          {problem.kind === "weak" && <>ตำแหน่งคลาดเคลื่อนประมาณ <b>{problem.acc.toLocaleString()} ม.</b> (ต้องไม่เกิน {problem.max} ม.) — ออกไปที่โล่ง เปิด Wi-Fi/ตำแหน่งแบบแม่นยำสูง รอ 10–20 วินาที แล้วกดใหม่</>}
          {problem.kind === "photo" && <>บริษัทกำหนดให้ถ่ายรูปตัวเองทุกครั้งที่ลงเวลา — กดปุ่มด้านล่างเพื่อเปิดกล้องหน้า</>}
          {problem.kind === "error" && problem.msg}
        </div>
      </div>
      <div className="mb-4 grid gap-2">
        {problem.kind === "photo" && <>
          <button className="btn btn-primary" disabled={!!busy} onClick={() => shot.current?.click()}><Camera size={18} />{busy ? "กำลังส่ง…" : "ถ่ายรูปแล้วลงเวลา"}</button>
          <input ref={shot} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => takeShot(e.target.files?.[0])} />
        </>}
        {problem.kind !== "denied" && problem.kind !== "photo" && <button className="btn btn-primary" onClick={() => { setProblem(null); ctx.go("leave", { new: "ADJ" }); }}><ClipboardEdit size={18} />ยื่นขอแก้ไขเวลา</button>}
        {problem.kind !== "photo" && <button className="btn btn-ghost" onClick={() => { setProblem(null); run(); }}>ลองอีกครั้ง</button>}
      </div>
    </Sheet>
  );
  return { run, busy, sheet };
}

/* รายละเอียดของวัน + ทางลัดแก้เวลา / ยื่นลาย้อนหลัง โดยเติมวันที่ให้ */
function DaySheet({ ctx, day, onClose, view }: { ctx: Ctx; day: string; onClose: () => void; view?: Me }) {
  const { me } = ctx, v = view ?? me;
  const st = dayStatus(v, day), list = punchesOn(v, day), issue = dayIssue(v, day);
  const open = (kind: "ADJ" | "LEAVE") => { onClose(); ctx.go("leave", { new: kind, date: day }); };
  return (
    <Sheet title={thDateLong(day)} onClose={onClose}>
      <div className="mb-5 space-y-3 text-sm">
        <div className="rounded-2xl bg-canvas p-3">กะ: <b>{st.shift ? `${st.shift.name || st.shift.code}${st.shift.start ? ` ${st.shift.start}–${st.shift.end}` : ""}` : "–"}</b> · {LABEL[st.status] || "–"}</div>
        {!!dayReasons(v, day).length && <ul className="space-y-1 rounded-2xl bg-sky-50 px-3 py-2.5 text-xs text-navy-800">{dayReasons(v, day).map((t, i) => <li key={i}>• {t}</li>)}</ul>}
        {issue && <div className={`flex items-center gap-2 rounded-2xl px-3 py-2.5 font-semibold ${issue.waiting ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-700"}`}><AlertTriangle size={16} />{issue.waiting ? "ยื่นคำขอแล้ว รออนุมัติ" : `เวลาไม่สมบูรณ์: ${issue.label}`}</div>}
        {list.length ? list.map((p, i) => (
          <div key={i} className="flex items-center justify-between border-b border-line pb-2"><b className="tabular-nums">{p.t.slice(11)} น.</b><span className="text-xs text-ink-3">{p.src === "app" ? p.dv || "แอพพนักงาน" : p.dv || "เครื่องสแกน"}</span></div>
        )) : <p className="text-ink-3">ไม่มีบันทึกเวลา</p>}
        {lockedOn(me, day) || day < addDays(me.today, -90) ? <p className="rounded-2xl bg-canvas p-3 text-ink-3">{lockedOn(me, day) ? "รอบเงินเดือนของวันนี้ปิดแล้ว" : "เกิน 90 วันแล้ว"} แก้เวลาหรือยื่นลาผ่านแอพไม่ได้ — ติดต่อฝ่ายบุคคล</p> : (
          <div className={`grid gap-2 ${isWork(st.shift) ? "grid-cols-2" : ""}`}>
            <button className="btn btn-primary" onClick={() => open("ADJ")}><ClipboardEdit size={18} />แก้ไขเวลา</button>
            {isWork(st.shift) && <button className="btn btn-ghost" onClick={() => open("LEAVE")}><CalendarDays size={18} />ยื่นใบลา</button>}
          </div>
        )}
      </div>
    </Sheet>
  );
}

export function PunchCard(ctx: Ctx & { compact?: boolean }) {
  const { me } = ctx;
  const clock = useClock(me);
  const t = today(me, clock.hhmm);
  const p = usePunch(ctx);
  const sh = t.st.shift;
  const [detail, setDetail] = useState(false);
  return (
    <div className="card punch-card">
      <div className="today-card relative grid grid-cols-2 px-4 py-4 text-white">
        <div className="flex min-w-0 items-center gap-2.5 pr-3">
          <CalendarDays size={22} strokeWidth={1.7} className="shrink-0 text-white/90" />
          <div className="min-w-0"><div className="text-[11px] text-white/70">วันทำงานวันนี้</div><div className="truncate text-sm font-semibold">{TH_DOW_S[dow(me.today)]} {thDate(me.today)}</div></div>
        </div>
        <div className="flex min-w-0 items-center gap-2.5 border-l border-white/20 pl-3" title={sh?.name}>
          <Clock size={22} strokeWidth={1.7} className="shrink-0 text-white/90" />
          <div className="min-w-0"><div className="text-[11px] text-white/70">{isWork(sh) ? "เวลาเข้างาน" : "วันนี้"}</div><div className="truncate font-display text-[15px] font-semibold tabular-nums">{isWork(sh) ? `${sh!.start}–${sh!.end}` : sh?.name || "วันหยุด"}</div></div>
        </div>
      </div>
      <div className="punch-main flex items-center gap-4 px-5 py-5">
        <button onClick={p.run} disabled={!!p.busy} aria-label={t.next === "in" ? "ลงเวลาเข้างาน" : "ลงเวลาออกงาน"}
          className={`punch-action pulse flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-[1.7rem] text-white transition active:scale-95 disabled:animate-none disabled:opacity-60 ${t.next === "in" ? "punch-action-in" : "punch-action-out"}`}>
          {p.busy ? <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-white/40 border-t-white" /> : <Fingerprint size={32} />}
          <span className="mt-1 font-display text-sm font-semibold">{p.busy === "gps" ? "หาตำแหน่ง…" : p.busy ? "บันทึก…" : t.next === "in" ? "Check In" : "Check Out"}</span>
          <span className="text-[10px] text-white/80">แตะเพื่อลงเวลา</span>
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-ink-3">เวลาปัจจุบัน</div>
          <div className="font-display text-[2.35rem] font-semibold leading-tight tracking-tight text-navy-900 tabular-nums">{clock.hhmmss.slice(0, 5)}<span className="text-base text-ink-3">:{clock.hhmmss.slice(6)}</span></div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
            <button type="button" onClick={() => setDetail(true)} aria-label="เวลาเข้างาน แตะเพื่อแก้เวลาหรือยื่นลา" className="rounded-xl bg-[#eef9f7] px-2.5 py-2 text-left"><div className="text-[10px] text-ink-3">เข้างาน</div><div className="font-semibold text-navy-900 tabular-nums">{t.io.in ?? "--:--"}</div></button>
            <button type="button" onClick={() => setDetail(true)} aria-label="เวลาออกงาน แตะเพื่อแก้เวลาหรือยื่นลา" className="rounded-xl bg-[#eff6fc] px-2.5 py-2 text-left"><div className="text-[10px] text-ink-3">ออกงาน</div><div className="font-semibold text-navy-900 tabular-nums">{t.io.out ?? "--:--"}</div></button>
          </div>
          {t.st.status === "late" && <div className="mt-2 text-xs font-semibold text-amber-600">สาย {t.st.lateMin} นาที</div>}
          {t.st.status === "ontime" && <div className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-leaf-600">✓ ลงเวลาเรียบร้อยแล้ว</div>}
        </div>
      </div>
      <div className="flex items-center gap-1.5 border-t border-line bg-[#f8fbfd] px-5 py-2.5 text-xs text-ink-3">
        <MapPin size={14} />
        {me.anywhere ? "คุณลงเวลาได้ทุกที่ (บันทึกพิกัดทุกครั้ง)" : me.sites.length ? `ลงเวลาได้ที่ ${siteKinds(me.sites).join(" · ")}` : "ยังไม่ได้ตั้งจุดลงเวลา"}
      </div>
      {p.sheet}
      {detail && <DaySheet ctx={ctx} day={me.today} onClose={() => setDetail(false)} />}
    </div>
  );
}

const DOT: Record<string, string> = { ontime: "bg-leaf-500", late: "bg-amber-500", absent: "bg-rose-500", leave: "bg-violet-500", off: "bg-sky-400", future: "bg-transparent ring-1 ring-line", "nopunch-today": "bg-brand-500", pending: "bg-amber-300" };
const LABEL: Record<string, string> = { ontime: "ตรงเวลา", late: "สาย", absent: "ไม่พบเวลาเข้า", leave: "ลา", off: "วันหยุด", future: "", "nopunch-today": "ยังไม่ลงเวลา", pending: "รอแก้เวลา" };

export function Attendance(ctx: Ctx) {
  const { me } = ctx;
  const clock = useClock(me);
  const t = today(me, clock.hhmm);
  const [day, setDay] = useState<string | null>(null), [cal, setCal] = useState(false);
  const monday = addDays(me.today, -((dow(me.today) + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  /* ประวัติแสดงทีละรอบเงินเดือน · back = ย้อนหลังกี่รอบ (0 = รอบปัจจุบัน) */
  const [back, setBack] = useState(0);
  const pk = shiftPeriod(periodOf(me.today, me.cutoff), -back);
  const range = periodRange(pk, me.cutoff);
  const hired = me.emp?.start || me.startDate;
  const canBack = back < 12 && (!hired || range.start > hired);
  // me() ส่งเวลาสแกนย้อนหลัง 62 วัน รอบที่เก่ากว่านั้นต้องขอเพิ่ม
  const old = range.start < addDays(me.today, -62);
  const [loaded, setLoaded] = useState<Record<string, History | string>>({});
  const extra = loaded[pk];
  useEffect(() => {
    if (!old || typeof extra === "object") return;
    let live = true;
    api.history(pk).then((h) => live && setLoaded((x) => ({ ...x, [pk]: h })))
      .catch((e) => live && setLoaded((x) => ({ ...x, [pk]: /ess_history/.test(friendly(e)) ? "ยังดูย้อนหลังรอบนี้ไม่ได้" : friendly(e) })));
    return () => { live = false; };
  }, [pk, old]);
  const view: Me = old && typeof extra === "object" ? { ...me, punches: extra.punches, roster: { ...me.roster, ...extra.roster } } : me;
  const waiting = old && typeof extra !== "object";
  const history = waiting ? [] : daysBetween(range.start, range.end < me.today ? range.end : me.today).reverse();
  const sum = history.reduce((a, d) => { const s = dayStatus(view, d).status; a[s] = (a[s] || 0) + 1; return a; }, {} as Record<string, number>);
  // วันหยุด (ประจำสัปดาห์/นักขัตฤกษ์) แสดงในรายการด้วย · ไม่แสดงวันก่อนเริ่มงาน
  const startD = me.emp?.start || me.startDate;
  const shown = history.filter((d) => (!startD || d >= startD) && (dayStatus(view, d).status !== "off" || me.holidays.some((h) => h.date === d) || dayShift(view, d) !== null || dayTimes(view, d).in));
  const holName = (d: string) => me.holidays.find((h) => h.date === d)?.name;

  return (
    <>
      <Header title="Attendance" sub="ลงเวลาเข้า-ออกงาน และดูประวัติการทำงาน" />
      <main className="mx-auto -mt-12 max-w-md space-y-4 px-4">
        <PunchCard {...ctx} />

        <section className="card p-5">
          <h2 className="mb-3 font-display font-semibold">สรุปวันนี้</h2>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["เวลาทำงาน", t.io.in ? hm(t.worked) : "–"], ["สถานะ", LABEL[t.st.status] || "–"], ["สแกน", `${t.list.length} ครั้ง`]].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-canvas px-2 py-3"><div className="text-xs text-ink-3">{k}</div><div className="mt-1 text-sm font-semibold">{v}</div></div>
            ))}
          </div>
        </section>

        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display font-semibold">สัปดาห์นี้</h2><button className="flex items-center gap-1 text-xs font-medium text-brand-600" onClick={() => setCal(true)}><CalendarDays size={14} />ปฏิทินกะของฉัน</button></div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {week.map((d) => {
              const s = dayStatus(me, d).status, on = d === me.today;
              return (
                <button key={d} onClick={() => d <= me.today && setDay(d)} className={`rounded-2xl py-2 ${on ? "bg-brand-600 text-white" : s === "off" ? "bg-sky-50 hover:bg-sky-100" : "hover:bg-canvas"}`}>
                  <div className={`text-[11px] ${on ? "text-white/80" : s === "off" ? "text-sky-700" : "text-ink-3"}`}>{TH_DOW_S[dow(d)]}</div>
                  <div className={`font-semibold ${!on && s === "off" ? "text-sky-700" : ""}`}>{+d.slice(8)}</div>
                  <div className={`mx-auto mt-1 h-1.5 w-1.5 rounded-full ${on ? "bg-white" : DOT[s]}`} />
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-3">
            {["ontime", "late", "absent", "leave", "off"].map((k) => <span key={k} className="inline-flex items-center gap-1"><i className={`h-2 w-2 rounded-full ${DOT[k]}`} />{LABEL[k]}</span>)}
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <button className="card flex items-center gap-3 p-4 text-left" onClick={() => ctx.go("leave", { new: "ADJ" })}><span className="rounded-xl bg-amber-50 p-2 text-amber-600"><ClipboardEdit size={20} /></span><span className="text-sm font-semibold">ขอแก้ไขเวลา<br /><span className="text-xs font-normal text-ink-3">ลืมสแกน / นอกพื้นที่</span></span></button>
          <button className="card flex items-center gap-3 p-4 text-left" onClick={() => ctx.go("leave", { new: "OT" })}><span className="rounded-xl bg-violet-50 p-2 text-violet-600"><Timer size={20} /></span><span className="text-sm font-semibold">ขอทำ OT<br /><span className="text-xs font-normal text-ink-3">ล่วงเวลา</span></span></button>
        </div>

        <section className="card p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-display font-semibold">ประวัติการลงเวลา</h2>
            {!waiting && <span className="text-xs text-ink-3">สาย {sum.late || 0} · ขาดเวลา {sum.absent || 0}</span>}
          </div>
          <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl bg-canvas p-1.5">
            <button aria-label="รอบก่อนหน้า" className="rounded-xl p-2 text-brand-600 hover:bg-white disabled:opacity-30" disabled={!canBack} onClick={() => setBack(back + 1)}><ChevronLeft size={18} /></button>
            <div className="text-center">
              <div className="text-sm font-semibold">{thDate(range.start, range.start.slice(0, 4) !== range.end.slice(0, 4))} – {thDate(range.end)}</div>
              <div className="text-[11px] text-ink-3">{back === 0 ? "รอบปัจจุบัน" : `ย้อนหลัง ${back} รอบ`}</div>
            </div>
            <button aria-label="รอบถัดไป" className="rounded-xl p-2 text-brand-600 hover:bg-white disabled:opacity-30" disabled={back === 0} onClick={() => setBack(back - 1)}><ChevronRight size={18} /></button>
          </div>
          {waiting && <p className="py-4 text-center text-sm text-ink-3">{typeof extra === "string" ? extra : "กำลังโหลด…"}</p>}
          {!waiting && !shown.length && <p className="py-4 text-center text-sm text-ink-3">ไม่มีประวัติในรอบนี้</p>}
          <ul className="divide-y divide-line">
            {shown.map((d) => {
              const st = dayStatus(view, d), io = dayTimes(view, d), issue = dayIssue(view, d);
              return (
                <li key={d}>
                  <button className={`flex w-full items-center gap-3 py-2.5 text-left ${issue && !issue.waiting ? "-mx-2 rounded-xl bg-rose-50 px-2" : st.status === "off" ? "-mx-2 rounded-xl border-l-4 border-sky-400 bg-sky-50 px-2" : ""}`} style={(issue && !issue.waiting) || st.status === "off" ? { width: "calc(100% + 1rem)" } : undefined} onClick={() => setDay(d)}>
                    <div className="w-12 shrink-0 text-center"><div className={`text-[11px] ${st.status === "off" ? "text-sky-700" : "text-ink-3"}`}>{TH_DOW_S[dow(d)]}</div><div className={`font-semibold ${st.status === "off" ? "text-sky-700" : ""}`}>{+d.slice(8)}</div><div className="text-[10px] text-ink-3">{TH_MONTH[+d.slice(5, 7) - 1]}</div></div>
                    <div className="flex-1">
                      <div className="flex gap-4 text-sm tabular-nums">
                        <span className="inline-flex items-center gap-1"><LogIn size={14} className="text-leaf-600" />{io.in ?? "--:--"}</span>
                        <span className="inline-flex items-center gap-1"><LogOut size={14} className="text-brand-600" />{io.out ?? "--:--"}</span>
                      </div>
                      {st.shift && <div className="mt-0.5 text-[11px] text-ink-3">กะ {st.shift.name || st.shift.code}{st.shift.start ? ` ${st.shift.start}–${st.shift.end}` : ""}</div>}
                    </div>
                    {issue ? <span className={`text-right text-xs font-semibold ${issue.waiting ? "text-amber-600" : "text-rose-600"}`}>{issue.label}{!issue.waiting && <span className="block text-[10px] font-normal">แตะเพื่อแก้/ลา</span>}</span>
                      : <span className="inline-flex items-center gap-1.5 text-xs text-ink-2"><i className={`h-2 w-2 rounded-full ${DOT[st.status]}`} />{st.status === "off" ? <b className="text-sky-700">{holName(d) ? `วันหยุด · ${holName(d)}` : "วันหยุด"}</b> : LABEL[st.status]}{st.status === "late" ? ` ${st.lateMin}น.` : ""}{st.status === "off" && io.in && <b className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-700">ทำงานวันหยุด</b>}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </main>

      {cal && <ShiftCalendar ctx={ctx} onClose={() => setCal(false)} />}
      {day && <DaySheet ctx={ctx} day={day} view={view} onClose={() => setDay(null)} />}
    </>
  );
}
