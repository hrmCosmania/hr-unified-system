/* =====================================================================
   สถิติการมาทำงานอัตโนมัติ (สาย / ลาป่วย / ลากิจ / ขาดงาน) สำหรับคะแนนประเมินประจำปี
   ย้ายมาจากแอปหลักโดยไม่แก้ตรรกะ (index.html: payrollAttendanceFromDocs · allAttendanceRecords · autoAtt)
     • ระบบเงินเดือน (ตาราง plfl_doc: period:YYYY-MM → calc) เป็นข้อมูลหลัก
     • บันทึกที่ HR กรอกเองในแอปหลัก (hr_db.attendanceRecords) ใช้เฉพาะวันที่ระบบเงินเดือนยังไม่คำนวณ
     • ค่าที่ HR แก้เองรายคน (pm.annual_people.att) ชนะค่าอัตโนมัติทีละช่อง
   ฟังก์ชันล้วน ทดสอบด้วย  node apps/performance/tests/annualAttendance.test.ts
   ===================================================================== */
import type { Att, AttKey } from './annualScoring.ts'

export interface PlDoc { key: string; data?: any; calc?: any }
export interface AttRecord {
  employeeCode: string; date: string; type: 'late' | 'absent' | 'leave'
  days?: number; leaveType?: string; lateMinutes?: number; source?: string; note?: string; id?: string
}
export interface PayrollAttendance { rows: AttRecord[]; covered: Record<string, true>; periods: string[] }

export const LEAVE_SUBTYPES = ['ลาป่วย', 'ลากิจ', 'ลาพักร้อน', 'ลาคลอด', 'ลาบวช', 'อื่นๆ']

/** แปลงรหัสประเภทลา/ชื่อประเภทลาของระบบเงินเดือนเป็นประเภทมาตรฐานของระบบ HR */
function leaveNameOf(ltName: Record<string, string>, code: string | undefined): string {
  const n = (code != null && ltName[code]) || code || ''
  if (LEAVE_SUBTYPES.indexOf(n) >= 0) return n
  if (/ป่วย/.test(n)) return 'ลาป่วย'
  if (/กิจ/.test(n)) return 'ลากิจ'
  if (/พักร้อน|พักผ่อน/.test(n)) return 'ลาพักร้อน'
  if (/คลอด/.test(n)) return 'ลาคลอด'
  if (/บวช/.test(n)) return 'ลาบวช'
  return 'อื่นๆ'
}

/** ผลคำนวณเวลาของทุกงวด (plfl_doc) → บันทึกแบบเดียวกับ hr_db.attendanceRecords */
export function payrollAttendanceFromDocs(docs: PlDoc[] | null | undefined, hrCodes: string[] | null | undefined): PayrollAttendance {
  let emps: Record<string, { code?: string }> = {}
  const ltName: Record<string, string> = {}
  const rows: AttRecord[] = []
  const covered: Record<string, true> = {}
  const periods: string[] = []
  ;(docs || []).forEach((d) => {
    if (d.key === 'employees') emps = d.data || {}
    if (d.key === 'config') ((d.data && d.data.leaveTypes) || []).forEach((l: any) => { ltName[l.code] = l.name })
  })
  const norm = (c: unknown) => String(c == null ? '' : c).trim().toUpperCase()
  const codeOf: Record<string, string> = {}
  ;(hrCodes || []).forEach((c) => { codeOf[norm(c)] = c })
  ;(docs || []).forEach((d) => {
    if (String(d.key).indexOf('period:') !== 0) return
    const calc: any[] = (d.data && d.data.calc) || d.calc || []
    if (!calc.length) return
    const pk = d.key.slice(7)
    periods.push(pk)
    calc.forEach((r) => {
      const emp = emps[r.e] || {}
      const code = codeOf[norm(emp.code)] || emp.code
      if (!code || !r.d) return
      covered[code + '|' + r.d] = true
      const base = { employeeCode: code, date: r.d as string, source: 'payroll', note: '' }
      const id = 'pl:' + pk + ':' + code + ':' + r.d + ':'
      if (+r.absent > 0) rows.push(Object.assign({ id: id + 'absent', type: 'absent' as const, days: +r.absent }, base))
      // ลาสองประเภทในวันเดียว (lt = ครึ่งเช้า, lt2 = ครึ่งบ่าย) นับประเภทละครึ่งวัน
      const leaves: [string, number, string][] = !(+r.leave > 0) ? [] : r.lt2 ? [[r.lt, 0.5, 'leave'], [r.lt2, 0.5, 'leave2']] : [[r.lt, +r.leave, 'leave']]
      leaves.forEach(([lt, days, key]) => {
        rows.push(Object.assign({ id: id + key, type: 'leave' as const, leaveType: leaveNameOf(ltName, lt), days }, base,
          { note: lt && ltName[lt] && leaveNameOf(ltName, lt) === 'อื่นๆ' ? ltName[lt] : '' }))
      })
      if (+r.late > 0) rows.push(Object.assign({ id: id + 'late', type: 'late' as const, lateMinutes: +r.late }, base))
    })
  })
  periods.sort()
  return { rows, covered, periods }
}

