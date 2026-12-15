import { useMemo, useState } from "react";
import { Info, Save, Search, TriangleExclamationPoint } from "lucide-react";
import { Button, Card, CardTitle, Empty } from "../../components/ui";
import { ATTENDANCE_RULES, attendanceScore, disciplineScore, type AttKey, type DisciplineRow } from "../../lib/annualScoring";
import { inRound, type HrPerson } from "../../lib/annualHr";
import { PersonName } from "../appraisal/helpers";
import { useHr } from "./ctx";
import { FilterRow, Pick, SearchBox, deptsOf, matchText } from "./filters";

const KEYS = Object.keys(ATTENDANCE_RULES) as AttKey[];
/* วัน/ครั้ง แสดงทศนิยมไม่เกิน 2 ตำแหน่ง */
const n2 = (v: unknown) => String(Math.round((Number(v) || 0) * 100) / 100);
const PAGE = 25;

function AttRow({ p }: { p: HrPerson }) {
  const { ov, autoAtt, updatePerson } = useHr();
  const auto = autoAtt[p.emp_code] ?? { late: 0, sick: 0, personal: 0, absent: 0 };
  const [busy, setBusy] = useState(false);
  const eff = { ...auto, ...Object.fromEntries(KEYS.filter((k) => p.att[k] != null && p.att[k] !== "").map((k) => [k, Number(p.att[k])])) };
  const score = attendanceScore(eff);
  const disc = disciplineScore(p.disc_code, ov.settings.discipline_table);
  const commit = async (k: AttKey, raw: string) => {
    const cur = p.att[k] == null || p.att[k] === "" ? "" : n2(p.att[k]);
    const next = raw.trim() === "" ? "" : n2(Math.max(0, Number(raw) || 0));
    if (next === cur) return;
    const att = { ...p.att };
    if (next === "") delete att[k]; else att[k] = Number(next);
    setBusy(true); await updatePerson(p, { att }); setBusy(false);
  };
  return (
    <tr className="border-t border-line align-top">
      <td className="px-3 py-2.5 min-w-[190px]">
        <div className="font-medium text-ink"><PersonName name={p.info.name ?? p.emp_code} nick={p.info.nick} /></div>
        <div className="text-xs text-ink-3">{p.emp_code} · {p.info.position || "-"}</div>
      </td>
      {KEYS.map((k) => {
        const over = p.att[k] != null && p.att[k] !== "";
        return (
          <td key={k} className="px-2 py-2.5">
            <input key={String(p.att[k]) + auto[k]} type="number" min={0} step={k === "late" ? 1 : 0.01} disabled={busy} aria-label={`${ATTENDANCE_RULES[k].label} ของ ${p.info.name ?? p.emp_code}`}
              className={`input py-1.5 w-[74px] ${over ? "border-brand-500 bg-brand-50" : ""}`} placeholder={n2(auto[k])} defaultValue={over ? n2(p.att[k]) : ""}
              onBlur={(e) => commit(k, e.target.value)} />
            <div className="text-[11px] text-ink-3 mt-0.5">{over ? `ระบบ ${n2(auto[k])}` : "ตามระบบ"}</div>
          </td>
        );
      })}
      <td className="px-3 py-2.5 text-center"><b>{score.total}</b><span className="text-ink-3"> / 50</span></td>
      <td className="px-3 py-2.5 min-w-[230px]">
        <select className="input py-1.5" aria-label={`วินัยของ ${p.info.name ?? p.emp_code}`} disabled={busy} value={ov.settings.discipline_table.some((r) => r.code === p.disc_code) ? p.disc_code : "none"}
          onChange={async (e) => { setBusy(true); await updatePerson(p, { disc_code: e.target.value }); setBusy(false); }}>
          {ov.settings.discipline_table.map((r) => <option key={r.code} value={r.code}>{r.label} ({r.score})</option>)}
        </select>
      </td>
      <td className="px-3 py-2.5 text-center"><b>{disc.score}</b><span className="text-ink-3"> / 40</span></td>
    </tr>
  );
}

