/* node apps/performance/tests/annualCalibration.test.ts */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allSame, evaluatorStats, summarize, zScore, type FormScore } from '../src/lib/annualCalibration.ts'

const near = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 0.005, `${a} ≠ ${b}`)
const mix = [3, 4, 3, 4, 5]
const f = (evaluator: string, pcts: number[], ratings = mix): FormScore[] => pcts.map((pct) => ({ evaluator, pct, ratings }))

test('Mean / SD / Z ตรงกับค่าที่คำนวณมือ', () => {
  const s = summarize([60, 70, 80, 90])
  near(s.mean, 75); near(s.sd, 12.9099); assert.equal(s.min, 60); assert.equal(s.max, 90)
  assert.equal(zScore(90, s), 1.16); assert.equal(zScore(75, s), 0)
})
test('ข้อมูลไม่พอ ไม่หารศูนย์', () => {
  assert.equal(summarize([]).mean, null); assert.equal(summarize([70]).sd, null)
  assert.equal(zScore(70, summarize([70]))  , null); assert.equal(zScore(70.1, summarize([70.1, 70.1, 70.1])), null)
  assert.deepEqual(evaluatorStats([]).list, [])
})
test('ให้สูง / ต่ำกว่ากลุ่ม', () => {
  const { list } = evaluatorStats([...f('HI', [92, 95, 98, 94]), ...f('LO', [50, 48, 55, 52]), ...f('MID', [70, 75, 80, 65, 72, 78])])
  const g = (c: string) => list.find((x) => x.code === c)!
  assert.deepEqual(g('HI').flags, ['high']); assert.deepEqual(g('LO').flags, ['low']); assert.deepEqual(g('MID').flags, [])
  assert.ok(g('HI').biasZ! >= 2)
})
test('ส่งน้อยกว่า 3 ฉบับ หรือมีผู้ประเมินคนเดียว = ไม่ตัดสิน', () => {
  const { list } = evaluatorStats([...f('A', [99, 99]), ...f('B', [60, 65, 70, 62, 68, 64])])
  const a = list.find((x) => x.code === 'A')!
  assert.equal(a.enough, false); assert.deepEqual(a.flags, [])
  assert.deepEqual(evaluatorStats(f('A', [60, 70, 80, 90, 95])).list[0].flags, [])
})
test('คะแนนเกาะกลุ่ม และให้เท่ากันทุกข้อ', () => {
  const { list } = evaluatorStats([...f('N', [70, 70.5, 71, 70, 70.5]), ...f('W', [50, 60, 70, 80, 90]), ...f('S', [60, 80, 60], [4, 4, 4, 4, 4])])
  const g = (c: string) => list.find((x) => x.code === c)!
  assert.deepEqual(g('N').flags, ['narrow']); assert.deepEqual(g('W').flags, []); assert.ok(g('S').flags.includes('same')); assert.equal(g('S').sameCount, 3)
  assert.equal(allSame([4, 4, 4]), false)
})
