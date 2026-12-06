/* ดึงพนักงานเข้ารอบประเมินประจำปีใน GrowTogether — สร้างแบบฟอร์มจากกรอบสมรรถนะ/KPI ตามรหัสตำแหน่ง
   ย้ายมาจาก planFor/withDefs/toPerson ของโมดูลเดิมในแอปหลัก (index.html) · ฟังก์ชันล้วน ทดสอบด้วย tests/annualRoster.test.ts
   ข้อมูลต้นทาง = ทะเบียนพนักงานและกรอบสมรรถนะ/KPI ในแอปหลัก (public.hr_db) */
import { LEVEL_RANK, behaviorMax, competencyMax, kpiMax, levelOf, tenureYears } from './annualScoring.ts'

export interface RegEmp {
  empCode: string; fullName?: string; nickname?: string; company?: string; department?: string; position?: string
  jobCode?: string; level?: string; startDate?: string; status?: string
}
export interface Framework { competencies: any[]; kpis: any[]; dict: any[] }
export interface Roster { employees: RegEmp[]; fw: Framework }
export interface PublishItem { emp_code: string; info: Record<string, unknown>; plan: Record<string, unknown>; evaluator_code: string; evaluator2_code: string; weight2: number }

/** ไม่มีกรอบตามรหัสตำแหน่ง = Core Competency 2570 (CC70) 5 ข้อตามกลุ่มระดับ: P = S1–S3, O = O1–O2, M = O3/M1 ขึ้นไป · น้ำหนักข้อละ 20 · คาดหวังระดับ 4 */
export function coreGroup(level: unknown): 'P' | 'O' | 'M' {
  const l = String(level || '').split(',')[0].trim().toUpperCase()
  return l.startsWith('S') ? 'P' : l === 'O1' || l === 'O2' || !l ? 'O' : 'M'
}
export const coreFallback = (level: unknown) => [1, 2, 3, 4, 5].map((i) => `CC70-0${i}-${coreGroup(level)}`)

export function normLevel(l: unknown): string {
  const c = String(l || '').split(',')[0].trim().toUpperCase()
  return LEVEL_RANK[c] != null ? c : 'O1'
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/** วันเริ่มงานเป็น YYYY-MM-DD (ว่าง = ไม่มี/อ่านไม่ได้) */
export function hireIso(v: unknown): string {
  const s = String(v ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const d = s ? new Date(s) : null
  return d && !isNaN(+d) ? iso(d) : ''
}
/** วันที่อายุงานครบ 1 ปี */
export function oneYearDate(hire: string): string {
  if (!hire) return ''
  const d = new Date(hire + 'T00:00:00')
  return iso(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()))
}
const dayDiff = (a: string, b: string) => Math.round((+new Date(a + 'T00:00:00') - +new Date(b + 'T00:00:00')) / 86400000)

export interface Candidate {
  emp: RegEmp; hireDate: string; level: string
  /** nohire = ไม่มีวันเริ่มงาน · short = อายุงานยังไม่ครบ 1 ปี ณ วันสิ้นรอบ · missing = ผ่านเกณฑ์อายุงานแต่ยังไม่อยู่ในรอบ */
  reason: 'nohire' | 'short' | 'missing'
  oneYear: string; daysShort: number
}
/** พนักงาน (ยังไม่ลาออก) ที่ยังไม่อยู่ในรอบ เรียงจากคนที่ขาดน้อยวันที่สุดก่อน */
export function candidates(employees: RegEmp[], inRoundCodes: Set<string>, cycleEnd: string): Candidate[] {
  const out: Candidate[] = []
  for (const emp of employees) {
    const code = String(emp.empCode || '').trim().toUpperCase()
    if (!code || emp.status === 'Inactive' || inRoundCodes.has(code)) continue
    const hireDate = hireIso(emp.startDate), level = normLevel(emp.level)
    if (!hireDate) { out.push({ emp, hireDate, level, reason: 'nohire', oneYear: '', daysShort: Infinity }); continue }
    const ok = tenureYears(hireDate, cycleEnd) >= 1
    const oneYear = oneYearDate(hireDate)
    out.push({ emp, hireDate, level, reason: ok ? 'missing' : 'short', oneYear, daysShort: ok ? 0 : Math.max(1, dayDiff(oneYear, cycleEnd)) })
  }
  return out.sort((a, b) => a.daysShort - b.daysShort || String(a.emp.empCode).localeCompare(String(b.emp.empCode)))
}

/** แบบฟอร์มตั้งต้นของพนักงาน 1 คน (เหมือน planFor + withDefs ของโมดูลเดิม) */
export function buildPlan(emp: RegEmp, fw: Framework) {
  const jobId = emp.jobCode || ''
  const compInfo = (code: string) => {
    const d = fw.dict.find((x) => x.code === code)
    return d ? { th: d.name, def: d.definition || '', lv: [d.level1, d.level2, d.level3, d.level4, d.level5] } : { th: code, def: '', lv: [] as string[] }
  }
  const comps = fw.competencies.filter((c) => jobId && c.jobCode === jobId)
  const kp = fw.kpis.filter((k) => jobId && k.jobCode === jobId).sort((a, b) => String(a.code || '').localeCompare(String(b.code || '')))
  const compRows = (comps.length
    ? comps.map((c) => ({ id: c.code, type: c.type, name: c.name || compInfo(c.code).th, weight: Number(c.weight) || 0, expected: Number(c.expectedLevel) || '', rating: '' as string | number }))
    : coreFallback(emp.level).map((id) => ({ id, type: 'Core', name: compInfo(id).th, weight: 20, expected: 4 as number | string, rating: '' as string | number }))
  ).map((c) => { const i = compInfo(c.id); return { ...c, def: i.def, lv: i.lv, name: c.name || i.th } })
  const kpiRows = (kp.length
    ? kp.map((k) => ({ code: k.code, name: k.name, weight: Number(k.weight) || 0, rating: '' as string | number }))
    : [1, 2, 3].map(() => ({ code: '', name: '', weight: '' as string | number, rating: '' as string | number }))
  ).map((k) => {
    if (!k.code) return k
    const d = fw.kpis.find((x) => x.jobCode === jobId && x.code === k.code)
    return { ...k, target: d?.target || '', formula: d?.formula || '', r: d ? [d.rating1, d.rating2, d.rating3, d.rating4, d.rating5] : [] }
  })
  return { comps: compRows, kpi: kpiRows, strengths: '', develop: '', comment: '' }
}

export function buildItem(c: Candidate, fw: Framework, evaluatorCode = ''): PublishItem {
  const e = c.emp, level = c.level
  return {
    emp_code: String(e.empCode).trim().toUpperCase(),
    evaluator_code: evaluatorCode, evaluator2_code: '', weight2: 0,
    info: {
      name: e.fullName || e.empCode, nick: String(e.nickname || '').trim(), position: e.position || '', dept: e.department || '', company: e.company || '',
      level, levelName: levelOf(level).name, hireDate: c.hireDate, jobId: e.jobCode || '',
      compMax: competencyMax(level), kpiMax: kpiMax(level), behaviorMax: behaviorMax(level),
    },
    plan: buildPlan(e, fw),
  }
}
