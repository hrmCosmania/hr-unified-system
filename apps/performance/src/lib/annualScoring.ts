/* =====================================================================
   คะแนนประเมินผลประจำปี — ตาม "ประกาศหลักเกณฑ์การพิจารณาการจ่ายเงินรางวัลการทำงาน (โบนัส) และการปรับเงินเดือนประจำปี"
   ฟังก์ชันล้วน (ไม่แตะ DOM / ฐานข้อมูล) ย้ายมาจากโมดูลเดิมในแอปหลัก (index.html · annual-appraisal-script) โดยไม่แก้สูตร
   ทดสอบด้วย  node apps/performance/tests/annualScoring.test.ts  (รวมเทียบผลกับโค้ดเดิมใน index.html ตราบที่ยังมีอยู่)
   ===================================================================== */

export type Group = 'ops' | 'office'
export interface Level { code: string; name: string; group: Group }

export const LEVELS: Level[] = [
  { code: 'S0', name: 'พนักงานปฏิบัติการ', group: 'ops' },
  { code: 'S1', name: 'พนักงาน', group: 'ops' },
  { code: 'S2', name: 'พนักงานอาวุโส', group: 'ops' },
  { code: 'S3', name: 'หัวหน้างานปฏิบัติการ', group: 'ops' },
  { code: 'O1', name: 'เจ้าหน้าที่', group: 'office' },
  { code: 'O2', name: 'เจ้าหน้าที่อาวุโส', group: 'office' },
  { code: 'O3', name: 'หัวหน้าแผนก', group: 'office' },
  { code: 'M1', name: 'ผู้ช่วยผู้จัดการ/ผู้จัดการ', group: 'office' },
  { code: 'M2', name: 'ผู้จัดการอาวุโส', group: 'office' },
  { code: 'D1', name: 'กรรมการบริหาร', group: 'office' },
  { code: 'D2', name: 'กรรมการผู้จัดการ', group: 'office' },
  { code: 'C', name: 'ผู้บริหารสูงสุด (C-level)', group: 'office' },
]
export const levelOf = (code: string): Level => LEVELS.find((l) => l.code === code) || LEVELS[1]
export const isDirectorLevel = (code: string): boolean => code === 'D1' || code === 'D2' || code === 'C'

// ลำดับชั้น ใช้เลือกผู้ประเมิน: ผู้ประเมินต้องเป็นระดับ M1 ขึ้นไป (ข้อ 3.1) · S3 = หัวหน้างานปฏิบัติการ (กลุ่ม ops เหมือน S0–S2) จัดอันดับเท่า S2
export const LEVEL_RANK: Record<string, number> = { S0: 0, S1: 1, S2: 2, S3: 2, O1: 3, O2: 4, O3: 5, M1: 6, M2: 7, D1: 8, D2: 9, C: 10 }
export const rankOf = (code: string): number => (LEVEL_RANK[code] != null ? LEVEL_RANK[code] : 3)
export const canEvaluateLevel = (code: string): boolean => rankOf(code) >= LEVEL_RANK.M1

// ข้อ 5: สัดส่วนคะแนน — ปฏิบัติการ: พฤติกรรม 60 + สถิติ 30 + ระเบียบ 10 · เจ้าหน้าที่ขึ้นไป: 70 + 20 + 10
export interface Weights { behavior: number; attendance: number; regulation: number }
export const WEIGHTS: Record<Group, Weights> = {
  ops: { behavior: 60, attendance: 30, regulation: 10 },
  office: { behavior: 70, attendance: 20, regulation: 10 },
}

export interface PersonLike {
  level: string
  hireDate?: string
  status?: string
  specialRaise?: boolean
  productionLineLead?: boolean
}
export function groupOf(emp: PersonLike): Group {
  if (emp.productionLineLead) return 'ops'
  return levelOf(emp.level).group
}
export const weightsFor = (emp: PersonLike): Weights => WEIGHTS[groupOf(emp)]

