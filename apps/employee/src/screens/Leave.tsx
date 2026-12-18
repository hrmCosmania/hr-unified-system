import { useMemo, useState } from "react";
import { CalendarDays, ClipboardEdit, Inbox, Plus, Repeat, Timer } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly } from "../lib/api";
import { addDays, balances, dayCode, dayShift, fmtDays, leaveDays, lockedOn, reqTitle, reqWhen, thDate, type Req, type ReqKind } from "../lib/logic";
import { Empty, Header, Label, Pill, Sheet, useToast } from "../ui";
import { PhotoGallery, PhotoPicker, type Shot } from "../photos";

const KINDS: { k: ReqKind; label: string; icon: typeof Plus }[] = [
  { k: "LEAVE", label: "ลา", icon: CalendarDays },
  { k: "OT", label: "OT", icon: Timer },
  { k: "ADJ", label: "แก้เวลา", icon: ClipboardEdit },
  { k: "SHIFT", label: "เปลี่ยนกะ", icon: Repeat },
];
const COLORS = [
  "bg-gradient-to-br from-cyan-50 to-sky-50 border-cyan-100",
  "bg-gradient-to-br from-blue-50 to-indigo-50 border-blue-100",
  "bg-gradient-to-br from-rose-50 to-pink-50 border-rose-100",
  "bg-gradient-to-br from-violet-50 to-purple-50 border-violet-100",
  "bg-gradient-to-br from-amber-50 to-orange-50 border-amber-100",
  "bg-gradient-to-br from-slate-50 to-slate-100 border-slate-200",
];

