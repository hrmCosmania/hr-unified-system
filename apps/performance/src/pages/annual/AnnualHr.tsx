/* ประเมินผลประจำปี (HR) — เข้าที่ #/annual · ภาพรวม/ตั้งค่ารอบ · ผู้ประเมิน · สถิติ & วินัย · ผลการประเมิน · บัญชีผู้ประเมิน
   สูตรคะแนนอยู่ที่ src/lib/annualScoring.ts · ข้อมูลผ่านฟังก์ชัน pm.annual_hr_* (src/lib/annualHr.ts) */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Award } from "lucide-react";
import { useStore } from "../../data/store";
import { Card, Empty, PageHeader, Tabs } from "../../components/ui";
import { autoAttByCode } from "../../lib/annualAttendance";
import { getHrApi, inCompany, inRound, isOut, resultOf, type HrOverview, type HrPerson, type PersonPatch, type PersonResult } from "../../lib/annualHr";
import { HrCtxProvider, hrCache, useWorkingCompany, type HrCtx } from "./ctx";
import OverviewTab, { EmptyRound } from "./OverviewTab";
import PeopleTab from "./PeopleTab";
import AttendanceTab from "./AttendanceTab";
import ResultsTab from "./ResultsTab";
import CalibrationTab from "./CalibrationTab";
import AccountsTab from "./AccountsTab";

type Tab = "overview" | "people" | "attendance" | "results" | "calibration" | "accounts";
const TABS: Tab[] = ["overview", "people", "attendance", "results", "calibration", "accounts"];

const msgOf = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));

export default function AnnualHr() {
  const api = useMemo(() => getHrApi(), []);
  const { toast } = useStore();
  const [params, setParams] = useSearchParams();
  const tab: Tab = (TABS as string[]).includes(params.get("tab") ?? "") ? (params.get("tab") as Tab) : "overview";
  const setTab = (t: Tab) => setParams(t === "overview" ? {} : { tab: t }, { replace: true });

  const [ovAll, setOvState] = useState<HrOverview | null>(hrCache.ov);
  const company = useWorkingCompany();
  // แสดงเฉพาะบริษัทที่เลือกไว้ (ข้อมูลทั้งหมดยังอยู่ครบใน ovAll — การแก้ไขทำกับตัวเต็ม)
  const ov = useMemo(() => (ovAll && company ? { ...ovAll, people: ovAll.people.filter((p) => inCompany(p.info.company, company)) } : ovAll), [ovAll, company]);
  const [dir, setDir] = useState(hrCache.dir ?? []);
  const [attSrc, setAttSrc] = useState(hrCache.att);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(hrCache.ov ? "ready" : "loading");
  const [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const setOv = useCallback((fn: (o: HrOverview) => HrOverview) => {
    setOvState((cur) => { if (!cur) return cur; const next = fn(cur); hrCache.ov = next; return next; });
  }, []);

  const load = useCallback(async () => {
    try {
      const [o, d] = await Promise.all([api.overview(), api.employees()]);
      if (!alive.current) return;
      hrCache.ov = o; hrCache.dir = d; setOvState(o); setDir(d); setStatus("ready"); setError("");
      api.attendance(d.map((x) => x.code)).then((a) => { hrCache.att = a; if (alive.current) setAttSrc(a); });
    } catch (e) {
      if (!alive.current) return;
      setError(msgOf(e)); if (!hrCache.ov) setStatus("error");
    }
  }, [api]);
  useEffect(() => { load(); }, [load]);

  const autoAtt = useMemo(() => (ov && attSrc ? autoAttByCode(attSrc.records, ov.settings.cycle_start, ov.settings.cycle_end) : {}), [ov, attSrc]);
  const results = useMemo(() => {
    const m = new Map<string, PersonResult>();
    if (ov) ov.people.filter(inRound).forEach((p) => m.set(p.plan_id, resultOf(p, ov.settings, autoAtt[p.emp_code])));
    return m;
  }, [ov, autoAtt]);

  const updatePerson = useCallback(async (p: HrPerson, patch: PersonPatch, opts?: { reload?: boolean }) => {
    try {
      const res = await api.setPerson(p.plan_id, patch);
      if (opts?.reload) await load();
      else setOv((o) => ({ ...o, people: o.people.map((x) => (x.plan_id === p.plan_id ? { ...x, ...patch, weight2: res.weight2 } as HrPerson : x)) }));
      return true;
    } catch (e) { toast(msgOf(e), "crit"); return false; }
  }, [api, load, setOv, toast]);

  const ctx: HrCtx | null = useMemo(() => (ov && ovAll ? { api, ov, allPeople: ovAll.people, dir, attSrc, autoAtt, results, toast, updatePerson, reload: load, setOv } : null), [api, ov, ovAll, dir, attSrc, autoAtt, results, toast, updatePerson, load, setOv]);

  const header = <PageHeader icon={<Award size={22} />} title="ประเมินผลประจำปี" subtitle={ov ? `รอบปี ${ov.year} · พิจารณาโบนัสและปรับเงินเดือน${company ? ` · เฉพาะบริษัท ${company}` : ""}` : "ผู้ประเมิน · สถิติ/วินัย · เกรด · โบนัส · ปรับเงินเดือน"} />;

  if (status === "loading") return <div>{header}<p className="text-sm text-ink-3">กำลังโหลด…</p></div>;
  if (status === "error") return <div>{header}<Card className="p-6"><Empty icon={<Award size={22} />} title="โหลดข้อมูลไม่สำเร็จ" text={error} /></Card></div>;

  // ยังไม่มีการตั้งค่ารอบ: ให้ตั้งค่า/นำเข้าจากหน้าเดิมก่อน (ใช้ได้เฉพาะหน้าภาพรวม)
  if (!ctx) {
    return (
      <div>{header}
        <EmptyRound api={api} toast={toast} reload={load} />
      </div>
    );
  }

  const people = ov!.people;
  const open = people.filter((p) => !isOut(p));
  return (
    <HrCtxProvider.Provider value={ctx}>
      <div>
        {header}
        {error && <p className="mb-3 rounded-lg border border-red-200 bg-crit-bg px-3 py-2 text-sm text-crit" role="alert">โหลดข้อมูลล่าสุดไม่สำเร็จ ({error}) — แสดงข้อมูลที่โหลดไว้ก่อนหน้า</p>}
        <Tabs value={tab} onChange={setTab} items={[
          { value: "overview", label: "ภาพรวม & ตั้งค่ารอบ" },
          { value: "people", label: "ผู้ประเมิน & ความคืบหน้า", count: open.filter((p) => p.forms.length).length },
          { value: "attendance", label: "สถิติ & วินัย" },
          { value: "results", label: "ผลการประเมิน" },
          { value: "calibration", label: "เทียบเกรด (HR)" },
          { value: "accounts", label: "บัญชีผู้ประเมิน" },
        ]} />
        <div className="mt-5">
          {tab === "overview" && <OverviewTab />}
          {tab === "people" && <PeopleTab />}
          {tab === "attendance" && <AttendanceTab />}
          {tab === "results" && <ResultsTab />}
          {tab === "calibration" && <CalibrationTab />}
          {tab === "accounts" && <AccountsTab />}
        </div>
      </div>
    </HrCtxProvider.Provider>
  );
}
