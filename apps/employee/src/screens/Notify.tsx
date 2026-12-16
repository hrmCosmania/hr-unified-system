import { useEffect, useMemo, useState } from "react";
import { BellRing, CheckCircle2, Info, XCircle } from "lucide-react";
import type { Ctx } from "../App";
import { buildNotes, thDate, type Note } from "../lib/logic";
import { Empty, Sheet } from "../ui";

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
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || document.visibilityState === "visible") return;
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
  const [perm, setPerm] = useState(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  return (
    <Sheet title="การแจ้งเตือน" onClose={onClose}>
      <div className="pb-4">
        {perm === "default" && (
          <button className="mb-3 flex w-full items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2.5 text-left text-xs text-brand-700"
            onClick={async () => setPerm(await Notification.requestPermission())}>
            <BellRing size={16} className="shrink-0" />เปิดให้เด้งแจ้งเตือนบนเครื่องเมื่อมีผลอนุมัติใหม่ (ทำงานเมื่อเปิดแอพค้างไว้ในเบื้องหลัง)
          </button>
        )}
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
