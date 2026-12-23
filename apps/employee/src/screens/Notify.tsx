import { useEffect, useMemo, useState } from "react";
import { BellRing, CheckCircle2, Info, XCircle } from "lucide-react";
import type { Ctx } from "../App";
import { buildNotes, thDate, type Note } from "../lib/logic";
import { Empty, Sheet } from "../ui";
import { api, friendly } from "../lib/api";
import { disablePush, enablePush, pushOn, pushState, type PushState } from "../lib/push";

/* รายการที่อ่านแล้วเก็บในเครื่อง (ต่อรหัสพนักงาน) */
const KEY = (code: string) => `ess-seen-${code}`;
const readSeen = (code: string): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(KEY(code)) || "[]")); } catch { return new Set(); } };
const writeSeen = (code: string, s: Set<string>) => { try { localStorage.setItem(KEY(code), JSON.stringify([...s].slice(-300))); } catch { /* เต็ม/ปิดใช้งาน */ } };

export function useNotes(ctx: Ctx) {
  const { me } = ctx;
  const notes = useMemo(() => buildNotes(me), [me]);
  const [seen, setSeen] = useState(() => readSeen(me.code));
  const unread = notes.filter((n) => !seen.has(n.id));
  const markAll = () => { const s = new Set(seen); notes.forEach((n) => s.add(n.id)); writeSeen(me.code, s); setSeen(s); };
  /* แจ้งเตือนของเบราว์เซอร์ (ถ้าผู้ใช้อนุญาต) เมื่อมีรายการใหม่ระหว่างที่แอพเปิดอยู่เบื้องหลัง */
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || document.visibilityState === "visible" || pushOn()) return;
    const key = `ess-pushed-${me.code}`;
    let done: string[] = []; try { done = JSON.parse(localStorage.getItem(key) || "[]"); } catch { /* ว่าง */ }
    const fresh = unread.filter((n) => !done.includes(n.id));
    fresh.slice(0, 3).forEach((n) => { try { new Notification(n.title, { body: n.body, icon: "/me/icon-192.png", tag: n.id }); } catch { /* ไม่รองรับ */ } });
    if (fresh.length) localStorage.setItem(key, JSON.stringify([...done, ...fresh.map((n) => n.id)].slice(-300)));
  }, [unread.map((n) => n.id).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  return { notes, unread, markAll };
}

const ICON = { ok: <CheckCircle2 size={18} className="text-leaf-600" />, bad: <XCircle size={18} className="text-rose-600" />, info: <Info size={18} className="text-brand-600" /> };

export function NotifySheet({ ctx, notes, seen, onClose }: { ctx: Ctx; notes: Note[]; seen: (n: Note) => boolean; onClose: () => void }) {
  const [ps, setPs] = useState<PushState | "busy">("off");
  const [err, setErr] = useState("");
  useEffect(() => { pushState().then(setPs); }, []);
  const toggle = async (on: boolean) => {
    setErr(""); const before = ps; setPs("busy");
    try {
      if (on) { if (!(await enablePush(api))) throw new Error("ยังไม่ได้รับอนุญาตให้แจ้งเตือน — เปิดสิทธิ์แจ้งเตือนของเว็บไซต์นี้ในการตั้งค่าเบราว์เซอร์"); }
      else await disablePush(api);
    } catch (e) { setErr(friendly(e)); }
    setPs(await pushState().catch(() => before));
  };
  return (
    <Sheet title="การแจ้งเตือน" onClose={onClose}>
      <div className="pb-4">
        {ps === "off" || ps === "busy" ? (
          <button disabled={ps === "busy"} className="mb-3 flex w-full items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2.5 text-left text-xs text-brand-700 disabled:opacity-60" onClick={() => toggle(true)}>
            <BellRing size={16} className="shrink-0" />เปิดแจ้งเตือนบนเครื่องนี้ — เด้งเมื่อมีคำขอรออนุมัติหรือผลอนุมัติ แม้ปิดแอพอยู่
          </button>
        ) : ps === "on" ? (
          <div className="mb-3 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700">
            <CheckCircle2 size={16} className="shrink-0" /><span className="flex-1">เปิดแจ้งเตือนบนเครื่องนี้แล้ว</span>
            <button className="underline" onClick={() => toggle(false)}>ปิด</button>
          </div>
        ) : ps === "ios-install" ? (
          <div className="mb-3 rounded-2xl bg-brand-50 px-3 py-2.5 text-xs text-brand-700">บน iPhone/iPad: กดปุ่มแชร์ → “เพิ่มไปยังหน้าจอโฮม” แล้วเปิดแอพจากไอคอน จึงจะเปิดแจ้งเตือนได้</div>
        ) : ps === "denied" ? (
          <div className="mb-3 rounded-2xl bg-amber-50 px-3 py-2.5 text-xs text-amber-700">เครื่องนี้บล็อกการแจ้งเตือนไว้ — เปิดสิทธิ์แจ้งเตือนของเว็บไซต์นี้ในการตั้งค่าเบราว์เซอร์/ระบบ แล้วกลับมากดเปิดอีกครั้ง</div>
        ) : null}
        {err && <div className="mb-3 rounded-2xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</div>}
        {!notes.length ? <Empty icon={<BellRing size={22} />} text="ไม่มีการแจ้งเตือนใหม่" /> : (
          <ul className="divide-y divide-line">
            {notes.map((n) => (
              <li key={n.id}>
                <button className="flex w-full items-start gap-3 py-3 text-left" onClick={() => { onClose(); ctx.go(n.go); }}>
                  <span className="mt-0.5">{ICON[n.tone]}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${seen(n) ? "font-medium" : "font-semibold"}`}>{n.title}</span>
                    <span className="block text-xs text-ink-3">{n.body}</span>
                    <span className="block text-[10px] text-ink-3">{thDate(n.at.slice(0, 10))}</span>
                  </span>
                  {!seen(n) && <i className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
