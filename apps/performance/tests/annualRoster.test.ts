/*
  ทดสอบการดึงพนักงานเข้ารอบประเมิน (src/lib/annualRoster.ts)
    node apps/performance/tests/annualRoster.test.ts      (Node 22.6+ · เรียกอัตโนมัติจาก node check.js)
  ตัวอย่างที่รู้คำตอบ: เกณฑ์อายุงาน 1 ปี ณ วันสิ้นรอบ, วันที่ครบ 1 ปี/ขาดอีกกี่วัน, แบบฟอร์มจากกรอบตามรหัสตำแหน่ง และแบบสำรองเมื่อไม่มีกรอบ
*/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as R from '../src/lib/annualRoster.ts'

const END = '2026-12-31'
const emp = (code: string, start: string, extra: Partial<R.RegEmp> = {}): R.RegEmp => ({ empCode: code, fullName: 'ชื่อ ' + code, startDate: start, status: 'Active', level: 'O1', ...extra })

test('candidates: ครบ 1 ปีพอดีวันสิ้นรอบ = ผ่านเกณฑ์ (ไม่ใช่คนขาด)', () => {
  const c = R.candidates([emp('A', '2025-12-31')], new Set(), END)
  assert.equal(c[0].reason, 'missing'); assert.equal(c[0].daysShort, 0)
})
test('candidates: ขาดเศษวัน — เริ่ม 2026-01-10 ครบปี 2027-01-10 ขาด 10 วัน', () => {
  const c = R.candidates([emp('B', '2026-01-10')], new Set(), END)
  assert.equal(c[0].reason, 'short'); assert.equal(c[0].oneYear, '2027-01-10'); assert.equal(c[0].daysShort, 10)
})
test('candidates: เริ่ม 2026-01-01 ขาด 1 วัน (ครบ 2027-01-01)', () => {
  assert.equal(R.candidates([emp('B', '2026-01-01')], new Set(), END)[0].daysShort, 1)
})
test('candidates: ไม่มีวันเริ่มงาน, ลาออก (Inactive), และคนที่อยู่ในรอบแล้ว ถูกจัดการถูกต้อง', () => {
  const list = R.candidates([emp('C', ''), emp('D', '2020-01-01', { status: 'Inactive' }), emp('e', '2020-01-01'), emp('F', '2020-01-01')], new Set(['E']), END)
  assert.deepEqual(list.map((x) => x.emp.empCode + ':' + x.reason).sort(), ['C:nohire', 'F:missing'])
})
test('candidates: เรียงคนที่ขาดน้อยวันก่อน และคนไม่มีวันเริ่มงานอยู่ท้าย', () => {
  const list = R.candidates([emp('X', ''), emp('Y', '2026-06-01'), emp('Z', '2026-01-05')], new Set(), END)
  assert.deepEqual(list.map((x) => x.emp.empCode), ['Z', 'Y', 'X'])
})
test('normLevel / hireIso', () => {
  assert.equal(R.normLevel('m1, x'), 'M1'); assert.equal(R.normLevel('zz'), 'O1'); assert.equal(R.normLevel(''), 'O1')
  assert.equal(R.hireIso('2024-03-05T00:00:00Z'), '2024-03-05'); assert.equal(R.hireIso(''), ''); assert.equal(R.hireIso('abc'), '')
})
test('buildPlan: ใช้กรอบตามรหัสตำแหน่ง + คำอธิบายระดับ + นิยาม KPI', () => {
  const fw: R.Framework = {
    competencies: [{ jobCode: 'J1', code: 'C09', type: 'Core', name: '', weight: '60', expectedLevel: '3' }, { jobCode: 'J1', code: 'C10', type: 'Technical', name: 'เทคนิค', weight: 40, expectedLevel: 4 }, { jobCode: 'J2', code: 'C01', weight: 100 }],
    kpis: [{ jobCode: 'J1', code: 'K2', name: 'คุณภาพ', weight: 40, target: '<2%', formula: 'a/b', rating1: 'a', rating2: 'b', rating3: 'c', rating4: 'd', rating5: 'e' }, { jobCode: 'J1', code: 'K1', name: 'ยอดขาย', weight: 60 }],
    dict: [{ code: 'C09', name: 'ความรับผิดชอบ', definition: 'นิยาม', level1: '1', level2: '2', level3: '3', level4: '4', level5: '5' }],
  }
  const p = R.buildPlan({ empCode: 'T', jobCode: 'J1' }, fw)
  assert.deepEqual(p.comps.map((c) => [c.id, c.name, c.weight, c.expected, c.rating]), [['C09', 'ความรับผิดชอบ', 60, 3, ''], ['C10', 'เทคนิค', 40, 4, '']])
  assert.deepEqual(p.comps[0].lv, ['1', '2', '3', '4', '5']); assert.equal(p.comps[0].def, 'นิยาม')
  assert.deepEqual(p.kpi.map((k) => k.code), ['K1', 'K2'])
  assert.deepEqual((p.kpi[1] as any).r, ['a', 'b', 'c', 'd', 'e']); assert.equal((p.kpi[1] as any).target, '<2%')
})
test('buildPlan: ไม่มีกรอบ = Core 2570 (CC70) 5 ข้อตามกลุ่มระดับ (น้ำหนักรวม 100) + KPI ว่าง 3 แถวให้กรอกเอง', () => {
  const p = R.buildPlan({ empCode: 'T', jobCode: '' }, { competencies: [], kpis: [], dict: [] })
  assert.equal(p.comps.length, 5); assert.equal(p.comps.reduce((s, c) => s + Number(c.weight), 0), 100)
  assert.ok(p.comps.every((c) => c.expected === 4 && c.rating === '' && /^CC70-0[1-5]-O$/.test(c.id)))
  assert.deepEqual(['S2', 'O2', 'O3', 'M1', 'D1', 'C'].map((l) => R.coreGroup(l)), ['P', 'O', 'M', 'M', 'M', 'M'])
  assert.equal(p.kpi.length, 3); assert.ok(p.kpi.every((k) => k.code === '' && k.weight === ''))
})
test('buildItem: ข้อมูลพนักงานและคะแนนเต็มตามระดับ', () => {
  const c = R.candidates([emp('t9', '2026-01-10', { nickname: ' เก่ง ', level: 'M1', position: 'ผู้จัดการ', department: 'ขาย', company: 'CMN' })], new Set(), END)[0]
  const it = R.buildItem(c, { competencies: [], kpis: [], dict: [] }, 'M01')
  assert.equal(it.emp_code, 'T9'); assert.equal(it.evaluator_code, 'M01'); assert.equal(it.weight2, 0)
  assert.deepEqual([it.info.nick, it.info.level, it.info.behaviorMax, it.info.compMax, it.info.kpiMax, it.info.hireDate], ['เก่ง', 'M1', 75, 22.5, 52.5, '2026-01-10'])
})
