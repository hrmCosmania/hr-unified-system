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
  const load = useCallback(async () => { try { setTeam(await api.team()); } catch (e) { toast(friendly(e), "bad"); } }, [toast]);
  useEffect(() => { load(); }, [load]);

  const decide = async (r: Req, approve: boolean) => {
    if (!approve && !note.trim()) return toast("กรุณาระบุเหตุผลที่ไม่อนุมัติ", "bad");
    setBusy(true);
    try {
      const x = await api.decide(r.id, approve, note.trim());
      toast(x.conflict ? "คำขอนี้ถูกพิจารณาหรือยกเลิกไปแล้ว" : approve ? `อนุมัติ ${r.id} แล้ว` : `ไม่อนุมัติ ${r.id}`, x.conflict ? "info" : "ok");
      setOpen(null); setNote("");
      await Promise.all([load(), ctx.reload()]);
    } catch (e) { toast(friendly(e), "bad"); }
    setBusy(false);
  };

  const pending = team?.requests.filter((r) => r.status === "PENDING") ?? [];
  const done = team?.requests.filter((r) => r.status !== "PENDING") ?? [];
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
            {list.map((r) => (
              <article key={r.id} className="card p-4">
                <button className="w-full text-left" onClick={() => { setOpen(r); setNote(""); }}>
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand-600">{initial(r.nick || r.name || "?")}</span>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{r.name}{r.nick ? ` (${r.nick})` : ""}</div><div className="truncate text-xs text-ink-3">{r.position || r.code}</div></div>
                    <Pill status={r.status} />
                  </div>
                  <div className="mt-3 rounded-2xl bg-canvas px-3 py-2.5 text-sm">
                    <div className="font-semibold">{reqTitle(r, ctx.me.leaveTypes)}</div>
                    <div className="text-ink-2">{reqWhen(r)}</div>
                    {r.reason && <div className="mt-1 text-xs text-ink-3">“{r.reason}”</div>}
                    {!!r.files?.length && <div className="mt-1 text-xs text-brand-600">📎 แนบรูป {r.files.length} รูป</div>}
                  </div>
                </button>
                {r.status === "PENDING" && (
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
            <dt className="text-ink-3">สถานะ</dt><dd><Pill status={open.status} /></dd>
          </dl>
          {open.status === "PENDING" && (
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
