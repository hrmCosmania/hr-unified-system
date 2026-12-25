/* HR กรอก/แก้แบบประเมินแทนผู้ประเมิน — #/annual/form/:planId/:slot (slot 1 = ผู้ประเมินหลัก, 2 = คนที่ 2)
   ใช้แบบฟอร์มเดียวกับหน้าผู้ประเมิน · ส่งแล้วต้อง "เปิดให้แก้" ก่อนจึงจะแก้ได้ */
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { RotateCcw, UserCog } from "lucide-react";
import { useStore } from "../../data/store";
import { Button, Card } from "../../components/ui";
import { normalizeForm, type AnnualInfo } from "../../lib/annual";
import { attendanceScore, behaviorMax, competencyMax, disciplineScore, kpiMax } from "../../lib/annualScoring";
import { autoAttByCode, effectiveAtt } from "../../lib/annualAttendance";
import { formOf, getHrApi, isLineLead, type HrOverview } from "../../lib/annualHr";
import { FormEditor } from "../appraisal/AppraisalForm";
import { fmtDate } from "../appraisal/helpers";
import { hrCache, nameLabel } from "./ctx";

export default function AnnualHrForm() {
  const { planId, slot: slotParam } = useParams();
  const slot: 1 | 2 = slotParam === "2" ? 2 : 1;
  const api = useMemo(() => getHrApi(), []);
  const { toast } = useStore();
  const navigate = useNavigate();
  const [ov, setOvState] = useState<HrOverview | null>(hrCache.ov);
  const [dir, setDir] = useState(hrCache.dir ?? []);
  const [attSrc, setAttSrc] = useState(hrCache.att);
  const setOv = (fn: (o: HrOverview) => HrOverview) => setOvState((cur) => { if (!cur) return cur; const n = fn(cur); hrCache.ov = n; return n; });

  useEffect(() => {
    let alive = true;
    if (!hrCache.ov) api.overview().then((o) => { if (alive && o) { hrCache.ov = o; setOvState(o); } }, (e) => toast(e instanceof Error ? e.message : String(e), "crit"));
    if (!hrCache.dir) api.employees().then((d) => { hrCache.dir = d; if (alive) setDir(d); }, () => undefined);
    return () => { alive = false; };
  }, [api, toast]);
  // สถิติจากระบบเงินเดือน ใช้คิดเกรดเบื้องต้น (ปกติแคชไว้แล้วจากหน้าประเมินประจำปี)
  useEffect(() => {
    if (attSrc || !dir.length) return;
    let alive = true;
    api.attendance(dir.map((x) => x.code)).then((a) => { hrCache.att = a; if (alive) setAttSrc(a); }, () => undefined);
    return () => { alive = false; };
  }, [api, attSrc, dir]);

  const back = () => navigate("/annual?tab=people");
  if (!ov) return <p className="text-sm text-ink-3">กำลังโหลด…</p>;
  const p = ov.people.find((x) => x.plan_id === planId);
  const f = p ? formOf(p, slot) : undefined;
  if (!p || !f) return <Navigate to="/annual?tab=people" replace />;

  const level = p.info.level || "O1";
  const info: AnnualInfo = { ...p.info, name: p.info.name ?? p.emp_code, level, compMax: p.info.compMax ?? competencyMax(level), kpiMax: p.info.kpiMax ?? kpiMax(level), behaviorMax: p.info.behaviorMax ?? behaviorMax(level) };
  // คะแนนสถิติชุดเดียวกับแท็บผลการประเมิน: ค่าจากระบบเงินเดือน แทนที่ด้วยค่าที่ HR แก้
  if (attSrc) {
    const v = effectiveAtt(autoAttByCode(attSrc.records, ov.settings.cycle_start, ov.settings.cycle_end)[p.emp_code] ?? { late: 0, sick: 0, personal: 0, absent: 0 }, p.att);
    const s = attendanceScore(v);
    info.att = { ...v, score: { ...s.parts, total: s.total, max: s.max } };
  }
  const prelim = { disc: disciplineScore(p.disc_code, ov.settings.discipline_table).score, line_lead: isLineLead(p), two: !!p.evaluator2_code };
  const code = slot === 2 ? p.evaluator2_code : p.evaluator_code;
  const who = nameLabel(dir.find((d) => d.code === code), code);
  const locked = f.status === "submitted";

  const reopen = async () => {
    try {
      const ok = await api.reopen(p.plan_id, slot);
      if (ok) setOv((o) => ({ ...o, people: o.people.map((x) => (x.plan_id === p.plan_id ? { ...x, forms: x.forms.map((g) => (g.slot === slot ? { ...g, status: "draft", submitted_at: null } : g)) } : x)) }));
      toast(ok ? "เปิดให้แก้ไขแล้ว (ย้อนเป็นฉบับร่าง)" : "แบบนี้ยังไม่ได้ส่ง", ok ? "good" : "crit");
    } catch (e) { toast(e instanceof Error ? e.message : String(e), "crit"); }
  };

  return (
    <div>
      <Card className="mb-4 p-4 flex flex-wrap items-center gap-3">
        <UserCog size={20} className="text-brand-600 shrink-0" />
        <div className="flex-1 min-w-[220px] text-sm">
          <b>HR กรอกแทนผู้ประเมิน{p.evaluator2_code ? `คนที่ ${slot}` : ""}</b> — {who}
          <div className="text-ink-3 text-[13px]">{f.updated_at ? `บันทึกล่าสุด ${fmtDate(f.updated_at)}${f.updated_by === "hr" ? " (โดย HR)" : ""}` : "ยังไม่มีการบันทึก"}</div>
        </div>
        {locked && <Button variant="secondary" size="sm" onClick={reopen}><RotateCcw size={14} />เปิดให้แก้ไข</Button>}
      </Card>
      <FormEditor key={`${p.plan_id}-${slot}-${locked}`} asHr backLabel="กลับหน้ารายชื่อ"
        item={{ plan_id: p.plan_id, emp_code: p.emp_code, info, prelim, form: normalizeForm(f.form), status: f.status, submitted_at: f.submitted_at }}
        locked={locked} lockedNote={`ส่งผลการประเมินแล้ว${f.submitted_at ? " เมื่อ " + fmtDate(f.submitted_at) : ""} — กด "เปิดให้แก้ไข" ด้านบนถ้าต้องการแก้`}
        banner={<>แบบประเมินนี้ของผู้ประเมิน <b>{who}</b> — สิ่งที่บันทึกจะถือว่ากรอกโดย HR</>}
        save={(form, submit) => api.saveForm(p.plan_id, slot, form, submit)}
        onSaved={(res) => setOv((o) => ({ ...o, people: o.people.map((x) => (x.plan_id === p.plan_id ? { ...x, forms: x.forms.map((g) => (g.slot === slot ? { ...g, status: res.status, updated_at: res.updated_at, submitted_at: res.submitted_at, updated_by: "hr", form: normalizeForm(res.form) } : g)) } : x)) }))}
        exit={back} toast={toast} />
    </div>
  );
}
