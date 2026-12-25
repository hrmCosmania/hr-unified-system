/* node apps/performance/tests/annualPrelim.test.ts */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prelimOf } from '../src/lib/annualPrelim.ts'
import { attendanceScore, computeResult, disciplineScore } from '../src/lib/annualScoring.ts'

const rows = (r: number | string) => ({ comps: [{ name: 'a', weight: 60, rating: r }, { name: 'b', weight: 40, rating: r }], kpi: [{ name: 'k', weight: 100, rating: r }] })
const src = { disc: 40, line_lead: false, two: false }

test('ยังไม่ครบ / รอสถิติ = ไม่ตัดเกรด', () => {
  assert.equal(prelimOf({ level: 'O1', ...rows(''), attTotal: 50, src }).state, 'incomplete')
  assert.equal(prelimOf({ level: 'O1', ...rows(4), attTotal: null, src }).state, 'waiting')
})
test('ตรงกับผลของ HR ทุกระดับ ทุกคะแนน ทุกวินัย', () => {
  for (const level of ['S1', 'S3', 'O1', 'O3', 'M1', 'D1']) for (const r of [1, 2, 3, 4, 5]) for (const code of ['none', 'verbal', 'written1', 'written2']) for (const lead of [false, true]) {
    const att = { late: 5, sick: 6, personal: 0, absent: 1 }
    const hr = computeResult({ emp: { level, productionLineLead: lead }, ev: rows(r), att, discCode: code, cycleEnd: '2026-11-30' })
    const p = prelimOf({ level, ...rows(r), attTotal: attendanceScore(att).total, src: { disc: disciplineScore(code).score, line_lead: lead, two: false } })
    assert.ok(p.state === 'ready')
    assert.deepEqual([p.total, p.grade.grade, p.behaviorPct, p.attendancePct, p.regulationPct], [hr.total, hr.grade.grade, hr.behaviorPct, hr.attendancePct, hr.regulationPct])
  }
})
