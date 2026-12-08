/* ปรับเงินเดือนตามผลประเมิน: อ่านอัตราปัจจุบันจากระบบเงินเดือน → HR ใส่ % ตามเกรด (หรือพิมพ์อัตรารายคน) → ส่งกลับเข้าระบบเงินเดือน */
import { useEffect, useMemo, useState } from "react";
import { Button, Field, Modal } from "../../components/ui";
import { GRADES } from "../../lib/annualScoring";
import type { HrPerson, PersonResult } from "../../lib/annualHr";
import { appliedRaise, raiseNote, targetSalary, type PayInfo } from "../../lib/annualRaise";
import { PersonName, fmtN } from "../appraisal/helpers";
import { useHr } from "./ctx";

type Load = PayInfo | { state: "error"; message: string };
type Sent = { ok: boolean; text: string };
const money = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
const SAVE_TEXT = { conflict: "มีคนแก้ข้อมูลไปก่อน — ปิดแล้วเปิดใหม่", denied: "ไม่มีสิทธิ์แก้เงินเดือน", missing: "ไม่พบในระบบเงินเดือน" };

export default function RaiseModal({ people, results, onClose }: { people: HrPerson[]; results: Map<string, PersonResult>; onClose: () => void }) {
  const { api, ov, toast } = useHr();
  const [pay, setPay] = useState<Record<string, Load>>({});
  const [pct, setPct] = useState<Record<string, string>>({});
  const [override, setOverride] = useState<Record<string, string>>({});
  const [from, setFrom] = useState("");
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [sent, setSent] = useState<Record<string, Sent>>({});
  const [busy, setBusy] = useState(false);

  // อ่านอัตราปัจจุบันครั้งละ 4 คน (การเปิดดูถูกบันทึกในประวัติของระบบเงินเดือน)
  useEffect(() => {
    let stop = false;
    const queue = [...people];
    const worker = async () => {
      for (let p = queue.shift(); p && !stop; p = queue.shift()) {
        const code = p.emp_code;
        const info: Load = await api.payInfo(code).catch((e) => ({ state: "error" as const, message: e instanceof Error ? e.message : String(e) }));
        if (!stop) setPay((m) => ({ ...m, [code]: info }));
      }
    };
    for (let i = 0; i < 4; i++) void worker();
    return () => { stop = true; };
  }, [api, people]);

  const rows = useMemo(() => people.map((p) => {
    const r = results.get(p.plan_id)!;
    const info = pay[p.emp_code];
    const ok = info && info.state === "ok" ? info : null;
    const done = ok ? appliedRaise(ok, ov.year) : null;
    const next = ok && !done ? targetSalary(ok, pct[r.grade.grade], override[p.emp_code]) : 0;
    return { p, r, info, ok, done, next, selected: !!next && !off[p.emp_code] && !sent[p.emp_code]?.ok };
  }), [people, results, pay, pct, override, off, sent, ov.year]);

  const loading = rows.filter((x) => !x.info).length;
  const picked = rows.filter((x) => x.selected);
  const increase = picked.reduce((s, x) => s + (x.ok!.daily ? 0 : x.next - x.ok!.salary), 0);
  const denied = rows.some((x) => x.info?.state === "denied");
  const grades = GRADES.filter((g) => rows.some((x) => x.r.grade.grade === g.grade));

  const send = async () => {
    if (!from) { toast("กรุณาระบุวันที่อัตราใหม่มีผล", "crit"); return; }
    if (!window.confirm(`ปรับเงินเดือน ${picked.length} คน มีผลตั้งแต่ ${from}\nรายเดือนเพิ่มรวม ${money(increase)} บาท/เดือน\n\nส่งเข้าระบบเงินเดือนเลยใช่ไหม?`)) return;
    setBusy(true);
    let n = 0;
    for (const x of picked) {
      let res: Sent;
      try {
        const st = await api.payRaise(x.p.emp_code, x.ok!.base, x.next, from, raiseNote(ov.year));
        res = st === "ok" ? { ok: true, text: `ส่งแล้ว (${money(x.next)})` } : { ok: false, text: SAVE_TEXT[st] };
        if (st === "ok") n++;
      } catch (e) { res = { ok: false, text: e instanceof Error ? e.message : String(e) }; }
      setSent((m) => ({ ...m, [x.p.emp_code]: res }));
    }
    setBusy(false);
    toast(`ส่งเข้าระบบเงินเดือนแล้ว ${n} จาก ${picked.length} คน`, n === picked.length ? "good" : "crit");
  };

  const status = (x: (typeof rows)[number]) => {
    const s = sent[x.p.emp_code];
    if (s) return <span className={s.ok ? "text-[#087a08]" : "text-[#b42318]"}>{s.text}</span>;
    if (!x.info) return <span className="text-ink-3">กำลังโหลด…</span>;
    if (x.info.state === "denied") return <span className="text-[#b42318]">ไม่มีสิทธิ์</span>;
    if (x.info.state === "missing") return <span className="text-[#8a5a00]">ไม่มีในระบบเงินเดือน</span>;
    if (x.info.state === "error") return <span className="text-[#b42318]">{x.info.message}</span>;
    if (x.done) return <span className="text-ink-2">ปรับแล้ว ({money(x.done.salary)})</span>;
    if (!(x.info.salary > 0)) return <span className="text-[#8a5a00]">ยังไม่มีเงินเดือน</span>;
    return null;
  };

  return (
    <Modal open wide onClose={() => { if (!busy) onClose(); }} title={`ปรับเงินเดือนตามผลประเมิน ${ov.year}`}
      footer={<>
        <span className="mr-auto self-center text-sm text-ink-2">{loading ? `กำลังโหลด… เหลือ ${loading} คน` : `เลือก ${picked.length} คน · เพิ่มรวม ${money(increase)} บาท/เดือน`}</span>
        <Button variant="secondary" onClick={onClose} disabled={busy}>ปิด</Button>
        <Button onClick={send} disabled={busy || !!loading || !picked.length}>{busy ? "กำลังส่ง…" : "ส่งเข้าระบบเงินเดือน"}</Button>
      </>}>
      <div className="space-y-4 text-sm">
        <p className="text-ink-2">เฉพาะผู้ที่ประเมินครบและมีสิทธิ์ปรับเงินเดือน {people.length} คน · อัตราปรับให้กรอกตามที่ผู้บริหารอนุมัติ ระบบไม่ได้คำนวณให้</p>
        {ov.settings.phase < 4 && <p className="rounded-lg bg-[#fff6e0] text-[#8a5a00] px-3 py-2">รอบประเมินยังไม่ถึงขั้น "สรุปและประกาศผล" — เกรดอาจยังเปลี่ยนได้</p>}
        {denied && <p className="rounded-lg bg-[#fdecec] text-[#b42318] px-3 py-2">บัญชีนี้ไม่มีสิทธิ์ดูข้อมูลเงินเดือน (ต้องเป็น ผู้ดูแลระบบ / HR / บัญชี ในระบบเงินเดือน)</p>}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="อัตราใหม่มีผลตั้งแต่"><input type="date" className="input w-44" value={from} onChange={(e) => setFrom(e.target.value)} disabled={busy} /></Field>
          {grades.map((g) => (
            <Field key={g.grade} label={`เกรด ${g.grade} ปรับ (%)`}>
              <input type="number" min="0" step="0.1" className="input w-24" value={pct[g.grade] ?? ""} onChange={(e) => setPct({ ...pct, [g.grade]: e.target.value })} disabled={busy} />
            </Field>
          ))}
        </div>
        <div className="overflow-x-auto border border-line rounded-xl">
          <table className="w-full">
            <thead className="text-xs text-ink-3 bg-canvas"><tr>
              <th className="px-3 py-2" /><th className="text-left px-3 py-2 font-medium">พนักงาน</th><th className="px-3 py-2 font-medium">เกรด</th>
              <th className="text-right px-3 py-2 font-medium">ปัจจุบัน</th><th className="text-right px-3 py-2 font-medium">อัตราใหม่</th><th className="text-left px-3 py-2 font-medium">สถานะ</th>
            </tr></thead>
            <tbody>
              {rows.map((x) => {
                const code = x.p.emp_code;
                const editable = !!x.ok && !x.done && x.ok.salary > 0 && !sent[code]?.ok;
                return (
                  <tr key={code} className="border-t border-line">
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`เลือก ${x.p.info.name ?? code}`} checked={x.selected} disabled={!x.next || busy || !!sent[code]?.ok} onChange={(e) => setOff({ ...off, [code]: !e.target.checked })} /></td>
                    <td className="px-3 py-2 min-w-[170px]"><div className="font-medium text-ink"><PersonName name={x.p.info.name ?? code} nick={x.p.info.nick} /></div><div className="text-xs text-ink-3">{code}{x.ok?.daily ? " · รายวัน" : ""}</div></td>
                    <td className="px-3 py-2 text-center"><b style={{ color: x.r.grade.color }}>{x.r.grade.grade}</b><div className="text-xs text-ink-3">{fmtN(x.r.total)}%</div></td>
                    <td className="px-3 py-2 text-right">{x.ok ? money(x.ok.salary) : "—"}</td>
                    <td className="px-3 py-2 text-right">
                      {editable ? <input type="number" min="0" step="any" aria-label={`อัตราใหม่ของ ${x.p.info.name ?? code}`} className="input w-28 text-right" value={override[code] ?? (x.next || "")} onChange={(e) => setOverride({ ...override, [code]: e.target.value })} disabled={busy} /> : "—"}
                    </td>
                    <td className="px-3 py-2">{status(x)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink-3">ย้อนไปงวดที่ปิดแล้ว ระบบเงินเดือนจะคิดตกเบิกให้ · งวดที่ยังไม่ปิดต้องคำนวณเงินเดือนใหม่</p>
      </div>
    </Modal>
  );
}