function DisciplineTable() {
  const { api, ov, toast, setOv } = useHr();
  const [rows, setRows] = useState<DisciplineRow[]>(() => JSON.parse(JSON.stringify(ov.settings.discipline_table)));
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(ov.settings.discipline_table);
  const bad = rows.some((r) => !r.label.trim() || !(Number(r.score) >= 0 && Number(r.score) <= 40));
  const save = async () => {
    setBusy(true);
    try {
      const table = rows.map((r) => ({ ...r, label: r.label.trim(), score: Number(r.score) }));
      await api.setSettings({ discipline_table: table });
      setOv((o) => ({ ...o, settings: { ...o.settings, discipline_table: table } }));
      toast("บันทึกตารางคะแนนวินัยแล้ว");
    } catch (e) { toast(e instanceof Error ? e.message : String(e), "crit"); } finally { setBusy(false); }
  };
  return (
    <Card className="p-5">
      <CardTitle action={<Button size="sm" disabled={!dirty || bad || busy} onClick={save}><Save size={14} />บันทึก</Button>}>ตารางคะแนนวินัย (ข้อ 4.2.2 · เต็ม 40)</CardTitle>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={r.code} className="grid grid-cols-[1fr_88px] gap-2">
            <input className="input" aria-label={`ข้อความระดับวินัย ${i + 1}`} value={r.label} onChange={(e) => setRows((xs) => xs.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)))} />
            <input className="input" type="number" min={0} max={40} aria-label={`คะแนนระดับวินัย ${i + 1}`} value={r.score} onChange={(e) => setRows((xs) => xs.map((x, n) => (n === i ? { ...x, score: e.target.value as unknown as number } : x)))} />
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function AttendanceTab() {
  const { ov, attSrc, autoAtt } = useHr();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [stat, setStat] = useState("");
  const [disc, setDisc] = useState("");
  const [page, setPage] = useState(0);
  const people = useMemo(() => ov.people.filter(inRound), [ov.people]);
  const depts = useMemo(() => deptsOf(people), [people]);
  const table = ov.settings.discipline_table;
  const discOf = (p: HrPerson) => (table.some((r) => r.code === p.disc_code) ? p.disc_code : "none");
  const rows = useMemo(() => people.filter((p) => {
    if (!matchText(p, q)) return false;
    if (dept && (p.info.dept?.trim() ?? "") !== dept) return false;
    if (disc && discOf(p) !== disc) return false;
    if (stat) {
      const auto = autoAtt[p.emp_code] ?? { late: 0, sick: 0, personal: 0, absent: 0 };
      const manual = KEYS.some((k) => p.att[k] != null && p.att[k] !== "");
      const eff = { ...auto, ...Object.fromEntries(KEYS.filter((k) => p.att[k] != null && p.att[k] !== "").map((k) => [k, Number(p.att[k])])) };
      const full = attendanceScore(eff).total >= 50;
      if (stat === "deduct" && full) return false;
      if (stat === "full" && !full) return false;
      if (stat === "manual" && !manual) return false;
    }
    return true;
  }), [people, q, dept, stat, disc, autoAtt, table]);
  const reset = (fn: () => void) => { fn(); setPage(0); };
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), cur = Math.min(page, pages - 1);
  return (
    <div className="space-y-4">
      <Card className="p-4">
        {attSrc === null ? <p className="text-sm text-ink-3">กำลังโหลดสถิติจากระบบเงินเดือน…</p>
          : attSrc.error ? <p className="flex gap-2 text-sm text-warn"><TriangleExclamationPoint size={16} className="shrink-0 mt-0.5" /><span>อ่านข้อมูลขาด ลา มาสาย จากระบบเงินเดือนไม่ได้ ({attSrc.error}) — ค่าอัตโนมัติจะเป็น 0 ทั้งหมด ตรวจสอบสิทธิ์ของบัญชีนี้ในระบบเงินเดือน หรือกรอกค่าเองในตาราง</span></p>
          : attSrc.periods.length === 0 ? <p className="flex gap-2 text-sm text-warn"><TriangleExclamationPoint size={16} className="shrink-0 mt-0.5" /><span>ระบบเงินเดือนยังไม่มีผลคำนวณเวลา — ค่าอัตโนมัติจึงเป็น 0 (คะแนนสถิติเต็ม) จนกว่า HR กรอกค่าเอง หรือระบบเงินเดือนคำนวณงวดเสร็จ</span></p>
          : <p className="flex gap-2 text-sm text-ink-2"><Info size={16} className="shrink-0 mt-0.5 text-brand-600" /><span>ค่าอัตโนมัติมาจากระบบเงินเดือนงวด {attSrc.periods.join(", ")} ในช่วง {ov.settings.cycle_start} ถึง {ov.settings.cycle_end}</span></p>}
        <p className="mt-2 text-[13px] text-ink-3">ช่องที่กรอกเอง (สีน้ำเงิน) ชนะค่าอัตโนมัติ · ล้างช่องให้ว่างเพื่อกลับไปใช้ค่าอัตโนมัติ · สาย/ขาดนับเป็นครั้ง ลานับเป็นวัน</p>
      </Card>
      <FilterRow active={!!(q || dept || stat || disc)} onClear={() => reset(() => { setQ(""); setDept(""); setStat(""); setDisc(""); })}>
        <SearchBox value={q} onChange={(v) => reset(() => setQ(v))} />
        <Pick label="ฝ่าย" value={dept} onChange={(v) => reset(() => setDept(v))} all="ทุกฝ่าย" options={depts.map((d) => ({ value: d, label: d }))} />
        <Pick label="สถิติ" value={stat} onChange={(v) => reset(() => setStat(v))} all="สถิติทั้งหมด"
          options={[{ value: "deduct", label: "ถูกหักคะแนนสถิติ" }, { value: "full", label: "สถิติเต็ม 50" }, { value: "manual", label: "HR กรอกเอง" }]} />
        <Pick label="วินัย" value={disc} onChange={(v) => reset(() => setDisc(v))} all="วินัยทุกระดับ" options={table.map((r) => ({ value: r.code, label: `${r.label} (${r.score})` }))} />
      </FilterRow>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3 bg-canvas">
            <tr>
              <th className="text-left px-3 py-2 font-medium">พนักงาน</th>
              {KEYS.map((k) => <th key={k} className="text-left px-2 py-2 font-medium">{ATTENDANCE_RULES[k].label} ({ATTENDANCE_RULES[k].unit})</th>)}
              <th className="px-3 py-2 font-medium">คะแนนสถิติ</th><th className="text-left px-3 py-2 font-medium">วินัย</th><th className="px-3 py-2 font-medium">คะแนนวินัย</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(cur * PAGE, cur * PAGE + PAGE).map((p) => <AttRow key={p.plan_id} p={p} />)}
            {rows.length === 0 && <tr><td colSpan={8}><Empty icon={<Search size={20} />} title="ไม่พบรายชื่อ" /></td></tr>}
          </tbody>
        </table>
      </Card>
      <div className="flex items-center justify-between text-sm text-ink-3">
        <span>{rows.length} คน</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</Button>
          <span className="px-2">หน้า {cur + 1} / {pages}</span>
          <Button variant="ghost" size="sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</Button>
        </div>
      </div>
      <DisciplineTable />
    </div>
  );
}
