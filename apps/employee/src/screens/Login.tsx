import { useState } from "react";
import { Eye, EyeOff, KeyRound, LogIn } from "lucide-react";
import { api, DEMO, friendly } from "../lib/api";
import { Label } from "../ui";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="hero flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <div className="mb-6 flex items-center gap-3 text-white">
        <img src="/me/favicon.svg" alt="" className="h-12 w-12 rounded-2xl shadow-lg" />
        <div><div className="font-display text-xl font-semibold">HR Unified System</div><div className="text-sm text-white/70">แอพพนักงาน · ลงเวลา · การลา</div></div>
      </div>
      <div className="card w-full max-w-sm p-6">{children}</div>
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
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try { await api.login(code, pw); onDone(); } catch (x) { setErr(friendly(x)); } finally { setBusy(false); }
  };
  return (
    <Shell>
      <h1 className="mb-1 font-display text-xl font-semibold">เข้าสู่ระบบ</h1>
      <p className="mb-5 text-sm text-ink-3">ใช้รหัสพนักงานและรหัสผ่านที่ได้รับจากฝ่ายบุคคล</p>
      <form onSubmit={submit} className="space-y-4">
        <label className="block"><Label>รหัสพนักงาน</Label>
          <input className="field uppercase" autoComplete="username" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} placeholder="เช่น A0123" required /></label>
        <Password label="รหัสผ่าน" value={pw} onChange={setPw} auto="current-password" />
        {err && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}><LogIn size={18} />{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
      </form>
      <p className="mt-4 text-center text-xs text-ink-3">ลืมรหัสผ่าน? ติดต่อฝ่ายบุคคลเพื่อรีเซ็ต</p>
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
