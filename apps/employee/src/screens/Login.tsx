import { useState } from "react";
import { Eye, EyeOff, KeyRound, LogIn } from "lucide-react";
import { api, DEMO, friendly } from "../lib/api";
import { Label, Sheet } from "../ui";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="login-bg flex min-h-dvh flex-col items-center justify-end px-5 pt-[40vh] pb-10">
      <h1 className="sr-only">HR Unified System · แอพพนักงาน</h1>
      <div className="login-card w-full max-w-sm p-6">{children}</div>
      {DEMO && <p className="mt-4 rounded-full bg-amber-400/90 px-3 py-1 text-xs font-semibold text-navy-900">โหมดตัวอย่าง — ข้อมูลสมมติ ไม่บันทึกจริง</p>}
    </div>
  );
}

function Password({ value, onChange, auto, label }: { value: string; onChange: (v: string) => void; auto: string; label: string }) {
  const [show, setShow] = useState(false);
  return (
    <label className="block">
      <Label>{label}</Label>
      <div className="relative">
        <input className="field pr-11" type={show ? "text" : "password"} autoComplete={auto} value={value} onChange={(e) => onChange(e.target.value)} required />
        <button type="button" aria-label={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"} onClick={() => setShow(!show)} className="absolute inset-y-0 right-0 px-3 text-ink-3">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      </div>
    </label>
  );
}

export function Login({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [fg, setFg] = useState(false), [fgDone, setFgDone] = useState(false);
  const sendFg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setErr("กรอกรหัสพนักงานก่อน");
    setBusy(true); setErr("");
    try { await api.forgot(code); setFgDone(true); } catch (x) { setErr(friendly(x)); } finally { setBusy(false); }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try { await api.login(code, pw); onDone(); } catch (x) { setErr(friendly(x)); } finally { setBusy(false); }
  };
  return (
    <Shell>
      <div className="mb-4 flex items-center gap-3"><img src="/me/favicon.svg" alt="" className="h-12 w-12 rounded-2xl" /><div><div className="brand-lockup"><span className="brand-hr font-display text-2xl font-bold">HR</span><span className="font-display text-sm font-semibold leading-none text-navy-800">Unified System</span></div><p className="mt-1 text-xs text-ink-3">Employee Self-Service</p></div></div>
      <p className="mb-5 text-sm text-ink-3">เข้าสู่ระบบด้วยรหัสพนักงานและรหัสผ่านที่ได้รับจากฝ่ายบุคคล</p>
      <form onSubmit={submit} className="space-y-4">
        <label className="block"><Label>รหัสพนักงาน</Label>
          <input className="field uppercase" autoComplete="username" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} placeholder="เช่น A0123" required /></label>
        <Password label="รหัสผ่าน" value={pw} onChange={setPw} auto="current-password" />
        {err && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}><LogIn size={18} />{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
      </form>
      <p className="mt-4 text-center text-xs text-ink-3">ลืมรหัสผ่าน? <button type="button" className="font-semibold text-brand-600 underline" onClick={() => { setFg(true); setFgDone(false); setErr(""); }}>แจ้งฝ่ายบุคคลให้รีเซ็ต</button></p>
      {fg && (
        <Sheet title="ลืมรหัสผ่าน" onClose={() => setFg(false)}>
          {fgDone ? <p className="pb-6 text-sm text-ink-2">ส่งเรื่องให้ฝ่ายบุคคลแล้ว (ถ้ารหัสพนักงานถูกต้อง) — เมื่อรีเซ็ตแล้ว ใช้รหัสผ่านเริ่มต้นที่ฝ่ายบุคคลแจ้ง แล้วระบบจะให้ตั้งรหัสใหม่</p> : (
            <form onSubmit={sendFg} className="space-y-4 pb-4">
              <p className="text-sm text-ink-3">กรอกรหัสพนักงาน แล้วฝ่ายบุคคลจะเห็นรายการและรีเซ็ตให้</p>
              <input className="field uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="รหัสพนักงาน" autoCapitalize="characters" required />
              {err && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
              <button className="btn btn-primary w-full" disabled={busy}>{busy ? "กำลังส่ง…" : "ส่งคำขอรีเซ็ตรหัสผ่าน"}</button>
            </form>
          )}
        </Sheet>
      )}
    </Shell>
  );
}

export function ChangePassword({ name, onDone, onLogout }: { name: string; onDone: () => void; onLogout: () => void }) {
  const [a, setA] = useState(""), [b, setB] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (a.length < 8) return setErr("รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร");
    if (a !== b) return setErr("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
    setBusy(true); setErr("");
    try { await api.changePassword(a); onDone(); } catch (x) { setErr(friendly(x)); } finally { setBusy(false); }
  };
  return (
    <Shell>
      <div className="mb-3 inline-flex rounded-2xl bg-brand-50 p-2.5 text-brand-600"><KeyRound size={22} /></div>
      <h1 className="mb-1 font-display text-xl font-semibold">ตั้งรหัสผ่านใหม่</h1>
      <p className="mb-5 text-sm text-ink-3">สวัสดี {name} — กรุณาตั้งรหัสผ่านของคุณเองก่อนเริ่มใช้งาน</p>
      <form onSubmit={submit} className="space-y-4">
        <Password label="รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)" value={a} onChange={setA} auto="new-password" />
        <Password label="ยืนยันรหัสผ่านใหม่" value={b} onChange={setB} auto="new-password" />
        {err && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกรหัสผ่าน"}</button>
        <button type="button" onClick={onLogout} className="w-full text-sm text-ink-3">ออกจากระบบ</button>
      </form>
    </Shell>
  );
}
