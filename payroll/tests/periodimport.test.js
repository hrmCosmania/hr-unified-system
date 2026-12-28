/* ทดสอบนำเข้ารายการประจำงวด (ข้อมูลสมมติ): node tests/periodimport.test.js */
const path = require('path');
const assert = require('assert');
['util', 'engine', 'payroll', 'periodimport'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const { Payroll: Pay, PeriodImport: PI } = globalThis.PL;

let pass = 0;
const t = (name, fn) => {
  try {
    fn();
    pass++;
    console.log('  ✓', name);
  } catch (e) {
    console.error('  ✗', name, '\n   ', e.message);
    process.exitCode = 1;
  }
};
const PK = '2026-10';
const state = () => {
  const s = { seq: 1, counters: {}, settings: { cutoffDay: 25 }, periods: {}, employees: [
    { id: 'E1', code: 'T001', name: 'ทดสอบ หนึ่ง', payType: 'M', salary: 20000 },
    { id: 'E2', code: 'T002', name: 'ทดสอบ สอง', payType: 'M', salary: 20000 },
    { id: 'E3', code: 'T003', name: 'ทดสอบ สาม', payType: 'M', salary: 20000, end: '2020-01-01' },
  ] };
  Pay.ensure(s);
  return s;
};
const earn = (s) => PI.items(s).find((x) => x.kind === 'EARN');
const ded = (s) => PI.items(s).find((x) => x.kind === 'DED');

console.log('นำเข้ารายการประจำงวด');
t('template: headers = configured items, rows = period members, existing amount prefilled', () => {
  const s = state();
  s.pay.inputs[PK] = [{ id: 'PI1', e: 'E1', code: earn(s).code, amount: 500, note: '' }];
  const h = PI.headers(s);
  assert.strictEqual(h[0], 'รหัสพนักงาน');
  assert.deepStrictEqual(h.slice(2), PI.items(s).map((x) => x.name));
  assert.ok(PI.items(s).every((x) => !x.sys));
  const rows = PI.templateRows(s, PK);
  assert.ok(!rows.some((r) => r[0] === 'T003'), 'resigned employee not in template');
  assert.strictEqual(rows.find((r) => r[0] === 'T001')[2 + PI.items(s).findIndex((x) => x.code === earn(s).code)], 500);
});
t('new amounts are added; blank = untouched; headers matched by name or code', () => {
  const s = state();
  const p = PI.plan(s, PK, [['รหัสพนักงาน', earn(s).code, ded(s).name], ['t001', '1,500.50', ''], ['T002', '', 200]]);
  assert.strictEqual(p.cells.length, 2);
  assert.strictEqual(p.added, 2);
  assert.strictEqual(p.overwritten, 0);
  assert.strictEqual(PI.apply(s, PK, p.cells), 2);
  const list = s.pay.inputs[PK];
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list.find((x) => x.e === 'E1').amount, 1500.5);
  assert.strictEqual(list.find((x) => x.e === 'E2').code, ded(s).code);
  assert.ok(s.pay.stamps[PK] > 0, 'period marked stale for recalculation');
});
t('overwrite is counted and keeps note / taxable of the old record', () => {
  const s = state();
  s.pay.inputs[PK] = [{ id: 'PI1', e: 'E1', code: earn(s).code, amount: 500, note: 'เดิม', taxable: false }];
  const w = PI.plan(s, PK, [['รหัสพนักงาน', earn(s).name], ['T001', 700]]);
  assert.strictEqual(w.overwritten, 1);
  assert.strictEqual(w.cells[0].from, 500);
  PI.apply(s, PK, w.cells);
  assert.strictEqual(s.pay.inputs[PK].length, 1);
  assert.strictEqual(s.pay.inputs[PK][0].amount, 700);
  assert.strictEqual(s.pay.inputs[PK][0].note, 'เดิม');
  assert.strictEqual(s.pay.inputs[PK][0].taxable, false);
});
t('same amount = unchanged; 0 removes; several old records are replaced by one', () => {
  const s = state();
  const c = earn(s).code;
  s.pay.inputs[PK] = [{ id: 'PI1', e: 'E1', code: c, amount: 300, note: '' }, { id: 'PI2', e: 'E1', code: c, amount: 200, note: '' }, { id: 'PI3', e: 'E2', code: c, amount: 100, note: '' }];
  const n = ['รหัสพนักงาน', earn(s).name];
  const same = PI.plan(s, PK, [n, ['T001', 500]]);
  assert.strictEqual(same.cells.length, 0);
  assert.strictEqual(same.unchanged, 1);
  const p = PI.plan(s, PK, [n, ['T001', 450], ['T002', 0]]);
  assert.strictEqual(p.cells.find((x) => x.code === 'T001').replaces, 2);
  assert.strictEqual(p.removed, 1);
  PI.apply(s, PK, p.cells);
  assert.deepStrictEqual(s.pay.inputs[PK].map((x) => [x.e, x.amount]), [['E1', 450]]);
});
t('problems: unknown / duplicate / non-member code, bad and negative amounts, unknown column', () => {
  const s = state();
  const p = PI.plan(s, PK, [['รหัสพนักงาน', earn(s).name, ded(s).name, 'คอลัมน์แปลก'], ['T001', 'abc', -5, 1], ['ZZZ', 10], ['T002', 10], ['T002', 20], ['T003', 10], ['', 5]]);
  assert.strictEqual(p.cells.length, 0);
  const msgs = p.problems.map((x) => x.msg).join('|');
  ['ไม่ใช่ตัวเลข', 'ติดลบ', 'ไม่พบรหัสนี้', 'มากกว่า 1 แถว', 'ไม่อยู่ในรอบจ่าย', 'ไม่มีรหัสพนักงาน'].forEach((m) => assert.ok(msgs.includes(m), m));
  assert.deepStrictEqual(p.ignored, ['คอลัมน์แปลก']);
  assert.strictEqual(p.problems.filter((x) => !x.skip).length, 2); // cell-level only
});
t('bad cell does not block good cells on the same row', () => {
  const s = state();
  const p = PI.plan(s, PK, [['รหัสพนักงาน', earn(s).name, ded(s).name], ['T001', 'x', 50]]);
  assert.strictEqual(p.cells.length, 1);
  assert.strictEqual(p.cells[0].item, ded(s).code);
});
t('header errors: no code column / no item column / duplicated column', () => {
  const s = state();
  assert.ok(PI.plan(s, PK, [['ชื่อ', 'x'], ['a', 1]]).error);
  assert.ok(PI.plan(s, PK, [['รหัสพนักงาน', 'ไม่รู้จัก'], ['T001', 1]]).error);
  assert.ok(PI.plan(s, PK, [['รหัสพนักงาน', earn(s).name, earn(s).code], ['T001', 1, 2]]).error);
});
t('approved (closed) period cannot be imported', () => {
  const s = state();
  s.pay.runs[PK] = { status: 'APPROVED' };
  const rows = [['รหัสพนักงาน', earn(s).name], ['T001', 100]];
  const p = PI.plan(s, PK, rows);
  assert.ok(p.locked && p.error);
  assert.strictEqual(PI.apply(s, PK, [{ e: 'E1', item: earn(s).code, to: 100 }]), 0);
  assert.strictEqual((s.pay.inputs[PK] || []).length, 0);
});
t('numbers: Thai digits, comma, text with baht', () => {
  const s = state();
  const p = PI.plan(s, PK, [['รหัสพนักงาน', earn(s).name, ded(s).name], ['T001', '๑,๒๐๐', '350 บาท']]);
  assert.deepStrictEqual(p.cells.map((c) => c.to), [1200, 350]);
});
t('sheet: title / Salary Type ID / header rows, info columns, income before deduction, follows items added in settings', () => {
  const s = state();
  s.pay.items.push({ code: 'NEWDED', name: 'หักทดสอบ', kind: 'DED' }, { code: 'NEWINC', name: 'เงินได้ทดสอบ', kind: 'EARN' });
  s.employees[0].dept = 'แผนกขาย'; s.employees[0].position = 'เจ้าหน้าที่'; s.employees[0].company = 'CMN';
  const sh = PI.sheet(s, PK), items = PI.items(s);
  assert.deepStrictEqual(sh.aoa[2].slice(0, 5), ['รหัสพนักงาน', 'สำนักงานสาขา', 'แผนก', 'ตำแหน่ง', 'ชื่อ-นามสกุล']);
  assert.deepStrictEqual(sh.aoa[2].slice(5), items.map((x) => x.name));
  assert.ok(sh.aoa[2].includes('เงินได้ทดสอบ') && sh.aoa[2].includes('หักทดสอบ'), 'new items become columns');
  assert.ok(items.findIndex((x) => x.code === 'NEWINC') < items.findIndex((x) => x.kind === 'DED'), 'income columns come first');
  assert.ok(String(sh.aoa[1][5]).startsWith('Income-') && String(sh.aoa[1][5 + items.length - 1]).startsWith('Expense-'));
  assert.deepStrictEqual(sh.aoa[3].slice(0, 5), ['T001', 'CMN', 'แผนกขาย', 'เจ้าหน้าที่', 'ทดสอบ หนึ่ง']);
  // อ่านกลับ: ไฟล์ที่ดาวน์โหลดแล้วกรอกจำนวน นำเข้าได้โดยไม่มีคอลัมน์ "ไม่รู้จัก"
  const filled = sh.aoa.map((r) => r.slice());
  filled[3][5] = 900;
  const p = PI.plan(s, PK, filled);
  assert.ok(!p.error, p.error);
  assert.strictEqual(p.cells.length, 1);
  assert.deepStrictEqual(p.ignored, []);
});
t('recurring sheet: round trip is unchanged, 0 stops, bad cells reported', () => {
  const s = state(), it = PI.recurItems(s)[0], emps = s.employees.slice(0, 2);
  assert.strictEqual(Pay.setRecur(s, s.employees[0], { code: it.code, amount: 500, from: PK, to: '' }), '');
  const same = PI.recurRows(s, PK, PI.recurSheet(s, PK, emps), emps);
  assert.deepStrictEqual([same.rows.length, same.unchanged, same.problems.length], [0, 1, 0]);
  const r = PI.recurRows(s, PK, [['รหัสพนักงาน', 'ชื่อ-สกุล', it.name, 'โบนัส'], ['t001', '', 0, 9], ['T002', '', '1,200', ''], ['T003', '', 5], ['T002', '', 7], ['T001', '', 'x']], emps);
  assert.deepStrictEqual(r.rows, [{ e: 'E1', code: it.code, amount: 0 }, { e: 'E2', code: it.code, amount: 1200 }]);
  assert.strictEqual(r.problems.length, 3);
  assert.deepStrictEqual(r.ignored, ['โบนัส']);
});
console.log(`  ${pass} ผ่าน`);
