import { useCallback, useEffect, useRef, useState } from "react";
import { CloudOff } from "lucide-react";
import type { Ctx } from "../App";
import { api } from "../lib/api";
import { flushQ, loadQ } from "../lib/queue";
import { thDate } from "../lib/logic";
import { useToast } from "../ui";

/* แถบ "รอส่ง" + ส่งคิวลงเวลาออฟไลน์เองเมื่อกลับมามีเน็ต / เปิดแอพ */
export function QueueSync({ ctx }: { ctx: Ctx }) {
  const toast = useToast(), code = ctx.me.code;
  const [n, setN] = useState(() => loadQ(code).length);
  const busy = useRef(false);
  const run = useCallback(async () => {
    if (busy.current || !loadQ(code).length || !navigator.onLine) return setN(loadQ(code).length);
    busy.current = true;
    try {
      const r = await flushQ(code, api.punch);
      if (r.sent) toast(`ส่งเวลาที่ค้างไว้แล้ว ${r.sent} รายการ`);
      r.rejected.forEach((x) => toast(`เวลา ${thDate(x.at.slice(0, 10))} ${x.at.slice(11)} น. ส่งไม่สำเร็จ: ${x.why} — ยื่นขอแก้ไขเวลาแทน`, "bad"));
      if (r.sent || r.dup || r.rejected.length) await ctx.reload();
    } finally { busy.current = false; setN(loadQ(code).length); }
  }, [code, toast, ctx]);
  useEffect(() => {
    const f = () => { setN(loadQ(code).length); run(); };
    f();
    addEventListener("online", f); addEventListener("ess-queue", f);
    return () => { removeEventListener("online", f); removeEventListener("ess-queue", f); };
  }, [code, run]);
  if (!n) return null;
  return (
    <div className="mx-auto mt-2 flex max-w-md items-center gap-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
      <CloudOff size={16} className="shrink-0" />มีเวลาลงเวลาที่รอส่ง {n} รายการ — จะส่งให้อัตโนมัติเมื่อมีอินเทอร์เน็ต
      <button className="ml-auto font-semibold underline" onClick={run}>ส่งเลย</button>
    </div>
  );
}
