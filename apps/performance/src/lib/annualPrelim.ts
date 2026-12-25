/* เกรดเบื้องต้นของแบบประเมิน 1 ฉบับ (ยังไม่เป็นทางการ จนกว่า HR จะเทียบ Mean / SD / Z-Score / Bias Detection)
   ใช้สูตรและเกณฑ์เดียวกับผลการประเมินของ HR (combine ใน annualScoring.ts) · ทดสอบด้วย tests/annualPrelim.test.ts */
import { combine, competencyScore, groupOf, kpiScore, round, type RatingRow } from './annualScoring.ts'

export const PRELIM_TITLE = 'เกรดเบื้องต้น (ไม่เป็นทางการ)'
export const PRELIM_NOTE = 'เกรดนี้ยังไม่เป็นทางการ จนกว่า HR จะเทียบคะแนนทั้งองค์กร (Mean / SD / Z-Score / Bias Detection) เกรดสุดท้ายอาจเปลี่ยนได้'

export interface PrelimSource {
  /** คะแนนวินัย เต็ม 40 (ไม่มีรายละเอียดใบเตือน) */
  disc: number
  line_lead: boolean
  /** มีผู้ประเมิน 2 คน — ผลนี้คิดจากฉบับนี้ฉบับเดียว */
  two: boolean
}
export type Prelim =
  | { state: 'incomplete' }        // ยังให้คะแนนไม่ครบ
  | { state: 'waiting' }           // ให้คะแนนครบแล้ว แต่ HR ยังบันทึกสถิติไม่ครบ
  | ({ state: 'ready' } & ReturnType<typeof combine>)

export function prelimOf(o: { level: string; comps: RatingRow[]; kpi: RatingRow[]; attTotal: number | null | undefined; src: PrelimSource }): Prelim {
  const c = competencyScore(o.level, o.comps), k = kpiScore(o.level, o.kpi)
  if (!c.complete || !k.complete) return { state: 'incomplete' }
  if (o.attTotal == null) return { state: 'waiting' }
  const group = groupOf({ level: o.level, productionLineLead: o.src.line_lead })
  return { state: 'ready', ...combine({ group, level: o.level, behaviorRaw: round(c.score + k.score), attTotal: o.attTotal, discScore: o.src.disc }) }
}
