/* ตัวกรองที่ใช้ร่วมกันในแท็บ ผู้ประเมิน / สถิติ & วินัย (หน้าตาเดียวกับแท็บ ผลการประเมิน) */
import type { ReactNode } from "react";
import { Search, X } from "lucide-react";
import { Button } from "../../components/ui";
import type { HrPerson } from "../../lib/annualHr";

/** ข้อความค้นหา: รหัส ชื่อ ชื่อเล่น ตำแหน่ง ฝ่าย */
export const matchText = (p: HrPerson, q: string) => {
  const t = q.trim().toLowerCase();
  return !t || `${p.emp_code} ${p.info.name ?? ""} ${p.info.nick ?? ""} ${p.info.position ?? ""} ${p.info.dept ?? ""}`.toLowerCase().includes(t);
};
/** รายชื่อฝ่ายที่มีในรายชื่อ (เรียงตามภาษาไทย) */
export const deptsOf = (people: HrPerson[]) =>
  [...new Set(people.map((p) => p.info.dept?.trim()).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "th"));

export function SearchBox({ value, onChange, placeholder = "ค้นหาชื่อ / รหัส / ตำแหน่ง / ฝ่าย" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative flex-1 min-w-[220px] max-w-sm">
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
      <input className="input pl-9" placeholder={placeholder} aria-label="ค้นหา" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Pick({ label, value, onChange, all, options }: { label: string; value: string; onChange: (v: string) => void; all: string; options: { value: string; label: string }[] }) {
  return (
    <select className={`input w-auto max-w-[240px] ${value ? "border-brand-500 bg-brand-50" : ""}`} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{all}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** แถวตัวกรอง + ปุ่มล้างตัวกรองเมื่อมีตัวกรองทำงาน */
export function FilterRow({ active, onClear, children, right }: { active: boolean; onClear: () => void; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {children}
      {active && <Button variant="ghost" size="sm" onClick={onClear}><X size={14} />ล้างตัวกรอง</Button>}
      {right && <div className="ml-auto">{right}</div>}
    </div>
  );
}
