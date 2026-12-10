/* ประเมินผลประจำปี (ฝั่งผู้ประเมิน) — เข้าที่ /performance/#/appraisal
   ล็อกอินด้วยรหัสพนักงาน + รหัสผ่านจาก HR (client แยกจาก HR) · ครั้งแรกต้องตั้งรหัสผ่านใหม่ · ประเมินเฉพาะพนักงานที่ HR มอบหมาย
   ข้อมูลทั้งหมดผ่านฟังก์ชัน pm.annual_* ในฐานข้อมูล (ผู้ประเมินไม่เห็นน้ำหนัก/สถิติ/วินัย/เกรด/แบบของผู้ประเมินอีกคน) */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { CircleCheck, TriangleExclamationPoint } from "lucide-react";
import { announceOnline } from "../../lib/presence";
import { DEMO, getAnnualApi, type AnnualItem, type AnnualMe } from "../../lib/annual";
import { cx } from "../../components/ui";
import { ChangePasswordScreen, LoginScreen } from "./AuthScreens";
import { AppraisalShell } from "./AppraisalShell";
import AppraisalList from "./AppraisalList";
import AppraisalForm from "./AppraisalForm";

interface Toast { id: number; text: string; tone: "good" | "crit" }
interface Ctx {
  me: AnnualMe;
  items: AnnualItem[];
  /** แทนที่รายการหนึ่งหลังบันทึก/ส่ง (ไม่ต้องโหลดใหม่ทั้งหมด) */
  patch: (planId: string, next: Partial<AnnualItem>) => void;
  logout: () => Promise<void>;
  toast: (text: string, tone?: Toast["tone"]) => void;
}
const AppraisalCtx = createContext<Ctx | null>(null);
export function useAppraisal() {
  const c = useContext(AppraisalCtx);
  if (!c) throw new Error("useAppraisal outside provider");
  return c;
}

type Phase = "loading" | "login" | "password" | "ready";

export default function AppraisalApp() {
  const api = useMemo(() => getAnnualApi(), []);
  const [phase, setPhase] = useState<Phase>("loading");
  const [me, setMe] = useState<AnnualMe | null>(null);
  const [items, setItems] = useState<AnnualItem[]>([]);
  const [error, setError] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const lastPassword = useRef(""); // ใช้ตรวจ "ไม่ซ้ำกับรหัสผ่านเดิม" ขณะตั้งรหัสใหม่ (เก็บในหน่วยความจำเท่านั้น)
  const seq = useRef(0);

  const toast = useCallback((text: string, tone: Toast["tone"] = "good") => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  const start = useCallback(async () => {
    setPhase("loading");
    try {
      if (!(await api.session())) { setPhase("login"); return; }
      const m = await api.me();
      setMe(m);
      if (m.must_change) { setPhase("password"); return; }
      setItems(await api.items());
      setPhase("ready");
    } catch (e) {
      // ไม่ใช่บัญชีผู้ประเมิน / token หมดอายุหลัง HR รีเซ็ตรหัส → ออกจากระบบแล้วให้เข้าใหม่
      try { await api.logout(); } catch { /* ignore */ }
      setError(e instanceof Error ? e.message : String(e));
      setMe(null);
      setPhase("login");
    }
  }, [api]);
  useEffect(() => { start(); }, [start]);

  // แจ้งสถานะออนไลน์ให้ HR เห็น (เฉพาะตอนเข้าหน้าใช้งานจริง)
  const meCode = me?.code;
  useEffect(() => {
    if (phase !== "ready" || !meCode || DEMO) return;
    return announceOnline(meCode);
  }, [phase, meCode]);

  const logout = useCallback(async () => {
    try { await api.logout(); } catch { /* ignore */ }
    lastPassword.current = ""; setMe(null); setItems([]); setError(""); setPhase("login");
  }, [api]);

  const ctx = useMemo<Ctx | null>(() => me ? ({
    me, items, toast, logout,
    patch: (planId, next) => setItems((xs) => xs.map((x) => (x.plan_id === planId ? { ...x, ...next } : x))),
  }) : null, [me, items, toast, logout]);

  let body;
  if (phase === "loading") body = <div className="min-h-full flex items-center justify-center text-ink-3 text-sm">กำลังโหลด…</div>;
  else if (phase === "login") body = (
    <LoginScreen error={error} demo={DEMO}
      onSubmit={async (code, pw) => { setError(""); await api.login(code, pw); lastPassword.current = pw; await start(); }} />
  );
  else if (phase === "password" && me) body = (
    <ChangePasswordScreen name={me.name || me.code} oldPassword={lastPassword.current} demo={DEMO}
      onSubmit={async (pw, old) => { if (old) lastPassword.current = old; await api.changePassword(pw); lastPassword.current = ""; toast("ตั้งรหัสผ่านใหม่แล้ว"); await start(); }}
      onLogout={logout} />
  );
  else if (phase === "ready" && ctx) body = (
    <AppraisalCtx.Provider value={ctx}>
      <AppraisalShell>
        <Routes>
          <Route index element={<AppraisalList />} />
          <Route path=":planId" element={<AppraisalForm />} />
          <Route path="*" element={<Navigate to="/appraisal" replace />} />
        </Routes>
      </AppraisalShell>
    </AppraisalCtx.Provider>
  );
  else body = null;

  return (
    <>
      {body}
      <div className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 items-end" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role="status" className={cx("fade-up flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm shadow-lg border bg-white max-w-[min(92vw,420px)]",
            t.tone === "crit" ? "border-red-200 text-crit" : "border-leaf-100 text-ink")}>
            {t.tone === "crit" ? <TriangleExclamationPoint size={16} className="shrink-0" /> : <CircleCheck size={16} className="shrink-0 text-leaf-500" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </>
  );
}
