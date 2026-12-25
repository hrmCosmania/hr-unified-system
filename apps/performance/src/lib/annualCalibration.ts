/* เทียบเกรดประเมินประจำปี (เฉพาะ HR): Mean / SD / Z-Score / Bias Detection — ฟังก์ชันล้วน ทดสอบด้วย tests/annualCalibration.test.ts
   • ระดับพนักงาน: ใช้ % รวม (คะแนนที่ตัดเกรด)
   • ระดับผู้ประเมิน: ใช้เฉพาะส่วนที่ผู้ประเมินให้เอง (สมรรถนะ + KPI คิดเป็น % ของคะแนนเต็ม) ไม่รวมสถิติและวินัยที่ HR บันทึก
   • ผลเป็นสัญญาณให้ HR ตรวจสอบเท่านั้น ไม่เปลี่ยนคะแนนหรือเกรดของใคร */
import { round } from './annualScoring.ts'

export interface Summary { n: number; mean: number | null; sd: number | null; min: number | null; max: number | null }
/** SD แบบกลุ่มตัวอย่าง (หาร n − 1) · น้อยกว่า 2 ค่า = ไม่มี SD */
export function summarize(v: number[]): Summary {
  const n = v.length
  if (!n) return { n, mean: null, sd: null, min: null, max: null }
  const mean = v.reduce((s, x) => s + x, 0) / n
  const sd = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : null
  return { n, mean, sd, min: Math.min(...v), max: Math.max(...v) }
}
/** จำนวน SD ที่ห่างจากค่าเฉลี่ยกลุ่ม · คำนวณไม่ได้ (คนเดียว / ทุกคนเท่ากัน) = null */
export const zScore = (x: number, s: Summary): number | null => (s.mean == null || !s.sd || s.sd < 1e-9 ? null : round((x - s.mean) / s.sd))

export const RULES = {
  zOutlier: 2,       // |Z| ของพนักงานตั้งแต่ค่านี้ = ห่างจากกลุ่มผิดปกติ
  minForms: 3,       // ผู้ประเมินต้องส่งอย่างน้อยเท่านี้จึงตรวจสูง/ต่ำและให้เท่ากันทุกข้อ
  biasZ: 2,          // |ค่าเฉลี่ยผู้ประเมิน − ค่าเฉลี่ยกลุ่ม| ÷ (SD กลุ่ม ÷ √จำนวนคน)
  biasGap: 5,        // และต้องต่างกันจริงอย่างน้อยกี่ %
  minNarrow: 5,      // ตรวจคะแนนเกาะกลุ่มเมื่อส่งอย่างน้อยเท่านี้
  narrowRatio: 0.35, // SD ผู้ประเมิน ≤ สัดส่วนนี้ของ SD ปกติภายในทีมของผู้ประเมินคนอื่น (ไม่ใช้ SD รวม เพราะคนที่ให้สูง/ต่ำสุดโต่งดึงให้กว้างเกินจริง)
  sameShare: 0.5,    // สัดส่วนแบบที่ให้คะแนนเท่ากันทุกข้อ
  minItems: 5,       // แบบที่มีข้ออย่างน้อยเท่านี้จึงนับว่า "เท่ากันทุกข้อ"
} as const

export type BiasFlag = 'high' | 'low' | 'narrow' | 'same'
export const BIAS_LABEL: Record<BiasFlag, string> = { high: 'ให้คะแนนสูงกว่ากลุ่ม', low: 'ให้คะแนนต่ำกว่ากลุ่ม', narrow: 'คะแนนเกาะกลุ่ม', same: 'ให้เท่ากันทุกข้อ' }

/** แบบประเมินที่ส่งแล้ว 1 ฉบับ */
export interface FormScore { evaluator: string; pct: number; ratings: number[] }
export interface EvaluatorStat extends Summary { code: string; diff: number; biasZ: number | null; sameCount: number; flags: BiasFlag[]; enough: boolean }

export const allSame = (r: number[]): boolean => r.length >= RULES.minItems && r.every((x) => x === r[0])

export function evaluatorStats(forms: FormScore[]): { group: Summary; list: EvaluatorStat[] } {
  const group = summarize(forms.map((f) => f.pct))
  const by = new Map<string, FormScore[]>()
  forms.forEach((f) => by.set(f.evaluator, [...(by.get(f.evaluator) ?? []), f]))
  const each = [...by.entries()].map(([code, fs]) => ({ code, fs, s: summarize(fs.map((f) => f.pct)) }))
  /** SD เฉลี่ยภายในทีมของผู้ประเมินคนอื่น (pooled) */
  const othersSd = (code: string): number | null => {
    const o = each.filter((x) => x.code !== code && x.s.sd != null), df = o.reduce((t, x) => t + x.s.n - 1, 0)
    return df >= 3 ? Math.sqrt(o.reduce((t, x) => t + (x.s.n - 1) * x.s.sd! ** 2, 0) / df) : null
  }
  const list = each.map(({ code, fs, s }): EvaluatorStat => {
    const diff = s.mean! - group.mean!
    const biasZ = group.sd && group.sd > 1e-9 ? diff / (group.sd / Math.sqrt(s.n)) : null
    const sameCount = fs.filter((f) => allSame(f.ratings)).length
    const enough = s.n >= RULES.minForms, compare = by.size > 1   // ผู้ประเมินคนเดียว = ไม่มีกลุ่มให้เทียบ
    const flags: BiasFlag[] = []
    if (enough && compare && biasZ != null && Math.abs(biasZ) >= RULES.biasZ && Math.abs(diff) >= RULES.biasGap) flags.push(diff > 0 ? 'high' : 'low')
    const typical = othersSd(code)
    if (s.n >= RULES.minNarrow && s.sd != null && typical && s.sd <= RULES.narrowRatio * typical) flags.push('narrow')
    if (enough && sameCount / s.n >= RULES.sameShare) flags.push('same')
    return { ...s, code, diff: round(diff), biasZ: biasZ == null ? null : round(biasZ), sameCount, flags, enough }
  })
  return { group, list: list.sort((a, b) => b.flags.length - a.flags.length || Math.abs(b.diff) - Math.abs(a.diff)) }
}
