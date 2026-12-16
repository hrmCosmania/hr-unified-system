import { Fragment, useEffect, useState } from "react";
import { Pencil, Building2, CalendarClock, IdCard, KeyRound, LogOut, MapPin, UserCheck } from "lucide-react";
import type { Ctx } from "../App";
import { api, friendly, type ProfileInfo, type ProfileData } from "../lib/api";
import { STATUS } from "../lib/logic";
import { dayShift, thDate, initial, siteKinds } from "../lib/logic";
import { Header, Label, Sheet, useToast } from "../ui";

const PATTERN: Record<string, string> = { SIX: "ทำงาน 6 วัน (หยุดอาทิตย์)", OFFICE5: "ทำงาน 5 วัน (หยุดเสาร์–อาทิตย์)", ROTATE: "สลับกะ เช้า/ดึก รายสัปดาห์", PC1: "หยุดทุกวันจันทร์", PC2: "หยุดทุกวันอังคาร", PC3: "หยุดทุกวันพุธ", PC4: "หยุดทุกวันพฤหัสบดี", PC5: "หยุดทุกวันศุกร์" };

export function Profile(ctx: Ctx) {
  const { me } = ctx;
  const toast = useToast();
  const [pw, setPw] = useState(false), [a, setA] = useState(""), [b, setB] = useState(""), [busy, setBusy] = useState(false);
  const [pi, setPi] = useState<ProfileInfo | null | false>(null), [edit, setEdit] = useState(false), [f, setF] = useState<ProfileData | null>(null);
  const loadPi = () => api.profile().then(setPi).catch(() => setPi(false));   // ยังไม่เปิดใช้ฟังก์ชันนี้ในฐานข้อมูล → ซ่อนส่วนนี้
  useEffect(() => { loadPi(); }, []);
  const FIELDS: [keyof ProfileData, string, string?][] = [["phone", "เบอร์โทร"], ["currentAddress", "ที่อยู่ปัจจุบัน"], ["emergencyName", "ผู้ติดต่อฉุกเฉิน (ชื่อ)"], ["emergencyPhone", "ผู้ติดต่อฉุกเฉิน (เบอร์)"], ["emergencyRelation", "ความสัมพันธ์"], ["bank", "ธนาคาร (รับเงินเดือน)"], ["acct", "เลขที่บัญชี"]];
  const pending = pi ? pi.requests.find((r) => r.status === "PENDING") : undefined;
  const sendPi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pi || !f) return;
    const diff: Partial<ProfileData> = {};
    FIELDS.forEach(([k]) => { if ((f[k] || "").trim() !== (pi.cur[k] || "")) diff[k] = f[k].trim(); });
    if (!Object.keys(diff).length) return toast("ยังไม่ได้แก้ไขข้อมูล", "bad");
    setBusy(true);
    try { await api.profileRequest(diff); toast("ส่งคำขอแล้ว — มีผลเมื่อฝ่ายบุคคลอนุมัติ"); setEdit(false); await loadPi(); } catch (x) { toast(friendly(x), "bad"); }
    setBusy(false);
  };
  const sh = me.shifts.find((x) => x.code === me.emp?.shift) ?? dayShift(me, me.today);
  const rows: [typeof IdCard, string, string][] = [
    [IdCard, "รหัสพนักงาน", me.code],
    [Building2, "สังกัด", [me.dept, me.division, me.company].filter(Boolean).join(" · ") || "–"],
    [UserCheck, "หัวหน้า (ผู้อนุมัติ)", me.manager ? `${me.manager.name} (${me.manager.code})` : "ยังไม่ได้กำหนด"],
    [CalendarClock, "รูปแบบการทำงาน", `${PATTERN[me.emp?.pattern || "SIX"] || me.emp?.pattern}${sh?.start ? ` · กะ ${sh.start}–${sh.end}` : ""}`],
    [CalendarClock, "วันเริ่มงาน", me.startDate ? thDate(me.startDate) : "–"],
    [MapPin, "จุดลงเวลา", me.anywhere ? "ได้ทุกที่" : siteKinds(me.sites).join(" · ") || "–"],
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
      <Header title="Employee Profile" sub="ประวัติและข้อมูลส่วนบุคคลของคุณ" />
      <main className="mx-auto -mt-12 max-w-md space-y-4 px-4">
        <section className="relative overflow-hidden rounded-[1.55rem] border border-white bg-gradient-to-br from-[#0c497c] via-[#087fa5] to-[#04aeb9] p-5 text-white shadow-[0_14px_32px_rgb(0_95_135/.2)]">
          <div className="relative z-10 flex items-center gap-4">
            <span className="grid h-[4.6rem] w-[4.6rem] shrink-0 place-items-center rounded-full border-[3px] border-white/80 bg-white/15 font-display text-3xl font-semibold text-white shadow-inner">{initial(me.nick || me.name)}</span>
            <div className="min-w-0">
              <div className="text-xs font-medium text-white/75">EMPLOYEE PROFILE</div>
              <h2 className="mt-1 truncate font-display text-xl font-semibold">{me.name}{me.nick ? ` (${me.nick})` : ""}</h2>
              <p className="mt-0.5 truncate text-sm text-white/85">{me.position || "–"}</p>
              <span className="mt-2 inline-flex rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-white/95">{me.company || "พนักงาน"} · {me.code}</span>
            </div>
          </div>
          <div className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full border-[22px] border-white/10" />
          <div className="pointer-events-none absolute -bottom-16 right-16 h-36 w-36 rounded-full bg-cyan-300/20 blur-2xl" />
        </section>
        <section className="card divide-y divide-line px-5 py-1">
          <div className="pb-2 pt-4 font-display text-base font-semibold text-navy-900">ข้อมูลการทำงาน</div>
          {rows.map(([I, k, v]) => (
            <div key={k} className="flex items-start gap-3 py-3"><I size={18} className="mt-0.5 shrink-0 text-ink-3" /><div className="min-w-0"><div className="text-xs text-ink-3">{k}</div><div className="text-sm">{v}</div></div></div>
          ))}
        </section>
        {pi && (
          <section className="card px-5 py-4">
            <div className="flex items-center justify-between"><div className="font-display text-base font-semibold text-navy-900">ข้อมูลส่วนตัว</div>
              <button className="flex items-center gap-1 text-xs font-medium text-brand-600 disabled:opacity-40" disabled={!!pending} onClick={() => { setF({ ...pi.cur }); setEdit(true); }}><Pencil size={14} />ขอแก้ไข</button></div>
            <dl className="mt-2 grid grid-cols-[7.5rem_1fr] gap-y-1.5 text-sm">
              {FIELDS.map(([k, l]) => <Fragment key={k}><dt className="text-ink-3">{l}</dt><dd className="break-words">{(k === "acct" && pi.cur.acct ? pi.cur.acct.replace(/\d(?=[\d-]{4})/g, "•") : pi.cur[k]) || "–"}</dd></Fragment>)}
            </dl>
            {pi.requests.slice(0, 2).map((r) => (
              <div key={r.id} className="mt-3 rounded-2xl bg-canvas px-3 py-2 text-xs">
                <span className={`mr-2 rounded-full px-2 py-0.5 font-semibold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                ขอแก้ {Object.keys(r.data).map((k) => FIELDS.find((x) => x[0] === k)?.[1]).join(", ")}{r.note ? ` · “${r.note}”` : ""}
              </div>
            ))}
          </section>
        )}
        <p className="px-1 text-xs text-ink-3">ข้อมูลไม่ถูกต้อง? แจ้งฝ่ายบุคคลเพื่อแก้ในฐานข้อมูลพนักงาน</p>
        <section className="card divide-y divide-line px-5">
          <button className="flex w-full items-center gap-3 py-3.5 text-sm font-medium" onClick={() => setPw(true)}><KeyRound size={18} className="text-ink-3" />เปลี่ยนรหัสผ่าน</button>
          <button className="flex w-full items-center gap-3 py-3.5 text-sm font-medium text-rose-600" onClick={ctx.logout}><LogOut size={18} />ออกจากระบบ</button>
        </section>
      </main>
      {edit && f && (
        <Sheet title="ขอแก้ไขข้อมูลส่วนตัว" onClose={() => setEdit(false)}>
          <form onSubmit={sendPi} className="space-y-3 pb-4">
            <p className="rounded-2xl bg-sky-50 px-3 py-2 text-xs text-navy-800">การแก้ไขจะมีผลหลังฝ่ายบุคคลตรวจและอนุมัติ</p>
            {FIELDS.map(([k, l]) => (
              <label key={k} className="block"><Label>{l}</Label>
                {k === "currentAddress" ? <textarea className="field min-h-20" maxLength={300} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                  : <input className="field" maxLength={60} inputMode={k === "phone" || k === "emergencyPhone" || k === "acct" ? "tel" : "text"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</label>
            ))}
            <button className="btn btn-primary w-full" disabled={busy}>{busy ? "กำลังส่ง…" : "ส่งคำขอ"}</button>
          </form>
        </Sheet>
      )}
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