function Compose({ ctx, kind: k0, date: d0, edit, amend, onClose }: { ctx: Ctx; kind: ReqKind; date?: string; edit?: Req; amend?: boolean; onClose: () => void }) {
  const { me } = ctx;
  const toast = useToast();
  const [kind, setKind] = useState<ReqKind>(k0);
  const firstType = me.leaveTypes[0]?.code || "";
  const [f, setF] = useState({ leaveType: firstType, date: d0 || (k0 === "LEAVE" ? addDays(me.today, 1) : me.today), dateTo: "", part: "FULL", lvStart: "", lvEnd: "", start: "", end: "", inT: "", outT: "", reason: "", date2: "", shift: "", mode: "swap",
    /* แก้ไขคำขอเดิม: ใส่ค่าเดิมลงฟอร์ม */
    ...(edit ? { leaveType: edit.leaveType || firstType, date: edit.date, dateTo: edit.dateTo && edit.dateTo !== edit.date ? edit.dateTo : "", part: edit.part || "FULL", lvStart: edit.lvStart || "", lvEnd: edit.lvEnd || "",
      start: edit.otStart?.slice(11, 16) || "", end: edit.otEnd?.slice(11, 16) || "", inT: edit.adjIn?.slice(11, 16) || "", outT: edit.adjOut?.slice(11, 16) || "", reason: edit.reason || "" } : {}) });
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [why, setWhy] = useState("");
  const [shots, setShots] = useState<Shot[]>([]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const to = f.dateTo && f.dateTo >= f.date ? f.dateTo : f.date;
  const ltype = me.leaveTypes.find((t) => t.code === f.leaveType);
  const days = kind === "LEAVE" && f.date ? leaveDays(me, { date: f.date, dateTo: to, part: f.part as Req["part"], lvStart: f.lvStart, lvEnd: f.lvEnd }, ltype?.calendar) : 0;
  const bal = balances(me).find((b) => b.type.code === f.leaveType);
  const min = addDays(me.today, -90);
  /* เปลี่ยนกะ: swap = หยุดวัน date แล้วมาทำงานวัน date2 แทน · change = เปลี่ยนกะของวันเดียว */
  const choices = me.shifts.filter((s) => (s.type || "WORK") !== "HOLIDAY");
  const offCode = me.shifts.find((s) => s.type === "OFF")?.code || "";
  const workCode = me.shifts.some((s) => s.code === me.emp?.shift) ? me.emp!.shift! : choices.find((s) => (s.type || "WORK") === "WORK")?.code || "";
  const nameOf = (c: string) => choices.find((s) => s.code === c)?.name || c || "-";
  const current = (d: string) => (d ? nameOf(dayCode(me, d)) : "-");
  const curFull = (d: string) => { const sh = d ? dayShift(me, d) : null; return sh ? `${sh.name || sh.code}${sh.start && (sh.type || "WORK") === "WORK" ? ` · ${sh.start}–${sh.end} น.` : ""}` : "ยังไม่มีตารางกะ"; };
  const oldBox = (d: string, label: string) => d ? <div className="rounded-2xl border border-line bg-canvas px-4 py-2.5 text-sm"><span className="text-ink-3">{label} {thDate(d)}:</span> <b>{curFull(d)}</b></div> : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (lockedOn(me, f.date)) return setErr("รอบเงินเดือนของวันที่นี้ปิดแล้ว ยื่นผ่านแอพไม่ได้ — ติดต่อฝ่ายบุคคล");
    if (kind === "LEAVE" && f.date === to && f.part === "HOUR" && (!f.lvStart || !f.lvEnd)) return setErr("ระบุเวลาที่ลา (ตั้งแต่–ถึง)");
    if (kind === "LEAVE" && !days) return setErr(f.part === "HOUR" && f.date === to ? "ช่วงเวลาที่ลาไม่ตรงกับเวลาทำงานของกะ" : "ช่วงวันที่เลือกไม่มีวันทำงาน");
    if (kind === "ADJ" && !f.inT && !f.outT) return setErr("ใส่เวลาเข้าหรือเวลาออกอย่างน้อย 1 ช่อง");
    if (kind === "SHIFT") {
      if (f.mode === "swap" && !offCode) return setErr("ฝ่ายบุคคลยังไม่ได้ตั้งรหัสวันหยุด — แจ้ง HR");
      if (f.mode === "swap" && (!f.date2 || f.date2 === f.date)) return setErr("เลือกวันที่จะมาทำงานแทน (คนละวันกับวันที่หยุด)");
      if (f.mode === "change" && !f.shift) return setErr("เลือกกะใหม่");
      if (f.date2 && lockedOn(me, f.date2)) return setErr("รอบเงินเดือนของวันที่สลับปิดแล้ว — ติดต่อฝ่ายบุคคล");
    }
    if (kind !== "LEAVE" && !f.reason.trim()) return setErr("กรุณาระบุเหตุผล");
    if (amend && !why.trim()) return setErr("กรุณาระบุเหตุผลที่ขอแก้ไข");
    setBusy(true);
    try {
      const files = shots.map((x) => x.path);
      const data = kind === "LEAVE" ? { date: f.date, dateTo: to, leaveType: f.leaveType, part: f.date === to ? f.part : "FULL", ...(f.date === to && f.part === "HOUR" ? { lvStart: f.lvStart, lvEnd: f.lvEnd } : {}), reason: f.reason, files }
        : kind === "OT" ? { date: f.date, start: f.start, end: f.end, reason: f.reason, files }
        : kind === "ADJ" ? { date: f.date, inT: f.inT, outT: f.outT, reason: f.reason, files }
        : f.mode === "swap" ? { date: f.date, shift: offCode, date2: f.date2, shift2: workCode, reason: f.reason, files }
        : { date: f.date, shift: f.shift, reason: f.reason, files };
      if (edit && amend) {
        const r = await api.amend(edit.id, "EDIT", data, why.trim());
        if ("conflict" in r) { toast("คำขอนี้เปลี่ยนสถานะแล้ว ขอแก้ไขไม่ได้", "bad"); await ctx.reload(); onClose(); setBusy(false); return; }
        toast(`ส่งคำขอแก้ไข ${edit.id} แล้ว — รอ${me.manager ? " " + me.manager.name + " " : "หัวหน้า"}อนุมัติ`);
      } else if (edit) {
        const r = await api.edit(edit.id, kind, data);
        if ("conflict" in r) { toast("คำขอนี้ถูกพิจารณาแล้ว แก้ไขไม่ได้", "bad"); await ctx.reload(); onClose(); setBusy(false); return; }
        toast(`แก้ไขแล้ว (${r.id}) — รอ${me.manager ? " " + me.manager.name + " " : "หัวหน้า"}อนุมัติอีกครั้ง`);
      } else {
        const r = await api.request(kind, data);
        toast(`ส่งคำขอ ${r.id} แล้ว — รอ${me.manager ? " " + me.manager.name + " " : "หัวหน้า"}อนุมัติ`);
      }
      await ctx.reload();
      onClose();
    } catch (x) { setErr(friendly(x)); }
    setBusy(false);
  };

  return (
    <Sheet title={edit ? `${amend ? "ขอแก้ไข" : "แก้ไขคำขอ"} ${edit.id}` : "ยื่นคำขอ"} onClose={onClose}>
      {edit && !amend && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">คำขอเดิมจะถูกยกเลิกและส่งฉบับที่แก้ไขให้หัวหน้าอนุมัติใหม่ · รูปที่แนบไว้เดิมยังอยู่ (เลือกรูปใหม่เพื่อแทนที่)</p>}
      {amend && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">คำขอเดิมยังมีผลอยู่จนกว่าหัวหน้าจะอนุมัติการแก้ไข — เมื่ออนุมัติแล้วระบบจะใช้ฉบับใหม่แทนทันที</p>}
      {!edit && <div className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-canvas p-1">
        {KINDS.map(({ k, label, icon: I }) => (
          <button key={k} type="button" onClick={() => { setKind(k); setErr(""); }} className={`flex flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-xl py-2 text-xs font-semibold ${kind === k ? "bg-white text-brand-600 shadow-sm" : "text-ink-3"}`}><I size={16} />{label}</button>
        ))}
      </div>}
      <form onSubmit={submit} className="space-y-4 pb-4">
        {kind === "LEAVE" && (
          <>
            <label className="block"><Label>ประเภทการลา</Label>
              <select className="field" value={f.leaveType} onChange={set("leaveType")}>
                {me.leaveTypes.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
              </select>
              {bal && <span className="mt-1 block text-xs text-ink-3">คงเหลือ {fmtDays(bal.left)} วัน (สิทธิ์ {fmtDays(bal.quota)} · ใช้ {fmtDays(bal.used)}{bal.pending ? ` · รออนุมัติ ${fmtDays(bal.pending)}` : ""})</span>}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><Label>ตั้งแต่</Label><input type="date" className="field" min={min} value={f.date} onChange={set("date")} required /></label>
              <label className="block"><Label>ถึง</Label><input type="date" className="field" min={f.date} value={to} onChange={set("dateTo")} /></label>
            </div>
            {f.date === to && (
              <div className="grid grid-cols-4 gap-1 rounded-2xl bg-canvas p-1 text-sm">
                {[["FULL", "เต็มวัน"], ["AM", "ครึ่งเช้า"], ["PM", "ครึ่งบ่าย"], ["HOUR", "ชั่วโมง"]].map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setF({ ...f, part: v })} className={`rounded-xl py-1.5 font-medium ${f.part === v ? "bg-white text-brand-600 shadow-sm" : "text-ink-3"}`}>{l}</button>
                ))}
              </div>
            )}
            {f.date === to && f.part === "HOUR" && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><Label>ลาตั้งแต่เวลา</Label><input type="time" className="field" value={f.lvStart} onChange={set("lvStart")} required /></label>
                <label className="block"><Label>ถึงเวลา</Label><input type="time" className="field" value={f.lvEnd} onChange={set("lvEnd")} required /></label>
              </div>
            )}
            <div className={`rounded-2xl px-4 py-3 text-sm ${bal && days > bal.left && bal.quota ? "bg-amber-50 text-amber-800" : "bg-brand-50 text-brand-600"}`}>
              รวม <b>{fmtDays(days)}</b> {f.part === "HOUR" && f.date === to ? `วัน (${fmtDays(days * 8)} ชม.)` : ltype?.calendar ? "วัน (นับรวมวันหยุด)" : "วันทำงาน"}{bal && bal.quota > 0 && days > bal.left ? " — เกินสิทธิ์คงเหลือ หัวหน้า/ฝ่ายบุคคลจะพิจารณา" : ""}
            </div>
          </>
        )}
        {kind === "OT" && (
          <>
            <label className="block"><Label>วันที่</Label><input type="date" className="field" min={min} value={f.date} onChange={set("date")} required /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><Label>เริ่ม</Label><input type="time" className="field" value={f.start} onChange={set("start")} required /></label>
              <label className="block"><Label hint={f.start && f.end && f.end <= f.start ? "(วันถัดไป)" : ""}>ถึง</Label><input type="time" className="field" value={f.end} onChange={set("end")} required /></label>
            </div>
          </>
        )}
        {kind === "ADJ" && (
          <>
            <label className="block"><Label>วันที่ต้องการแก้</Label><input type="date" className="field" min={min} max={me.today} value={f.date} onChange={set("date")} required /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><Label>เวลาเข้า</Label><input type="time" className="field" value={f.inT} onChange={set("inT")} /></label>
              <label className="block"><Label>เวลาออก</Label><input type="time" className="field" value={f.outT} onChange={set("outT")} /></label>
            </div>
          </>
        )}
        {kind === "SHIFT" && (
          <>
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-canvas p-1 text-sm">
              {[["swap", "สลับวันหยุด"], ["change", "เปลี่ยนกะ 1 วัน"]].map(([v, l]) => (
                <button key={v} type="button" onClick={() => { setF({ ...f, mode: v }); setErr(""); }} className={`rounded-xl py-1.5 font-medium ${f.mode === v ? "bg-white text-brand-600 shadow-sm" : "text-ink-3"}`}>{l}</button>
              ))}
            </div>
            {f.mode === "swap" ? (
              <>
                <label className="block"><Label hint={`(ตอนนี้: ${current(f.date)})`}>วันที่ขอหยุด</Label><input type="date" className="field" min={min} value={f.date} onChange={set("date")} required /></label>
                {oldBox(f.date, "กะเดิมวันที่ขอหยุด")}
                <label className="block"><Label hint={f.date2 ? `(ตอนนี้: ${current(f.date2)})` : ""}>วันที่จะมาทำงานแทน</Label><input type="date" className="field" min={min} value={f.date2} onChange={set("date2")} /></label>
                {oldBox(f.date2, "กะเดิมวันที่มาแทน")}
                <div className="rounded-2xl bg-brand-50 px-4 py-3 text-sm text-brand-600">เมื่ออนุมัติ: วันแรกเป็นวันหยุด · วันที่สองเป็น {nameOf(workCode)}</div>
              </>
            ) : (
              <>
                <label className="block"><Label hint={`(ตอนนี้: ${current(f.date)})`}>วันที่</Label><input type="date" className="field" min={min} value={f.date} onChange={set("date")} required /></label>
                {oldBox(f.date, "กะเดิมวันที่")}
                <label className="block"><Label>กะใหม่</Label>
                  <select className="field" value={f.shift} onChange={set("shift")}>
                    <option value="">— เลือกกะ —</option>
                    {choices.map((s) => <option key={s.code} value={s.code}>{s.name || s.code}{s.start ? ` (${s.start}–${s.end})` : ""}</option>)}
                  </select>
                </label>
              </>
            )}
          </>
        )}
        {amend && <label className="block"><Label>เหตุผลที่ขอแก้ไข</Label><textarea className="field min-h-16" maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="เช่น ทำงานเกินเวลาที่ยื่นไว้ / เปลี่ยนวันลา" /></label>}
        <label className="block"><Label hint={kind === "LEAVE" ? "(ไม่บังคับ)" : ""}>เหตุผล</Label>
          <textarea className="field min-h-20" maxLength={500} value={f.reason} onChange={set("reason")} placeholder={kind === "ADJ" ? "เช่น ลืมสแกน / GPS ไม่ขึ้น" : kind === "SHIFT" ? "เช่น สลับวันหยุดกับเพื่อน / ห้างมีโปรโมชั่น" : ""} /></label>
        <div><Label hint="(ไม่บังคับ)">แนบรูปประกอบ</Label><PhotoPicker code={me.code} value={shots} onChange={setShots} disabled={busy} /></div>
        {err && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "กำลังส่ง…" : amend ? "ส่งคำขอแก้ไข" : edit ? "บันทึกการแก้ไข" : `ส่งคำขอ${me.manager ? " ให้ " + me.manager.name : ""}`}</button>
        {!me.manager && <p className="text-center text-xs text-amber-700">ยังไม่ได้กำหนดหัวหน้าในฐานข้อมูลพนักงาน — คำขอจะไปที่ฝ่ายบุคคล</p>}
      </form>
    </Sheet>
  );
}

