import { useCallback, useEffect, useState } from "react";
import { CalendarDays, CheckCheck, Clock, HandCoins, Home as HomeIcon, LogOut, UserPlus, UserRound } from "lucide-react";
import { api, DEMO, friendly, isAuthError } from "./lib/api";
import { disablePush, syncPush } from "./lib/push";
import type { ReqKind, Me } from "./lib/logic";
import { Spinner, ToastHost } from "./ui";
import { ChangePassword, Login } from "./screens/Login";
import { Home } from "./screens/Home";
import { Attendance } from "./screens/Attendance";
import { Leave } from "./screens/Leave";
import { Approvals } from "./screens/Approvals";
import { Profile } from "./screens/Profile";
import { Payslip } from "./screens/Payslip";
import { Manpower } from "./screens/Manpower";
import { SelfReview } from "./screens/SelfReview";
import { QueueSync } from "./screens/QueueSync";

export type Tab = "home" | "time" | "leave" | "approve" | "pay" | "mp" | "self" | "me";
export interface Ctx { me: Me; reload: () => Promise<void>; go: (t: Tab, opts?: { new?: ReqKind; date?: string }) => void; logout: () => void }

type Stage = { s: "boot" } | { s: "login" } | { s: "change"; name: string } | { s: "app"; me: Me } | { s: "error"; msg: string };

