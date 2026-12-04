import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { LogOut } from "lucide-react";
import { Logo } from "../../components/Layout";
import { Button } from "../../components/ui";
import { useAppraisal } from "./AppraisalApp";
import { initialOf } from "./helpers";

/** แถบบน + พื้นที่เนื้อหาของหน้าผู้ประเมิน (ไม่ใช้เมนู HR ของ GrowTogether) */
export function AppraisalShell({ children }: { children: ReactNode }) {
  const { me, logout } = useAppraisal();
  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-6xl h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <Link to="/appraisal" aria-label="กลับหน้ารายชื่อ"><Logo /></Link>
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-brand-600 text-white font-display font-semibold flex items-center justify-center" aria-hidden>{initialOf(me.name || me.code)}</span>
              <div className="leading-tight text-sm"><div className="font-medium text-ink">{me.name || me.code}</div><div className="text-xs text-ink-3">ผู้ประเมิน · {me.code}</div></div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => logout()}><LogOut size={14} />ออกจากระบบ</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6">{children}</main>
    </div>
  );
}
