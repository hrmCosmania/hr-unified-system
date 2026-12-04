/*
  ทดสอบสถิติการมาทำงานอัตโนมัติ (src/lib/annualAttendance.ts)
    node apps/performance/tests/annualAttendance.test.ts      (Node 22.6+ · เรียกอัตโนมัติจาก node check.js)
  1) ตัวอย่างที่รู้คำตอบ (สาย / ลาป่วย / ลากิจ / ขาด / นอกช่วงรอบ / ลาครึ่งวัน / ลาประเภทอื่น / ค่าที่ HR แก้เอง)
  2) เทียบกับโค้ดเดิมใน index.html (payrollAttendanceFromDocs + allAttendanceRecords) ด้วยข้อมูลสุ่ม — ตราบที่โค้ดเดิมยังอยู่
*/
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { test } from 'node:test'
import * as A from '../src/lib/annualAttendance.ts'

const here = path.dirname(new URL(import.meta.url).pathname)

const docs: A.PlDoc[] = [
  { key: 'employees', data: { E1: { code: 't001' }, E2: { code: 'T002' }, E3: { code: 'ZZZ' } } },
  { key: 'config', data: { leaveTypes: [{ code: 'SICK', name: 'ลาป่วย' }, { code: 'BIZ', name: 'ลากิจส่วนตัว' }, { code: 'VAC', name: 'ลาพักผ่อนประจำปี' }, { code: 'UNP', name: 'ลาไม่รับค่าจ้าง' }] } },
  { key: 'period:2026-10', data: { calc: [
    { e: 'E1', d: '2026-10-01', late: 12 },
    { e: 'E1', d: '2026-10-02', leave: 0.5, lt: 'SICK' },
    { e: 'E1', d: '2026-10-03', leave: 1, lt: 'BIZ' },
    { e: 'E1', d: '2026-10-04' },
    { e: 'E2', d: '2026-10-01', absent: 1 },
    { e: 'E2', d: '2026-10-02', leave: 1, lt: 'UNP' },
    { e: 'E3', d: '2026-10-02', absent: 1 },
    { e: 'E9', d: '2026-10-02', absent: 1 },
  ] } },
  { key: 'period:2026-11', data: { calc: [{ e: 'E1', d: '2026-11-10', late: 5, leave: 2, lt: 'SICK' }, { e: 'E1', d: '2027-01-05', absent: 1 }] } },
  { key: 'period:2026-09', data: { calc: null } },
  { key: 'pay_config', data: {} },
]

test('แปลงผลคำนวณเวลาของระบบเงินเดือนเป็นบันทึก', () => {
  const p = A.payrollAttendanceFromDocs(docs, ['T001', 'T002'])
  assert.deepEqual(p.periods, ['2026-10', '2026-11'])
  assert.equal(p.covered['T001|2026-10-04'], true, 'วันที่คำนวณแล้วแต่ไม่มีสาย/ลา/ขาดก็นับว่าครอบคลุม')
  assert.equal(p.covered['ZZZ|2026-10-02'], true, 'รหัสที่ไม่มีใน HR ใช้รหัสตามระบบเงินเดือน')
  assert.equal(p.rows.filter((r) => r.employeeCode === 'E9').length, 0, 'พนักงานที่ไม่มีใน employees ถูกข้าม')
  const leave2 = p.rows.find((r) => r.employeeCode === 'T002' && r.type === 'leave')
  assert.equal(leave2?.leaveType, 'อื่นๆ')
  assert.equal(leave2?.note, 'ลาไม่รับค่าจ้าง')
  assert.equal(p.rows.find((r) => r.leaveType === 'ลาป่วย')?.days, 0.5)
  assert.equal(p.rows.find((r) => r.id?.endsWith('VAC')), undefined)
})

