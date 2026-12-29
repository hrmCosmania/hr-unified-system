// /shared/company.js (ระบบ HR รวมศูนย์) — บริษัทที่ทำงาน CMN/CIL ใช้ร่วมกันทุกแอป
interface HRUCompanyApi {
  get(): string;
  set(c: string): void;
  ensure(): void;
  change(): void;
  mount(el: HTMLElement): void;
  onChange(fn: (c: string) => void): () => void;
}
interface Window { HRUCompany?: HRUCompanyApi }
// /shared/report-export.js — ส่งออกรายงาน พิมพ์ · PDF · Excel · CSV (A4 ขอบแคบ)
type HRReportKind = "print" | "pdf" | "xlsx" | "csv";
interface HRReportCol { label: string; get: (row: any) => string | number | null | undefined; sum?: boolean }
interface HRReportSection { title?: string; sheet?: string; cols: HRReportCol[]; rows: unknown[]; csv?: boolean }
interface HRReportSpec extends Partial<HRReportSection> { title: string; org?: string; sub?: string; note?: string; kv?: [string, string][]; file?: string; sign?: boolean; sections?: HRReportSection[] }
interface Window { HRReport?: { KINDS: [HRReportKind, string][]; run(kind: HRReportKind, spec: HRReportSpec): void } }
