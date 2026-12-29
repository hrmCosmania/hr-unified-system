import { Download, FileText, Printer } from "lucide-react";
import { Button } from "./ui";

/** ปุ่มส่งออกรายงาน 4 แบบ (พิมพ์ · PDF · Excel · CSV) จาก /shared/report-export.js */
export function ReportButtons({ spec, disabled, className }: { spec: (kind: HRReportKind) => HRReportSpec; disabled?: boolean; className?: string }) {
  const X = window.HRReport;
  if (!X) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className ?? ""}`} role="group" aria-label="ส่งออกรายงาน">
      {X.KINDS.map(([k, label]) => {
        const I = k === "print" ? Printer : k === "pdf" ? FileText : Download;
        return <Button key={k} variant="secondary" size="sm" disabled={disabled} onClick={() => X.run(k, spec(k))}><I size={15} />{label}</Button>;
      })}
    </div>
  );
}