test('นับสถิติในช่วงรอบประเมิน', () => {
  const p = A.payrollAttendanceFromDocs(docs, ['T001', 'T002'])
  const rows = A.allAttendanceRecords([], p)
  assert.deepEqual(A.autoAtt('T001', rows, '2026-01-01', '2026-12-31'), { late: 2, sick: 2.5, personal: 1, absent: 0 }, 'ขาดวันที่ 2027-01-05 อยู่นอกรอบ')
  assert.deepEqual(A.autoAtt('T001', rows, '2026-01-01', '2026-10-31'), { late: 1, sick: 0.5, personal: 1, absent: 0 }, 'ตัดตามช่วงรอบ รวมวันสุดท้าย')
  assert.deepEqual(A.autoAtt('T001', rows, '2026-10-01', '2026-10-01'), { late: 1, sick: 0, personal: 0, absent: 0 })
  assert.deepEqual(A.autoAtt('T002', rows, '2026-01-01', '2026-12-31'), { late: 0, sick: 0, personal: 0, absent: 1 })
  assert.deepEqual(A.autoAtt('NOBODY', rows, '2026-01-01', '2026-12-31'), { late: 0, sick: 0, personal: 0, absent: 0 })
  const by = A.autoAttByCode(rows, '2026-01-01', '2026-12-31')
  assert.deepEqual(by.T001, A.autoAtt('T001', rows, '2026-01-01', '2026-12-31'))
  assert.equal(by.NOBODY, undefined)
})

test('บันทึกที่ HR กรอกเอง: ใช้เฉพาะวันที่ระบบเงินเดือนยังไม่คำนวณ + รองรับรูปแบบวันที่เดิม', () => {
  const p = A.payrollAttendanceFromDocs(docs, ['T001'])
  const manual: A.AttRecord[] = [
    { employeeCode: 'T001', date: '2026-10-01', type: 'late' },            // ซ้ำกับวันที่ระบบเงินเดือนคำนวณแล้ว → ไม่นับ
    { employeeCode: 'T001', date: '2026-02-03', type: 'late' },
    { employeeCode: 'T001', date: '04/03/2569', type: 'absent' },          // พ.ศ. dd/mm/yyyy = 2026-03-04
    { employeeCode: 'T001', date: '2026-05-05', type: 'leave', leaveType: 'ลากิจ' },   // ไม่มี days = 1 วัน
  ]
  const rows = A.allAttendanceRecords(manual, p)
  assert.deepEqual(A.autoAtt('T001', rows, '2026-01-01', '2026-12-31'), { late: 3, sick: 2.5, personal: 2, absent: 1 })
  assert.equal(A.isoDate('04/03/2569'), '2026-03-04')
  assert.equal(A.isoDate('2026-3-4'), '2026-03-04')
  assert.equal(A.isoDate(''), '')
  assert.equal(A.isoDate('ไม่ใช่วันที่'), '')
  assert.equal(A.allAttendanceRecords(manual, null), manual)
  assert.equal(A.allAttendanceRecords(manual, { rows: [], covered: {}, periods: [] }), manual)
})

test('ค่าที่ HR แก้เองชนะค่าอัตโนมัติทีละช่อง', () => {
  const base = { late: 2, sick: 2.5, personal: 1, absent: 1 }
  assert.deepEqual(A.effectiveAtt(base, null), base)
  assert.deepEqual(A.effectiveAtt(base, { late: 0, sick: '', personal: '3' }), { late: 0, sick: 2.5, personal: 3, absent: 1 })
})