export function RequestRow({ r, ctx, onOpen }: { r: Req; ctx: Ctx; onOpen?: () => void }) {
  const I = r.kind === "LEAVE" ? CalendarDays : r.kind === "OT" ? Timer : r.kind === "SHIFT" ? Repeat : ClipboardEdit;
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3 py-3 text-left">
      <span className={`rounded-xl p-2 ${r.kind === "LEAVE" ? "bg-sky-50 text-sky-600" : r.kind === "OT" ? "bg-violet-50 text-violet-600" : "bg-amber-50 text-amber-600"}`}><I size={18} /></span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{reqTitle(r, ctx.me.leaveTypes)}</span><span className="block truncate text-xs text-ink-3">{reqWhen(r, ctx.me)}</span></span>
      <Pill status={r.status} />
    </button>
  );
}

export function Leave(ctx: Ctx & { compose: ReqKind | null; composeDate?: string; setCompose: (k: ReqKind | null) => void }) {
  const { me, compose, composeDate, setCompose } = ctx;
  const toast = useToast();
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "APPROVED" | "OTHER">("ALL");
  const [open, setOpen] = useState<Req | null>(null);
  const [busy, setBusy] = useState(false);
  const bal = useMemo(() => balances(me).filter((b) => b.quota > 0 || b.used > 0 || b.pending > 0), [me]);
  const mine = me.requests.filter((r) => !r.replacedBy);
  const [editing, setEditing] = useState<Req | null>(null), [amending, setAmending] = useState<Req | null>(null), [cxl, setCxl] = useState(false), [cxlWhy, setCxlWhy] = useState("");
  const list = mine.filter((r) => filter === "ALL" || (filter === "OTHER" ? r.status === "REJECTED" || r.status === "CANCELLED" : r.status === filter));
  const cancel = async (r: Req) => {
    if (!confirm(`ยกเลิกคำขอ ${r.id}?`)) return;
    setBusy(true);
    try {
      const x = await api.cancel(r.id);
      if (x.conflict) toast("คำขอนี้ถูกพิจารณาแล้ว ยกเลิกไม่ได้", "bad"); else toast("ยกเลิกคำขอแล้ว");
      await ctx.reload(); setOpen(null);
    } catch (e) { toast(friendly(e), "bad"); }
    setBusy(false);
  };

  const amendCancel = async (r: Req) => {
    setBusy(true);
    try { const x = await api.amendCancel(r.id); toast(x.conflict ? "ไม่มีคำขอแก้ไขที่รออยู่" : "ถอนคำขอแก้ไขแล้ว"); await ctx.reload(); setOpen(null); } catch (e) { toast(friendly(e), "bad"); }
    setBusy(false);
  };
  const amendCxl = async (r: Req) => {
    if (!cxlWhy.trim()) return toast("กรุณาระบุเหตุผลที่ขอยกเลิก", "bad");
    setBusy(true);
    try {
      const x = await api.amend(r.id, "CANCEL", {}, cxlWhy.trim());
      if ("conflict" in x) toast("คำขอนี้เปลี่ยนสถานะแล้ว", "bad"); else toast("ส่งคำขอยกเลิกแล้ว — รอหัวหน้าอนุมัติ");
      await ctx.reload(); setOpen(null); setCxl(false); setCxlWhy("");
    } catch (e) { toast(friendly(e), "bad"); }
    setBusy(false);
  };

  return (
    <>
      <Header title="Leave Management" sub={`จัดการวันลาและติดตามสถานะคำร้อง · ปี ${+me.today.slice(0, 4) + 543}`} />
      <main className="mx-auto -mt-12 max-w-md space-y-4 px-4">
        {/* แถบเลื่อนซ้าย-ขวา: การ์ดขนาดคงที่ (กว้าง 106px พอดี 3 ใบ) ประเภทลาเพิ่มในอนาคตก็เลื่อนดูได้ · ถ้าไม่เกินจอจัดกึ่งกลาง */}
        <section className="-mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ justifyContent: "safe center" }}>
          {bal.map((b, i) => {
            const pct = b.quota ? Math.max(0, Math.min(1, b.left / b.quota)) : 0, R = 26, C = 2 * Math.PI * R;
            return (
              <div key={b.type.code} className={`flex w-[106px] shrink-0 snap-start flex-col items-center rounded-[1.35rem] border px-2 py-3.5 text-center shadow-sm ${COLORS[i % COLORS.length]}`}>
                <div className="w-full truncate text-[13px] font-semibold text-navy-800">{b.type.name}</div>
                <div className="relative mt-2 h-[68px] w-[68px]">
                  <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90" aria-hidden>
                    <circle cx="32" cy="32" r={R} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="7" />
                    <circle cx="32" cy="32" r={R} fill="none" stroke="url(#leave-ring)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${C * pct} ${C}`} />
                    <defs><linearGradient id="leave-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1d9bd1" /><stop offset="1" stopColor="#48c9c7" /></linearGradient></defs>
                  </svg>
                  <span className="absolute inset-0 grid place-items-center font-display text-[1.45rem] font-semibold leading-none text-navy-900">{fmtDays(b.left)}</span>
                </div>
                <div className="mt-1.5 text-[11px] font-medium text-ink-3">วันคงเหลือ</div>
                <div className="mt-2 w-full border-t border-white/80 pt-2 text-[11px] leading-snug text-ink-2">
                  <div>สิทธิ์ {fmtDays(b.quota)} · ใช้ {fmtDays(b.used)}</div>
                  <div className={b.pending ? "font-semibold text-amber-600" : "invisible"}>รอ {fmtDays(b.pending || 0)}</div>
                </div>
              </div>
            );
          })}
          {!bal.length && <div className="card w-full p-4 text-sm text-ink-3">ยังไม่มีข้อมูลสิทธิ์การลา</div>}
        </section>

        <button className="btn btn-primary w-full rounded-[1.2rem] py-4 text-base" onClick={() => setCompose("LEAVE")}><Plus size={20} />ยื่นคำร้องขอลา / OT / แก้เวลา / เปลี่ยนกะ</button>

        <section className="card p-5">
          <div className="mb-2 flex items-center justify-between"><h2 className="font-display font-semibold">คำขอของฉัน</h2><span className="text-xs text-ink-3">{mine.length} รายการ</span></div>
          <div className="mb-1 flex flex-wrap gap-1.5 text-xs">
            {([["ALL", "ทั้งหมด"], ["PENDING", "รออนุมัติ"], ["APPROVED", "อนุมัติ"], ["OTHER", "ไม่อนุมัติ/ยกเลิก"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} className={`shrink-0 rounded-full px-3 py-1.5 font-medium ${filter === k ? "bg-navy-800 text-white" : "bg-canvas text-ink-2"}`}>{l}{k === "PENDING" ? ` (${me.requests.filter((r) => r.status === "PENDING").length})` : ""}</button>
            ))}
          </div>
          {list.length ? <ul className="divide-y divide-line">{list.map((r) => <li key={r.id}><RequestRow r={r} ctx={ctx} onOpen={() => setOpen(r)} /></li>)}</ul> : <Empty icon={<Inbox size={22} />} text="ไม่มีคำขอ" />}
        </section>
      </main>

      {compose && <Compose ctx={ctx} kind={compose} date={composeDate} onClose={() => setCompose(null)} />}
      {amending && <Compose ctx={ctx} kind={amending.kind} edit={amending} amend onClose={() => setAmending(null)} />}
      {editing && <Compose ctx={ctx} kind={editing.kind} edit={editing} onClose={() => setEditing(null)} />}
      {open && (
        <Sheet title={`${reqTitle(open, me.leaveTypes)} · ${open.id}`} onClose={() => setOpen(null)}>
          <dl className="mb-5 grid grid-cols-[6rem_1fr] gap-y-2.5 text-sm">
            <dt className="text-ink-3">สถานะ</dt><dd><Pill status={open.status} /></dd>
            <dt className="text-ink-3">วันที่/เวลา</dt><dd>{reqWhen(open, me)}</dd>
            {open.reason && <><dt className="text-ink-3">เหตุผล</dt><dd>{open.reason}</dd></>}
            {!!open.files?.length && <><dt className="text-ink-3">รูปแนบ</dt><dd><PhotoGallery paths={open.files} /></dd></>}
            {open.createdAt && <><dt className="text-ink-3">ยื่นเมื่อ</dt><dd>{thDate(open.createdAt.slice(0, 10))} {new Date(open.createdAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" })}</dd></>}
            {open.decidedBy && <><dt className="text-ink-3">ผู้พิจารณา</dt><dd>{open.decidedBy}{open.decideNote ? ` — “${open.decideNote}”` : ""}</dd></>}
          </dl>
          {open.status === "PENDING" && ["LEAVE", "OT", "ADJ"].includes(open.kind) && <button className="btn btn-primary mb-3 w-full" disabled={busy} onClick={() => { setEditing(open); setOpen(null); }}>แก้ไขคำขอนี้</button>}
          {open.status === "APPROVED" && open.amend && (
            <div className={`mb-4 rounded-2xl px-4 py-3 text-sm ${open.amend.status === "PENDING" ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-700"}`}>
              <div className="font-semibold">{open.amend.status === "PENDING" ? `รอหัวหน้าอนุมัติการ${open.amend.type === "EDIT" ? "แก้ไข" : "ยกเลิก"}` : `หัวหน้าไม่อนุมัติการ${open.amend.type === "EDIT" ? "แก้ไข" : "ยกเลิก"}`}</div>
              <div className="text-xs">เหตุผล: {open.amend.reason}{open.amend.status === "REJECTED" && open.amend.decideNote ? ` · หัวหน้า: “${open.amend.decideNote}”` : ""}</div>
              {open.amend.status === "PENDING" && <div className="mt-1 text-xs">คำขอเดิมยังมีผลอยู่จนกว่าจะอนุมัติ</div>}
            </div>
          )}
          {open.status === "APPROVED" && open.amend?.status === "PENDING" && <button className="btn mb-4 w-full bg-canvas text-ink-2" disabled={busy} onClick={() => amendCancel(open)}>ถอนคำขอแก้ไข/ยกเลิก</button>}
          {open.status === "APPROVED" && open.amend?.status !== "PENDING" && ["LEAVE", "OT", "ADJ"].includes(open.kind) && open.src !== "humansoft" && (
            cxl ? (
              <div className="mb-4 space-y-2">
                <label className="block"><Label>เหตุผลที่ขอยกเลิก</Label><textarea className="field min-h-16" maxLength={500} value={cxlWhy} onChange={(e) => setCxlWhy(e.target.value)} /></label>
                <div className="grid grid-cols-2 gap-2"><button className="btn bg-canvas text-ink-2" onClick={() => setCxl(false)}>กลับ</button><button className="btn bg-rose-600 text-white" disabled={busy} onClick={() => amendCxl(open)}>ส่งขอยกเลิก</button></div>
              </div>
            ) : (
              <div className="mb-4 grid grid-cols-2 gap-2">
                <button className="btn btn-primary" disabled={busy} onClick={() => { setAmending(open); setOpen(null); }}>ขอแก้ไข</button>
                <button className="btn bg-rose-50 text-rose-700" disabled={busy} onClick={() => setCxl(true)}>ขอยกเลิก</button>
              </div>
            )
          )}
          {open.status === "PENDING" && <button className="btn mb-4 w-full bg-rose-50 text-rose-700" disabled={busy} onClick={() => cancel(open)}>ยกเลิกคำขอนี้</button>}
        </Sheet>
      )}
    </>
  );
}
