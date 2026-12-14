/* ทดสอบนำเข้าเงินเดือน (ข้อมูลสมมติ): node tests/salaryimport.test.js */
const path = require('path');
const assert = require('assert');
['util', 'engine', 'payroll', 'salaryimport'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const { Engine: E, Payroll: Pay, SalaryImport: I } = globalThis.PL;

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
const state = () => {
  const s = { seq: 1, settings: {}, periods: {}, employees: [
    { id: 'E1', code: 'T001', name: 'ทดสอบ หนึ่ง', payType: 'M', salary: 0 },
    { id: 'E2', code: 'T002', name: 'ทดสอบ สอง', payType: 'M', salary: 20000 },
  ] };
  Pay.ensure(s);
  return s;
};
const recur = () => state().pay.items.find((x) => x.mode === 'RECUR');
const H = ['รหัสพนักงาน', 'ชื่อ-สกุล', 'ประเภทการจ้าง', 'เงินเดือน/ค่าแรงต่อวัน', 'ธนาคาร', 'เลขที่บัญชี', 'เลขประจำตัวผู้เสียภาษี'];

console.log('นำเข้าเงินเดือน');
t('first salary: no rate history, leading zero of account kept', () => {
  const s = state();
  const p = I.plan(s, [H, ['t001', '', 'รายเดือน', '25,000', 'กสิกรไทย', '012-3-45678-9', '1111111111119']]);
  assert.strictEqual(p.changes.length, 1);
  assert.strictEqual(I.needsDate(s, p.changes), false);
  assert.strictEqual(I.apply(s, p.changes, '2026-12-01'), 1);
  const e = s.employees[0];
  assert.strictEqual(e.salary, 25000);
  assert.strictEqual(e.rates, undefined);
  assert.strictEqual(e.pay.acct, '012-3-45678-9');
  assert.strictEqual(e.pay.bank, 'กสิกรไทย');
});
t('changing an existing salary records rate history', () => {
  const s = state();
  const p = I.plan(s, [H, ['T002', '', '', 22000]]);
  assert.strictEqual(I.needsDate(s, p.changes), true);
  I.apply(s, p.changes, '2026-12-01', 'นำเข้าจากไฟล์');
  assert.strictEqual(E.rateOn(s.employees[1], '2026-11-30'), 20000);
  assert.strictEqual(E.rateOn(s.employees[1], '2026-12-01'), 22000);
});
t('blank cells keep old values; recurring 0 removes', () => {
  const s = state(), it = recur();
  s.employees[1].pay.recur = { [it.code]: 500 };
  s.employees[1].pay.bank = 'กรุงเทพ';
  const same = I.plan(s, [H.concat(it.name), ['T002', '', '', '', '', '', '', '']]);
  assert.strictEqual(same.changes.length, 0);
  assert.strictEqual(same.unchanged, 1);
  const p = I.plan(s, [H.concat(it.name), ['T002', '', '', '', '', '', '', 0]]);
  I.apply(s, p.changes, '2026-12-01');
  assert.deepStrictEqual(s.employees[1].pay.recur, {});
  assert.strictEqual(s.employees[1].pay.bank, 'กรุงเทพ');
  assert.strictEqual(s.employees[1].salary, 20000);
});
t('bad values are skipped per field, unknown and duplicate rows are skipped', () => {
  const s = state();
  const p = I.plan(s, [H,
    ['T001', '', 'xx', 'สามหมื่น', 'ออมสิน', 123456789, '1111111111111'],
    ['ZZZ', '', '', 1000],
    ['T002', '', '', 30000],
    ['T002', '', '', 31000]]);
  assert.strictEqual(p.changes.length, 1);
  assert.deepStrictEqual(p.changes[0].set, { bank: 'ออมสิน' });
  assert.strictEqual(p.problems.filter((x) => x.skip).length, 3);
  assert.strictEqual(p.problems.filter((x) => !x.skip).length, 4);
});
t('header row can be lower; missing or repeated header is an error', () => {
  const s = state();
  assert.strictEqual(I.plan(s, [['รายงานเงินเดือน'], [], ['รหัส', 'เงินเดือน'], ['T001', 15000]]).changes.length, 1);
  assert.ok(I.plan(s, [['a', 'b']]).error);
  assert.ok(I.plan(s, [['รหัส', 'เงินเดือน', 'ค่าจ้าง']]).error);
});
t('template round trip makes no changes', () => {
  const s = state();
  const p = I.plan(s, [I.headers(s), ...I.templateRows(s, s.employees)]);
  assert.strictEqual(p.changes.length, 0);
  assert.strictEqual(p.problems.length, 0);
});
console.log(`\n${pass} passed`);
