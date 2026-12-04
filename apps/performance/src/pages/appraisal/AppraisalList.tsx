import { Link } from "react-router-dom";
import { CalendarDays, CircleCheck, ClipboardCheck, Lock, Users } from "lucide-react";
import { Card, Empty, Progress, cx } from "../../components/ui";
import { useAppraisal } from "./AppraisalApp";
import { AVATAR_COLORS, PersonName, StatusBadge, fmtDate, initialOf } from "./helpers";

export default function AppraisalList() {
  const { me, items } = useAppraisal();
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
        <p className="text-[13px] text-ink-3 mt-1 mb-3">บันทึกร่างไว้ก่อนได้ เมื่อส่งแล้วจะแก้ไขไม่ได้ (ถ้าต้องแก้ ติดต่อ HR)</p>
        {items.length === 0 ? (
          <Empty icon={<Users size={22} />} title="ยังไม่มีพนักงานที่ต้องประเมิน" text="HR ยังไม่ได้มอบหมายให้คุณประเมินพนักงานในรอบนี้" />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((x, n) => {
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
      </Card>
    </div>
  );
}
