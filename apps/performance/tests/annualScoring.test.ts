/*
  ทดสอบคะแนนประเมินประจำปี (src/lib/annualScoring.ts)
    node apps/performance/tests/annualScoring.test.ts          (ใช้ได้กับ Node 22.6+ · เรียกอัตโนมัติจาก node check.js)
  1) ชุดเดียวกับที่ check.js ใช้กับโค้ดเดิมในแอปหลัก (รวมผู้ประเมิน 2 คนเฉลี่ยตามน้ำหนัก)
  2) เทียบผลกับโค้ดเดิมใน index.html (AP_SCORING) ด้วยข้อมูลสุ่ม 3,000 ชุด — ตราบที่โมดูลเดิมยังอยู่ ผลต้องตรงกันทุกตัวเลข
     (ลบข้อ 2 ทิ้งตอนปิดโมดูลเดิม)
*/
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { test } from 'node:test'
import * as S from '../src/lib/annualScoring.ts'

const here = path.dirname(new URL(import.meta.url).pathname)

test('combine / เกรด / สถิติ / วินัย', () => {
  const c = S.combine({ group: 'ops', level: 'S1', behaviorRaw: 35, attTotal: 42, discScore: 40 })
  assert.equal(c.behaviorPct, 42)
  assert.equal(c.attendancePct, 25.2)
  assert.equal(c.regulationPct, 10)
  assert.equal(c.total, 77.2)
  assert.equal(c.grade.grade, 'B+')
  assert.equal(S.combine({ group: 'office', level: 'O1', behaviorRaw: 50, attTotal: 50, discScore: 40 }).total, 100)
  assert.deepEqual(S.WEIGHTS.office, { behavior: 70, attendance: 20, regulation: 10 })
  assert.equal(S.attendanceScore({ late: 2, sick: 8, personal: 4, absent: 0 }).total, 44)
  assert.equal(S.attendanceItemScore('sick', 31), 0)
  assert.equal(S.attendanceItemScore('absent', 3), 0)
  assert.equal(S.gradeOf(79.99).grade, 'B+')
  assert.equal(S.gradeOf(54.9).grade, 'D')
  assert.equal(S.gradeOf(55).grade, 'D+')
  assert.equal(S.disciplineScore('written1').score, 20)
  assert.equal(S.disciplineScore('ไม่รู้จัก').score, 40)
})

const comps = [{ id: 'a', weight: 40, rating: 5 }, { id: 'b', weight: 60, rating: 3 }]
const kpis = [{ name: 'x', weight: 70, rating: 4 }, { name: 'y', weight: 30, rating: 5 }]

test('สมรรถนะ / KPI / ระดับ', () => {
  assert.equal(S.competencyScore('S1', comps).score, 11.4)
  const k = S.kpiScore('S1', kpis)
  assert.equal(k.score, 30.1)
  assert.equal(k.complete, true)
  assert.equal(S.kpiScore('S1', [{ name: 'x', weight: 70, rating: 4 }]).complete, false)
  assert.equal(S.behaviorMax('M1'), 75)
  assert.equal(S.behaviorMax('O3'), 50)
  assert.equal(S.behaviorMax('S3'), 50)
  assert.deepEqual([S.groupOf({ level: 'S3' }), S.levelOf('S3').name, S.canEvaluateLevel('S3')], ['ops', 'หัวหน้างานปฏิบัติการ', false])
  assert.deepEqual([S.canEvaluateLevel('M1'), S.canEvaluateLevel('C'), S.canEvaluateLevel('O3')], [true, true, false])
})

test('computeResult: ผู้ประเมินคนเดียว', () => {
  const base = { att: {}, discCode: 'none', cycleEnd: '2025-12-31' }
  const r = S.computeResult({ emp: { level: 'S1', hireDate: '2020-01-01' }, ev: { comps, kpi: kpis }, ...base })
  assert.equal(r.behaviorRaw, 41.5)
  assert.deepEqual([r.bonusEligible, r.raiseEligible], [true, true])
  assert.equal(S.computeResult({ emp: { level: 'S1', hireDate: '2025-06-01' }, ev: { comps, kpi: kpis }, ...base }).bonusEligible, false)
  assert.equal(S.computeResult({ emp: { level: 'S1', hireDate: '2020-01-01', status: 'probation' }, ev: { comps, kpi: kpis }, ...base }).raiseEligible, false)
})

