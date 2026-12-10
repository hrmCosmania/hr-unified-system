import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, KeyRound, RefreshCw, TriangleExclamationPoint, UserPlus } from "lucide-react";
import { Button, Card, CardTitle, Empty, Modal } from "../../components/ui";
import { inRound, overallStatus, formOf, resignedEvaluators, type AccountResult, type AccountRow } from "../../lib/annualHr";
import { fmtDate } from "../appraisal/helpers";
import { DEMO } from "../../lib/annual";
import { watchOnline, type OnlineMap } from "../../lib/presence";
import { nameLabel, useHr } from "./ctx";

const msgOf = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
const portalUrl = () => new URL("#/appraisal", location.origin + import.meta.env.BASE_URL).toString();

export default function AccountsTab() {
  const { api, ov, dir, toast } = useHr();
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [results, setResults] = useState<AccountResult[]>([]);
  const [confirm, setConfirm] = useState<{ action: "create" | "reset"; codes: string[] } | null>(null);

  const refresh = useCallback(async () => {
    try { setAccounts(await api.accounts()); setErr(""); }
    catch (e) { setAccounts(null); setErr(/Could not find the function/i.test(msgOf(e)) ? "ยังไม่ได้ติดตั้งส่วนฐานข้อมูลของบัญชีผู้ประเมิน (appraisal_setup.sql)" : msgOf(e)); }
  }, [api]);
  useEffect(() => { refresh(); }, [refresh]);
  const [online, setOnline] = useState<OnlineMap>(new Map());
  useEffect(() => (DEMO ? undefined : watchOnline(setOnline)), []);

  const evaluators = useMemo(() => {
    const m = new Map<string, { code: string; first: number; second: number; done: number }>();
    const add = (code: string | null, slot: 1 | 2, p: Parameters<typeof formOf>[0]) => {
      if (!code) return;
      const e = m.get(code) ?? { code, first: 0, second: 0, done: 0 };
      if (slot === 1) e.first++; else e.second++;
      if (formOf(p, slot)?.status === "submitted") e.done++;
      m.set(code, e);
    };
    ov.people.filter(inRound).forEach((p) => { add(p.evaluator_code, 1, p); add(p.evaluator2_code, 2, p); });
    return [...m.values()].sort((a, b) => (dir.find((d) => d.code === a.code)?.name ?? a.code).localeCompare(dir.find((d) => d.code === b.code)?.name ?? b.code, "th"));
  }, [ov.people, dir]);
  const acc = useMemo(() => new Map((accounts ?? []).map((a) => [a.emp_code, a])), [accounts]);
  const gone = useMemo(() => resignedEvaluators(ov.people.filter(inRound)), [ov.people]);
  const missing = evaluators.filter((e) => !acc.has(e.code) && !gone.has(e.code));
  const nameOf = (code: string) => nameLabel(dir.find((d) => d.code === code), code);
  const pendingTotal = ov.people.filter((p) => inRound(p) && overallStatus(p) !== "done").length;

  const run = async () => {
    if (!confirm) return;
    setBusy(confirm.action); setResults([]);
    try {
      const rs = await api.accountAction(confirm.action, confirm.codes.map((code) => ({ code, name: dir.find((d) => d.code === code)?.name ?? "" })));
      setResults(rs); setConfirm(null); await refresh();
      toast(`${confirm.action === "create" ? "สร้างบัญชี" : "คืนค่ารหัสผ่าน"}เสร็จ: สำเร็จ ${rs.filter((r) => r.ok).length} / ${rs.length}`, rs.every((r) => r.ok) ? "good" : "crit");
    } catch (e) { setConfirm(null); toast(msgOf(e), "crit"); }
    finally { setBusy(""); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(portalUrl()); toast("คัดลอกลิงก์แล้ว"); } catch { toast("คัดลอกไม่ได้ — เลือกลิงก์แล้วคัดลอกเอง", "crit"); } };

  const status = (code: string) => {
    if (!accounts) return <span className="text-ink-3">—</span>;
    const a = acc.get(code);
    if (!a) return <span className="rounded-full bg-[#eef1f5] px-2.5 py-0.5 text-xs text-ink-2">ยังไม่มีบัญชี</span>;
    return a.must_change
      ? <span className="rounded-full bg-warn-bg px-2.5 py-0.5 text-xs text-warn" title="ใช้รหัสผ่านเริ่มต้นอยู่ ยังไม่ได้ตั้งรหัสใหม่">ยังไม่เปลี่ยนรหัส</span>
      : <span className="rounded-full bg-good-bg px-2.5 py-0.5 text-xs text-[#087a08]">พร้อมใช้งาน</span>;
  };

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <CardTitle icon={<ExternalLink size={18} className="text-brand-600" />}>ลิงก์สำหรับผู้ประเมิน</CardTitle>
        <p className="text-sm text-ink-2">ส่งลิงก์ให้ผู้ประเมิน · User = รหัสพนักงาน · รหัสผ่านเริ่มต้นขอจากผู้ดูแลระบบ (เก็บเป็นความลับใน Supabase) — ล็อกอินครั้งแรกต้องตั้งรหัสผ่านใหม่ก่อน</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="rounded-lg bg-[#f3f6fa] px-3 py-1.5 text-[13px] text-ink break-all">{portalUrl()}</code>
          <Button variant="secondary" size="sm" onClick={copy}><Copy size={14} />คัดลอก</Button>
          <a className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[10px] text-[13px] text-brand-700 hover:bg-brand-50" href={portalUrl()} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />เปิดดู</a>
        </div>
        {pendingTotal > 0 && <p className="mt-2 text-xs text-ink-3">ยังมีแบบประเมินที่รอส่ง {pendingTotal} คน</p>}
      </Card>

      <Card className="overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="font-display text-[15px] font-semibold text-ink">ผู้ประเมินและบัญชี ({evaluators.length} คน)</h3>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-good-bg px-2.5 py-0.5 text-xs text-[#087a08]" title="เปิดหน้าผู้ประเมินค้างอยู่ตอนนี้"><span className="h-2 w-2 rounded-full bg-[#12b312]" />ออนไลน์ตอนนี้ {evaluators.filter((e) => online.has(e.code.toUpperCase())).length} คน</span>
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={!accounts || missing.length === 0 || !!busy} onClick={() => setConfirm({ action: "create", codes: missing.map((e) => e.code) })}><UserPlus size={14} />สร้างบัญชีที่ยังไม่มี ({missing.length})</Button>
            <Button size="sm" variant="secondary" disabled={!!busy} onClick={refresh}><RefreshCw size={14} />รีเฟรช</Button>
          </div>
        </div>
        {err && <p className="mx-5 mb-3 flex gap-2 rounded-lg border border-[#f1d9a0] bg-warn-bg px-3 py-2 text-sm text-warn"><TriangleExclamationPoint size={16} className="shrink-0 mt-0.5" />โหลดสถานะบัญชีไม่ได้: {err}</p>}
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3 bg-canvas">
            <tr><th className="text-left px-5 py-2 font-medium">ผู้ประเมิน</th><th className="px-3 py-2 font-medium text-center">ต้องประเมิน</th><th className="px-3 py-2 font-medium text-center">ส่งแล้ว</th><th className="text-left px-3 py-2 font-medium">บัญชี</th><th className="text-left px-3 py-2 font-medium">เข้าระบบล่าสุด</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody>
            {evaluators.map((e) => {
              const a = acc.get(e.code);
              return (
                <tr key={e.code} className="border-t border-line">
                  <td className="px-5 py-2.5"><div className="font-medium text-ink">{online.has(e.code.toUpperCase()) && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#12b312] align-middle" title="ออนไลน์อยู่ตอนนี้" />}{nameOf(e.code)}{gone.has(e.code) && <span className="ml-1.5 rounded-full bg-crit-bg px-2 py-0.5 text-[11px] text-crit">ลาออกแล้ว</span>}</div><div className="text-xs text-ink-3">User: {e.code}</div></td>
                  <td className="px-3 py-2.5 text-center">{e.first + e.second}{e.second ? <small className="text-ink-3" title="เป็นผู้ประเมินคนที่ 2"> (คนที่ 2: {e.second})</small> : null}</td>
                  <td className="px-3 py-2.5 text-center">{e.done}</td>
                  <td className="px-3 py-2.5">{status(e.code)}</td>
                  <td className="px-3 py-2.5 text-ink-2">{online.has(e.code.toUpperCase()) ? <span className="font-medium text-[#087a08]">ออนไลน์อยู่ตอนนี้{online.get(e.code.toUpperCase()) ? <small className="ml-1 font-normal text-ink-3">ตั้งแต่ {new Date(online.get(e.code.toUpperCase())!).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</small> : null}</span> : a?.last_sign_in_at ? fmtDate(a.last_sign_in_at) : "—"}</td>
                  <td className="px-3 py-2.5 text-right">
                    {accounts && gone.has(e.code) ? <span className="text-xs text-crit">เปลี่ยนผู้ประเมินที่แท็บ ผู้ประเมิน & ความคืบหน้า</span> : accounts && (a
                      ? <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => setConfirm({ action: "reset", codes: [e.code] })}><KeyRound size={14} />คืนค่ารหัสผ่าน</Button>
                      : <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => setConfirm({ action: "create", codes: [e.code] })}><UserPlus size={14} />สร้างบัญชี</Button>)}
                  </td>
                </tr>
              );
            })}
            {evaluators.length === 0 && <tr><td colSpan={6}><Empty icon={<UserPlus size={20} />} title="ยังไม่มีผู้ประเมินในรอบนี้" text="มอบหมายผู้ประเมินที่แท็บ ผู้ประเมิน & ความคืบหน้า" /></td></tr>}
          </tbody>
        </table>
        <p className="px-5 py-3 text-xs text-ink-3 border-t border-line">คืนค่ารหัสผ่าน = ตั้งกลับเป็นรหัสเริ่มต้น ผู้ประเมินที่ล็อกอินค้างไว้จะถูกออกจากระบบ และต้องตั้งรหัสใหม่ตอนเข้าครั้งถัดไป</p>
      </Card>

      {results.length > 0 && (
        <Card className="p-4" role="status" aria-live="polite">
          <p className="text-sm font-medium text-ink mb-1">ผลล่าสุด</p>
          <ul className="text-sm space-y-0.5">{results.map((r) => <li key={r.code} className={r.ok ? "text-[#087a08]" : "text-crit"}>{r.ok ? "✓" : "✗"} {r.code} — {r.note}</li>)}</ul>
        </Card>
      )}

      <Modal open={!!confirm} onClose={() => !busy && setConfirm(null)} title={confirm?.action === "reset" ? "คืนค่ารหัสผ่าน?" : "สร้างบัญชีผู้ประเมิน?"}
        footer={<><Button variant="secondary" disabled={!!busy} onClick={() => setConfirm(null)}>ยกเลิก</Button><Button disabled={!!busy} onClick={run}>{busy ? "กำลังทำ…" : "ยืนยัน"}</Button></>}>
        {confirm?.action === "reset"
          ? <p className="text-sm text-ink-2">คืนค่ารหัสผ่านของ <b>{nameOf(confirm.codes[0])}</b> ({confirm.codes[0]}) เป็นรหัสเริ่มต้น? ถ้ากำลังใช้งานอยู่จะถูกออกจากระบบ และต้องตั้งรหัสใหม่ตอนเข้าครั้งถัดไป</p>
          : <p className="text-sm text-ink-2">สร้างบัญชีผู้ประเมิน {confirm?.codes.length} คน ด้วยรหัสผ่านเริ่มต้น? (ผู้ประเมินต้องเปลี่ยนรหัสผ่านตอนเข้าใช้ครั้งแรก)</p>}
      </Modal>
    </div>
  );
}