export default function App() {
  const [stage, setStage] = useState<Stage>({ s: "boot" });
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || "home");
  const [compose, setCompose] = useState<ReqKind | null>(null);
  const [composeDate, setComposeDate] = useState<string | undefined>();

  const load = useCallback(async () => {
    try {
      if (!(await api.session())) return setStage({ s: "login" });
      const acc = await api.account();
      if (acc.must_change) return setStage({ s: "change", name: acc.name });
      const m = await api.me();
      try { localStorage.setItem("ess-me-cache", JSON.stringify(m)); } catch { /* เต็ม */ }
      setStage({ s: "app", me: m });
    } catch (e) {
      /* ออฟไลน์ตอนเปิดแอพ: ใช้ข้อมูลล่าสุดที่เก็บไว้ (ลงเวลาเข้าคิวได้) */
      if (/Failed to fetch|NetworkError|network|เชื่อมต่ออินเทอร์เน็ต/i.test(friendly(e))) {
        try { const c = JSON.parse(localStorage.getItem("ess-me-cache") || "null"); if (c?.code) return setStage({ s: "app", me: { ...c, clientAt: c.clientAt } }); } catch { /* ว่าง */ }
      }
      if (isAuthError(e)) { await api.logout(); setStage({ s: "login" }); }
      else setStage({ s: "error", msg: friendly(e) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (stage.s === "app" && !DEMO) syncPush(api); }, [stage.s]);
  useEffect(() => { history.replaceState(null, "", location.pathname + location.search + "#" + tab); scrollTo(0, 0); }, [tab]);
  useEffect(() => { const f = () => setTab((location.hash.slice(1) as Tab) || "home"); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  // กลับมาที่แอพ (สลับแอพ/ปลดล็อกจอ) → โหลดข้อมูลใหม่
  useEffect(() => {
    const f = () => document.visibilityState === "visible" && stage.s === "app" && api.me().then((me) => setStage({ s: "app", me })).catch(() => {});
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [stage.s]);

  // เปิดแอพค้างไว้ → ดึงข้อมูลใหม่ทุก 60 วินาที เพื่อให้การแจ้งเตือนทันสมัย
  useEffect(() => {
    if (stage.s !== "app") return;
    const t = setInterval(() => api.me().then((me) => setStage({ s: "app", me })).catch(() => {}), 60000);
    return () => clearInterval(t);
  }, [stage.s]);

  const logout = async () => { try { localStorage.removeItem("ess-me-cache"); } catch { /* */ } await disablePush(api).catch(() => {}); await api.logout(); setStage({ s: "login" }); setTab("home"); };

  if (stage.s === "boot") return <div className="hero min-h-dvh pt-40"><Spinner /></div>;
  if (stage.s === "login") return <Login onDone={load} />;
  if (stage.s === "change") return <ChangePassword name={stage.name} onDone={load} onLogout={logout} />;
  if (stage.s === "error")
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-ink-2">{stage.msg}</p>
        <button className="btn btn-primary" onClick={() => { setStage({ s: "boot" }); load(); }}>ลองใหม่</button>
        <button className="text-sm text-ink-3" onClick={logout}>ออกจากระบบ</button>
      </div>
    );

  const me = stage.me;
  const ctx: Ctx = {
    me,
    reload: async () => { try { setStage({ s: "app", me: await api.me() }); } catch (e) { if (isAuthError(e)) logout(); } },
    go: (t, o) => { setTab(t); if (o?.new) { setComposeDate(o.date); setCompose(o.new); } },
    logout,
  };
  const nav: { key: Tab; label: string; icon: typeof HomeIcon; badge?: number }[] = [
    { key: "home", label: "หน้าหลัก", icon: HomeIcon },
    { key: "time", label: "ลงเวลา", icon: Clock },
    { key: "leave", label: "การลา", icon: CalendarDays },
    ...(me.teamSize ? [{ key: "approve" as Tab, label: "อนุมัติ", icon: CheckCheck, badge: me.pendingApprovals }] : []),
    { key: "me", label: "โปรไฟล์", icon: UserRound },
  ];

  /* PC (จอ ≥1024px): เมนูด้านซ้ายแทนแถบล่าง — รวมเมนูที่บนมือถืออยู่ในช่องหน้าหลัก (เงินเดือน / ขออัตรากำลัง) */
  const deskNav: { key: Tab; label: string; icon: typeof HomeIcon; badge?: number }[] = [
    { key: "home", label: "หน้าหลัก", icon: HomeIcon },
    { key: "time", label: "ลงเวลา / การมาทำงาน", icon: Clock },
    { key: "leave", label: "การลา", icon: CalendarDays },
    { key: "pay", label: "เงินเดือน", icon: HandCoins },
    ...(me.teamSize ? [
      { key: "approve" as Tab, label: "อนุมัติ", icon: CheckCheck, badge: me.pendingApprovals },
      { key: "mp" as Tab, label: "ขออัตรากำลัง", icon: UserPlus },
    ] : []),
    { key: "me", label: "โปรไฟล์", icon: UserRound },
  ];

  return (
    <ToastHost>
      <aside className="desk-side hidden lg:flex" aria-label="เมนูหลัก">
        <div className="px-5 pt-6 pb-5">
          <div className="brand-lockup">
            <span className="brand-hr font-display text-[34px] font-bold tracking-tight">HR</span>
            <span className="font-display text-[15px] font-semibold leading-[1.02] text-navy-800">Unified<br />System</span>
          </div>
          <div className="mt-1 text-xs font-medium text-ink-3">Employee Self-Service</div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {deskNav.map((n) => {
            const on = tab === n.key, I = n.icon;
            return (
              <button key={n.key} onClick={() => setTab(n.key)} aria-current={on ? "page" : undefined} className="desk-item">
                <I size={19} strokeWidth={on ? 2.4 : 1.9} />
                <span className="min-w-0 flex-1 truncate text-left">{n.label}</span>
                {!!n.badge && <span className="min-w-[20px] rounded-full bg-rose-500 px-1.5 text-center text-[11px] font-bold leading-5 text-white">{n.badge}</span>}
              </button>
            );
          })}
        </nav>
        <div className="m-3 flex items-center gap-3 rounded-2xl bg-canvas p-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{me.nick ? `คุณ${me.nick}` : me.name}</div>
            <div className="truncate text-xs text-ink-3">{me.code}</div>
          </div>
          <button onClick={logout} title="ออกจากระบบ" aria-label="ออกจากระบบ" className="grid h-10 w-10 place-items-center rounded-xl text-ink-3 hover:bg-white hover:text-rose-600"><LogOut size={18} /></button>
        </div>
      </aside>
      <div className="min-h-dvh pb-28 lg:pb-10 lg:pl-[260px]">
        <QueueSync ctx={ctx} />
        {DEMO && <div className="sticky top-0 z-40 bg-amber-400 py-1 text-center text-xs font-semibold text-navy-900">โหมดตัวอย่าง — ข้อมูลสมมติ ไม่บันทึกจริง</div>}
        {tab === "home" && <Home {...ctx} />}
        {tab === "time" && <Attendance {...ctx} />}
        {tab === "leave" && <Leave {...ctx} compose={compose} composeDate={composeDate} setCompose={(k) => { setComposeDate(undefined); setCompose(k); }} />}
        {tab === "approve" && <Approvals {...ctx} />}
        {tab === "pay" && <Payslip {...ctx} />}
        {tab === "mp" && <Manpower {...ctx} />}
        {tab === "self" && <SelfReview {...ctx} />}
        {tab === "me" && <Profile {...ctx} />}
      </div>
      <nav className="app-nav safe-b fixed inset-x-0 bottom-0 z-40 px-2 pt-2 lg:hidden" aria-label="เมนูหลัก">
        <div className="mx-auto flex max-w-md gap-1">
          {nav.map((n) => {
            const on = tab === n.key, I = n.icon;
            return (
              <button key={n.key} onClick={() => setTab(n.key)} aria-current={on ? "page" : undefined}
                className="nav-item">
                <I size={23} strokeWidth={on ? 2.5 : 1.8} />
                <span className="truncate">{n.label}</span>
                {!!n.badge && <span className="absolute right-[22%] top-0 min-w-[18px] rounded-full bg-rose-500 px-1 text-center text-[10px] font-bold leading-[18px] text-white shadow-sm">{n.badge}</span>}
              </button>
            );
          })}
        </div>
      </nav>
    </ToastHost>
  );
}
