import { useState } from "react";
import { Building2, CalendarClock, IdCard, KeyRound, LogOut, MapPin, UserCheck } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly } from "../lib/api";
import { dayShift, thDate, initial } from "../lib/logic";
import { Header, Label, Sheet, useToast } from "../ui";

const PATTERN: Record<string, string> = { SIX: "ทำงาน 6 วัน (หยุดอาทิตย์)", OFFICE5: "ทำงาน 5 วัน (หยุดเสาร์–อาทิตย์)", ROTATE: "สลับกะ เช้า/ดึก รายสัปดาห์" };

export function Profile(ctx: Ctx) {
  const { me } = ctx;
  const toast = useToast();
  const [pw, setPw] = useState(false), [a, setA] = useState(""), [b, setB] = useState(""), [busy, setBusy] = useState(false);
  const sh = me.shifts.find((x) => x.code === me.emp?.shift) ?? dayShift(me, me.today);
  const rows: [typeof IdCard, string, string][] = [
    [IdCard, "รหัสพนักงาน", me.code],
    [Building2, "สังกัด", [me.dept, me.division, me.company].filter(Boolean).join(" · ") || "–"],
    [UserCheck, "หัวหน้า (ผู้อนุมัติ)", me.manager ? `${me.manager.name} (${me.manager.code})` : "ยังไม่ได้กำหนด"],
    [CalendarClock, "รูปแบบการทำงาน", `${PATTERN[me.emp?.pattern || "SIX"] || me.emp?.pattern}${sh?.start ? ` · กะ ${sh.start}–${sh.end}` : ""}`],
    [CalendarClock, "วันเริ่มงาน", me.startDate ? thDate(me.startDate) : "–"],
    [MapPin, "จุดลงเวลา", me.sites.map((s) => s.name).join(", ") || "–"],
  ];
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (a.length < 8) return toast("รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร", "bad");
    if (a !== b) return toast("รหัสผ่านทั้งสองช่องไม่ตรงกัน", "bad");
    setBusy(true);
    try { await api.changePassword(a); toast("เปลี่ยนรหัสผ่านแล้ว"); setPw(false); setA(""); setB(""); } catch (x) { toast(friendly(x), "bad"); }
    setBusy(false);
  };
  return (
    <>
      <Header title="โปรไฟล์" sub="Employee Profile" />
      <main className="mx-auto -mt-12 max-w-md space-y-4 px-4">
        <section className="card flex flex-col items-center p-6 text-center">
          <span className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-navy-800 font-display text-3xl font-semibold text-white">{initial(me.nick || me.name)}</span>
          <h2 className="mt-3 font-display text-lg font-semibold">{me.name}{me.nick ? ` (${me.nick})` : ""}</h2>
          <p className="text-sm text-ink-3">{me.position || "–"}</p>
        </section>
        <section className="card divide-y divide-line px-5">
          {rows.map(([I, k, v]) => (
            <div key={k} className="flex items-start gap-3 py-3"><I size={18} className="mt-0.5 shrink-0 text-ink-3" /><div className="min-w-0"><div className="text-xs text-ink-3">{k}</div><div className="text-sm">{v}</div></div></div>
          ))}
        </section>
        <p className="px-1 text-xs text-ink-3">ข้อมูลไม่ถูกต้อง? แจ้งฝ่ายบุคคลเพื่อแก้ในฐานข้อมูลพนักงาน</p>
        <section className="card divide-y divide-line px-5">
          <button className="flex w-full items-center gap-3 py-3.5 text-sm font-medium" onClick={() => setPw(true)}><KeyRound size={18} className="text-ink-3" />เปลี่ยนรหัสผ่าน</button>
          <button className="flex w-full items-center gap-3 py-3.5 text-sm font-medium text-rose-600" onClick={ctx.logout}><LogOut size={18} />ออกจากระบบ</button>
        </section>
      </main>
      {pw && (
        <Sheet title="เปลี่ยนรหัสผ่าน" onClose={() => setPw(false)}>
          <form onSubmit={change} className="space-y-4 pb-4">
            <label className="block"><Label>รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)</Label><input className="field" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} required /></label>
            <label className="block"><Label>ยืนยันรหัสผ่านใหม่</Label><input className="field" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} required /></label>
            <button className="btn btn-primary w-full" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
          </form>
        </Sheet>
      )}
    </>
  );
}
