import test from 'node:test';
import assert from 'node:assert/strict';
import { appliedRaise, raiseNote, raisedSalary, targetSalary, type PayInfo } from '../src/lib/annualRaise.ts';

const info: PayInfo = { state: 'ok', salary: 20000, daily: false, rates: [], base: {} };

test('คิดอัตราใหม่จาก %', () => {
  assert.equal(raisedSalary(20000, '3', false), 20600);
  assert.equal(raisedSalary(15555, 2.5, false), 15944);
  assert.equal(raisedSalary(372, '3', true), 383.16);
});
test('ไม่กรอก ติดลบ หรือยังไม่มีเงินเดือน = ไม่ปรับ', () => {
  for (const p of ['', '0', '-5', 'x']) assert.equal(raisedSalary(20000, p, false), 0);
  assert.equal(raisedSalary(0, '5', false), 0);
});
test('ตัวเลขรายคนมาก่อน % ของเกรด', () => {
  assert.equal(targetSalary(info, '3', undefined), 20600);
  assert.equal(targetSalary(info, '3', ''), 20600);
  assert.equal(targetSalary(info, '3', '21000'), 21000);
  assert.equal(targetSalary(info, '3', '20000'), 0);
  assert.equal(targetSalary({ ...info, state: 'missing' }, '3', '21000'), 0);
});
test('รู้ว่าปีนี้ปรับไปแล้ว', () => {
  const done = { rates: [{ from: '2027-04-01', salary: 21000, note: raiseNote(2026) }] };
  assert.ok(appliedRaise(done, 2026));
  assert.equal(appliedRaise(done, 2027), null);
});