export function round(n: number | string, d?: number): number {
  const f = Math.pow(10, d == null ? 2 : d)
  return Math.round((Number(n) + Number.EPSILON) * f) / f
}

// ข้อ 4.1: คะแนนเต็มด้านความสามารถ/ประสิทธิภาพ M1 ขึ้นไป = 75, ต่ำกว่า = 50 · สมรรถนะ 30% + KPI 70%
export const behaviorMax = (level: string): number => (rankOf(level) >= LEVEL_RANK.M1 ? 75 : 50)
export const competencyMax = (level: string): number => round(behaviorMax(level) * 0.3, 2)
export const kpiMax = (level: string): number => round(behaviorMax(level) * 0.7, 2)

// ข้อ 4.2.1: สถิติการมาทำงาน 50 คะแนน
export type AttKey = 'late' | 'sick' | 'personal' | 'absent'
export interface AttRule { label: string; unit: string; max: number; steps: [number, number][]; over: number }
export const ATTENDANCE_RULES: Record<AttKey, AttRule> = {
  late: { label: 'สาย', unit: 'ครั้ง', max: 10, steps: [[3, 10], [8, 7], [13, 5], [18, 3]], over: 0 },
  sick: { label: 'ลาป่วย', unit: 'วัน', max: 10, steps: [[5, 10], [12, 7], [20, 5], [30, 3]], over: 0 },
  personal: { label: 'ลากิจ', unit: 'วัน', max: 10, steps: [[2, 10], [5, 7], [9, 4], [14, 1]], over: 0 },
  absent: { label: 'ขาดงาน', unit: 'วัน', max: 20, steps: [[0, 20], [1, 10]], over: 0 },
}
export const ATTENDANCE_BANDS: Record<AttKey, string[]> = {
  late: ['0 - 3 ครั้ง', '4 - 8 ครั้ง', '9 - 13 ครั้ง', '14 - 18 ครั้ง', '19 ครั้งขึ้นไป'],
  sick: ['0 - 5 วัน', '6 - 12 วัน', '13 - 20 วัน', '21 - 30 วัน', '30 วันขึ้นไป'],
  personal: ['0 - 2 วัน', '3 - 5 วัน', '6 - 9 วัน', '10 - 14 วัน', '15 วันขึ้นไป'],
  absent: ['ไม่เคยขาดงาน', 'ขาดงานไม่เกิน 1 วัน', 'ขาดงานเกิน 1 วัน'],
}
export type Att = Partial<Record<AttKey, number | string>>
export function attendanceItemScore(key: AttKey, value: number | string | undefined): number {
  const rule = ATTENDANCE_RULES[key]
  const v = Number(value) || 0
  for (const [upto, pts] of rule.steps) if (v <= upto) return pts
  return rule.over
}
export interface AttendanceResult { parts: Record<AttKey, number>; total: number; max: number }
export function attendanceScore(att?: Att | null): AttendanceResult {
  const a = att || {}
  const parts = {} as Record<AttKey, number>
  let total = 0
  for (const k of Object.keys(ATTENDANCE_RULES) as AttKey[]) {
    parts[k] = attendanceItemScore(k, a[k])
    total += parts[k]
  }
  return { parts, total, max: 50 }
}

// ข้อ 4.2.2: การปฏิบัติตามระเบียบข้อบังคับ 40 คะแนน (HR ปรับตารางได้ที่หน้าตั้งค่า)
export interface DisciplineRow { code: string; label: string; score: number }
export const DISCIPLINE_DEFAULT: DisciplineRow[] = [
  { code: 'none', label: 'ไม่เคยถูกตักเตือน', score: 40 },
  { code: 'verbal', label: 'ตักเตือนด้วยวาจา (เป็นลายลักษณ์อักษร)', score: 30 },
  { code: 'written1', label: 'ตักเตือนเป็นลายลักษณ์อักษรครั้งที่ 1', score: 20 },
  { code: 'written2', label: 'ตักเตือนเป็นลายลักษณ์อักษรครั้งที่ 2 / พักงาน', score: 0 },
]
export function disciplineScore(code: string | undefined, table?: DisciplineRow[] | null): { score: number; max: number; label: string } {
  const t = table && table.length ? table : DISCIPLINE_DEFAULT
  const row = t.find((r) => r.code === code) || t[0]
  return { score: row.score, max: 40, label: row.label }
}

