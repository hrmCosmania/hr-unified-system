import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { api, friendly } from "./lib/api";
import { compressImage, MAX_PHOTOS } from "./lib/photo";

/** รูปที่อัปโหลดแล้ว: path = ที่อยู่ใน Storage, url = ลิงก์ดูชั่วคราว (blob ในเครื่องสำหรับพรีวิว) */
export interface Shot { path: string; url: string }

/** ปุ่มแนบรูป + พรีวิว (ไม่เกิน 3 รูป) — อัปโหลดทันทีที่เลือก ลบได้ก่อนส่งคำขอ */
export function PhotoPicker({ code, value, onChange, disabled }: { code: string; value: Shot[]; onChange: (v: Shot[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0), [err, setErr] = useState("");
  const room = MAX_PHOTOS - value.length;

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setErr("");
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) setErr(`แนบได้ไม่เกิน ${MAX_PHOTOS} รูป`);
    let next = value;
    for (const f of list) {
      setBusy((n) => n + 1);
      try {
        const blob = await compressImage(f);
        const path = await api.upload(code, blob);
        next = [...next, { path, url: URL.createObjectURL(blob) }];
        onChange(next);
      } catch (e) { setErr(friendly(e)); }
      setBusy((n) => n - 1);
    }
    if (input.current) input.current.value = "";
  };
  const remove = async (s: Shot) => {
    onChange(value.filter((x) => x.path !== s.path));
    URL.revokeObjectURL(s.url);
    api.removePhoto(s.path).catch(() => {});
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2.5">
        {value.map((s) => (
          <div key={s.path} className="relative h-20 w-20 overflow-hidden rounded-2xl border border-line bg-canvas">
            <img src={s.url} alt="รูปที่แนบ" className="h-full w-full object-cover" />
            {!disabled && <button type="button" aria-label="ลบรูป" onClick={() => remove(s)} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-navy-900/70 text-white"><X size={14} /></button>}
          </div>
        ))}
        {busy > 0 && <div className="grid h-20 w-20 place-items-center rounded-2xl border border-dashed border-line text-xs text-ink-3">กำลังอัปโหลด…</div>}
        {room > 0 && !disabled && (
          <button type="button" onClick={() => input.current?.click()} className="grid h-20 w-20 place-items-center rounded-2xl border border-dashed border-brand-500 bg-brand-50/40 text-brand-600">
            <span className="flex flex-col items-center gap-1 text-[11px] font-medium">{value.length ? <ImagePlus size={22} /> : <Camera size={22} />}{value.length ? "เพิ่มรูป" : "ถ่าย/เลือกรูป"}</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => pick(e.target.files)} />
      <p className="mt-1.5 text-xs text-ink-3">แนบได้ไม่เกิน {MAX_PHOTOS} รูป (ใบรับรองแพทย์ หลักฐานการลา หรือภาพประกอบ)</p>
      {err && <p role="alert" className="mt-1 text-xs text-rose-600">{err}</p>}
    </div>
  );
}

/** แสดงรูปแนบของคำขอ (ลิงก์ชั่วคราวจาก Storage) แตะเพื่อดูเต็มจอ */
export function PhotoGallery({ paths }: { paths?: string[] }) {
  const [urls, setUrls] = useState<(string | null)[]>([]);
  const [big, setBig] = useState<string | null>(null);
  const key = (paths || []).join("|");
  useEffect(() => {
    let live = true;
    setUrls([]);
    Promise.all((paths || []).map((p) => api.photoUrl(p).catch(() => null))).then((u) => live && setUrls(u));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!paths?.length) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2.5">
        {paths.map((p, i) => urls[i]
          ? <button type="button" key={p} onClick={() => setBig(urls[i])} className="h-20 w-20 overflow-hidden rounded-2xl border border-line"><img src={urls[i]!} alt="รูปแนบ" className="h-full w-full object-cover" /></button>
          : <div key={p} className="grid h-20 w-20 place-items-center rounded-2xl bg-canvas text-[11px] text-ink-3">{urls.length ? "เปิดไม่ได้" : "กำลังโหลด…"}</div>)}
      </div>
      {big && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/85 p-3" onClick={() => setBig(null)} role="dialog" aria-label="ดูรูป">
          <img src={big} alt="รูปแนบ" className="max-h-full max-w-full rounded-xl object-contain" />
          <button type="button" aria-label="ปิด" className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/20 text-white"><X size={22} /></button>
        </div>
      )}
    </>
  );
}
