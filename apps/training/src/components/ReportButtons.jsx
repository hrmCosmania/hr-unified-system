import { Download, FileText, Printer } from 'lucide-react'
import { Button } from './ui'

// ปุ่มส่งออกรายงาน 4 แบบ (พิมพ์ · PDF · Excel · CSV) จาก /shared/report-export.js
export default function ReportButtons({ spec, size }) {
  const X = window.HRReport
  if (!X) return null
  return <div className="flex flex-wrap gap-2" role="group" aria-label="ส่งออกรายงาน">{X.KINDS.map(([k, label]) => {
    const I = k === 'print' ? Printer : k === 'pdf' ? FileText : Download
    return <Button key={k} variant="secondary" size={size} onClick={() => X.run(k, spec(k))}><I size={15} />{label}</Button>
  })}</div>
}

// แถวแบบ { หัวคอลัมน์: ค่า } → คอลัมน์ของรายงาน · sum = หัวคอลัมน์ที่รวมยอดได้
export const table = (keys, rows, sum = []) => ({ cols: keys.map((k) => ({ label: k, get: (r) => r[k], sum: sum.includes(k) })), rows })
