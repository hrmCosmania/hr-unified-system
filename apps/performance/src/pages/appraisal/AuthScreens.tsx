import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Info, KeyRound, Lock, TriangleExclamationPoint } from "lucide-react";
import { Logo } from "../../components/Layout";
import { LeafArt, MountainArt } from "../../components/Art";
import { Button, cx } from "../../components/ui";

/** โครงหน้าล็อกอิน/ตั้งรหัสผ่าน — แบบเดียวกับหน้า Login ของ GrowTogether */
function AuthFrame({ children, demo }: { children: ReactNode; demo: boolean }) {
  return (
    <div className="min-h-full grid lg:grid-cols-[1.1fr_1fr] bg-white">
      <section className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-gradient-to-br from-navy-800 via-navy-700 to-brand-600 p-12 text-white">
        <Logo light size="lg" />
        <div className="relative z-10 max-w-lg">
          <p className="text-white/70 text-sm tracking-wide mb-3">ระบบประเมินผลการปฏิบัติงานประจำปี · สำหรับผู้ประเมิน</p>
          <h1 className="font-display text-[40px] leading-[1.2] font-semibold">
            ประเมินอย่างเป็นธรรม<br /><span className="text-[#8fe3b5]">เพื่อการเติบโตของทีม</span>
          </h1>
          <p className="mt-4 text-white/80 leading-relaxed">ให้คะแนนสมรรถนะและ KPI ของพนักงานที่คุณดูแล ผลการประเมินใช้พิจารณาโบนัสและการปรับเงินเดือนประจำปี</p>
          <div className="mt-8 grid grid-cols-3 gap-3 text-sm">
            {[["1", "เข้าสู่ระบบ", "รหัสพนักงาน + รหัสผ่าน"], ["2", "ให้คะแนน", "สมรรถนะ · KPI · ความเห็น"], ["3", "ส่งผล", "ภายในกำหนดของ HR"]].map(([n, t, s]) => (
              <div key={n} className="rounded-xl bg-white/10 border border-white/15 p-3 backdrop-blur-sm">
                <div className="font-display text-[#8fe3b5] text-lg font-semibold">{n}</div>
                <p className="mt-1 font-medium">{t}</p>
                <p className="text-white/60 text-xs">{s}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="relative z-10 font-display italic text-2xl text-white/90">People Grow, Business Grows.</p>
        <MountainArt className="absolute bottom-0 right-0 w-[85%] opacity-40" />
      </section>
      <section className="relative flex flex-col items-center justify-center px-6 py-10 bg-gradient-to-b from-[#f7fafd] to-white">
        <LeafArt className="absolute left-0 bottom-0 w-56 opacity-70" />
        <div className="w-full max-w-[400px] relative fade-up">
          <div className="lg:hidden mb-8 flex justify-center"><Logo size="lg" /></div>
          {demo && (
            <div className="mb-5 flex gap-2 rounded-xl border border-dashed border-brand-200 bg-brand-50/60 p-3 text-[13px] text-brand-700">
              <Info size={16} className="shrink-0 mt-0.5" /><span><b>โหมดตัวอย่าง</b> — ข้อมูลสมมติ ไม่เชื่อมฐานข้อมูล กรอกรหัสอะไรก็ได้เพื่อทดลอง</span>
            </div>
          )}
          {children}
          <p className="mt-8 text-center text-xs text-ink-3">ข้อมูลการประเมินได้รับการคุ้มครองตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล (PDPA)</p>
        </div>
      </section>
    </div>
  );
}

const errBox = (msg: string) => msg ? <p role="alert" className="text-[13px] text-crit min-h-[18px]">{msg}</p> : <p className="min-h-[18px]" />;

export function LoginScreen({ error, demo, onSubmit }: { error: string; demo: boolean; onSubmit: (code: string, password: string) => Promise<void> }) {
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(error);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !pw) { setMsg("กรุณากรอกรหัสพนักงานและรหัสผ่าน"); return; }
    setBusy(true); setMsg("");
    try { await onSubmit(code, pw); } catch (x) { setMsg(x instanceof Error ? x.message : String(x)); setBusy(false); }
  };
  return (
    <AuthFrame demo={demo}>
      <h2 className="font-display text-[28px] font-semibold text-navy-800 text-center">เข้าสู่ระบบผู้ประเมิน</h2>
      <p className="text-center text-ink-3 text-sm mt-1.5 mb-7">ใช้รหัสพนักงานและรหัสผ่านที่ได้รับจาก HR</p>
      <form onSubmit={submit} noValidate className="space-y-3">
        <label className="block">
          <span className="label">รหัสพนักงาน (User)</span>
          <div className="relative">
            <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="input pl-9 h-12" autoComplete="username" autoCapitalize="characters" spellCheck={false} autoFocus
              placeholder="รหัสพนักงานของคุณ" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
        </label>
        <label className="block">
          <span className="label">รหัสผ่าน (Password)</span>
          <div className="relative">
            <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="input pl-9 h-12" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
        </label>
        {errBox(msg)}
        <Button type="submit" disabled={busy} className="w-full h-12 text-[15px]"><ArrowRight size={18} />{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</Button>
        <p className="text-center text-[13px] text-ink-3 pt-1">ลืมรหัสผ่าน? ติดต่อ HR เพื่อคืนค่ารหัสผ่าน</p>
      </form>
    </AuthFrame>
  );
}

const RULES: [string, (p: string, old: string) => boolean][] = [
  ["มีอย่างน้อย 8 ตัวอักษร", (p) => p.length >= 8],
  ["มีทั้งตัวอักษรและตัวเลข", (p) => /[A-Za-z]/.test(p) && /\d/.test(p)],
  ["ไม่ซ้ำกับรหัสผ่านเดิม", (p, old) => !!p && p !== old],
];

export function ChangePasswordScreen({ name, oldPassword, demo, onSubmit, onLogout }: {
  name: string; oldPassword: string; demo: boolean;
  onSubmit: (password: string, oldPassword: string) => Promise<void>; onLogout: () => void;
}) {
  const [old, setOld] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const prev = oldPassword || old; // ล็อกอินในหน้านี้แล้ว = รู้รหัสเดิม · เปิดหน้ามาเลย (session เดิม) = ให้กรอกรหัสเดิมเพื่อเทียบ
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const bad = RULES.find(([, ok]) => !ok(p1, prev));
    if (bad) { setMsg("รหัสผ่านใหม่ต้อง" + bad[0]); return; }
    if (p1 !== p2) { setMsg("ยืนยันรหัสผ่านไม่ตรงกัน"); return; }
    setBusy(true); setMsg("");
    try { await onSubmit(p1, old); } catch (x) { setMsg(x instanceof Error ? x.message : String(x)); setBusy(false); }
  };
  return (
    <AuthFrame demo={demo}>
      <h2 className="font-display text-[28px] font-semibold text-navy-800 text-center">ตั้งรหัสผ่านใหม่</h2>
      <p className="text-center text-ink-3 text-sm mt-1.5 mb-5">สวัสดี {name}</p>
      <div className="mb-4 flex gap-2 rounded-xl border border-[#f1d9a0] bg-warn-bg p-3 text-[13px] text-warn">
        <TriangleExclamationPoint size={16} className="shrink-0 mt-0.5" /><span>เข้าสู่ระบบครั้งแรกหรือ HR เพิ่งคืนค่ารหัสผ่าน ต้องตั้งรหัสผ่านใหม่ก่อนจึงจะเริ่มประเมินได้</span>
      </div>
      <form onSubmit={submit} noValidate className="space-y-3">
        {!oldPassword && (
          <label className="block"><span className="label">รหัสผ่านปัจจุบัน</span>
            <input className="input h-11" type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} /></label>
        )}
        <label className="block"><span className="label">รหัสผ่านใหม่</span>
          <input className="input h-11" type="password" autoComplete="new-password" autoFocus value={p1} onChange={(e) => setP1(e.target.value)} /></label>
        <ul className="text-[12.5px] space-y-1 pl-1">
          {RULES.map(([t, ok]) => (
            <li key={t} className={cx("flex items-center gap-1.5", ok(p1, prev) ? "text-leaf-600" : "text-ink-3")}>
              <span className={cx("inline-block w-2 h-2 rounded-full", ok(p1, prev) ? "bg-leaf-500" : "bg-[#cfd9e6]")} />{t}
            </li>
          ))}
        </ul>
        <label className="block"><span className="label">ยืนยันรหัสผ่านใหม่</span>
          <input className="input h-11" type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
        {errBox(msg)}
        <Button type="submit" disabled={busy} className="w-full h-12 text-[15px]">{busy ? "กำลังบันทึก…" : "บันทึกรหัสผ่านใหม่"}</Button>
        <Button type="button" variant="ghost" className="w-full" onClick={onLogout}>ออกจากระบบ</Button>
      </form>
    </AuthFrame>
  );
}