/* ---------- เทียบกับโค้ดเดิมใน index.html ---------- */
test('ผลตรงกับโค้ดเดิมใน index.html (ข้อมูลสุ่ม 500 ชุด)', (t) => {
  const htmlPath = path.resolve(here, '../../../index.html')
  if (!fs.existsSync(htmlPath)) return t.skip('ไม่พบ index.html')
  const html = fs.readFileSync(htmlPath, 'utf8')
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map((m) => m[1])
  const blk = scripts.find((s) => s.includes('payrollAttendanceFromDocs = function'))
  const all = html.match(/function allAttendanceRecords\(\)\{[\s\S]*?\n\}/)
  if (!blk || !all) return t.skip('ไม่พบโค้ดเดิม (ปิดแล้ว)')
  const sandbox: Record<string, any> = {
    window: {}, document: { addEventListener() {}, body: {}, getElementById: () => null },
    LEAVE_SUBTYPES: A.LEAVE_SUBTYPES, DB: { attendanceRecords: [] }, console, setTimeout, supabaseClient: undefined,
  }
  vm.createContext(sandbox)
  vm.runInContext(blk, sandbox)
  vm.runInContext(all[0] + '\nthis.allAttendanceRecords = allAttendanceRecords;', sandbox)

  let seed = 20261204
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)]
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
  let totalRows = 0, totalMerged = 0
  for (let i = 0; i < 500; i++) {
    const people = ['A1', 'a2', 'B3', 'c4 ', 'D5']
    const hrCodes = rnd() < 0.2 ? [] : ['A1', 'A2', 'B3', 'C4']
    const d: A.PlDoc[] = [
      { key: 'employees', data: Object.fromEntries(people.map((c, n) => ['E' + n, { code: c }]).concat([['E9', {} as never]])) },
      { key: 'config', data: { leaveTypes: [{ code: 'S', name: pick(['ลาป่วย', 'ป่วย', 'sick']) }, { code: 'B', name: pick(['ลากิจ', 'กิจส่วนตัว']) }, { code: 'V', name: 'ลาพักร้อน' }, { code: 'X', name: 'อื่น' }] } },
    ]
    for (let p = 0; p < int(0, 3); p++) {
      d.push({ key: 'period:2026-' + String(10 + p).padStart(2, '0'), data: { calc: Array.from({ length: int(0, 25) }, () => ({
        e: 'E' + int(0, 9), d: '2026-' + String(int(1, 12)).padStart(2, '0') + '-' + String(int(1, 28)).padStart(2, '0'),
        late: pick([0, 0, 5, 30, undefined]), absent: pick([0, 0, 1, undefined]), leave: pick([0, 0, 0.5, 1, 3]), lt: pick(['S', 'B', 'V', 'X', undefined]),
      })) } })
    }
    const mine = A.payrollAttendanceFromDocs(d, hrCodes)
    const full = JSON.parse(JSON.stringify(vm.runInContext('window.payrollAttendanceFromDocs', sandbox)(JSON.parse(JSON.stringify(d)), hrCodes)))
    const old = { rows: full.rows, covered: full.covered, periods: full.periods }   // ของเดิมมี quota (สิทธิ์วันลา) กับ loadedAt เพิ่ม — ไม่ใช้คิดคะแนน
    assert.deepEqual(JSON.parse(JSON.stringify(mine)), old, 'ไม่ตรงกับโค้ดเดิม ครั้งที่ ' + i)
    totalRows += mine.rows.length
    const manual: A.AttRecord[] = Array.from({ length: int(0, 8) }, () => ({
      employeeCode: pick(['A1', 'A2', 'B3']), date: '2026-' + String(int(1, 12)).padStart(2, '0') + '-' + String(int(1, 28)).padStart(2, '0'),
      type: pick(['late', 'absent', 'leave'] as const), leaveType: pick(['ลาป่วย', 'ลากิจ', 'ลาพักร้อน']), days: pick([undefined, 1, 2, 0.5]),
    }))
    sandbox.DB.attendanceRecords = manual; sandbox.window.payrollAttendance = JSON.parse(JSON.stringify(old))
    const oldAll = JSON.parse(JSON.stringify(vm.runInContext('allAttendanceRecords()', sandbox)))
    assert.deepEqual(JSON.parse(JSON.stringify(A.allAttendanceRecords(manual, mine))), oldAll, 'allAttendanceRecords ไม่ตรง ครั้งที่ ' + i)
    totalMerged += oldAll.length
  }
  assert.ok(totalRows > 1000 && totalMerged > 1000, 'ข้อมูลสุ่มต้องไม่ว่างเปล่า (กันเทสต์ผ่านเพราะไม่มีอะไรให้เทียบ)')
})
