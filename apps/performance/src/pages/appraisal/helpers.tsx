import { CircleCheck, CircleDashed, Clock } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../../components/ui";
import type { FormStatus } from "../../lib/annual";

export const fmtDate = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(+d) ? "—" : d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
};
export const fmtN = (n: number) => (Number.isFinite(n) ? String(+n.toFixed(2)) : "—");
export const initialOf = (name?: string) => String(name ?? "?").replace(/^(คุณ|นางสาว|นาง|นาย)\s*/, "").trim().charAt(0) || "?";
export const AVATAR_COLORS = ["#2a78d6", "#1baf7a", "#eb6834", "#6250d6", "#e87ba4", "#eda100"];

/** ชื่อ + ชื่อเล่นในวงเล็บ (วัฒนธรรมที่นี่เรียกกันด้วยชื่อเล่น) */
export function PersonName({ name, nick }: { name: string; nick?: string }): ReactNode {
  return <>{name}{nick && nick !== name ? <span className="text-ink-3 font-normal"> ({nick})</span> : null}</>;
}

const PILL: Record<FormStatus, { cls: string; icon: ReactNode; label: string }> = {
  none: { cls: "bg-[#eef1f5] text-ink-2", icon: <CircleDashed size={13} />, label: "ยังไม่เริ่ม" },
  draft: { cls: "bg-brand-50 text-brand-700", icon: <Clock size={13} />, label: "กำลังประเมิน" },
  submitted: { cls: "bg-good-bg text-[#087a08]", icon: <CircleCheck size={13} />, label: "ส่งแล้ว" },
};
export function StatusBadge({ status }: { status: FormStatus | null }) {
  const p = PILL[status ?? "none"];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-[3px] text-xs font-medium whitespace-nowrap", p.cls)}>{p.icon}{p.label}</span>;
}