// ข้อ 5: เกณฑ์เกรด
export interface Grade { grade: string; level: string; min: number; max: number; color: string; desc: string }
export const GRADES: Grade[] = [
  { grade: 'A', level: 'ดีเยี่ยม', min: 80, max: 100, color: '#16a34a', desc: 'ปฏิบัติงานได้เกินความคาดหวังอย่างมาก แสดงให้เห็นถึงความเชี่ยวชาญ ความคิดริเริ่ม และสามารถเป็นแบบอย่างให้ผู้อื่นได้ ผลงานโดดเด่นและสร้างคุณค่าเพิ่มให้กับองค์กรอย่างชัดเจน' },
  { grade: 'B+', level: 'ดีมาก', min: 75, max: 79, color: '#22a6a0', desc: 'ปฏิบัติงานได้ดีกว่ามาตรฐานที่กำหนด มีความรับผิดชอบสูง ทำงานได้อย่างมีประสิทธิภาพ มีผลงานที่มั่นคงและสม่ำเสมอ อาจมีบางส่วนที่สามารถพัฒนาเพิ่มเติมได้' },
  { grade: 'B', level: 'ดี', min: 70, max: 74, color: '#2563eb', desc: 'ปฏิบัติงานได้ตามเป้าหมายและความคาดหวังของตำแหน่งงาน มีความเข้าใจในหน้าที่และสามารถทำงานได้อย่างมีคุณภาพในระดับที่น่าพอใจ' },
  { grade: 'C+', level: 'มาตรฐาน', min: 65, max: 69, color: '#6366f1', desc: 'ปฏิบัติงานได้ตามมาตรฐานขั้นต่ำของตำแหน่ง มีความเข้าใจในงาน แต่ยังขาดความสม่ำเสมอ หรือยังต้องได้รับการติดตามบางส่วนเพื่อคงคุณภาพผลงาน' },
  { grade: 'C', level: 'พอใช้', min: 60, max: 64, color: '#d97706', desc: 'ปฏิบัติงานได้เพียงบางส่วนของมาตรฐาน ยังมีข้อบกพร่องหรือขาดความต่อเนื่อง ต้องได้รับการแนะนำและควบคุมดูแลใกล้ชิด' },
  { grade: 'D+', level: 'ปรับปรุง', min: 55, max: 59, color: '#ea580c', desc: 'ผลการปฏิบัติงานต่ำกว่ามาตรฐานในหลายด้าน ต้องได้รับการพัฒนาอย่างจริงจัง มีข้อผิดพลาดบ่อยหรือไม่สามารถทำงานได้ตามกำหนด' },
  { grade: 'D', level: 'ต่ำกว่ามาตรฐาน', min: 50, max: 54, color: '#dc2626', desc: 'ผลงานไม่เป็นไปตามที่คาดหวังในเกือบทุกด้าน ขาดความเข้าใจในงานหรือไม่สามารถทำงานได้ด้วยตนเอง จำเป็นต้องได้รับการอบรมและติดตามอย่างใกล้ชิด' },
  { grade: 'E', level: 'ต่ำกว่ามาตรฐานมาก', min: 0, max: 49.99, color: '#991b1b', desc: 'ปฏิบัติงานไม่ได้ตามหน้าที่ที่มอบหมาย ไม่สามารถรับผิดชอบงานได้ แม้ได้รับคำแนะนำและช่วยเหลือแล้ว ต้องได้รับการประเมินใหม่หรือพิจารณาปรับบทบาทหน้าที่' },
]
export function gradeOf(percent: number | string): Grade {
  const p = Number(percent) || 0
  return GRADES.find((g) => p >= g.min) || GRADES[GRADES.length - 1]
}

