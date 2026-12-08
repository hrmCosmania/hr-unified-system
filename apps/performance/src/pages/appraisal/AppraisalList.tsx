import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, CircleCheck, ClipboardCheck, Lock, Search, SlidersHorizontal, Users } from "lucide-react";
import { Card, Empty, Progress, cx } from "../../components/ui";
import { useAppraisal } from "./AppraisalApp";
import type { FormStatus } from "../../lib/annual";
import { AVATAR_COLORS, PersonName, StatusBadge, fmtDate, initialOf } from "./helpers";

type StFilter = "all" | FormStatus;
type SortKey = "name" | "code" | "status";
type Filters = { q: string; st: StFilter; dept: string; levels: string[]; sort: SortKey };
const EMPTY: Filters = { q: "", st: "all", dept: "", levels: [], sort: "name" };
let saved: Filters = EMPTY;   // จำตัวกรองไว้ตลอดที่เปิดหน้า (กลับจากแบบประเมินแล้วยังอยู่)
const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/\s+/g, "");
const th = (a: string, b: string) => String(a ?? "").localeCompare(String(b ?? ""), "th");
const ST_ORDER: Record<FormStatus, number> = { none: 0, draft: 1, submitted: 2 };
const ST_LABEL: [StFilter, string][] = [["all", "ทั้งหมด"], ["none", "ยังไม่เริ่ม"], ["draft", "กำลังประเมิน"], ["submitted", "ส่งแล้ว"]];

