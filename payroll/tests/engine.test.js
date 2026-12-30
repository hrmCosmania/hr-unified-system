/* ทดสอบเอนจินคำนวณ: node tests/engine.test.js */
const path = require('path');
const assert = require('assert');
['util', 'engine', 'payroll', 'attreport', 'seed'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const { U, Engine: E, Seed } = globalThis.PL;

let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; } };

console.log('util');
t('dow', () => { assert.strictEqual(U.dow('2026-10-01'), 4); assert.strictEqual(U.dow('2026-10-04'), 0); });
t('tmin/tstr round trip', () => assert.strictEqual(U.tstr(U.tmin('2026-10-31 23:59')), '2026-10-31 23:59'));
t('periodRange calendar', () => { const r = U.periodRange('2026-02', 0); assert.strictEqual(r.end, '2026-02-28'); assert.strictEqual(r.days.length, 28); });
t('periodRange cutoff 25', () => { const r = U.periodRange('2026-01', 25); assert.strictEqual(r.start, '2025-12-26'); assert.strictEqual(r.end, '2026-01-25'); });
t('periodOf cutoff', () => { assert.strictEqual(U.periodOf('2026-10-26', 25), '2026-11'); assert.strictEqual(U.periodOf('2026-12-26', 25), '2027-01'); });

console.log('parse');
t('formats', () => {
  const r = E.parsePunchText('รหัส,วันที่,เวลา\nEMP0001,2026-10-01,07:55\n1001\t2026-10-01 17:05:22\t1\t0\nEMP0002,01/10/2569,08:01\nbad line');
  assert.strictEqual(r.rows.length, 3);
  assert.deepStrictEqual(r.rows[2], { c: 'EMP0002', t: '2026-10-01 08:01' });
  assert.strictEqual(r.errors.length, 1);
});

