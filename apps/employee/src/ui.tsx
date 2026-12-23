import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { STATUS, type ReqStatus } from "./lib/logic";

/* ---------- แจ้งเตือนสั้น ---------- */
type Toast = { id: number; text: string; tone: "ok" | "bad" | "info" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, text, tone }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), tone === "bad" ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] mx-auto flex max-w-md flex-col gap-2 px-4">
        {list.map((t) => (
          <div key={t.id} role="status" className={`pointer-events-auto rounded-2xl px-4 py-3 text-sm font-medium text-white shadow-lg ${t.tone === "bad" ? "bg-rose-600" : t.tone === "info" ? "bg-navy-800" : "bg-leaf-600"}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- แผ่นเลื่อนขึ้นจากด้านล่าง ---------- */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-900/40 lg:items-center lg:p-6" onClick={onClose}>
      <div role="dialog" aria-label={title} className="sheet safe-b max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-5 pt-3 lg:max-w-xl lg:rounded-3xl lg:pb-5" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          <button aria-label="ปิด" onClick={onClose} className="rounded-full p-2 text-ink-3 hover:bg-canvas"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Pill = ({ status }: { status: ReqStatus }) => (
  <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[status]?.cls ?? "bg-slate-100"}`}>{STATUS[status]?.label ?? status}</span>
);

export function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return <span className="mb-1.5 block text-sm font-medium text-ink-2">{children}{hint && <span className="ml-1 font-normal text-ink-3">{hint}</span>}</span>;
}

export function Empty({ icon, text }: { icon: ReactNode; text: string }) {
  return <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-ink-3"><div className="rounded-2xl bg-canvas p-3 text-ink-3">{icon}</div>{text}</div>;
}

export function Header({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <header className="hero hero-sm safe-t px-5 pb-[4.35rem]">
      <div className="mx-auto max-w-md pt-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="brand-lockup">
              <span className="brand-hr font-display text-[32px] font-bold tracking-tight">HR</span>
              <span className="font-display text-[14px] font-semibold leading-[1.02] text-navy-800">Unified<br />System</span>
            </div>
            <div className="brand-tagline mt-1">One Platform • One Experience • A Better You</div>
          </div>
          {right || <span className="header-status">EMPLOYEE APP</span>}
        </div>
        <div className="page-heading">
          <span className="page-heading-mark" aria-hidden="true"><span className="font-display text-lg font-bold">HR</span></span>
          <div className="min-w-0 flex-1">
            <h1>{title}</h1>
            {sub && <p>{sub}</p>}
          </div>
        </div>
      </div>
    </header>
  );
}

export const Spinner = () => <div className="mx-auto my-16 h-8 w-8 animate-spin rounded-full border-[3px] border-brand-100 border-t-brand-600" />;
