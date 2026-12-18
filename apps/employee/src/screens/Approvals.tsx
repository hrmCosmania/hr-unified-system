import { useCallback, useEffect, useState } from "react";
import { Check, Inbox, Users, X } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly, type Team } from "../lib/api";
import { reqTitle, reqWhen, thDate, type Req, initial } from "../lib/logic";
import { Empty, Header, Label, Pill, Sheet, Spinner, useToast } from "../ui";
import { PhotoGallery } from "../photos";

export function Approvals(ctx: Ctx) {
  const toast = useToast();
  const [team, setTeam] = useState<Team | null>(null);
  const [view, setView] = useState<"PENDING" | "DONE" | "TEAM">("PENDING");
  const [open, setOpen] = useState<Req | null>(null);
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const load = useCallback(async () => { try { setTeam(await api.team()); } catch (e) { toast(friendly(e), "bad"); } }, [toast]);
  useEffect(() => { load(); }, [load]);

  const decide = async (r: Req, approve: boolean) => {
    if (!approve && !note.trim()) return toast("กรุณาระบุเหตุผลที่ไม่อนุมัติ", "bad");
    setBusy(true);
    try {
      const x = isAm(r) ? await api.amendDecide(r.id, approve, note.trim()) : await api.decide(r.id, approve, note.trim());
      toast(x.conflict ? "คำขอนี้ถูกพิจารณาหรือยกเลิกไปแล้ว" : approve ? `อนุมัติ ${r.id} แล้ว` : `ไม่อนุมัติ ${r.id}`, x.conflict ? "info" : "ok");
      setOpen(null); setNote("");
      await Promise.all([load(), ctx.reload()]);
    } catch (e) { toast(friendly(e), "bad"); }
    setBusy(false);
  };

  const bulk = async () => {
    const ids = [...sel];
    if (!ids.length || !confirm(`อนุมัติ ${ids.length} รายการที่เลือก?`)) return;
    setBusy(true);
    let ok = 0, skip = 0, fail = 0;
    for (const id of ids) {
      try { const rr = team?.requests.find((q) => q.id === id); const x = rr && isAm(rr) ? await api.amendDecide(id, true, "") : await api.decide(id, true, ""); if (x.conflict) skip++; else ok++; } catch { fail++; }
    }
    setSel(new Set()); setBusy(false);
    toast(`อนุมัติแล้ว ${ok} รายการ${skip ? ` · ข้าม ${skip} (ถูกพิจารณาแล้ว)` : ""}${fail ? ` · ผิดพลาด ${fail}` : ""}`, fail ? "bad" : "ok");
    await Promise.all([load(), ctx.reload()]);
  };
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const isAm = (r: Req) => r.status === "APPROVED" && r.amend?.status === "PENDING";
  const pending = team?.requests.filter((r) => r.status === "PENDING" || isAm(r)) ?? [];
  const done = team?.requests.filter((r) => r.status !== "PENDING" && !isAm(r)) ?? [];
  const list = view === "PENDING" ? pending : done;

  return (
    <>
      <Header title="Team Approval" sub={`อนุมัติคำขอของทีม · สมาชิก ${ctx.me.teamSize} คน`} />
      <main className="mx-auto -mt-12 max-w-md space-y-4 px-4">
        <div className="card grid grid-cols-3 gap-1.5 p-1.5">
          {([["PENDING", `รออนุมัติ (${pending.length})`], ["DONE", "พิจารณาแล้ว"], ["TEAM", "สมาชิก"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={`rounded-xl py-2.5 text-sm font-semibold transition ${view === k ? "bg-gradient-to-r from-brand-500 to-brand-600 text-white shadow-sm" : "text-ink-3 hover:bg-canvas"}`}>{l}</button>
          ))}
        </div>
        {!team ? <Spinner /> : view === "TEAM" ? (
          <section className="card divide-y divide-line px-5">
            {team.members.map((m) => (
              <div key={m.code} className="flex items-center gap-3 py-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-50 font-semibold text-brand-600">{initial(m.nick || m.name)}</span>
                <div className="min-w-0"><div className="truncate text-sm font-semibold">{m.name}{m.nick ? ` (${m.nick})` : ""}</div><div className="truncate text-xs text-ink-3">{m.code} · {m.position || "–"}</div></div>
              </div>
            ))}
            {!team.members.length && <Empty icon={<Users size={22} />} text="ไม่มีสมาชิก" />}
          </section>
        ) : (
          <section className="space-y-3">
            {view === "PENDING" && pending.length > 1 && (
              <div className="card flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <label className="flex items-center gap-2 font-medium"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={sel.size === pending.length} onChange={(e) => setSel(e.target.checked ? new Set(pending.map((r) => r.id)) : new Set())} />เลือกทั้งหมด</label>
                <button className="btn bg-leaf-600 px-3 py-1.5 text-white disabled:opacity-40" disabled={!sel.size || busy} onClick={bulk}><Check size={16} />อนุมัติที่เลือก ({sel.size})</button>
              </div>
            )}
            {list.map((r) => (
              <article key={r.id} className="card p-4">
                <button className="w-full text-left" onClick={() => { setOpen(r); setNote(""); }}>
                  <div className="flex items-center gap-3">
                    {(r.status === "PENDING" || isAm(r)) && pending.length > 1 && <input type="checkbox" aria-label="เลือก" className="h-4 w-4 shrink-0 accent-brand-600" checked={sel.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(r.id)} />}
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand-600">{initial(r.nick || r.name || "?")}</span>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{r.name}{r.nick ? ` (${r.nick})` : ""}</div><div className="truncate text-xs text-ink-3">{r.position || r.code}</div></div>
                    {isAm(r) ? <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">ขอ{r.amend!.type === "EDIT" ? "แก้ไข" : "ยกเลิก"}</span> : <Pill status={r.status} />}
                  </div>
                  <div className="mt-3 rounded-2xl bg-canvas px-3 py-2.5 text-sm">
                    <div className="font-semibold">{reqTitle(r, ctx.me.leaveTypes)}</div>
                    <div className="text-ink-2">{reqWhen(r)}</div>
                    {r.reason && <div className="mt-1 text-xs text-ink-3">“{r.reason}”</div>}
                    {isAm(r) && <div className="mt-1.5 rounded-xl bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">ขอ{r.amend!.type === "EDIT" ? "แก้ไขเป็น: " : "ยกเลิก"}{r.amend!.type === "EDIT" && r.amend!.rec ? reqWhen(r.amend!.rec as Req) : ""} · เหตุผล: {r.amend!.reason}</div>}
                    {!!r.files?.length && <div className="mt-1 text-xs text-brand-600">📎 แนบรูป {r.files.length} รูป</div>}
                  </div>
                </button>
                {(r.status === "PENDING" || isAm(r)) && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button className="btn bg-rose-50 text-rose-700" onClick={() => { setOpen(r); setNote(""); }}><X size={18} />ไม่อนุมัติ</button>
                    <button className="btn bg-gradient-to-r from-leaf-500 to-leaf-600 text-white shadow-sm" disabled={busy} onClick={() => decide(r, true)}><Check size={18} />อนุมัติ</button>
                  </div>
                )}
                {r.status !== "PENDING" && r.decidedBy && <div className="mt-2 text-xs text-ink-3">โดย {r.decidedBy}{r.decidedAt ? ` · ${thDate(r.decidedAt.slice(0, 10))}` : ""}{r.decideNote ? ` · “${r.decideNote}”` : ""}</div>}
              </article>
            ))}
            {!list.length && <div className="card"><Empty icon={<Inbox size={22} />} text={view === "PENDING" ? "ไม่มีคำขอรออนุมัติ 🎉" : "ยังไม่มีรายการใน 60 วันที่ผ่านมา"} /></div>}
          </section>
        )}
      </main>

      {open && (
        <Sheet title={`${open.name} · ${open.id}`} onClose={() => setOpen(null)}>
          <dl className="mb-4 grid grid-cols-[6rem_1fr] gap-y-2.5 text-sm">
            <dt className="text-ink-3">คำขอ</dt><dd className="font-semibold">{reqTitle(open, ctx.me.leaveTypes)}</dd>
            <dt className="text-ink-3">วันที่/เวลา</dt><dd>{reqWhen(open)}</dd>
            <dt className="text-ink-3">เหตุผล</dt><dd>{open.reason || "–"}</dd>
            {!!open.files?.length && <><dt className="text-ink-3">รูปแนบ</dt><dd><PhotoGallery paths={open.files} /></dd></>}
            <dt className="text-ink-3">สถานะ</dt><dd>{isAm(open) ? `อนุมัติแล้ว · ขอ${open.amend!.type === "EDIT" ? "แก้ไข" : "ยกเลิก"}` : <Pill status={open.status} />}</dd>
            {isAm(open) && <><dt className="text-ink-3">ขอ{open.amend!.type === "EDIT" ? "แก้ไข" : "ยกเลิก"}</dt><dd>{open.amend!.type === "EDIT" && open.amend!.rec ? <>เป็น {reqWhen(open.amend!.rec as Req)}<br /></> : null}เหตุผล: {open.amend!.reason}</dd></>}
          </dl>
          {(open.status === "PENDING" || isAm(open)) && (
            <div className="space-y-3 pb-4">
              <label className="block"><Label hint="(บังคับเมื่อไม่อนุมัติ)">หมายเหตุถึงพนักงาน</Label><textarea className="field min-h-16" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <div className="grid grid-cols-2 gap-2">
                <button className="btn bg-rose-50 text-rose-700" disabled={busy} onClick={() => decide(open, false)}><X size={18} />ไม่อนุมัติ</button>
                <button className="btn bg-leaf-600 text-white" disabled={busy} onClick={() => decide(open, true)}><Check size={18} />อนุมัติ</button>
              </div>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