console.log('mapping + calc (mini scenario)');
function mini() {
  const s = Seed.base();
  s.employees.push({ id: 'E1', code: 'A1', card: '1', name: 'ก', dept: 'X', payType: 'M', salary: 30000, shift: 'D', pattern: 'SIX', active: true });
  s.employees.push({ id: 'E2', code: 'A2', card: '2', name: 'ข', dept: 'X', payType: 'D', salary: 400, shift: 'N', pattern: 'SIX', active: true });
  const days = E.range(s, '2026-10').days;
  E.applyPattern(s, ['E1'], days, 'SIX');
  days.forEach((d) => (s.roster['E2|' + d] = U.dow(d) === 0 ? 'OFF' : 'N'));
  const P = (c, t) => s.punches.push({ c, t, src: 'test' });
  // E1: 1 ต.ค. ปกติ, 2 ต.ค. สาย 20 นาที + OT 2 ชม. (อนุมัติ), 3 ต.ค. (ส.) ลืมสแกนออก, 5 ต.ค. ขาด, 6 ต.ค. ลาครึ่งเช้า สาย
  P('A1', '2026-10-01 07:50'); P('A1', '2026-10-01 07:51'); P('A1', '2026-10-01 17:03');
  P('A1', '2026-10-02 08:20'); P('A1', '2026-10-02 19:10');
  P('A1', '2026-10-03 07:58');
  P('A1', '2026-10-06 13:10'); P('A1', '2026-10-06 17:00');
  P('A1', '2026-10-04 08:00'); P('A1', '2026-10-04 17:00'); // อาทิตย์ = วันหยุด มาทำงาน (มีคำขอ)
  s.requests.push({ id: 'OT-1', kind: 'OT', e: 'E1', date: '2026-10-02', otStart: '2026-10-02 17:00', otEnd: '2026-10-02 19:00', status: 'APPROVED' });
  s.requests.push({ id: 'LV-1', kind: 'LEAVE', e: 'E1', date: '2026-10-06', dateTo: '2026-10-06', part: 'AM', leaveType: 'SICK', status: 'APPROVED' });
  s.requests.push({ id: 'OT-2', kind: 'OT', e: 'E1', date: '2026-10-04', otStart: '2026-10-04 08:00', otEnd: '2026-10-04 17:00', status: 'APPROVED' });
  // ลาเป็นชั่วโมง: 7 ต.ค. ลา 08:00–11:00 (3 ชม.) มา 11:02 · 8 ต.ค. ลา 11:00–14:00 คร่อมพักเที่ยง (นับ 2 ชม.) มาปกติ · 9 ต.ค. ลา 15:00–17:00 กลับ 15:00
  P('A1', '2026-10-07 11:02'); P('A1', '2026-10-07 17:01');
  P('A1', '2026-10-08 07:58'); P('A1', '2026-10-08 17:02');
  P('A1', '2026-10-09 07:59'); P('A1', '2026-10-09 15:00');
  s.requests.push({ id: 'LV-H1', kind: 'LEAVE', e: 'E1', date: '2026-10-07', dateTo: '2026-10-07', part: 'HOUR', lvStart: '08:00', lvEnd: '11:00', leaveType: 'UNPAID', status: 'APPROVED' });
  s.requests.push({ id: 'LV-H2', kind: 'LEAVE', e: 'E1', date: '2026-10-08', dateTo: '2026-10-08', part: 'HOUR', lvStart: '11:00', lvEnd: '14:00', leaveType: 'UNPAID', status: 'APPROVED' });
  s.requests.push({ id: 'LV-H3', kind: 'LEAVE', e: 'E1', date: '2026-10-09', dateTo: '2026-10-09', part: 'HOUR', lvStart: '15:00', lvEnd: '17:00', leaveType: 'UNPAID', status: 'APPROVED' });
  // มาสาย/กลับก่อนข้ามพักเที่ยง: นับเฉพาะนาทีทำงานที่ขาด ไม่นับชั่วโมงพัก
  P('A1', '2026-10-12 12:45'); P('A1', '2026-10-12 17:30'); // เข้า 12:45 (กะ 08:00–17:00 พัก 12–13) → ขาดงาน 08:00–12:00 = 240
  P('A1', '2026-10-14 07:55'); P('A1', '2026-10-14 12:00'); // ออก 12:00 → ขาด 13:00–17:00 = 240
  // E2 กะดึก: 1 ต.ค. 19:55 → 2 ต.ค. 05:02 ; 2 ต.ค. 20:10 → 3 ต.ค. 05:00
  P('2', '2026-10-01 19:55'); P('2', '2026-10-02 05:02');
  P('2', '2026-10-02 20:10'); P('2', '2026-10-03 05:00');
  E.touch(s, 'punches'); E.touch(s, 'roster'); E.touch(s, 'requests');
  E.calcPeriod(s, '2026-10');
  const get = (e, d) => s.periods['2026-10'].calc.find((r) => r.e === e && r.d === d);
  return { s, get };
}
const { s, get } = mini();
t('normal day + dedupe', () => { const r = get('E1', '2026-10-01'); assert.strictEqual(r.st, 'NORMAL'); assert.strictEqual(r.work, 480); });
t('late 20 + OT 120 approved', () => { const r = get('E1', '2026-10-02'); assert.strictEqual(r.late, 20); assert.strictEqual(r.ot15, 120); assert.strictEqual(r.st, 'LATE'); });
t('missing out → incomplete', () => { const r = get('E1', '2026-10-03'); assert.strictEqual(r.st, 'INCOMPLETE'); assert.strictEqual(r.inc, 'OUT'); });
t('ลืมสแกน → หักขาดงานครึ่งวันอัตโนมัติ (incompleteAbsent) · ตั้ง 0 = ไม่หัก · รายวันได้ค่าแรงครึ่งวัน', () => {
  assert.strictEqual(get('E1', '2026-10-03').absent, 0.5);
  const x = E.summary(s, '2026-10').emps.E1;
  assert.ok(x.absent >= 1.5, 'absent total ' + x.absent); // 5 ต.ค. ขาด 1 + 3 ต.ค. ครึ่งวัน
  s.settings.incompleteAbsent = 0; E.touch(s, 'requests'); E.calcPeriod(s, '2026-10');
  assert.strictEqual(get('E1', '2026-10-03').absent, 0);
  s.settings.incompleteAbsent = 0.5; E.touch(s, 'requests'); E.calcPeriod(s, '2026-10');
  assert.strictEqual(get('E1', '2026-10-03').absent, 0.5);
});
t('no punches → absent', () => { const r = get('E1', '2026-10-05'); assert.strictEqual(r.st, 'ABSENT'); assert.strictEqual(r.absent, 1); });
t('half-day AM leave, late after 13:00', () => { const r = get('E1', '2026-10-06'); assert.strictEqual(r.leave, 0.5); assert.strictEqual(r.late, 10); assert.strictEqual(r.absent, 0); });
t('hourly leave at start of shift: 3h = 0.375 day, arriving after the leave is not late', () => { const r = get('E1', '2026-10-07'); assert.strictEqual(r.leave, 0.375); assert.strictEqual(r.lt, 'UNPAID'); assert.strictEqual(r.late, 0); assert.strictEqual(r.absent, 0); });
t('hourly leave across lunch break counts only working hours (2h = 0.25)', () => { const r = get('E1', '2026-10-08'); assert.strictEqual(r.leave, 0.25); assert.strictEqual(r.late, 0); assert.strictEqual(r.early, 0); });
t('hourly leave at end of shift: leaving at start of leave is not early', () => { const r = get('E1', '2026-10-09'); assert.strictEqual(r.leave, 0.25); assert.strictEqual(r.early, 0); });
t('leaveDays for hourly leave (E.leaveDays) matches the calc', () => {
  const ix = E.idx(s);
  assert.strictEqual(E.leaveDays(s, s.requests.find((x) => x.id === 'LV-H1'), ix), 0.375);
  assert.strictEqual(E.leaveDays(s, s.requests.find((x) => x.id === 'LV-H2'), ix), 0.25);
  const sm = E.summary(s, '2026-10').emps.E1;
  assert.ok(Math.abs(sm.leave.UNPAID - 0.875) < 1e-9, 'unpaid leave total ' + sm.leave.UNPAID);
});
t('holiday work monthly → OT1 8h', () => { const r = get('E1', '2026-10-04'); assert.strictEqual(r.st, 'HOLIDAY_WORK'); assert.strictEqual(r.ot1, 480); assert.strictEqual(r.ot3, 0); });
t('late after lunch counts only working minutes (not the lunch hour)', () => { const r = get('E1', '2026-10-12'); assert.strictEqual(r.late, 240); });
t('early out at lunch counts only working minutes (not the lunch hour)', () => { const r = get('E1', '2026-10-14'); assert.strictEqual(r.early, 240); });
t('night shift crosses midnight', () => { const r = get('E2', '2026-10-01'); assert.strictEqual(r.st, 'NORMAL'); assert.strictEqual(U.clock(r.out), '05:02'); });
t('night shift late 10', () => { const r = get('E2', '2026-10-02'); assert.strictEqual(r.late, 10); assert.strictEqual(r.st, 'LATE'); });
t('approve ADJ fixes incomplete', () => {
  s.requests.push({ id: 'AJ-1', kind: 'ADJ', e: 'E1', date: '2026-10-03', adjIn: '', adjOut: '2026-10-03 17:00', status: 'APPROVED' });
  E.touch(s, 'requests', ['2026-10-03']);
  assert.ok(E.calcStale(s, '2026-10'));
  E.calcPeriod(s, '2026-10');
  const r = get('E1', '2026-10-03'); assert.strictEqual(r.st, 'NORMAL'); assert.strictEqual(r.adj, 'AJ-1');
});
t('คำนวณรายพนักงาน: เฉพาะคนที่เลือก คนอื่นไม่เปลี่ยน และรอบยังต้องคำนวณทั้งรอบ', () => {
  const z = mini();
  z.s.requests.push({ id: 'AJ-9', kind: 'ADJ', e: 'E1', date: '2026-10-05', adjIn: '2026-10-05 08:00', adjOut: '2026-10-05 17:00', status: 'APPROVED' });
  z.s.requests.push({ id: 'AJ-8', kind: 'ADJ', e: 'E2', date: '2026-10-03', adjIn: '2026-10-03 20:00', adjOut: '2026-10-04 05:00', status: 'APPROVED' });
  E.touch(z.s, 'requests', ['2026-10-05', '2026-10-03']);
  const before = JSON.stringify(z.s.periods['2026-10'].calc.filter((r) => r.e === 'E2'));
  const n = z.s.periods['2026-10'].calc.length;
  const abs0 = E.summary(z.s, '2026-10').emps.E1.absent;
  const res = E.calcEmployees(z.s, '2026-10', ['E1']);
  assert.ok(res.ok);
  assert.strictEqual(z.get('E1', '2026-10-05').st, 'NORMAL');
  assert.strictEqual(JSON.stringify(z.s.periods['2026-10'].calc.filter((r) => r.e === 'E2')), before);
  assert.strictEqual(z.s.periods['2026-10'].calc.length, n);
  assert.ok(E.calcStale(z.s, '2026-10'));
  assert.strictEqual(E.summary(z.s, '2026-10').emps.E1.absent, abs0 - 1);
  E.calcPeriod(z.s, '2026-10');
  assert.ok(!E.calcStale(z.s, '2026-10'));
  assert.strictEqual(E.calcEmployees(Seed.base(), '2026-10', ['E1']).ok, false);
});
t('กะดึกลืมสแกนออก: คำขอที่บันทึกเวลาออกเป็นวันเริ่มกะ → นับเป็นวันถัดไป ไม่หักเงิน', () => {
  const run = (shift, adj, punches) => {
    const z = Seed.base();
    z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', payType: 'M', salary: 30000, shift, pattern: 'SIX', active: true });
    z.roster['E1|2026-10-06'] = shift;
    (punches || []).forEach((t) => z.punches.push({ c: 'A1', t }));
    z.requests.push(Object.assign({ id: 'AJ-1', kind: 'ADJ', e: 'E1', date: '2026-10-06', adjIn: '', adjOut: '', status: 'APPROVED' }, adj));
    E.touch(z, 'punches'); E.calcPeriod(z, '2026-10');
    return z.periods['2026-10'].calc.find((r) => r.d === '2026-10-06');
  };
  let r = run('N', { adjOut: '2026-10-06 05:00' }, ['2026-10-06 19:55']);
  assert.deepStrictEqual([r.st, r.early, r.work, U.tstr(r.out)], ['NORMAL', 0, 480, '2026-10-07 05:00']);
  r = run('N', { adjOut: '2026-10-07 05:00' }, ['2026-10-06 19:55']);
  assert.deepStrictEqual([r.st, r.early], ['NORMAL', 0]);
  r = run('N', { adjIn: '2026-10-06 00:30', adjOut: '2026-10-06 05:00' });
  assert.deepStrictEqual([r.late, r.early, U.tstr(r.in), U.tstr(r.out)], [240, 0, '2026-10-07 00:30', '2026-10-07 05:00']); // เข้า 00:30 (กะ 20:00 พัก 00:00–01:00) ขาดงาน 4 ชม. ไม่นับพัก
  r = run('N', { adjOut: '2026-10-06 23:00' }, ['2026-10-06 19:55']); // กลับก่อนจริง ไม่เลื่อนวัน
  assert.strictEqual(r.early, 300); // ออก 23:00 ของกะ 20:00–05:00 พัก 00:00–01:00 ขาด 23–24 + 01–05 = 5 ชม.
  r = run('D', { adjOut: '2026-10-06 16:00' }, ['2026-10-06 07:55']);
  assert.strictEqual(r.early, 60);
  r = run('D', { adjOut: '2026-10-06 02:00' }, ['2026-10-06 07:55']); // ใช้ไม่ได้ → ไม่สมบูรณ์ ไม่หักเกินจริง
  assert.deepStrictEqual([r.st, r.inc, r.early], ['INCOMPLETE', 'OUT', 0]);
});
t('ลาครึ่งเช้า+ครึ่งบ่ายคนละประเภท: นับประเภทละครึ่งวัน หักเฉพาะส่วนไม่รับค่าจ้าง', () => {
  const run = (payType, salary, list) => {
    const z = Seed.base();
    z.holidays = [];
    z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', payType, salary, shift: 'D', pattern: 'SIX', week: Array(7).fill(''), active: true });
    z.roster['E1|2026-10-06'] = 'D';
    list.forEach(([part, leaveType], i) => z.requests.push({ id: 'L' + i, kind: 'LEAVE', e: 'E1', date: '2026-10-06', dateTo: '2026-10-06', part, leaveType, status: 'APPROVED' }));
    E._cache = {}; E.touch(z, 'requests'); E.calcPeriod(z, '2026-10');
    return { z, leave: E.summary(z, '2026-10').emps.E1.leave, pay: E.payroll(z, '2026-10')[0] };
  };
  for (const l of [[['AM', 'SICK'], ['PM', 'UNPAID']], [['PM', 'UNPAID'], ['AM', 'SICK']]]) {
    const r = run('M', 30000, l);
    assert.deepStrictEqual(Object.entries(r.leave).sort(), [['SICK', 0.5], ['UNPAID', 0.5]]);
    assert.strictEqual(r.pay.dUnpaid, 500);
    assert.strictEqual(run('D', 400, l).pay.base, 200);
  }
  assert.deepStrictEqual(run('M', 30000, [['AM', 'SICK'], ['PM', 'SICK']]).leave, { SICK: 1 });
  assert.deepStrictEqual(run('M', 30000, [['AM', 'SICK'], ['FULL', 'UNPAID']]).leave, { UNPAID: 1 });
});
t('รายวันทำงานวันนักขัตฤกษ์: เลือกเพิ่มอีก 1 หรือ 2 เท่า · วันหยุดประจำสัปดาห์ 2 เท่าเสมอ', () => {
  const run = (rate, code) => {
    const z = Seed.base();
    z.holidays = [];
    if (rate) z.settings.holidayDailyRate = rate;
    z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', payType: 'D', salary: 400, shift: 'D', pattern: 'SIX', week: Array(7).fill(''), active: true });
    z.roster['E1|2026-10-13'] = code;
    z.punches.push({ c: 'A1', t: '2026-10-13 08:00' }, { c: 'A1', t: '2026-10-13 17:00' });
    z.requests.push({ id: 'O', kind: 'OT', e: 'E1', date: '2026-10-13', otStart: '2026-10-13 08:00', otEnd: '2026-10-13 17:00', status: 'APPROVED' });
    E._cache = {}; E.touch(z, 'punches'); E.calcPeriod(z, '2026-10');
    const p = E.payroll(z, '2026-10')[0];
    return [p.base, p.otPay];
  };
  assert.deepStrictEqual(run(0, 'HOL'), [400, 800]);
  assert.deepStrictEqual(run(1, 'HOL'), [400, 400]);
  assert.deepStrictEqual(run(1, 'OFF'), [0, 800]);
});
t('OT วันหยุดนอกเวลากะ: ค่าตั้งต้น 3 เท่า · เลือก 1 เท่าได้ตั้งแต่งวดที่กำหนด เฉพาะรายเดือน', () => {
  const run = (set, payType = 'M', salary = 20000) => {
    const z = Seed.base();
    z.holidays = [];
    Object.assign(z.settings, set);
    z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', payType, salary, shift: 'D', pattern: 'SIX', week: Array(7).fill(''), active: true });
    z.roster['E1|2026-10-10'] = 'OFF';
    z.punches.push({ c: 'A1', t: '2026-10-10 16:00' }, { c: 'A1', t: '2026-10-10 20:00' });
    z.requests.push({ id: 'O', kind: 'OT', e: 'E1', date: '2026-10-10', otStart: '2026-10-10 16:00', otEnd: '2026-10-10 20:00', status: 'APPROVED' });
    E._cache = {}; E.touch(z, 'punches'); E.calcPeriod(z, '2026-10');
    const p = E.payroll(z, '2026-10')[0];
    return [p.x.ot1, p.x.ot2, p.x.ot3, p.otPay];
  };
  assert.strictEqual(Seed.base().settings.holidayOtRate, 3);
  const law = [60, 0, 180, 833.33];
  assert.deepStrictEqual(run({}), law);
  assert.deepStrictEqual(run({ holidayOtRate: undefined, holidayOtFrom: undefined }), law); // ข้อมูลเดิมที่ยังไม่มีค่านี้
  assert.deepStrictEqual(run({ holidayOtRate: 1, holidayOtFrom: '2026-10' }), [240, 0, 0, 333.33]);
  assert.deepStrictEqual(run({ holidayOtRate: 1, holidayOtFrom: '2026-11' }), law); // งวดก่อนวันเริ่มใช้
  assert.deepStrictEqual(run({ holidayOtRate: 1, holidayOtFrom: '' }), law);
  assert.deepStrictEqual(run({ holidayOtRate: 1, holidayOtFrom: '2026-10' }, 'D', 400), run({}, 'D', 400));
});
t('OT ของคนที่ปรับเงินเดือนกลางงวด: ค่าตั้งต้นใช้อัตราล่าสุด · เลือกอัตราต้นงวดได้แยกบริษัท', () => {
  const run = (otFirstRateFrom, company = 'CIL', rates) => {
    const z = Seed.base();
    z.holidays = [];
    Object.assign(z.settings, { otFirstRateFrom });
    z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', company, payType: 'M', salary: 20000, rates: rates || [{ from: '2026-10-08', old: 19000, salary: 20000 }], shift: 'D', pattern: 'SIX', week: Array(7).fill(''), active: true });
    z.roster['E1|2026-10-13'] = 'D';
    z.punches.push({ c: 'A1', t: '2026-10-13 08:00' }, { c: 'A1', t: '2026-10-13 19:00' });
    z.requests.push({ id: 'O', kind: 'OT', e: 'E1', date: '2026-10-13', otStart: '2026-10-13 17:00', otEnd: '2026-10-13 19:00', status: 'APPROVED' });
    E._cache = {}; E.touch(z, 'punches'); E.calcPeriod(z, '2026-10');
    const p = E.payroll(z, '2026-10')[0];
    assert.strictEqual(p.x.ot15, 120);
    return p.otPay;
  };
  assert.strictEqual(run(undefined), 250); // ข้อมูลเดิมที่ยังไม่มีค่านี้
  assert.strictEqual(run({ CIL: '2026-10' }), 237.5);
  assert.strictEqual(run({ CIL: '2026-11' }), 250);
  assert.strictEqual(run({ CIL: '2026-10' }, 'CMN'), 250);
  assert.strictEqual(run({ CIL: '2026-10' }, 'CIL', []), 250); // ไม่ได้ปรับอัตราในงวด
});
t('ปัด OT ทีละวัน: ปัดแต่ละวันก่อนรวม เฉพาะบริษัทและงวดที่เปิด · บาทเต็มมีผลเหนือกว่า', () => {
  const run = (set, company = 'CMN') => {
    const z = Seed.base();
    z.holidays = [];
    Object.assign(z.settings, set);
    z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', company, payType: 'M', salary: 11439, shift: 'D', pattern: 'SIX', week: Array(7).fill(''), active: true });
    for (const d of ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15']) {
      const end = d === '2026-10-15' ? '20:00' : '21:00'; // 4 + 4 + 4 + 3 ชม. = 15 ชม.
      z.roster['E1|' + d] = 'D';
      z.punches.push({ c: 'A1', t: d + ' 08:00' }, { c: 'A1', t: d + ' ' + end });
      z.requests.push({ id: 'O' + d, kind: 'OT', e: 'E1', date: d, otStart: d + ' 17:00', otEnd: d + ' ' + end, status: 'APPROVED' });
    }
    E._cache = {}; E.touch(z, 'punches'); E.calcPeriod(z, '2026-10');
    const p = E.payroll(z, '2026-10')[0];
    assert.strictEqual(p.x.ot15, 900);
    return p.otPay;
  };
  assert.strictEqual(run({}), 1072.41); // รวมก่อนปัด (ค่าตั้งต้น)
  assert.strictEqual(run({ otDayRoundFrom: { CMN: '2026-10' } }), 1072.42); // 285.98 × 3 + 214.48
  assert.strictEqual(run({ otDayRoundFrom: { CMN: '2026-11' } }), 1072.41);
  assert.strictEqual(run({ otDayRoundFrom: { CMN: '2026-10' } }, 'CIL'), 1072.41);
  assert.strictEqual(run({ otDayRoundFrom: { CMN: '2026-10' }, wholeBahtFrom: { CMN: '2026-10' } }), 1072);
});
t('ปัดบาทเต็ม: ฐานเงินเดือน/OT ในเอนจินปัดทีละรายการ เฉพาะบริษัทและงวดที่เปิด', () => {
  const run = (wholeBahtFrom, company = 'CIL') => {
    const z = Seed.base();
    z.holidays = [];
    Object.assign(z.settings, { wholeBahtFrom });
    z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', company, payType: 'M', salary: 20000, rates: [{ from: '2026-10-08', old: 19000, salary: 20000 }], shift: 'D', pattern: 'SIX', week: Array(7).fill(''), active: true });
    z.roster['E1|2026-10-13'] = 'D';
    z.punches.push({ c: 'A1', t: '2026-10-13 08:00' }, { c: 'A1', t: '2026-10-13 18:30' });
    z.requests.push({ id: 'O', kind: 'OT', e: 'E1', date: '2026-10-13', otStart: '2026-10-13 17:00', otEnd: '2026-10-13 18:30', status: 'APPROVED' });
    E._cache = {}; E.touch(z, 'punches'); E.calcPeriod(z, '2026-10');
    const p = E.payroll(z, '2026-10')[0];
    return [p.base, p.otPay, Number.isInteger(p.dAbsent)];
  };
  const [base, ot] = run(undefined);
  assert.strictEqual(ot, 187.5);
  assert.deepStrictEqual(run({ CIL: '2026-10' }), [Math.round(base), 188, true]);
  assert.deepStrictEqual(run({ CIL: '2026-11' }).slice(0, 2), [base, ot]);
  assert.deepStrictEqual(run({ CIL: '2026-10' }, 'CMN').slice(0, 2), [base, ot]);
});
t('ก่อนส่ง: คำขอค้างและเวลาไม่ครบ ต้องเคลียร์หรือยืนยันพร้อมเหตุผล', () => {
  const z = Seed.base();
  z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', payType: 'M', salary: 30000, shift: 'D', pattern: 'SIX', active: true });
  z.roster['E1|2026-10-05'] = 'D'; z.punches.push({ c: 'A1', t: '2026-10-05 08:00' });
  const rq = { id: 'L1', kind: 'LEAVE', e: 'E1', date: '2026-10-06', dateTo: '2026-10-06', part: 'FULL', leaveType: 'SICK', status: 'PENDING' };
  z.requests.push(rq); E._cache = {}; E.touch(z, 'punches'); E.calcPeriod(z, '2026-10');
  assert.deepStrictEqual(E.validate(z, '2026-10').must.map((c) => c.link), ['requests', 'incomplete']);
  rq.status = 'APPROVED'; z.punches.push({ c: 'A1', t: '2026-10-05 17:00' }); E.touch(z, 'punches'); E._cache = {}; E.calcPeriod(z, '2026-10');
  assert.deepStrictEqual(E.validate(z, '2026-10').must, []);
});
t('พนักงาน PC: หยุดประจำวันจันทร์–ศุกร์ตามตัวเลือก · เตือนสัปดาห์ที่หยุดไม่ครบ', () => {
  const z = Seed.base();
  z.employees.push({ id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', payType: 'M', salary: 30000, shift: 'D', pattern: 'PC3', active: true });
  const days = E.range(z, '2026-10').days;
  z.roster['E1|2026-10-11'] = 'OFF'; // วันหยุดเดิม (อาทิตย์) ถูกเขียนทับ
  E.applyPattern(z, ['E1'], days, null);
  const ix = E.idx(z);
  assert.strictEqual(E.codeOn(z, ix, z.employees[0], '2026-10-07'), 'OFF'); // พุธ
  assert.strictEqual(E.codeOn(z, ix, z.employees[0], '2026-10-11'), 'D');
  assert.strictEqual(Object.keys(z.roster).length, 0); // ตรงแม่แบบ = ไม่เก็บเป็นข้อยกเว้น
  ['PC1', 'PC2', 'PC3', 'PC4', 'PC5'].forEach((p, n) => assert.strictEqual(E.patternCode(ix, z.employees[z.employees.length - 1], '2026-10-' + String(5 + n).padStart(2, '0'), p), 'OFF'));
  assert.ok(!E.offWeekIssues(z, '2026-10').some((x) => x.week === '2026-10-05'));
  z.roster['E1|2026-10-07'] = 'D';
  assert.ok(E.offWeekIssues(z, '2026-10').some((x) => x.week === '2026-10-05' && x.off.length === 0));
  // เสนอจากเวลาสแกน: ไม่สแกนวันพฤหัสที่ 8 → เสนอเป็นวันหยุด
  for (const d of days) if (d !== '2026-10-08') z.punches.push({ c: 'A1', t: d + ' 08:00' }, { c: 'A1', t: d + ' 17:00' });
  const sg = E.suggestOffDays(z, '2026-10', '2026-11-01').find((x) => x.week === '2026-10-05');
  assert.deepStrictEqual(sg.changes, [{ d: '2026-10-08', code: 'OFF' }]);
});
t('คำขอเปลี่ยนกะ: อนุมัติแก้ตารางกะ ย้อนแล้วคืนค่าเดิม ไม่ทับที่ HR แก้ทีหลัง', () => {
  const z = Seed.base();
  z.roster['E1|2026-10-06'] = 'D';
  z.roster['E1|2026-10-11'] = 'OFF';
  const r = { kind: 'SHIFT', e: 'E1', date: '2026-10-06', shift: 'OFF', date2: '2026-10-11', shift2: 'D' };
  assert.deepStrictEqual(E.reqDates(r), ['2026-10-06', '2026-10-11']);
  E.applyShift(z, r);
  assert.deepStrictEqual([z.roster['E1|2026-10-06'], z.roster['E1|2026-10-11']], ['OFF', 'D']);
  E.applyShift(z, r); // ซ้ำไม่ทับ prev
  z.roster['E1|2026-10-11'] = 'N';
  E.revertShift(z, r);
  assert.deepStrictEqual([z.roster['E1|2026-10-06'], z.roster['E1|2026-10-11'], r.applied], ['D', 'N', false]);
});
t('payroll OT pay', () => {
  const row = E.payroll(s, '2026-10').find((r) => r.emp.id === 'E1');
  // hourly = 30000/30/8 = 125 ; OT1.5 2h = 375 ; OT1 8h = 1000
  assert.strictEqual(row.otPay, 1375);
});

t('night shift then holiday work: morning punch belongs to holiday', () => {
  const s2 = Seed.base();
  s2.employees.push({ id: 'E9', code: 'Z9', card: '9', name: 'ค', dept: 'X', payType: 'D', salary: 400, shift: 'D', pattern: 'ROTATE', active: true });
  const days = E.range(s2, '2026-10').days;
  days.forEach((d) => (s2.roster['E9|' + d] = 'N'));
  s2.roster['E9|2026-10-23'] = 'HOL';
  ['2026-10-22 19:55', '2026-10-23 05:03', '2026-10-23 07:52', '2026-10-23 17:06'].forEach((t) => s2.punches.push({ c: '9', t }));
  s2.requests.push({ id: 'OT-9', kind: 'OT', e: 'E9', date: '2026-10-23', otStart: '2026-10-23 08:00', otEnd: '2026-10-23 17:00', status: 'APPROVED' });
  E.calcPeriod(s2, '2026-10');
  const c = (d) => s2.periods['2026-10'].calc.find((r) => r.d === d);
  assert.strictEqual(U.clock(c('2026-10-22').out), '05:03');
  assert.strictEqual(c('2026-10-22').st, 'NORMAL');
  assert.strictEqual(U.clock(c('2026-10-23').in), '07:52');
  assert.strictEqual(c('2026-10-23').st, 'HOLIDAY_WORK');
  assert.strictEqual(c('2026-10-23').ot2, 480); // รายวัน ทำงานวันหยุด 2 เท่า 8 ชม.
});

console.log('demo seed');
const t0 = Date.now();
const demo = Seed.build();
const ms = Date.now() - t0;
t('seed builds fast', () => assert.ok(ms < 3000, ms + 'ms'));
t('Sep transferred & locked', () => assert.ok(demo.periods['2026-09'].locked));
t('Oct pipeline', () => {
  const p = E.pipeline(demo, '2026-10');
  console.log('     punches', p.punches, '| pending', p.pending, '| incomplete', p.inc, '| unknown', p.unknown, '| mapStale', p.mapStale, '| calcStale', p.calcStale);
  assert.ok(p.punches > 2000); assert.ok(!p.mapStale && !p.calcStale);
});
t('Oct summary sane', () => {
  const T = E.summary(demo, '2026-10').T;
  console.log('     completeRate', T.completeRate.toFixed(2), '| late', T.lateCnt, '| absent', T.absent, '| leave', T.leaveDays, '| OT h', (T.ot / 60).toFixed(1), '| orphans', demo.periods['2026-10'].mapStats.orphanCount);
  assert.ok(T.completeRate > 95);
});
t('Sep has no incomplete', () => assert.strictEqual(E.summary(demo, '2026-09').T.inc, 0));
t('noTime: ไม่สแกนไม่หักขาด/สาย และนับมาทำงาน', () => {
  const st = JSON.parse(JSON.stringify(demo));
  const pk = '2026-10';
  const P = st.periods[pk];
  const emp = st.employees.find((e) => P.mapping.some((m) => m.e === e.id && m.type === 'WORK'));
  const days = P.mapping.filter((m) => m.e === emp.id && m.type === 'WORK');
  P.mapping = P.mapping.map((m) => (m.e === emp.id ? Object.assign({}, m, { in: null, out: null, n: 0, p: [], st: 'NO_PUNCH' }) : m));
  emp.noTime = true;
  const rows = E.runCalc(st, pk).filter((r) => r.e === emp.id && r.type === 'WORK' && r.st !== 'LEAVE');
  assert.ok(rows.length && rows.every((r) => !r.absent && !r.late && !r.early && !r.inc && r.st === 'NORMAL' && r.nt === 1));
  emp.noTime = false;
  assert.ok(E.runCalc(st, pk).some((r) => r.e === emp.id && r.absent > 0));
});
t('แก้กะ+เวลาที่หน้าไม่สมบูรณ์: ปรับกะ เพิ่มคำขอ แล้วคำนวณใหม่ ผลไม่ขึ้นไม่สมบูรณ์', () => {
  E._cache = {};
  const st = JSON.parse(JSON.stringify(demo));
  const pk = '2026-10';
  const P = st.periods[pk];
  const row = P.calc.find((r) => r.type === 'WORK' && r.in != null && r.out == null && !r.leave);
  if (!row) return; // ชุดทดสอบไม่มีวันขาดขาออก
  const ix = E.idx(st);
  const sh = ix.shifts[row.code];
  st.requests.push({ id: E.nextId(st, 'ADJ'), kind: 'ADJ', e: row.e, date: row.d, adjIn: '', adjOut: `${row.d} ${sh.end}`, reason: 't', status: 'APPROVED', createdAt: U.nowISO(), createdBy: 't' });
  E.touch(st, 'requests', [row.d]);
  E.calcPeriod(st, pk);
  const after = st.periods[pk].calc.find((r) => r.e === row.e && r.d === row.d);
  assert.ok(!after.inc && after.out != null);
});
t('วันหยุดเฉพาะบริษัท', () => {
  const s = Seed.base();
  s.holidays = [{ date: '2026-10-30', name: 'ทุกบริษัท' }, { date: '2026-10-31', name: 'เฉพาะ CMN', co: 'CMN' }];
  const ix = E.idx(s);
  assert.strictEqual(E.holName(ix, { company: 'CMN' }, '2026-10-31'), 'เฉพาะ CMN');
  assert.strictEqual(E.holName(ix, { company: 'CIL' }, '2026-10-31'), '');
  assert.strictEqual(E.holName(ix, { company: 'CIL' }, '2026-10-30'), 'ทุกบริษัท');
  assert.strictEqual(E.holName(ix, null, '2026-10-31'), '');
});
t('แม่แบบรายสัปดาห์: codeOn / setCode / ตรึงรอบ / เทียบแม่แบบ', () => {
  const z = Seed.base();
  z.holidays = [{ date: '2026-10-13', name: 'หยุด' }, { date: '2026-10-14', name: 'เฉพาะ CIL', co: 'CIL' }];
  const emp = { id: 'E1', code: 'A1', card: '', name: 'ก', dept: 'X', payType: 'M', salary: 30000, shift: 'D', pattern: 'SIX', company: 'CMN', active: true };
  z.employees.push(emp);
  let ix = E.idx(z);
  assert.strictEqual(E.codeOn(z, ix, emp, '2026-10-12'), 'D');           // จันทร์ ตามรูปแบบ
  assert.strictEqual(E.codeOn(z, ix, emp, '2026-10-11'), 'OFF');         // อาทิตย์
  assert.strictEqual(E.codeOn(z, ix, emp, '2026-10-13'), 'HOL');         // วันหยุดทุกบริษัท
  assert.strictEqual(E.codeOn(z, ix, emp, '2026-10-14'), 'D');           // วันหยุดเฉพาะ CIL ไม่ใช่ของ CMN
  emp.week = ['OFF', 'D', 'D', 'D', 'D', 'D', 'OFF'];                    // HR ตั้งหยุดเสาร์-อาทิตย์
  assert.strictEqual(E.codeOn(z, ix, emp, '2026-10-10'), 'OFF');         // เสาร์
  assert.strictEqual(E.setCode(z, ix, emp, '2026-10-10', 'OFF'), false); // เท่าแม่แบบ = ไม่เก็บ
  assert.strictEqual(E.setCode(z, ix, emp, '2026-10-10', 'D'), true);    // ข้อยกเว้น
  assert.strictEqual(z.roster['E1|2026-10-10'], 'D');
  assert.strictEqual(E.setCode(z, ix, emp, '2026-10-10', ''), true);     // ล้าง = กลับตามแม่แบบ
  assert.ok(!('E1|2026-10-10' in z.roster));
  z.roster['E1|2026-10-12'] = 'D'; z.roster['E1|2026-10-17'] = 'D';      // ซ้ำแม่แบบ + ต่างแม่แบบ
  const df = E.rosterDiff(z, U.daysBetween('2026-10-01', '2026-10-31'));
  assert.deepStrictEqual([df.same.length, df.diff.length, df.req.length], [1, 1, 0]);
  const n = E.freezePeriod(z, '2026-10');
  assert.ok(n > 20);
  emp.week = ['OFF', 'OFF', 'D', 'D', 'D', 'D', 'OFF'];                  // แก้แม่แบบหลังปิดรอบ
  assert.strictEqual(E.codeOn(z, E.idx(z), emp, '2026-10-12'), 'D');     // รอบที่ตรึงแล้วไม่เปลี่ยน
});
const size = JSON.stringify(demo).length;
console.log(`     state size ${(size / 1024).toFixed(0)} KB, seed ${ms} ms`);
console.log('ตรวจเวลารายคน (liveCalc)');
t('ตรงกับคำนวณทั้งรอบ ไม่เขียนข้อมูล และเห็นคำขอที่เพิ่งคีย์ทันที', () => {
  const { s } = mini(); // คำนวณไว้แล้ว 1 ครั้ง
  const before = JSON.stringify(s);
  const live = E.liveCalc(s, '2026-10');
  assert.strictEqual(JSON.stringify(s), before);
  assert.deepStrictEqual(live.map(({ p, ...r }) => r), s.periods['2026-10'].calc);
  assert.ok(live.find((r) => r.e === 'E1' && r.d === '2026-10-01').p.length >= 2); // มีสแกนดิบให้ดูในแต่ละวัน
  s.requests.push({ id: 'AJ-9', kind: 'ADJ', e: 'E1', date: '2026-10-03', adjOut: '2026-10-03 17:00', status: 'APPROVED' });
  const day = E.liveCalc(s, '2026-10').find((r) => r.e === 'E1' && r.d === '2026-10-03');
  assert.strictEqual(day.inc, '');
  assert.strictEqual(U.clock(day.out), '17:00');
});

console.log('รายงานมาตรฐาน 10 แบบ (AttReport)');
{
  const AR = globalThis.PL.AttReport, s = Seed.build(), sum = (rows, k) => U.r2(U.sum(rows, (r) => r[k]));
  const pk = Object.keys(s.periods).filter((k) => s.periods[k].calc && s.periods[k].locked).sort().pop() || Object.keys(s.periods).find((k) => s.periods[k].calc);
  const R = E.range(s, pk), calc = s.periods[pk].calc;
  const get = (key, o) => AR.build(s, pk, Object.assign({ key, tag: 'ALL', today: '2099-01-01', money: true }, o));
  const T = E.summary(s, pk).T;
  t('ทั้ง 10 รายงานมีข้อมูล ทุกช่องมีค่าตามคอลัมน์ ทั้งแบบรายละเอียดและสรุป', () => {
    assert.strictEqual(AR.DEFS.length, 10);
    AR.DEFS.forEach((d) => ['detail', 'sum'].forEach((mode) => {
      const x = get(d.key, { mode });
      assert.ok(x.rows.length, d.key + ' ว่าง');
      x.rows.forEach((r) => x.cols.forEach((c) => {
        assert.notStrictEqual(r[c.k], undefined, `${d.key}/${mode}: ${c.k}`);
        if (c.t === 'n' && r[c.k] !== '') assert.ok(Number.isFinite(r[c.k]), `${d.key}/${mode}: ${c.k}=${r[c.k]}`);
      }));
    }));
  });
  t('ยอดสาย ขาด ลา OT ตรงกับสรุปผลคำนวณของงวด', () => {
    const m = get('month').rows;
    assert.deepStrictEqual([sum(m, 'lateCnt'), sum(m, 'lateMin'), sum(m, 'absent')], [T.lateCnt, T.lateMin, U.r2(T.absent)]);
    assert.strictEqual(sum(get('late').rows, 'late'), T.lateMin);
    assert.strictEqual(sum(get('late', { mode: 'sum' }).rows, 'n'), T.lateCnt);
    assert.strictEqual(sum(get('absent').rows, 'absent'), U.r2(T.absent));
    const ot = U.sum(calc, (r) => r.ot1 + r.ot15 + r.ot2 + r.ot3) / 60;
    assert.ok(Math.abs(sum(get('ot').rows, 'ot') - ot) < 0.5);
    const byMonth = {}; get('person').rows.forEach((r) => (byMonth[r.e] = U.r2((byMonth[r.e] || 0) + r.work)));
    m.forEach((r) => assert.ok(Math.abs(r.work - (byMonth[r.e] || 0)) < 0.3));
  });
  t('ค่า OT ต่อคนตรงกับหน้าคำนวณเงินเดือน (ต่างได้แค่เศษปัดรายวัน) และซ่อนเมื่อไม่มีสิทธิ์', () => {
    const pay = new Map(E.payroll(s, pk).map((x) => [x.emp.id, x.otPay]));
    get('ot', { mode: 'sum' }).rows.forEach((r) => assert.ok(Math.abs(r.baht - pay.get(r.e)) <= 0.05 * r.n + 0.01, r.code));
    ['ot', 'holiday'].forEach((k) => assert.ok(!get(k, { money: false }).cols.some((c) => c.k === 'baht')));
    assert.strictEqual(sum(get('ot', { money: false }).rows, 'baht'), 0);
  });
  t('สายสะสมเรียงตามวัน และรายงานการลาตัดวันนอกช่วง', () => {
    const last = {};
    get('late').rows.forEach((r) => { assert.strictEqual(r.acc, (last[r.e] || 0) + r.late); last[r.e] = r.acc; });
    const e = s.employees.find((x) => x.active !== false && calc.some((r) => r.e === x.id));
    s.requests.push({ id: 'LV-T', kind: 'LEAVE', e: e.id, date: U.addDays(R.start, -3), dateTo: U.addDays(R.start, 6), leaveType: s.leaveTypes[0].code, part: 'FULL', status: 'APPROVED' });
    const r = get('leave').rows.find((x) => x.id === 'LV-T');
    assert.ok(r.inDays < r.days && r.inDays > 0);
    s.requests.pop();
    assert.ok(get('leave', { tag: '' }).rows.every((x) => x.tags[0] === 'APPROVED'));
  });
  t('วันที่ยังมาไม่ถึงไม่ขึ้นขาดงาน และกรองพนักงาน/ช่วงวันได้', () => {
    const mid = U.addDays(R.start, 9);
    ['absent', 'missed', 'person', 'shift'].forEach((k) => get(k, { today: mid }).rows.forEach((r) => assert.ok(r.d <= mid)));
    assert.ok(get('absent', { today: mid }).rows.every((r) => r.d < mid));
    const one = get('person', { e: calc[0].e, from: U.addDays(R.start, 2), to: mid }).rows;
    assert.ok(one.length && one.every((r) => r.e === calc[0].e && r.d >= U.addDays(R.start, 2) && r.d <= mid));
  });
  t('ลืมบันทึกเวลา: แก้ด้วยคำขอแล้วยังอยู่ในรายงานเป็น "แก้ไขแล้ว"', () => {
    const { s: z } = mini(), q = '2026-10', o = { key: 'missed', tag: 'ALL', today: '2099-01-01' };
    const open = AR.build(z, q, o).rows.find((r) => r.e === 'E1' && r.d === '2026-10-03');
    assert.deepStrictEqual(open.tags, ['OUT', 'OPEN']);
    z.requests.push({ id: 'AJ-9', kind: 'ADJ', e: 'E1', date: '2026-10-03', adjOut: '2026-10-03 17:00', status: 'APPROVED', decidedBy: 'HR' });
    E.touch && E.touch(z, 'requests', ['2026-10-03']);
    E.calcPeriod(z, q);
    const done = AR.build(z, q, o).rows.find((r) => r.e === 'E1' && r.d === '2026-10-03');
    assert.deepStrictEqual([done.tags, done.out, done.req], [['OUT', 'DONE'], '17:00', 'AJ-9']);
    assert.strictEqual(AR.build(z, q, { key: 'adjust', today: '2099-01-01' }).rows[0].new, '--:-- – 17:00');
  });
}

console.log(`\n${pass} passed`);
