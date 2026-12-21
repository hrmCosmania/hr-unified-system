import { useCallback, useEffect, useState } from "react";
import { Check, Inbox, Plus, X } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly, type Manpower as Mp, type MpInput, type MpStatus } from "../lib/api";
import { thDate } from "../lib/logic";
import { Empty, Header, Label, Sheet, Spinner, useToast } from "../ui";

const ST: Record<MpStatus, [string, string]> = {
  PENDING_SUP: ["รอหัวหน้าอนุมัติ", "bg-amber-50 text-amber-700"],
  PENDING_HR: ["รอ HR", "bg-sky-50 text-sky-700"],
  CONVERTED: ["เปิดรับสมัครแล้ว", "bg-emerald-50 text-emerald-700"],
  REJECTED: ["ไม่อนุมัติ", "bg-rose-50 text-rose-700"],
  CANCELLED: ["ยกเลิก", "bg-slate-100 text-slate-500"],
};
const TYPES = ["Full-time", "Part-time", "สัญญาจ้างชั่วคราว", "ฝึกงาน"];
const REASONS = ["ทดแทนพนักงานเดิม", "เพิ่มอัตรากำลัง", "ตำแหน่งใหม่", "โครงการ/ชั่วคราว"];
const PRIORITY = ["ปกติ", "ด่วน"];