// แบบประเมินโดยผู้ประเมิน (Competency + KPI): คะแนน = Σ(น้ำหนัก × ระดับ/5) ÷ Σน้ำหนัก × คะแนนเต็มของส่วนนั้น
export const RATING_LABELS: Record<number, string> = { 5: 'ดีเยี่ยม', 4: 'ดีมาก', 3: 'ตามมาตรฐาน', 2: 'ต้องปรับปรุง', 1: 'ต่ำกว่ามาตรฐาน' }
export interface RatingRow { name?: string; weight?: number | string; rating?: number | string }
export const validRating = (v: unknown): boolean => Number(v) >= 1 && Number(v) <= 5

export interface RowsScore { score: number; max: number; weightSum: number; answered: number; total: number; list: RatingRow[] }
function scoreRows(rows: RatingRow[] | null | undefined, max: number): RowsScore {
  const list = (rows || []).filter((r) => Number(r.weight) > 0 || String(r.name || '').trim())
  const weightSum = list.reduce((s, r) => s + (Number(r.weight) || 0), 0)
  const got = list.reduce((s, r) => s + (Number(r.weight) || 0) * (validRating(r.rating) ? Number(r.rating) / 5 : 0), 0)
  const answered = list.filter((r) => validRating(r.rating)).length
  return { score: weightSum > 0 ? round((got / weightSum) * max) : 0, max, weightSum, answered, total: list.length, list }
}
export interface CompetencyResult extends RowsScore { complete: boolean }
export function competencyScore(level: string, rows?: RatingRow[] | null): CompetencyResult {
  const r = scoreRows(rows, competencyMax(level))
  return { ...r, complete: r.total > 0 && r.answered === r.total }
}
export interface KpiResult extends RowsScore { count: number; complete: boolean }
export function kpiScore(level: string, rows?: RatingRow[] | null): KpiResult {
  const r = scoreRows(rows, kpiMax(level))
  const named = r.list.every((x) => String(x.name || '').trim() !== '')
  return { ...r, count: r.total, complete: r.total > 0 && r.answered === r.total && Math.abs(r.weightSum - 100) < 0.001 && named }
}

export function tenureYears(hireDate: string | undefined, asOf: string): number {
  if (!hireDate) return 0
  const h = new Date(hireDate), e = new Date(asOf)
  let y = e.getFullYear() - h.getFullYear()
  const m = e.getMonth() - h.getMonth()
  if (m < 0 || (m === 0 && e.getDate() < h.getDate())) y--
  return y
}

/** รวมคะแนนดิบทั้ง 3 ส่วนเป็น % ตามสัดส่วนของกลุ่ม */
export function combine(o: { group: Group; level: string; behaviorRaw: number; attTotal: number; discScore: number }) {
  const w = WEIGHTS[o.group] || WEIGHTS.office
  const behaviorPct = round((o.behaviorRaw / behaviorMax(o.level)) * w.behavior)
  const attendancePct = round((o.attTotal / 50) * w.attendance)
  const regulationPct = round((o.discScore / 40) * w.regulation)
  const total = round(behaviorPct + attendancePct + regulationPct)
  return { weights: w, behaviorPct, attendancePct, regulationPct, total, grade: gradeOf(total) }
}

export interface EvalForm { comps?: RatingRow[]; kpi?: RatingRow[] }
export interface ComputeInput {
  emp: PersonLike
  ev?: EvalForm | null          // ผู้ประเมินหลัก (slot 1)
  ev2?: EvalForm | null         // ผู้ประเมินคนที่ 2 (slot 2)
  w2?: number | string          // น้ำหนักคนที่ 2 เป็น % (0 / ว่าง = ไม่มีคนที่ 2) · คนหลัก = 100 - w2
  att?: Att | null
  discCode?: string
  discTable?: DisciplineRow[] | null
  cycleEnd: string
}
export interface SecondResult { weight: number; comp: CompetencyResult; kpi: KpiResult; complete: boolean }

