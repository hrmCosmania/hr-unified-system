import { useEffect, useState } from "react";
import type { Ctx } from "../App";
import { api, friendly, type SelfReview as SR } from "../lib/api";
import { thDate } from "../lib/logic";
import { Header, Label, Spinner, useToast } from "../ui";

const MAX = 4000;

/** ประเมินประจำปี: เล่าผลงาน/โครงการของตนเองในปีที่ผ่านมา — ข้อความอิสระ ไม่มีคะแนน ผู้ประเมินเห็นเป็นข้อมูลประกอบ */
export function SelfReview(_: Ctx) {
  const toast = useToast();
  const [d, setD] = useState<SR | null>(null), [text, setText] = useState(""), [busy, setBusy] = useState(false), [saved, setSaved] = useState("");
  useEffect(() => { api.selfGet().then((r) => { setD(r); setText(r.body ?? ""); setSaved(r.body ?? ""); }).catch((e) => { toast(friendly(e), "bad"); setD({ eligible: false }); }); }, [toast]);
  const save = async () => {
    setBusy(true);
    try { await api.selfSave(text.trim()); setSaved(text.trim()); toast("บันทึกแล้ว"); } catch (e) { toast(friendly(e), "bad"); }
    setBusy(false);
  };
  const editable = !!d?.open;
  return (
    <>
      <Header title="ผลงานของฉัน" sub={d?.year ? `ประเมินประจำปี ${d.year + 543}` : "ประเมินประจำปี"} />
      <main className="mx-auto -mt-12 max-w-md space-y-4 px-4">
        {!d ? <Spinner /> : !d.eligible ? <div className="card p-5 text-sm text-ink-2">คุณไม่อยู่ในรอบประเมินประจำปีนี้</div> : (
          <div className="card space-y-3 p-4">
            <label className="block">
              <Label hint={`${text.length}/${MAX}`}>ผลงานและโครงการของฉันในปีที่ผ่านมา</Label>
              <textarea className="field min-h-64" value={text} maxLength={MAX} disabled={!editable} onChange={(e) => setText(e.target.value)}
                placeholder={"เช่น\n- โครงการ …: ทำหน้าที่ … ผลลัพธ์ …\n- งานที่ปรับปรุง …\n- ลิงก์ผลงาน (ถ้ามี) วางต่อท้ายได้เลย"} />
            </label>
            <p className="text-xs text-ink-3">ผู้ประเมินจะเห็นข้อความนี้ประกอบการประเมิน — ไม่มีคะแนนและไม่ถูกนำไปคิดเกรด · แนบเฉพาะลิงก์ที่เปิดเผยได้ และตั้งสิทธิ์ให้ผู้ประเมินเปิดดูได้{d.deadline ? ` · แก้ไขได้ถึง ${thDate(d.deadline)}` : ""}</p>
            {d.updated_at && <p className="text-xs text-ink-3">บันทึกล่าสุด {thDate(d.updated_at.slice(0, 10))}</p>}
            {editable ? <button className="btn btn-primary w-full" disabled={busy || text.trim() === saved} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
              : <p className="text-sm text-amber-700">รอบการประเมินปิดแล้ว</p>}
          </div>
        )}
      </main>
    </>
  );
}