/** รวมบันทึกที่ HR กรอกเอง + ของระบบเงินเดือน (วันที่ระบบเงินเดือนคำนวณแล้ว ไม่นับบันทึกที่กรอกเองซ้ำ) */
export function allAttendanceRecords(manual: AttRecord[] | null | undefined, payroll: PayrollAttendance | null | undefined): AttRecord[] {
  const m = manual || []
  if (!payroll || !payroll.rows || !payroll.rows.length) return m
  return m.filter((r) => !payroll.covered[r.employeeCode + '|' + r.date]).concat(payroll.rows)
}

/** วันที่แบบเดียวกับ parseDate ของแอปหลัก → 'YYYY-MM-DD' (ไม่ได้ = '') */
export function isoDate(value: unknown): string {
  if (value == null || value === '') return ''
  let d: Date | null = null
  if (value instanceof Date) { if (!isNaN(+value)) d = new Date(value.getFullYear(), value.getMonth(), value.getDate()) }
  else if (typeof value === 'number') {
    const t = new Date(Date.UTC(1899, 11, 30) + value * 86400000)
    d = new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())
  } else {
    const text = String(value).trim()
    if (!text) return ''
    const m = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
    if (m) {
      let y = Number(m[3])
      if (y > 2400) y -= 543
      d = new Date(y, Number(m[2]) - 1, Number(m[1]))
    } else {
      const t = new Date(text)
      if (!isNaN(+t)) d = new Date(t.getFullYear(), t.getMonth(), t.getDate())
    }
  }
  if (!d || isNaN(+d)) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export type AttCounts = Record<AttKey, number>

/** นับสถิติของพนักงาน 1 คนในช่วงรอบประเมิน (cycleStart..cycleEnd รวมวันสุดท้าย) */
export function autoAtt(code: string, records: AttRecord[], cycleStart: string, cycleEnd: string): AttCounts {
  const a: AttCounts = { late: 0, sick: 0, personal: 0, absent: 0 }
  records.forEach((r) => {
    if (r.employeeCode !== code) return
    const x = isoDate(r.date)
    if (!x || x < cycleStart || x > cycleEnd) return
    if (r.type === 'late') a.late++
    else if (r.type === 'absent') a.absent++
    else if (r.type === 'leave') {
      const n = Number(r.days) > 0 ? Number(r.days) : 1
      if (r.leaveType === 'ลาป่วย') a.sick += n
      else if (r.leaveType === 'ลากิจ') a.personal += n
    }
  })
  return a
}

/** ค่าที่ใช้คิดคะแนน: ช่องไหน HR แก้เองก็ใช้ค่านั้น ไม่งั้นใช้ค่าอัตโนมัติ */
export function effectiveAtt(base: AttCounts, override: Att | null | undefined): AttCounts {
  const ov = override || {}
  const out = {} as AttCounts
  ;(Object.keys(base) as AttKey[]).forEach((k) => { out[k] = ov[k] != null && ov[k] !== '' ? Number(ov[k]) : base[k] })
  return out
}

/** สถิติทั้งบริษัทแบบจัดกลุ่มตามรหัสพนักงาน (เรียกครั้งเดียวต่อหน้า แทนการวนทุกคน) */
export function autoAttByCode(records: AttRecord[], cycleStart: string, cycleEnd: string): Record<string, AttCounts> {
  const out: Record<string, AttCounts> = {}
  records.forEach((r) => {
    const x = isoDate(r.date)
    if (!x || x < cycleStart || x > cycleEnd) return
    const a = (out[r.employeeCode] ||= { late: 0, sick: 0, personal: 0, absent: 0 })
    if (r.type === 'late') a.late++
    else if (r.type === 'absent') a.absent++
    else if (r.type === 'leave') {
      const n = Number(r.days) > 0 ? Number(r.days) : 1
      if (r.leaveType === 'ลาป่วย') a.sick += n
      else if (r.leaveType === 'ลากิจ') a.personal += n
    }
  })
  return out
}