/** คำนวณผลรวมทั้งหมดของพนักงาน 1 คน */
export function computeResult(o: ComputeInput) {
  const emp = o.emp, ev = o.ev
  const w = weightsFor(emp)
  const comp1 = competencyScore(emp.level, ev && ev.comps)
  const kpi1 = kpiScore(emp.level, ev && ev.kpi)
  /* ผู้ประเมินคนที่ 2 (w2 > 0): คะแนนสมรรถนะและ KPI = เฉลี่ยตามน้ำหนัก — คิดเมื่อทั้งสองคนให้คะแนนครบเท่านั้น */
  const w2 = Number(o.w2) > 0 ? Math.min(99, Number(o.w2)) : 0
  let comp: CompetencyResult = comp1
  let kpi: KpiResult = kpi1
  let second: SecondResult | null = null
  let blended = false
  if (w2 > 0) {
    const comp2 = competencyScore(emp.level, o.ev2 && o.ev2.comps), kpi2 = kpiScore(emp.level, o.ev2 && o.ev2.kpi)
    second = { weight: w2, comp: comp2, kpi: kpi2, complete: comp2.complete && kpi2.complete }
    if (second.complete && comp1.complete && kpi1.complete) {
      blended = true
      comp = { ...comp1, score: round((comp1.score * (100 - w2) + comp2.score * w2) / 100) }
      kpi = { ...kpi1, score: round((kpi1.score * (100 - w2) + kpi2.score * w2) / 100) }
    }
  }
  const readyPrimary = comp1.complete && kpi1.complete
  const behaviorRaw = round(comp.score + kpi.score)
  const behaviorMaxV = behaviorMax(emp.level)
  const a = attendanceScore(o.att)
  const d = disciplineScore(o.discCode, o.discTable)
  const c = combine({ group: groupOf(emp), level: emp.level, behaviorRaw, attTotal: a.total, discScore: d.score })
  const years = tenureYears(emp.hireDate, o.cycleEnd)
  const permanent = emp.status !== 'probation'
  const bonusEligible = permanent && years >= 1 && c.total >= 60
  const raiseReasons: string[] = []
  if (!permanent) raiseReasons.push('ยังไม่ได้บรรจุเป็นพนักงานประจำ')
  if (years < 1) raiseReasons.push('อายุงานไม่ครบ 1 ปี')
  if (emp.specialRaise) raiseReasons.push('ได้รับการปรับเงินเดือนพิเศษระหว่างปีแล้ว')
  if (c.total < 55) raiseReasons.push('เกรด ' + c.grade.grade + ' (ต่ำกว่า 55%)')
  const bonusReasons: string[] = []
  if (!permanent) bonusReasons.push('ยังไม่ได้บรรจุเป็นพนักงานประจำ')
  if (years < 1) bonusReasons.push('อายุงานไม่ครบ 1 ปี')
  if (c.total < 60) bonusReasons.push('เกรด ' + c.grade.grade + ' (ต่ำกว่าเกรด C)')
  return {
    weights: w, comp, kpi, behaviorRaw, behaviorMax: behaviorMaxV, attendance: a, discipline: d,
    behaviorPct: c.behaviorPct, attendancePct: c.attendancePct, regulationPct: c.regulationPct, total: c.total, grade: c.grade,
    tenure: years, bonusEligible, bonusReasons, raiseEligible: raiseReasons.length === 0, raiseReasons,
    ready: readyPrimary && (!second || second.complete), readyPrimary, second, blended, primary: { comp: comp1, kpi: kpi1 },
  }
}
export type AnnualResult = ReturnType<typeof computeResult>
