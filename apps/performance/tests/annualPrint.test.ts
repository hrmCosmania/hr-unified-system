/* node apps/performance/tests/annualPrint.test.ts */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeResult } from '../src/lib/annualScoring.ts'
import { companyOf, formPage, formTitle, thaiDate, type PrintPerson } from '../src/lib/annualPrint.ts'

const form = (c: number, k: number, extra = {}) => ({ comps: [{ name: 'ทีม', weight: 100, expected: 3, rating: c }], kpi: [{ name: 'ยอดขาย', weight: 100, rating: k, target: '10 ชิ้น' }], strengths: '', develop: '', comment: '', ...extra })
const cy = { year: 2026, start: '2026-01-01', end: '2026-12-31', final: true }
function person(f1: any, f2?: any, info: any = {}): PrintPerson {
  const att = { late: 4, sick: 0, personal: 0, absent: 0 }
  const r = computeResult({ emp: { level: 'O1', hireDate: '2020-01-01', status: 'permanent' }, ev: f1, ev2: f2, w2: f2 ? 40 : 0, att, discCode: 'none', cycleEnd: cy.end })
  const mk = (slot: 1 | 2, f: any) => ({ slot, status: 'submitted', updated_at: null, updated_by: null, submitted_at: '2026-12-20T18:00:00Z', form: f })
  return {
    p: { plan_id: 'x', employee_id: 'x', emp_code: 'T001', info: { name: 'ทดสอบ ระบบ', level: 'O1', hireDate: '2020-01-01', company: 'CIL', ...info }, evaluator_code: 'M1', evaluator2_code: f2 ? 'M2' : null, weight2: 40, exempt: false, line_lead: null, special_raise: false, att: {}, disc_code: 'none', forms: [mk(1, f1), ...(f2 ? [mk(2, f2)] : [])] } as any,
    r: { ...r, attValues: att, autoAtt: undefined } as any, ev1: { name: 'หัวหน้า หนึ่ง', position: 'ผู้จัดการ' }, ev2: f2 ? { name: 'หัวหน้า สอง' } : null,
  }
}
test('ผู้ประเมินคนเดียว: คะแนนและเกรดตรงกับผลที่คำนวณ', () => {
  const x = person(form(4, 5)), h = formPage([x], cy, 'http://h')
  assert.ok(h.includes(`${x.r.total}%`) && h.includes(`<b>${x.r.grade.grade}</b>`)); assert.ok(h.includes('letterhead-CIL.png') && h.includes('ประจำปี 2569'))
  assert.ok(!h.includes('ผู้ประเมินคนที่ 2') && !h.includes('ฉบับเบื้องต้น')); assert.ok(h.includes('counter(pages)'))
})
test('สองคน: หัวข้อเดียวกัน = ตารางเดียวสองคอลัมน์ · ต่างกัน = แยกตาราง', () => {
  const h = formPage([person(form(4, 5), form(2, 3))], cy)
  assert.ok(h.includes('>ผู้ประเมินคนที่ 2</th>') && h.includes('น้ำหนัก 60%') && h.includes('น้ำหนัก 40%')); assert.ok(!h.includes('class="sub"'))
  const other = form(2, 3); other.kpi[0].name = 'อื่น'
  assert.ok(formPage([person(form(4, 5), other)], cy).includes('class="sub"'))
})
test('ยังไม่ประกาศผล = ระบุว่าฉบับเบื้องต้นทั้งในหน้าและชื่อไฟล์', () => {
  const x = person(form(4, 5)), d = { ...cy, final: false }
  assert.ok(formPage([x], d).includes('ยังไม่เป็นทางการ') && formPage([x], d).includes('เกรดเบื้องต้น')); assert.match(formTitle([x], d), /ฉบับเบื้องต้น$/)
})
test('ข้อความที่พิมพ์เข้ามาไม่กลายเป็น HTML · ชื่อไฟล์ไม่มีอักขระต้องห้าม', () => {
  const x = person(form(4, 5, { comment: '<img src=x onerror=1>' }), undefined, { name: 'ก/ข' })
  assert.ok(!formPage([x], cy).includes('<img src=x')); assert.equal(formTitle([x], cy), 'แบบประเมินผลประจำปี_2569_T001_ก-ข')
})
test('หลายคนในไฟล์เดียว · วันที่ไทย · บริษัท', () => {
  const x = person(form(4, 5)), h = formPage([x, x, x], cy)
  assert.equal(h.split('<table class="pg">').length, 4); assert.ok(!h.includes('counter(pages)'))
  assert.equal(thaiDate('2026-12-20T18:00:00Z'), '21 ธันวาคม 2569'); assert.equal(thaiDate('2026-08-10'), '10 สิงหาคม 2569'); assert.equal(thaiDate(null), '')
  assert.equal(companyOf({ emp_code: 'CIL009', info: {} }), 'CIL')
})