test('computeResult: ผู้ประเมิน 2 คน เฉลี่ยตามน้ำหนัก', () => {
  const emp = { level: 'S1', hireDate: '2020-01-01' }
  const two = (ev: S.EvalForm | null, ev2: S.EvalForm | null, w2: number) => S.computeResult({ emp, ev, ev2, w2, att: {}, discCode: 'none', cycleEnd: '2025-12-31' })
  const all = (n: number): S.EvalForm => ({ comps: comps.map((x) => ({ ...x, rating: n })), kpi: kpis.map((x) => ({ ...x, rating: n })) })
  assert.equal(two({ comps, kpi: kpis }, { comps, kpi: kpis }, 40).behaviorRaw, 41.5)
  const b = two(all(5), all(3), 40)
  assert.equal(b.behaviorRaw, 42)
  assert.deepEqual([b.blended, b.ready], [true, true])
  assert.equal(two(all(5), all(3), 50).behaviorRaw, 40)
  const inc = two(all(5), { comps: all(3).comps, kpi: [] }, 40)
  assert.deepEqual([inc.ready, inc.readyPrimary, inc.blended], [false, true, false])
  assert.equal(two(all(5), null, 40).ready, false)
  assert.deepEqual([two(all(5), null, 0).ready, two(all(5), null, 0).behaviorRaw], [true, 50])
  assert.equal(two(all(5), all(3), 150).second?.weight, 99)
})

/* ---------- เทียบกับโค้ดเดิมใน index.html ---------- */
test('ผลตรงกับโค้ดเดิมใน index.html ทุกตัวเลข (ข้อมูลสุ่ม 3,000 ชุด)', (t) => {
  const htmlPath = path.resolve(here, '../../../index.html')
  if (!fs.existsSync(htmlPath)) return t.skip('ไม่พบ index.html (โมดูลเดิมถูกปิดแล้ว)')
  const html = fs.readFileSync(htmlPath, 'utf8')
  const m = html.match(/<script id="annual-appraisal-script">([\s\S]*?)<\/script>/)
  if (!m) return t.skip('ไม่พบโมดูลเดิมใน index.html (ปิดแล้ว)')
  const sandbox: Record<string, unknown> = {}
  vm.createContext(sandbox)
  vm.runInContext(m[1], sandbox)
  const Old = sandbox.AP_SCORING as typeof S

  let seed = 20261204
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)]
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
  const rating = () => pick<number | string>([1, 2, 3, 4, 5, 5, 4, 3, '', '', 0, 6, '4'])
  const rows = (kpi: boolean): S.RatingRow[] => Array.from({ length: int(0, 6) }, () => ({
    name: kpi && rnd() < 0.15 ? '' : 'ข้อ' + int(1, 99), weight: pick<number | string>([0, 10, 15, 20, 25, 30, 40, 50, 60, 100, '', '20']), rating: rating(),
  }))
  const exactKpi = (): S.RatingRow[] => { const n = int(1, 4), w = Math.floor(100 / n); return Array.from({ length: n }, (_, i) => ({ name: 'k' + i, weight: i === n - 1 ? 100 - w * (n - 1) : w, rating: rating() })) }
  const levels = [...S.LEVELS.map((l) => l.code), 'XX', '']
  const att = () => rnd() < 0.2 ? null : { late: int(0, 25), sick: int(0, 35), personal: int(0, 18), absent: int(0, 4) }
  const form = (): S.EvalForm => ({ comps: rows(false), kpi: rnd() < 0.5 ? exactKpi() : rows(true) })
  let n = 0
  for (let i = 0; i < 3000; i++) {
    const input: S.ComputeInput = {
      emp: { level: pick(levels), hireDate: pick(['', '2012-03-15', '2020-01-01', '2025-11-30', '2026-06-01', '2026-11-30']), status: pick(['probation', 'permanent', undefined as unknown as string]),
        specialRaise: rnd() < 0.2, productionLineLead: rnd() < 0.25 },
      ev: rnd() < 0.1 ? null : form(), ev2: rnd() < 0.3 ? null : form(),
      w2: pick<number | string>([0, 0, 10, 25, 40, 50, 99, 150, '', '30', -5]), att: att(),
      discCode: pick(['none', 'verbal', 'written1', 'written2', 'zzz', undefined as unknown as string]), cycleEnd: pick(['2026-11-30', '2025-12-31', '2027-01-20']),
    }
    const a = JSON.parse(JSON.stringify(S.computeResult(input))), b = JSON.parse(JSON.stringify(Old.computeResult(input as never)))
    assert.deepEqual(a, b, 'ไม่ตรงกับโค้ดเดิม: ' + JSON.stringify(input))
    n++
  }
  for (const code of levels) {
    assert.equal(S.behaviorMax(code), Old.behaviorMax(code)); assert.equal(S.competencyMax(code), Old.competencyMax(code)); assert.equal(S.kpiMax(code), Old.kpiMax(code))
  }
  for (let p = -5; p <= 105; p += 0.5) assert.equal(S.gradeOf(p).grade, Old.gradeOf(p).grade, 'เกรดที่ ' + p)
  assert.equal(n, 3000)
})