const Pill = ({ s }: { s: MpStatus }) => <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${ST[s][1]}`}>{ST[s][0]}</span>;

function Detail({ r }: { r: Mp }) {
  const row = (k: string, v?: string | number | null) => v ? <div className="flex gap-3 text-sm"><span className="w-24 shrink-0 text-ink-3">{k}</span><span className="whitespace-pre-line text-ink">{v}</span></div> : null;
  return (
    <div className="space-y-2">
      {row("ผู้ขอ", r.requesterName)}{row("แผนก", r.department)}
      {row("จำนวน", `${r.headcount} อัตรา`)}{row("ประเภท", r.type)}{row("เหตุผล", r.reason)}{row("ความเร่งด่วน", r.priority)}
      {row("ต้องการภายใน", r.neededBy ? thDate(r.neededBy) : "")}
      {row("หน้าที่หลัก", r.duties)}{row("การวัดผล", r.measures)}{row("คุณสมบัติ", r.qualifications)}{row("หมายเหตุ", r.note)}
      {row("หัวหน้า", r.supName ? `${r.supName}${r.supNote ? ` — ${r.supNote}` : ""}` : "")}
      {row("HR", r.hrNote)}{row("ตำแหน่งงานเปิดรับ", r.requisitionCode)}
    </div>
  );
}

function Form({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ position: "", headcount: "1", type: TYPES[0], reason: REASONS[0], priority: PRIORITY[0], neededBy: "", duties: "", measures: "", qualifications: "", note: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const d: MpInput = { ...f, headcount: Math.max(1, Math.min(99, Math.round(+f.headcount) || 1)), neededBy: f.neededBy || null };
    setBusy(true);
    try { const r = await api.mpCreate(d); toast(`ส่งคำขอ ${r.id} แล้ว`); onDone(); } catch (x) { toast(friendly(x), "bad"); }
    setBusy(false);
  };
  return (
    <Sheet title="ขออัตรากำลัง" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 pb-5">
        <label className="block"><Label>ตำแหน่งที่ต้องการ</Label><input className="field" value={f.position} onChange={set("position")} required maxLength={120} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><Label>จำนวน (อัตรา)</Label><input type="number" min={1} max={99} className="field" value={f.headcount} onChange={set("headcount")} required /></label>
          <label className="block"><Label>ต้องการภายใน</Label><input type="date" className="field" value={f.neededBy} onChange={set("neededBy")} /></label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><Label>ประเภทการจ้าง</Label><select className="field" value={f.type} onChange={set("type")}>{TYPES.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="block"><Label>ความเร่งด่วน</Label><select className="field" value={f.priority} onChange={set("priority")}>{PRIORITY.map((x) => <option key={x}>{x}</option>)}</select></label>
        </div>
        <label className="block"><Label>เหตุผลที่ขอ</Label><select className="field" value={f.reason} onChange={set("reason")}>{REASONS.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="block"><Label hint="สั้นๆ 3–5 ข้อ">หน้าที่หลัก</Label><textarea className="field min-h-24" value={f.duties} onChange={set("duties")} required maxLength={1500} placeholder={"เช่น\n- รับ-จ่ายสินค้า\n- ตรวจนับสต็อกประจำเดือน"} /></label>
        <label className="block"><Label hint="วัดผลงานอย่างไร">การวัดผล (KPI แบบย่อ)</Label><textarea className="field min-h-20" value={f.measures} onChange={set("measures")} required maxLength={1000} placeholder={"เช่น\n- ส่งสินค้าตรงเวลา 98%\n- สต็อกคลาดเคลื่อนไม่เกิน 0.5%"} /></label>
        <label className="block"><Label hint="ไม่บังคับ">คุณสมบัติที่ต้องการ</Label><textarea className="field min-h-16" value={f.qualifications} onChange={set("qualifications")} maxLength={800} /></label>
        <label className="block"><Label hint="ไม่บังคับ">หมายเหตุ</Label><input className="field" value={f.note} onChange={set("note")} maxLength={500} /></label>
        <p className="text-xs text-ink-3">คำขอจะส่งให้หัวหน้าสายตรงอนุมัติ แล้วส่งต่อ HR เพื่อเปิดรับสมัคร</p>
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "กำลังส่ง…" : "ส่งคำขอ"}</button>
      </form>
    </Sheet>
  );
}

export function Manpower(ctx: Ctx) {
  const toast = useToast();
  const [mine, setMine] = useState<Mp[] | null>(null), [team, setTeam] = useState<Mp[]>([]);
  const [view, setView] = useState<"MINE" | "TEAM">("MINE");
  const [form, setForm] = useState(false), [open, setOpen] = useState<Mp | null>(null);
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const [a, b] = await Promise.all([api.mpMine(), ctx.me.teamSize ? api.mpTeam() : Promise.resolve([] as Mp[])]); setMine(a); setTeam(b); }
    catch (e) { toast(friendly(e), "bad"); setMine((m) => m ?? []); }
  }, [toast, ctx.me.teamSize]);
  useEffect(() => { load(); }, [load]);

  const waiting = team.filter((r) => r.status === "PENDING_SUP");
  const list = view === "MINE" ? mine ?? [] : team;
  const act = async (fn: () => Promise<{ ok?: boolean; conflict?: boolean }>, okMsg: string) => {
    setBusy(true);
    try { const x = await fn(); toast(x.conflict ? "คำขอนี้ถูกพิจารณาหรือยกเลิกไปแล้ว" : okMsg); setOpen(null); setNote(""); await load(); } catch (e) { toast(friendly(e), "bad"); }
    setBusy(false);
  };
  const decide = (r: Mp, approve: boolean) => {
    if (!approve && !note.trim()) return toast("กรุณาระบุเหตุผลที่ไม่อนุมัติ", "bad");
    act(() => api.mpDecide(r.id, approve, note.trim()), approve ? `อนุมัติ ${r.id} แล้ว — ส่งต่อ HR` : `ไม่อนุมัติ ${r.id}`);
  };

  return (
    <>
      <Header title="Manpower Request" sub="ขออัตรากำลัง · หัวหน้างาน" right={<button className="btn btn-primary !py-2 text-sm" onClick={() => setForm(true)}><Plus size={16} />ขอคน</button>} />
      <main className="mx-auto -mt-12 max-w-md space-y-4 px-4">
        <div className="card grid grid-cols-2 gap-1.5 p-1.5">
          {([["MINE", "คำขอของฉัน"], ["TEAM", `รออนุมัติ (${waiting.length})`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={`rounded-xl py-2.5 text-sm font-semibold transition ${view === k ? "bg-gradient-to-r from-brand-500 to-brand-600 text-white shadow-sm" : "text-ink-2"}`}>{l}</button>
          ))}
        </div>
        {!mine ? <Spinner /> : list.length === 0 ? <div className="card"><Empty icon={<Inbox size={22} />} text={view === "MINE" ? "ยังไม่มีคำขออัตรากำลัง กด “ขอคน” ที่มุมขวาบน" : "ไม่มีคำขอที่รออนุมัติ"} /></div> : (
          <ul className="space-y-3">
            {list.map((r) => (
              <li key={r.id}>
                <button className="card w-full p-4 text-left" onClick={() => { setOpen(r); setNote(""); }}>
                  <div className="flex items-start justify-between gap-2"><div className="font-display font-semibold">{r.position} <span className="text-sm font-normal text-ink-3">× {r.headcount}</span></div><Pill s={r.status} /></div>
                  <div className="mt-1 text-xs text-ink-3">{r.id}{view === "TEAM" ? ` · ${r.requesterName}` : ""} · {thDate(r.createdAt.slice(0, 10))}{r.priority === "ด่วน" ? " · ด่วน" : ""}</div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
      {form && <Form onClose={() => setForm(false)} onDone={() => { setForm(false); setView("MINE"); load(); }} />}
      {open && (
        <Sheet title={`${open.position} · ${open.id}`} onClose={() => setOpen(null)}>
          <div className="space-y-4 pb-5">
            <Pill s={open.status} />
            <Detail r={open} />
            {view === "TEAM" && open.status === "PENDING_SUP" && (
              <>
                <label className="block"><Label hint="จำเป็นเมื่อไม่อนุมัติ">หมายเหตุ</Label><input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
                <div className="grid grid-cols-2 gap-3">
                  <button className="btn btn-ghost" disabled={busy} onClick={() => decide(open, false)}><X size={16} />ไม่อนุมัติ</button>
                  <button className="btn btn-primary" disabled={busy} onClick={() => decide(open, true)}><Check size={16} />อนุมัติ</button>
                </div>
              </>
            )}
            {view === "MINE" && /^PENDING/.test(open.status) && (
              <button className="btn btn-ghost w-full" disabled={busy} onClick={() => confirm("ยกเลิกคำขอนี้?") && act(() => api.mpCancel(open.id), "ยกเลิกคำขอแล้ว")}>ยกเลิกคำขอ</button>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