export default function AppraisalList() {
  const { me, items } = useAppraisal();
  const [f, setF] = useState<Filters>(saved);
  const [more, setMore] = useState(false);
  useEffect(() => { saved = f; }, [f]);
  const set = (p: Partial<Filters>) => setF((c) => ({ ...c, ...p }));
  const depts = useMemo(() => [...new Set(items.map((x) => (x.info.dept || "").trim()).filter(Boolean))].sort(th), [items]);
  const levels = useMemo(() => [...new Set(items.map((x) => (x.info.level || "").trim()).filter(Boolean))].sort(th), [items]);
  const count = (st: StFilter) => (st === "all" ? items.length : items.filter((x) => (x.status ?? "none") === st).length);
  const active = !!(f.q || f.st !== "all" || f.dept || f.levels.length);
  const rows = useMemo(() => {
    const q = norm(f.q);
    const list = items.map((x, n) => ({ x, n })).filter(({ x }) =>
      (!q || [x.info.name, x.info.nick, x.emp_code].some((v) => norm(v).includes(q)))
      && (f.st === "all" || (x.status ?? "none") === f.st)
      && (!f.dept || (x.info.dept || "").trim() === f.dept)
      && (!f.levels.length || f.levels.includes((x.info.level || "").trim())));
    list.sort(f.sort === "code" ? (a, b) => th(a.x.emp_code, b.x.emp_code)
      : f.sort === "status" ? (a, b) => ST_ORDER[a.x.status ?? "none"] - ST_ORDER[b.x.status ?? "none"] || th(a.x.info.name, b.x.info.name)
      : (a, b) => th(a.x.info.name, b.x.info.name));
    return list;
  }, [items, f]);
  const round = me.round;
  const done = items.filter((x) => x.status === "submitted").length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const left = round?.deadline ? Math.ceil((new Date(round.deadline).getTime() - Date.now()) / 86400000) : null;
  const open = !!round?.open;
  return (
    <div className="fade-up">
      <div className="mb-5">
        <h1 className="font-display text-[22px] font-semibold text-navy-800 leading-tight">ทีมที่ต้องประเมิน</h1>
        <p className="text-sm text-ink-3 mt-0.5">{round ? `รอบประเมินผลการปฏิบัติงานประจำปี ${round.year}` : "ประเมินผลการปฏิบัติงานประจำปี"}</p>
      </div>

      {!round && (
        <div className="mb-4 flex gap-2 rounded-xl border border-brand-100 bg-brand-50 p-3 text-sm text-brand-700">
          <CalendarDays size={16} className="shrink-0 mt-0.5" /><span>HR ยังไม่เปิดรอบประเมินประจำปี เมื่อเปิดรอบแล้วรายชื่อพนักงานที่คุณต้องประเมินจะแสดงที่หน้านี้</span>
        </div>
      )}
      {round && !open && (
        <div className="mb-4 flex gap-2 rounded-xl border border-[#f1d9a0] bg-warn-bg p-3 text-sm text-warn">
          <Lock size={16} className="shrink-0 mt-0.5" /><span>รอบการประเมินปี {round.year} ปิดแล้ว ดูผลได้อย่างเดียว</span>
        </div>
      )}

      <section className="grid sm:grid-cols-3 gap-3 mb-5">
        <Card className="p-4 flex gap-3 items-center">
          <span className={cx("w-11 h-11 rounded-xl flex items-center justify-center shrink-0", left != null && left < 7 ? "bg-warn-bg text-warn" : "bg-brand-50 text-brand-600")}><CalendarDays size={20} /></span>
          <div><p className="text-[13px] text-ink-3">กำหนดส่งแบบประเมิน</p><p className="font-display text-[18px] font-semibold text-navy-800">{fmtDate(round?.deadline)}</p>
            <p className="text-xs text-ink-3">{left == null ? "" : left >= 0 ? `เหลืออีก ${left} วัน` : `เลยกำหนดมา ${-left} วัน`}</p></div>
        </Card>
        <Card className="p-4 flex gap-3 items-center">
          <span className="w-11 h-11 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0"><Users size={20} /></span>
          <div><p className="text-[13px] text-ink-3">พนักงานที่ต้องประเมิน</p><p className="font-display text-[18px] font-semibold text-navy-800">{items.length} คน</p><p className="text-xs text-ink-3">ยังไม่ส่ง {items.length - done} คน</p></div>
        </Card>
        <Card className="p-4 flex gap-3 items-center">
          <span className="w-11 h-11 rounded-xl bg-leaf-50 text-leaf-600 flex items-center justify-center shrink-0"><CircleCheck size={20} /></span>
          <div className="flex-1"><p className="text-[13px] text-ink-3">ความคืบหน้า</p><p className="font-display text-[18px] font-semibold text-navy-800">{pct}%</p><Progress value={pct} tone="leaf" height={6} className="mt-1" /></div>
        </Card>
      </section>

      <Card className="p-5">
        <h3 className="font-display text-[15px] font-semibold text-ink flex items-center gap-2"><ClipboardCheck size={18} className="text-brand-600" />รายชื่อพนักงาน</h3>
        <p className="text-[13px] text-ink-3 mt-1 mb-2.5">บันทึกร่างไว้ก่อนได้ เมื่อส่งแล้วจะแก้ไขไม่ได้ (ถ้าต้องแก้ ติดต่อ HR)</p>
        {items.length === 0 ? (
          <Empty icon={<Users size={22} />} title="ยังไม่มีพนักงานที่ต้องประเมิน" text="HR ยังไม่ได้มอบหมายให้คุณประเมินพนักงานในรอบนี้" />
        ) : (<>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <label className="relative flex-1 min-w-[180px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="ค้นหาชื่อ ชื่อเล่น หรือรหัส" autoComplete="off"
                className="w-full h-8 rounded-[9px] border border-[#d5dfeb] bg-white pl-8 pr-3 text-[13px] text-ink outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20" />
            </label>
            <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="sm:hidden inline-flex items-center gap-1.5 h-8 px-3 rounded-[9px] border border-brand-200 bg-white text-[13px] font-medium text-brand-700">
              <SlidersHorizontal size={14} />ตัวกรอง
            </button>
            <div className={cx("w-full sm:w-auto flex-wrap gap-2", more ? "flex" : "hidden sm:flex")}>
              {depts.length > 1 && (
                <select value={f.dept} onChange={(e) => set({ dept: e.target.value })} aria-label="แผนก" className="h-8 max-w-[170px] rounded-[9px] border border-[#d5dfeb] bg-white px-2 text-[13px] text-ink outline-none focus:border-brand-500">
                  <option value="">ทุกแผนก</option>{depts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              )}
              <select value={f.sort} onChange={(e) => set({ sort: e.target.value as SortKey })} aria-label="เรียงลำดับ" className="h-8 rounded-[9px] border border-[#d5dfeb] bg-white px-2 text-[13px] text-ink outline-none focus:border-brand-500">
                <option value="name">ชื่อ ก–ฮ</option><option value="code">รหัสพนักงาน</option><option value="status">ยังไม่เริ่มก่อน</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-1">
            <div className="inline-flex max-w-full overflow-x-auto rounded-[9px] bg-[#eef1f5] p-0.5" role="group" aria-label="สถานะ">
              {ST_LABEL.map(([v, label]) => (
                <button key={v} type="button" onClick={() => set({ st: v })} aria-pressed={f.st === v}
                  className={cx("h-7 px-2.5 rounded-[7px] text-[13px] whitespace-nowrap", f.st === v ? "bg-white text-brand-700 font-medium shadow-sm" : "text-ink-2 hover:text-ink")}>
                  {label}<span className="text-ink-3 ml-1 text-xs">{count(v)}</span>
                </button>
              ))}
            </div>
            {levels.length > 1 && (
              <div className="inline-flex flex-wrap items-center gap-1" role="group" aria-label="ระดับ">
                <span className="text-xs text-ink-3 mr-0.5">ระดับ</span>
                {levels.map((l) => {
                  const on = f.levels.includes(l);
                  return (
                    <button key={l} type="button" aria-pressed={on} onClick={() => set({ levels: on ? f.levels.filter((v) => v !== l) : [...f.levels, l] })}
                      className={cx("h-7 px-2.5 rounded-[7px] border text-[13px]", on ? "bg-brand-600 border-brand-600 text-white" : "bg-white border-[#d5dfeb] text-ink-2 hover:border-brand-500")}>{l}</button>
                  );
                })}
              </div>
            )}
            <span className="ml-auto text-xs text-ink-3 whitespace-nowrap">
              {active ? `แสดง ${rows.length} จาก ${items.length} คน` : `${items.length} คน`}
              {active && <button type="button" onClick={() => setF(EMPTY)} className="ml-2 text-brand-600 hover:underline">ล้าง</button>}
            </span>
          </div>
          {rows.length === 0 ? (
            <div className="text-center py-8 text-ink-3 text-sm">ไม่พบพนักงานตามเงื่อนไข<br /><button type="button" onClick={() => setF(EMPTY)} className="text-brand-600 hover:underline mt-1">ล้างตัวกรอง</button></div>
          ) : (
          <ul className="divide-y divide-line">
            {rows.map(({ x, n }) => {
              const st = x.status ?? "none";
              const label = st === "submitted" || !open ? "ดูแบบประเมิน" : st === "draft" ? "ประเมินต่อ" : "เริ่มประเมิน";
              return (
                <li key={x.plan_id} className="py-3 grid grid-cols-[auto_1fr_auto] sm:grid-cols-[auto_1.3fr_1fr_auto_auto] gap-x-3 gap-y-2 items-center">
                  <span className="w-10 h-10 rounded-full text-white font-display font-semibold flex items-center justify-center" style={{ background: AVATAR_COLORS[n % AVATAR_COLORS.length] }} aria-hidden>{initialOf(x.info.name)}</span>
                  <div className="min-w-0">
                    <div className="font-medium text-ink truncate"><PersonName name={x.info.name} nick={x.info.nick} /></div>
                    <div className="text-xs text-ink-3">{x.emp_code} · ระดับ {x.info.level}{x.role === 2 && <span className="text-brand-600 font-medium"> · คุณเป็นผู้ประเมินคนที่ 2</span>}</div>
                  </div>
                  <div className="hidden sm:block text-sm text-ink-2 min-w-0"><div className="truncate">{x.info.position || "-"}</div><div className="text-xs text-ink-3 truncate">{x.info.dept || ""}</div></div>
                  <StatusBadge status={x.status} />
                  <Link to={`/appraisal/${x.plan_id}`} className={cx("inline-flex items-center justify-center h-8 px-3 rounded-[10px] text-[13px] font-medium whitespace-nowrap",
                    st === "none" && open ? "bg-brand-600 text-white hover:bg-brand-700" : "bg-white text-brand-700 border border-brand-200 hover:bg-brand-50")}>{label}</Link>
                </li>
              );
            })}
          </ul>
          )}
        </>)}
      </Card>
    </div>
  );
}
