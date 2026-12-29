/* ทดสอบการแยกบริษัทตามช่วงเวลา (คนที่โอนย้ายข้ามบริษัทกลางปี) — payroll/js/company.js */
const path = require('path');
const assert = require('assert');
const emps = {};
globalThis.PL = {
  Payroll: { status: (s, pk) => ({ run: s.pay.runs[pk] }), yearSummary: (s, y) => {
    const by = {};
    Object.entries(s.pay.runs).filter(([k]) => k.slice(0, 4) === String(y)).forEach(([k, run]) => run.rows.forEach((r) => { (by[r.e] = by[r.e] || { e: r.e, months: [] }).months.push(k); }));
    return { rows: Object.values(by) };
  }, totals: (rows) => ({ n: rows.length }) },
  UI: { DataTable: { prototype: { setRows() {} } }, empOptions() {}, deptOptions() {}, toast() {} },
  Store: { ix: () => ({ emps, byCode: {} }), s: {} },
  U: { normCode: (c) => String(c || '').toUpperCase() },
};
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'company.js'));
const Co = globalThis.PL.Co;
let pass = 0;
const t = (n, fn) => { try { fn(); pass++; console.log('  ✓', n); } catch (e) { console.error('  ✗', n, '\n   ', e.message); process.exitCode = 1; } };

console.log('บริษัทตามช่วงเวลา');
const mover = { id: 'E1', company: 'CIL', companyHistory: [{ company: 'CMN', from: '' }, { company: 'CIL', from: '2026-12-01' }] };
const plain = { id: 'E2', company: 'CMN' };
t('companyAt: before / on / after the transfer date', () => {
  assert.strictEqual(Co.companyAt(mover, '2026-11-30'), 'CMN');
  assert.strictEqual(Co.companyAt(mover, '2026-12-01'), 'CIL');
  assert.strictEqual(Co.companyAt(mover, '2027-03-01'), 'CIL');
});
t('no history = current company', () => assert.strictEqual(Co.companyAt(plain, '2020-01-01'), 'CMN'));
t('history out of order is sorted', () => {
  const e = { company: 'CIL', companyHistory: [{ company: 'CIL', from: '2026-12-01' }, { company: 'CMN', from: '2025-01-01' }] };
  assert.strictEqual(Co.companyAt(e, '2026-06-01'), 'CMN');
});
emps.E1 = mover; emps.E2 = plain;
const s = { pay: { runs: { '2026-11': { rows: [{ e: 'E1' }, { e: 'E2' }] }, '2026-12': { rows: [{ e: 'E1' }, { e: 'E2' }] } } } };
const view = (co) => { globalThis.HRUCompany = { get: () => co }; return globalThis.PL.Payroll.status(s, '2026-12').run; };
t('run of the transfer month shows the mover under the new company only', () => {
  assert.deepStrictEqual(view('CIL').rows.map((r) => r.e), ['E1']);
  assert.deepStrictEqual(view('CMN').rows.map((r) => r.e), ['E2']);
});
t('an older run keeps the mover under the old company', () => {
  globalThis.HRUCompany = { get: () => 'CMN' };
  assert.deepStrictEqual(globalThis.PL.Payroll.status(s, '2026-11').run.rows.map((r) => r.e), ['E1', 'E2']);
  globalThis.HRUCompany = { get: () => 'CIL' };
  assert.deepStrictEqual(globalThis.PL.Payroll.status(s, '2026-11').run.rows.map((r) => r.e), []);
});
t('year summary (50 ทวิ) splits the months by company', () => {
  globalThis.HRUCompany = { get: () => 'CMN' };
  const a = globalThis.PL.Payroll.yearSummary(s, 2026).rows.find((r) => r.e === 'E1');
  globalThis.HRUCompany = { get: () => 'CIL' };
  const b = globalThis.PL.Payroll.yearSummary(s, 2026).rows.find((r) => r.e === 'E1');
  assert.deepStrictEqual(a.months, ['2026-11']);
  assert.deepStrictEqual(b.months, ['2026-12']);
});
t('no company chosen = nothing filtered', () => {
  globalThis.HRUCompany = { get: () => '' };
  assert.strictEqual(globalThis.PL.Payroll.status(s, '2026-12').run.rows.length, 2);
});
t('fillLegal replaces the sample name and blank tax id, keeps what HR typed', () => {
  globalThis.PL.Store.can = () => true;
  // ใช้ทะเบียนนิติบุคคลจริงจาก /shared/company.js (แทนตัวจำลองของเทสด้านบน)
  const mock = globalThis.HRUCompany;
  delete globalThis.HRUCompany;
  globalThis.sessionStorage = globalThis.localStorage = { getItem: () => null, setItem() {} };
  require(path.join(__dirname, '..', '..', 'shared', 'company.js'));
  const s = { company: { name: 'บริษัท ตัวอย่าง จำกัด' }, pay: { settings: { companyTaxId: '' } } };
  assert.strictEqual(Co.fillLegal(s, 'CMN'), true);
  assert.strictEqual(s.company.name, 'บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด');
  assert.strictEqual(s.pay.settings.companyTaxId, '0655556000853');
  assert.strictEqual(Co.fillLegal(s, 'CMN'), false);
  const own = { company: { name: 'ชื่อที่ HR กรอก' }, pay: { settings: { companyTaxId: '1' } } };
  assert.strictEqual(Co.fillLegal(own, 'CIL'), false);
  globalThis.HRUCompany = mock;
});

console.log(`\n${pass} passed`);
