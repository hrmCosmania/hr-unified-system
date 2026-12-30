/* ทดสอบเอนจินเงินเดือน: node tests/payroll.test.js */
const path = require('path');
const assert = require('assert');
['util', 'engine', 'payroll', 'memo', 'seed', 'insight', 'payrep'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const { U, Engine: E, Payroll: Pay, Seed } = globalThis.PL;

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
const S = Pay.base().settings;
const single = Pay.profile();

console.log('ภาษีเงินได้');
t('progressive brackets', () => {
  assert.strictEqual(Pay.pit(150000, S.brackets), 0);
  assert.strictEqual(Pay.pit(189500, S.brackets), 1975);
  assert.strictEqual(Pay.pit(1000000, S.brackets), 7500 + 20000 + 37500 + 50000);
  assert.strictEqual(Pay.pit(6000000, S.brackets), 7500 + 20000 + 37500 + 50000 + 250000 + 900000 + 350000);
});
t('salary 30,000 single → 164.58/month', () => {
  // 360,000 − ค่าใช้จ่าย 100,000 − ส่วนตัว 60,000 − ประกันสังคม 10,500 = 189,500 → 1,975/ปี
  const w = Pay.withholding(S, single, 30000, 0, 875, 0);
  assert.strictEqual(w.regNet, 189500);
  assert.strictEqual(w.tax, 164.58);
});
t('bonus 60,000 taxed as increment in the same month', () => {
  const w = Pay.withholding(S, single, 30000, 60000, 875, 0);
  assert.strictEqual(w.irrTax, 3000);
  assert.strictEqual(w.tax, 3164.58);
});
t('allowances: spouse, 2 children, life insurance cap', () => {
  const w = Pay.withholding(S, { ...single, spouse: true, children: 2, life: 150000 }, 50000, 0, 875, 0);
  assert.strictEqual(w.allowances, 60000 + 60000 + 60000 + 100000 + 10500);
});

console.log('จำนวนเงินเป็นตัวอักษร');
t('bahtText', () => {
  assert.strictEqual(Pay.bahtText(12178.69), 'หนึ่งหมื่นสองพันหนึ่งร้อยเจ็ดสิบแปดบาทหกสิบเก้าสตางค์');
  assert.strictEqual(Pay.bahtText(21), 'ยี่สิบเอ็ดบาทถ้วน');
  assert.strictEqual(Pay.bahtText(101), 'หนึ่งร้อยเอ็ดบาทถ้วน');
  assert.strictEqual(Pay.bahtText(1000001), 'หนึ่งล้านเอ็ดบาทถ้วน');
  assert.strictEqual(Pay.bahtText(0.5), 'ห้าสิบสตางค์');
  assert.strictEqual(Pay.bahtText(0), 'ศูนย์บาทถ้วน');
});

console.log('คำนวณรายคน');
function oneEmp(emp, x, extra = {}, settings = null) {
  const s = Seed.base();
  Pay.ensure(s);
  s.pay.settings.taxWithhold = true;
  if (settings) Object.assign(s.pay.settings, settings);
  s.employees.push(emp);
  Pay.ensure(s);
  const perDay = emp.payType === 'D' ? emp.salary : emp.salary / 30;
  const tp = Object.assign({ emp, x: Object.assign({ sched: 22, present: 22, absent: 0, lateCnt: 0, lateMin: 0, earlyCnt: 0, earlyMin: 0, inc: 0, leave: {}, leaveDays: 0, ot1: 0, ot15: 0, ot2: 0, ot3: 0, ot: 0, holidays: 0 }, x), perDay, hourly: perDay / 8, unpaid: 0, payDays: null, base: emp.salary, dAbsent: 0, dUnpaid: 0, dLate: 0, dEarly: 0 }, extra);
  return Pay.calcEmployee(s, '2026-10', tp, [], Pay.itemMap(s));
}
const M = (salary, pay = {}) => ({ id: 'E1', code: 'A1', name: 'ก', dept: 'X', payType: 'M', salary, shift: 'D', active: true, pay: Object.assign(Pay.profile(), pay) });
t('SSO capped at 17,500 → 875', () => assert.strictEqual(oneEmp(M(30000)).sso, 875));
t('SSO 5% under cap', () => assert.strictEqual(oneEmp(M(12000)).sso, 600));
t('SSO floor 1,650 → 83', () => assert.strictEqual(oneEmp(M(1000)).sso, 83));
t('absence reduces SSO base and taxable income', () => {
  const r = oneEmp(M(15000), { absent: 2 }, { dAbsent: 1000 });
  assert.strictEqual(r.ssoBase, 14000);
  assert.strictEqual(r.sso, 700);
  assert.strictEqual(r.taxIncome, 14000);
  assert.strictEqual(r.net, U.r2(15000 - 1000 - 700 - r.tax));
});
t('OT at 1.5× paid on hourly rate, not in SSO base', () => {
  const r = oneEmp(M(24000), { ot15: 600, ot: 600 });
  assert.strictEqual(r.otPay, 1500); // 24000/30/8 = 100/ชม. × 1.5 × 10 ชม.
  assert.strictEqual(r.ssoBase, 17500);
});
t('tax switch: off = no withholding but estimate kept; on = withheld', () => {
  const off = oneEmp(M(60000), {}, {}, { taxWithhold: false });
  assert.strictEqual(off.tax, 0);
  assert.ok(off.taxEst > 0, 'estimate kept');
  const on = oneEmp(M(60000));
  assert.strictEqual(on.tax, off.taxEst);
  assert.strictEqual(U.r2(off.net - on.net), off.taxEst);
});
t('tax switch: taxFrom starts withholding at the chosen period', () => {
  assert.strictEqual(Pay.taxOn({ taxWithhold: true, taxFrom: '2027-01' }, '2026-12'), false);
  assert.strictEqual(Pay.taxOn({ taxWithhold: true, taxFrom: '2027-01' }, '2027-01'), true);
  assert.strictEqual(Pay.taxOn({ taxWithhold: true, taxFrom: '' }, '2026-10'), true);
  assert.strictEqual(Pay.taxOn({ taxWithhold: false }, '2026-10'), false);
});
t('OT uses unrounded hourly rate (16,295/30/8 × 1.5 × 10.5 ชม. = 1,069.36)', () => {
  const h = 16295 / 30 / 8;
  const r = oneEmp(M(16295), { ot15: 630, ot: 630 }, { hourly: U.r2(h), hourlyRaw: h });
  assert.strictEqual(r.otPay, 1069.36);
});
t('late deduction does not reduce SSO base (absence / unpaid leave do)', () => {
  const r = oneEmp(M(12674), { lateMin: 33, lateCnt: 1 }, { dLate: 29.04 });
  assert.strictEqual(r.timeDed, 29.04);
  assert.strictEqual(r.ssoBase, 12674);
  assert.strictEqual(r.sso, 634);
});
t('back pay (RETRO) counts in SSO base', () => {
  const r = oneEmp(M(11495), {}, { retro: [{ pk: '2026-09', amount: 24 }] });
  assert.strictEqual(r.ssoBase, 11519);
  assert.strictEqual(r.sso, 576);
});
t('SSO: ปัดค่าจ้างเป็นบาทเต็มก่อนคิด เฉพาะบริษัท/งวดที่เปิด (12,009.80 → 600 / 601)', () => {
  const run = (ssoWholeFrom, company = 'CIL') => {
    const r = oneEmp(Object.assign(M(16377), { company }), {}, { dUnpaid: 4367.2 }, { ssoWholeFrom });
    return [r.ssoWage, r.ssoBase, r.sso, r.ssoEr];
  };
  assert.deepStrictEqual(run({}), [12009.8, 12009.8, 600, 600]);
  assert.deepStrictEqual(run({ CIL: '2026-10' }), [12009.8, 12010, 601, 601]);
  assert.deepStrictEqual(run({ CIL: '2026-11' }), [12009.8, 12009.8, 600, 600]);
  assert.deepStrictEqual(run({ CIL: '2026-10' }, 'CMN'), [12009.8, 12009.8, 600, 600]);
});
t('OT ใช้อัตราต้นงวดเมื่อเอนจินส่ง hourlyOt (CIL134: 1 เท่า 4 ชม. + 1.5 เท่า 5.5 ชม.)', () => {
  const x = { ot1: 240, ot15: 330, ot: 570 }, h = 20000 / 240;
  assert.strictEqual(oneEmp(M(20000), x, { hourly: U.r2(h), hourlyRaw: h }).otPay, 1020.83);
  assert.strictEqual(oneEmp(M(20000), x, { hourly: U.r2(h), hourlyRaw: h, hourlyOt: 19000 / 240, otFirst: true }).otPay, 969.8);
});
t('ปัดบาทเต็มทีละรายการตาม HumanSoft (ตัวเลขจริงจาก Excel งวด 2026-12)', () => {
  const run = (salary, x, tp, inputs = [], from = { CIL: '2026-10' }) => {
    const s = Seed.base();
    Pay.ensure(s);
    s.settings.wholeBahtFrom = from;
    const emp = Object.assign(M(salary), { company: 'CIL' });
    s.employees.push(emp);
    const h = (tp && tp.h) || salary / 240;
    const t0 = Object.assign({ emp, x: Object.assign({ absent: 0, lateCnt: 0, lateMin: 0, earlyCnt: 0, earlyMin: 0, inc: 0, leave: {}, leaveDays: 0, ot1: 0, ot15: 0, ot2: 0, ot3: 0, ot: 0 }, x), base: salary, hourly: U.r2(h), hourlyRaw: h, perDay: salary / 30, unpaid: 0, dAbsent: 0, dUnpaid: 0, dLate: 0, dEarly: 0 }, tp);
    const r = Pay.calcEmployee(s, '2026-10', t0, inputs, Pay.itemMap(s));
    return [r.otPay, r.timeDed, r.sso, r.net];
  };
  const inp = (code, amount) => ({ id: 'P' + code, e: 'E1', code, amount });
  assert.deepStrictEqual(run(20000, { ot1: 240, ot15: 330 }, { base: 19600, h: 19000 / 240 }, [inp('INC', 600)]), [970, 0, 875, 20295]); // CIL134: 317 + 653
  assert.deepStrictEqual(run(20000, { ot1: 240, ot15: 330 }, {}, [inp('INC', 300)]), [1021, 0, 875, 20446]); // CIL087: 333 + 688
  assert.deepStrictEqual(run(16377, { ot15: 360 }, { dUnpaid: 4367.2 }, [inp('STU', 1020)]), [614, 4367, 601, 11003]); // CIL015: ประกันสังคม 601 เอง
  assert.deepStrictEqual(run(15000, { ot15: 390 }, { dUnpaid: 62.5 }), [609, 63, 747, 14799]); // CIL060
  assert.deepStrictEqual(run(14000, { ot15: 660 }, { base: 1866.67 }, [inp('INC', 142)]), [963, 0, 93, 2879]); // CIL143
  assert.deepStrictEqual(run(14000, { ot15: 1620 }, {}, [inp('INC', 3546.4)]), [2363, 0, 700, 19209]); // CIL101
  assert.deepStrictEqual(run(14000, { ot15: 1620 }, {}, [inp('INC', 3546.4)], { CIL: '2026-11' }), [2362.5, 0, 700, 19208.9]); // งวดก่อนเริ่มใช้
});
t('allowances + PVD + net', () => {
  const r = oneEmp(M(20000, { recur: { POS: 3000, TRAVEL: 800, LOAN: 1000 }, pvd: 5 }));
  assert.strictEqual(r.gross, 23800);
  assert.strictEqual(r.ssoWage, 23000); // ค่าเดินทางไม่คิดประกันสังคม
  assert.strictEqual(r.pvd, 1000);
  assert.strictEqual(r.net, U.r2(23800 - 875 - 1000 - r.tax - 1000));
});
t('diligence only when no late/absent/leave', () => {
  const d = (x) => oneEmp({ ...M(400), payType: 'D', pay: { ...Pay.profile(), dilig: true } }, x, { payDays: 26, base: 10400 }).dilig;
  assert.strictEqual(d({}), true);
  assert.strictEqual(d({ lateCnt: 1, lateMin: 5 }), false);
  assert.strictEqual(d({ leave: { VACATION: 1 }, leaveDays: 1 }), true);
  assert.strictEqual(d({ leave: { SICK: 1 }, leaveDays: 1 }), false);
});

console.log('งวดเงินเดือน (ข้อมูลตัวอย่าง)');
const s = Seed.build();
t('Sep payroll approved with sane totals', () => {
  const run = s.pay.runs['2026-09'];
  assert.strictEqual(run.status, 'APPROVED');
  assert.strictEqual(run.rows.length, 48);
  assert.ok(run.totals.net > 500000 && run.totals.net < 1500000, run.totals.net);
  assert.ok(run.rows.every((r) => r.sso <= 875));
  console.log(`     ก.ย.: สุทธิ ${U.money(run.totals.net)} · ภาษี ${U.money(run.totals.tax)} · ปกส. ${U.money(run.totals.sso)} · ต้นทุน ${U.money(run.totals.cost)}`);
});
t('Oct waits for time transfer', () => assert.strictEqual(Pay.status(s, '2026-10').key, 'NOTIME'));
t('Oct: transfer → run → input change makes it stale → approve', () => {
  const P = s.periods['2026-10'];
  P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 });
  P.locked = true;
  assert.strictEqual(Pay.status(s, '2026-10').key, 'READY');
  Pay.run(s, '2026-10');
  assert.strictEqual(Pay.status(s, '2026-10').key, 'DRAFT');
  s.pay.inputs['2026-10'].push({ id: 'X', e: 'E0001', code: 'BONUS', amount: 5000, note: '' });
  Pay.touch(s, '2026-10');
  assert.strictEqual(Pay.status(s, '2026-10').key, 'STALE');
  const run = Pay.run(s, '2026-10');
  const r = run.rows.find((x) => x.e === 'E0001');
  assert.ok(r.earn.some((x) => x.code === 'BONUS' && x.amount === 5000));
  const c = Pay.checks(s, '2026-10');
  console.log(`     ต.ค.: errors ${c.errors}, warns ${c.warns} (${c.checks.filter((x) => !x.ok).map((x) => x.label).join(', ')})`);
  assert.strictEqual(c.errors, 0);
});
t('YTD adds approved Sep + current Oct', () => {
  const y = Pay.ytd(s, 'E0001', '2026-10');
  const sep = s.pay.runs['2026-09'].rows.find((r) => r.e === 'E0001');
  const oct = s.pay.runs['2026-10'].rows.find((r) => r.e === 'E0001');
  assert.strictEqual(y.months, 2);
  assert.strictEqual(y.gross, U.r2(sep.gross + oct.gross));
});
t('storage round-trip keeps payroll', () => {
  ['store'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
  const h = PL.Store.hydrate(JSON.parse(PL.Store.serialize(s)));
  assert.strictEqual(h.pay.runs['2026-10'].totals.net, s.pay.runs['2026-10'].totals.net);
});
t('old data without payroll gets demo profiles on load', () => {
  const old = JSON.parse(PL.Store.serialize(s));
  delete old.pay;
  old.employees.forEach((e) => delete e.pay);
  const h = PL.Store.hydrate(old);
  assert.ok(h.pay && h.employees.every((e) => e.pay && e.pay.taxId));
});

console.log('เลขประจำตัวผู้เสียภาษี 13 หลัก');
t('check digit', () => {
  assert.strictEqual(U.taxIdDigit('110170020345'), 0); // Σ dᵢ×(13−i) = 144 → (11 − 144 mod 11) mod 10 = 0
  assert.strictEqual(U.taxIdDigit('310000000000'), 4); // Σ = 3×13 + 1×12 = 51 → (11 − 7) mod 10 = 4
  assert.strictEqual(U.taxIdValid('1-1017-00203-45-0'), true);
  assert.strictEqual(U.taxIdValid('1101700203451'), false);
  assert.strictEqual(U.taxIdValid('110170020345'), false);
  assert.ok(/หลักสุดท้ายควรเป็น 0/.test(U.taxIdError('1101700203454')));
  assert.strictEqual(U.taxIdError(''), '');
});
t('demo data tax IDs are valid', () => assert.ok(s.employees.every((e) => U.taxIdValid(e.pay.taxId))));

console.log('รายชื่อรอบจ่าย');
// พนักงาน 1 คนลาออกสิ้น ส.ค. · งวด ต.ค. ส่งผลเวลาแล้ว
const leaverCase = () => {
  const st = Seed.build(), pk = '2026-10';
  st.pay.settings.taxWithhold = true;
  const e = st.employees.find((x) => x.payType === 'M' && x.active !== false);
  e.end = '2026-08-31';
  e.active = false;
  e.pay.dilig = true;
  e.pay.recur = { POS: 3000, LOAN: 500 };
  const P = E.P(st, pk);
  E._cache = {};
  E.touch(st, 'config');
  E.calcPeriod(st, pk);
  P.locked = true;
  P.transfers.push({ seq: P.calcSeq });
  const comm = (amount) => {
    st.pay.inputs[pk] = (st.pay.inputs[pk] || []).concat({ id: 'PI-T', e: e.id, code: 'COMM', amount });
    Pay.touch(st, pk);
  };
  const lostCheck = () => Pay.checks(st, pk).checks.find((c) => c.label === 'รายการประจำงวดถูกจ่ายครบทุกคน');
  return { st, pk, e, comm, lostCheck };
};
t('หมายเหตุของรายการไม่ต่อท้ายชื่อบนสลิป แต่ยังเก็บไว้ในบรรทัด', () => {
  const { st, pk } = leaverCase();
  Pay.run(st, pk);
  const id = st.pay.runs[pk].rows[0].e;
  st.pay.inputs[pk] = [{ id: 'PI-N', e: id, code: 'COMM', amount: 100, note: 'ที่มา: ทะเบียนเดิม' }];
  Pay.run(st, pk);
  const line = st.pay.runs[pk].rows.find((r) => r.e === id).earn.find((x) => x.code === 'COMM');
  assert.ok(!line.name.includes('ที่มา'));
  assert.strictEqual(line.note, 'ที่มา: ทะเบียนเดิม');
});
t('คนลาออกก่อนงวดไม่อยู่ในรายชื่อ · มีค่าคอมค้างแล้วยังไม่ดึงกลับ → ปิดงวดไม่ได้', () => {
  const { st, pk, e, comm, lostCheck } = leaverCase();
  assert.ok(!Pay.members(st, pk).some((m) => m.emp.id === e.id));
  comm(8000);
  Pay.run(st, pk);
  assert.ok(!st.pay.runs[pk].rows.some((r) => r.e === e.id));
  assert.deepStrictEqual([lostCheck().ok, lostCheck().level, lostCheck().link], [false, 'error', 'roster']);
});
t('ดึงกลับ → จ่ายเฉพาะค่าคอม ไม่มีเงินเดือน เบี้ยขยัน รายการประจำเดือน หรือหักขาด', () => {
  const { st, pk, e, comm, lostCheck } = leaverCase();
  comm(8000);
  assert.ok(Pay.addExtra(st, pk, e.id, 'ค่าคอมค้าง', 'HR'));
  assert.deepStrictEqual(Pay.members(st, pk).filter((m) => m.type === 'EXTRA').map((m) => m.emp.id), [e.id]);
  Pay.run(st, pk);
  const r = st.pay.runs[pk].rows.find((x) => x.e === e.id);
  assert.deepStrictEqual(r.earn.map((x) => [x.code, x.amount]), [['COMM', 8000]]);
  assert.deepStrictEqual([r.offCycle, r.base || 0, r.timeDed, r.sso, r.pvd, r.other, r.net], [true, 0, 0, 0, 0, 0, U.r2(8000 - r.tax)]);
  assert.strictEqual(lostCheck().ok, true);
});
t('ภาษีของเงินค้าง = ภาษีส่วนเพิ่มจากเงินได้รวมทั้งปี (ไม่ใช่คิดเฉพาะก้อนนี้)', () => {
  const { st, pk, e, comm } = leaverCase();
  // ปีนี้เคยได้รับแล้ว 1,200,000 หักภาษีไป 90,000
  st.pay.runs = { '2026-08': { pk: '2026-08', status: 'APPROVED', rows: [{ e: e.id, taxIncome: 1200000, tax: 90000, sso: 7000, pvd: 0, earn: [], deductions: [] }] } };
  comm(10000);
  Pay.addExtra(st, pk, e.id, 'x', 'HR');
  Pay.run(st, pk);
  const r = st.pay.runs[pk].rows.find((x) => x.e === e.id);
  assert.strictEqual(r.taxCalc.annualIncome, 1210000);
  const full = (inc) => Pay.pit(Pay.netIncome(st.pay.settings, inc, Pay.allowances(st.pay.settings, e.pay, 7000, 0, inc)), st.pay.settings.brackets);
  assert.strictEqual(r.tax, U.r2(full(1210000) - 90000));
  assert.strictEqual(r.priorMonths, 1);
});
t('ดึงกลับแต่ไม่มีรายการ → ไม่ออกสลิปเปล่า · เอาออกแล้วรายการถูกลบด้วย · คนที่ยังทำงานดึงกลับไม่ได้', () => {
  const { st, pk, e, comm } = leaverCase();
  Pay.addExtra(st, pk, e.id, 'x', 'HR');
  Pay.run(st, pk);
  assert.ok(!st.pay.runs[pk].rows.some((r) => r.e === e.id));
  comm(500);
  Pay.removeExtra(st, pk, e.id);
  assert.deepStrictEqual([st.pay.extra[pk], st.pay.inputs[pk].filter((i) => i.e === e.id)], [[], []]);
  const active = st.employees.find((x) => x.active !== false);
  assert.strictEqual(Pay.addExtra(st, pk, active.id, 'x', 'HR'), false);
  const future = st.employees.find((x) => x.active !== false && x.id !== active.id);
  future.start = '2027-05-01';
  assert.strictEqual(Pay.canAddExtra(st, pk, future), false);
});

console.log('เข้า/ออกระหว่างงวด และปรับอัตรา');
const fresh = () => ((E._cache = {}), Seed.build()); // แคชสรุปผลใช้คีย์ซ้ำได้ข้ามชุดข้อมูลทดสอบ
const monthly = (st) => st.employees.find((e) => e.payType === 'M' && e.active !== false);
const daily = (st) => st.employees.find((e) => e.payType === 'D' && e.active !== false);
t('rateOn follows history', () => {
  const e = { salary: 20000, rates: [{ from: '2026-10-16', old: 18000, salary: 20000 }] };
  assert.strictEqual(E.rateOn(e, '2026-10-15'), 18000);
  assert.strictEqual(E.rateOn(e, '2026-10-16'), 20000);
  assert.strictEqual(E.rateOn({ salary: 15000 }, '2026-01-01'), 15000);
});
t('rateOn: first rate with no previous rate applies to the whole period (no zero-pay days before the effective date)', () => {
  const e = { salary: 20000, rates: [{ from: '2026-11-01', old: 0, salary: 20000 }] };
  assert.strictEqual(E.rateOn(e, '2026-10-26'), 20000);
  assert.strictEqual(E.rateOn(e, '2026-11-01'), 20000);
});
t('new hire mid-period: salary × days ÷ calendar days, no absence before start', () => {
  const st = fresh(), e = monthly(st), R = E.range(st, '2026-10');
  e.start = R.days[15];
  E.touch(st, 'config');
  E.calcPeriod(st, '2026-10');
  const days = R.days.length - 15;
  const tp = E.payroll(st, '2026-10').find((x) => x.emp.id === e.id);
  assert.strictEqual(tp.base, U.r2((e.salary * days) / R.days.length));
  assert.deepStrictEqual(tp.prorate.days, days);
  assert.ok(st.periods['2026-10'].calc.filter((r) => r.e === e.id).every((r) => r.d >= e.start));
  const row = Pay.calcEmployee(st, '2026-10', tp, [], Pay.itemMap(st));
  assert.ok(/ตามสัดส่วน 16\/31 วัน/.test(row.earn[0].name), row.earn[0].name);
});
t('prorateBy DIV: salary ÷ 30 × days, capped at salary', () => {
  const st = fresh(), e = monthly(st), R = E.range(st, '2026-10');
  st.settings.prorateBy = 'DIV';
  e.start = R.days[1]; // 30 วัน ÷ 30 = เต็มเดือน
  assert.strictEqual(E.payBase(st, '2026-10', e).base, e.salary);
  e.start = R.days[20];
  assert.strictEqual(E.payBase(st, '2026-10', e).base, U.r2((e.salary / 30) * (R.days.length - 20)));
});
t('leaver: inactive with end date still paid for days worked in last period', () => {
  const st = fresh(), e = monthly(st), R = E.range(st, '2026-10');
  e.end = R.days[9];
  e.active = false;
  E.touch(st, 'config');
  E.calcPeriod(st, '2026-10');
  const P = st.periods['2026-10'];
  P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 });
  P.locked = true;
  const run = Pay.run(st, '2026-10');
  const r = run.rows.find((x) => x.e === e.id);
  assert.ok(r, 'leaver missing from run');
  assert.strictEqual(r.base, U.r2((e.salary * 10) / R.days.length));
  assert.strictEqual(E.activeIn(e, E.range(st, '2026-11')), false);
});
t('mid-period raise splits by calendar days', () => {
  const st = fresh(), e = monthly(st), R = E.range(st, '2026-10'), old = e.salary;
  Pay.setRate(e, old + 3100, R.days[15]);
  assert.strictEqual(e.salary, old + 3100);
  const pb = E.payBase(st, '2026-10', e);
  assert.strictEqual(pb.segs.length, 2);
  assert.strictEqual(pb.base, U.r2((old * 15 + (old + 3100) * 16) / 31));
});
t('daily worker: each paid day at that day\'s rate', () => {
  const st = fresh(), e = daily(st), R = E.range(st, '2026-10'), old = e.salary;
  const before = E.payBase(st, '2026-10', e);
  Pay.setRate(e, old + 20, R.days[15]);
  const after = E.payBase(st, '2026-10', e);
  const paidLate = st.periods['2026-10'].calc.filter((r) => r.e === e.id && r.d >= R.days[15]);
  assert.strictEqual(after.payDays, before.payDays);
  assert.ok(after.base > before.base && after.base < before.base + 20 * (paidLate.length + 0.01));
});
t('retro pay for closed period, paid once only', () => {
  const st = fresh(), e = monthly(st), old = e.salary;
  st.pay.settings.retroFull = false; // เฉพาะส่วนต่างเงินเดือน
  Pay.setRate(e, old + 1000, '2026-09-01'); // ย้อนไป ก.ย. ที่ปิดงวดแล้ว
  const P = st.periods['2026-10'];
  P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 });
  P.locked = true;
  const run = Pay.run(st, '2026-10');
  const r = run.rows.find((x) => x.e === e.id);
  const retro = r.earn.find((x) => x.code === 'RETRO');
  assert.ok(retro, 'no RETRO line');
  assert.strictEqual(retro.amount, 1000);
  assert.strictEqual(r.base, old + 1000);
  assert.strictEqual(r.taxCalc.irregular >= 1000, true); // ตกเบิกคิดภาษีแบบเงินได้ไม่แน่นอน
  Object.assign(run, { status: 'APPROVED', approvedAt: U.nowISO() });
  assert.deepStrictEqual(Pay.retro(st, '2026-11', e), []);
  const others = run.rows.filter((x) => x.e !== e.id && x.retro.length);
  assert.strictEqual(others.length, 0);
});
t('retro เต็ม: รวมส่วนต่าง OT ตามอัตราใหม่ และจ่ายครั้งเดียว', () => {
  const st = fresh(), e = monthly(st), old = e.salary;
  Pay.setRate(e, old + 1000, '2026-09-01');
  const P = st.periods['2026-10'];
  P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 });
  P.locked = true;
  const run = Pay.run(st, '2026-10');
  const retro = run.rows.find((x) => x.e === e.id).earn.find((x) => x.code === 'RETRO');
  assert.ok(retro && retro.amount > 1000, 'ควรมีส่วนต่าง OT เพิ่มจาก 1,000');
  Object.assign(run, { status: 'APPROVED', approvedAt: U.nowISO() });
  assert.deepStrictEqual(Pay.retro(st, '2026-11', e), []);
});
t('ปรับเงินเดือนผ่านโปร: วันที่ + ยอดโปรเรท ตรงกับการคำนวณจริง และไม่แก้ข้อมูลก่อนบันทึก', () => {
  assert.strictEqual(Pay.probationFrom({ start: '2026-08-01' }, 120), '2026-11-29');
  assert.strictEqual(Pay.probationFrom({ start: '2026-08-01' }), '2026-11-29');
  assert.strictEqual(Pay.probationFrom({}, 120), '');
  const st = fresh(), e = monthly(st), R = E.range(st, '2026-10'), old = e.salary, before = JSON.stringify(st);
  const p = Pay.probationPlan(st, e, old + 2000, R.days[15]);
  assert.strictEqual(JSON.stringify(st), before);
  assert.strictEqual(p.old, old);
  assert.strictEqual(p.pk, '2026-10');
  assert.deepStrictEqual(p.segs.map((g) => g.days), [15, R.days.length - 15]);
  assert.strictEqual(U.r2(p.segs[0].amount + p.segs[1].amount), p.base);
  Pay.setRate(e, old + 2000, R.days[15], Pay.PROBATION_NOTE);
  assert.strictEqual(E.payBase(st, '2026-10', e).base, p.base);
  assert.strictEqual(Pay.probationPlan(st, e, old + 3000, U.addDays(R.end, 5)).done, true);
});
t('ปรับเงินเดือนผ่านโปร: กรณีที่ต้องไม่ให้บันทึก', () => {
  const st = fresh(), e = monthly(st), R = E.range(st, '2026-10'), err = (...a) => Pay.probationPlan(st, e, ...a).error || '';
  assert.ok(err(e.salary + 1, ''));
  assert.ok(err(0, R.days[3]));
  assert.ok(err(e.salary, R.days[3]));
  assert.ok(e.start && err(e.salary + 1, U.addDays(e.start, -1)));
  Pay.setRate(e, e.salary + 500, R.days[10]);
  assert.ok(/หลังจากวันนี้/.test(err(e.salary + 1000, R.days[3])));
  assert.ok(Pay.probationPlan(st, e, e.salary + 1000, R.days[10]).dup);
  e.salary = 0; e.rates = [];
  assert.ok(/ยังไม่มีเงินเดือนเดิม/.test(err(20000, R.days[3])));
});
t('ปรับเงินเดือนผ่านโปร: ย้อนไปงวดที่ปิดแล้ว → ยอดตกเบิกตรงกับที่ระบบคิดจริง', () => {
  const st = fresh(), e = monthly(st), S9 = E.range(st, '2026-09');
  st.pay.settings.retroFull = false;
  const p = Pay.probationPlan(st, e, e.salary + 1000, S9.days[10]);
  assert.ok(p.closed.includes('2026-09') && p.retro > 0);
  Pay.setRate(e, e.salary + 1000, S9.days[10], Pay.PROBATION_NOTE);
  assert.strictEqual(U.r2(U.sum(Pay.retro(st, '2026-10', e), (x) => x.amount)), p.retro);
});
t('คีย์ปรับเงินเดือน: อัตราใหม่ / +บาท / +% และช่องว่างไม่คิดเป็นเงินเดือน 0', () => {
  assert.strictEqual(Pay.raiseTo(20000, 'SET', '21500'), 21500);
  assert.strictEqual(Pay.raiseTo(20000, 'AMT', '1500'), 21500);
  assert.strictEqual(Pay.raiseTo(20000, 'AMT', '-500'), 19500);
  assert.strictEqual(Pay.raiseTo(20000, 'PCT', '5'), 21000);
  assert.strictEqual(Pay.raiseTo(17350, 'PCT', '4.5'), 18130.75);
  ['SET', 'AMT', 'PCT'].forEach((m) => assert.strictEqual(Pay.raiseTo(20000, m, ''), 0));
});
t('คีย์ปรับเงินเดือน: แทรกก่อนอัตราที่มีผลทีหลัง → อัตราทีหลังคงเดิม ยอดตรงกับการคำนวณจริง', () => {
  const st = fresh(), e = monthly(st), R = E.range(st, '2026-10'), old = e.salary;
  Pay.setRate(e, old + 3000, R.days[20]);
  assert.ok(Pay.ratePlan(st, e, old + 1000, R.days[10]).error);
  const p = Pay.ratePlan(st, e, old + 1000, R.days[10], { allowLater: true });
  assert.deepStrictEqual(p.segs.map((g) => [g.rate, g.days]), [[old, 10], [old + 1000, 10], [old + 3000, R.days.length - 20]]);
  Pay.setRate(e, old + 1000, R.days[10], 'ปรับประจำปี');
  assert.strictEqual(E.payBase(st, '2026-10', e).base, p.base);
  assert.strictEqual(e.salary, old + 3000);
});
t('คีย์ล่วงหน้า: งวดก่อนวันมีผลยังใช้อัตราเดิม ทั้งเงินเดือน OT และอัตราบนสลิป', () => {
  const st = fresh(), e = monthly(st), old = e.salary, P = st.periods['2026-10'];
  const go = () => { P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 }); P.locked = true; return Pay.run(st, '2026-10').rows.find((x) => x.e === e.id); };
  const a = go();
  Pay.setRate(e, old + 5000, U.addDays(E.range(st, '2026-10').end, 1));
  const b = go();
  assert.deepStrictEqual([b.salary, b.base, b.otPay, b.timeDed, b.net], [old, a.base, a.otPay, a.timeDed, a.net]);
});
t('ยกเลิกรายการปรับเงินเดือน: คืนอัตราเดิม · จ่ายในงวดที่ปิดแล้วยกเลิกไม่ได้', () => {
  const st = fresh(), e = monthly(st), old = e.salary, R = E.range(st, '2026-10');
  Pay.setRate(e, old + 1000, R.days[5]);
  Pay.setRate(e, old + 2000, R.days[15]);
  assert.strictEqual(Pay.removeRate(st, e, e.rates[0]), '');
  assert.deepStrictEqual([e.rates.length, e.rates[0].old, e.salary], [1, old, old + 2000]);
  assert.strictEqual(Pay.removeRate(st, e, e.rates[0]), '');
  assert.deepStrictEqual([e.rates.length, e.salary], [0, old]);
  Pay.setRate(e, old + 1000, R.days[5]);
  const P = st.periods['2026-10'];
  P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 }); P.locked = true;
  Object.assign(Pay.run(st, '2026-10'), { status: 'APPROVED', approvedAt: '2099-01-01T00:00:00.000Z' });
  assert.ok(/ปิดแล้ว/.test(Pay.removeRate(st, e, e.rates[0])));
  assert.strictEqual(e.salary, old + 1000);
  const n = { salary: 0, rates: [] };
  Pay.setRate(n, 15000, R.days[0]);
  assert.ok(Pay.removeRate(st, n, n.rates[0]));
  assert.strictEqual(n.salary, 15000);
});
t('อัตราแรก: ใส่/แก้ตรงได้จนกว่าจะจ่ายในงวดที่ปิด หลังจากนั้นต้องคีย์ปรับ', () => {
  const st = fresh(), e = monthly(st), P = st.periods['2026-10'];
  e.rates = []; st.pay.runs = {}; // ข้อมูลตัวอย่างมีงวดที่ปิดแล้ว
  assert.strictEqual(Pay.firstRate(st, { id: 'X', salary: 0 }), true);
  assert.strictEqual(Pay.firstRate(st, e), true);
  Pay.setFirstRate(e, 21000);
  assert.deepStrictEqual([e.salary, e.rates.length, E.rateOn(e, '2020-01-01')], [21000, 0, 21000]);
  const n = { id: 'N', salary: 0, rates: [] };
  Pay.setRate(n, 15000, '2026-10-05', 'จากสัญญาจ้าง');
  Pay.setFirstRate(n, 16000);
  assert.deepStrictEqual([n.salary, n.rates[0].salary, n.rates[0].note, E.rateOn(n, '2026-10-01')], [16000, 16000, 'จากสัญญาจ้าง', 16000]);
  Pay.setRate(n, 17000, '2026-10-20');
  assert.strictEqual(Pay.firstRate(st, n), false);
  P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 }); P.locked = true;
  Object.assign(Pay.run(st, '2026-10'), { status: 'APPROVED' });
  assert.strictEqual(Pay.firstRate(st, e), false);
});
t('approval check flags invalid tax ID', () => {
  const st = fresh(), e = monthly(st);
  e.pay.taxId = '1101700203451';
  const P = st.periods['2026-10'];
  P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 });
  P.locked = true;
  Pay.run(st, '2026-10');
  const c = Pay.checks(st, '2026-10').checks.find((x) => /หลักตรวจสอบ/.test(x.label));
  assert.strictEqual(c.ok, false);
  assert.ok(c.detail.includes(e.code));
});

console.log('เงินเพิ่ม/เงินหัก: คิดหรือไม่คิดภาษี');
const withInputs = (emp, inputs, itemPatch = {}) => {
  const st = Seed.base();
  st.employees.push(emp);
  Pay.ensure(st);
  st.pay.settings.taxWithhold = true; // ชุดทดสอบภาษีเปิดสวิตช์หักภาษี
  for (const [code, patch] of Object.entries(itemPatch)) {
    const it = st.pay.items.find((x) => x.code === code);
    if (it) Object.assign(it, patch);
    else st.pay.items.push(Object.assign({ code }, patch));
  }
  const perDay = emp.salary / 30;
  const tp = { emp, x: { sched: 22, present: 22, absent: 0, lateCnt: 0, lateMin: 0, earlyCnt: 0, earlyMin: 0, inc: 0, leave: {}, leaveDays: 0, ot1: 0, ot15: 0, ot2: 0, ot3: 0, ot: 0, holidays: 0 }, perDay, hourly: perDay / 8, unpaid: 0, payDays: null, base: emp.salary, dAbsent: 0, dUnpaid: 0, dLate: 0, dEarly: 0 };
  return Pay.calcEmployee(st, '2026-10', tp, inputs.map((x, i) => Object.assign({ id: 'PI' + i, e: emp.id }, x)), Pay.itemMap(st));
};
const base30 = withInputs(M(30000), []);
t('defaults: earnings taxed, deductions after tax', () => {
  assert.strictEqual(Pay.itemTaxable({ kind: 'EARN' }), true);
  assert.strictEqual(Pay.itemTaxable({ kind: 'EARN', taxable: false }), false);
  assert.strictEqual(Pay.itemTaxable({ kind: 'DED' }), false);
  assert.strictEqual(Pay.itemTaxable({ kind: 'DED', taxable: true }), true);
});
t('bonus marked "not taxed" on the entry: paid, but not in tax income', () => {
  const r = withInputs(M(30000), [{ code: 'BONUS', amount: 10000, taxable: false }]);
  assert.strictEqual(r.gross, 40000);
  assert.strictEqual(r.taxIncome, 30000);
  assert.strictEqual(r.nonTaxEarn, 10000);
  assert.strictEqual(r.tax, base30.tax);
  assert.ok(/ไม่คิดภาษี/.test(r.earn.find((e) => e.code === 'BONUS').name));
});
t('item set to "not taxed" in settings applies to every entry', () => {
  const r = withInputs(M(30000), [{ code: 'GIFT', amount: 3000 }], { GIFT: { name: 'ของขวัญปีใหม่', kind: 'EARN', mode: 'ONCE', taxable: false } });
  assert.strictEqual(r.taxIncome, 30000);
  assert.strictEqual(r.gross, 33000);
});
t('entry can override a "not taxed" item back to taxed', () => {
  const r = withInputs(M(30000), [{ code: 'GIFT', amount: 3000, taxable: true }], { GIFT: { name: 'ของขวัญ', kind: 'EARN', mode: 'ONCE', taxable: false } });
  assert.strictEqual(r.taxIncome, 33000);
});
t('deduction after tax (default): net lower, tax income unchanged', () => {
  const r = withInputs(M(30000), [{ code: 'DED', amount: 2000 }]);
  assert.strictEqual(r.taxIncome, 30000);
  assert.strictEqual(r.taxDed, 0);
  assert.strictEqual(r.net, U.r2(base30.net - 2000));
});
t('deduction before tax: lowers tax income and tax', () => {
  const r = withInputs(M(30000), [{ code: 'DED', amount: 2000, taxable: true }]);
  assert.strictEqual(r.taxIncome, 28000);
  assert.strictEqual(r.taxDed, 2000);
  assert.ok(r.tax < base30.tax, `${r.tax} < ${base30.tax}`);
  assert.strictEqual(r.net, U.r2(30000 - 875 - r.tax - 2000));
  assert.ok(/หักก่อนภาษี/.test(r.deductions.find((d) => d.code === 'DED').name));
});
t('one-off pre-tax deduction comes off the bonus first', () => {
  const r = withInputs(M(30000), [{ code: 'BONUS', amount: 5000 }, { code: 'DED', amount: 2000, taxable: true }]);
  assert.strictEqual(r.taxCalc.regular, 30000);
  assert.strictEqual(r.taxCalc.irregular, 3000);
  assert.strictEqual(r.taxIncome, 33000);
});
t('monthly pre-tax deduction (item setting) lowers regular income', () => {
  const emp = M(30000, { recur: { LOAN: 1500 } });
  const r = withInputs(emp, [], { LOAN: { taxable: true } });
  assert.strictEqual(r.taxCalc.regular, 28500);
  assert.strictEqual(r.taxIncome, 28500);
});
t('non-taxed amounts never appear in the year summary for tax forms', () => {
  const st = Seed.build();
  const run = st.pay.runs['2026-09'];
  const r0 = run.rows[0];
  const ys0 = Pay.yearSummary(st, '2026').rows.find((x) => x.e === r0.e).taxIncome;
  r0.taxIncome = U.r2(r0.taxIncome); // ยอดในแบบภาษี = taxIncome เท่านั้น
  r0.gross += 9999; // เงินได้ที่ไม่คิดภาษีเพิ่มเข้า gross
  r0.nonTaxEarn = 9999;
  assert.strictEqual(Pay.yearSummary(st, '2026').rows.find((x) => x.e === r0.e).taxIncome, ys0);
});

console.log('รายงานรายละเอียด / สรุปสำหรับฝ่ายบัญชี');
t('detail columns cover every amount: each row adds up to gross / total deductions', () => {
  const st = Seed.build(), run = st.pay.runs['2026-09'];
  const C = Pay.detailColumns(st, run);
  for (const r of run.rows) {
    const m = Pay.byCode(r);
    assert.strictEqual(U.r2(U.sum(C.earn, (c) => m['E:' + c.code] || 0)), r.gross, r.code + ' gross');
    assert.strictEqual(U.r2(U.sum([...C.time, ...C.stat, ...C.ded], (c) => m['D:' + c.code] || 0)), r.totalDed, r.code + ' ded');
  }
});
t('journal balances and ties to totals', () => {
  const st = Seed.build(), run = st.pay.runs['2026-09'];
  const A = Pay.accountingSummary(st, run), T = run.totals;
  assert.ok(A.balanced, `${A.dr} vs ${A.cr}`);
  assert.strictEqual(A.dr, T.cost);
  assert.strictEqual(A.lines.find((l) => l.name.includes('เงินเดือนค้างจ่าย')).cr, T.net);
  assert.strictEqual(A.lines.find((l) => l.code === '2140').cr, U.r2(T.sso + T.ssoEr));
  assert.strictEqual(U.r2(A.bankTotal + A.cash.amount), U.r2(U.sum(run.rows.filter((r) => r.net > 0), (r) => r.net)));
  assert.strictEqual(U.r2(U.sum(A.depts, (d) => d.cost)), T.cost);
});
t('account codes: settings and per-item override, lines merged by account', () => {
  const st = Seed.build(), run = st.pay.runs['2026-09'];
  st.pay.settings.accounts = { NET_PAY: { code: '2111', name: 'เงินเดือนรอจ่าย' } };
  st.pay.items.find((x) => x.code === 'STU').acct = '2170';
  st.pay.items.find((x) => x.code === 'STU').acctName = 'กยศ. รอนำส่ง';
  const A = Pay.accountingSummary(st, run);
  assert.ok(A.lines.some((l) => l.code === '2111' && l.cr === run.totals.net));
  assert.ok(A.lines.some((l) => l.code === '2170' && l.name === 'กยศ. รอนำส่ง'));
  assert.ok(A.balanced);
  assert.strictEqual(new Set(A.lines.map((l) => l.code + l.name)).size, A.lines.length);
});
t('negative tax (year-end refund) goes to the debit side, still balanced', () => {
  const st = Seed.build(), run = JSON.parse(JSON.stringify(st.pay.runs['2026-09']));
  const r = run.rows[0];
  const tax = r.deductions.find((d) => d.code === 'TAX');
  const old = tax ? tax.amount : 0;
  if (tax) tax.amount = -500;
  else r.deductions.push({ code: 'TAX', name: 'คืนภาษี', amount: -500 });
  r.tax = -500;
  r.totalDed = U.r2(r.totalDed - old - 500);
  r.net = U.r2(r.gross - r.totalDed);
  run.totals = Pay.totals(run.rows);
  const A = Pay.accountingSummary(st, run);
  assert.ok(A.balanced);
  const l = A.lines.find((x) => x.code === '2130');
  assert.ok(l.dr > 0 || l.cr >= 0);
});

console.log('ภาษีสะสม (YTD) และปรับปลายปี');
const P0 = { income: 0, tax: 0, sso: 0, pvd: 0 };
t('YTD in January equals ×12 method', () => {
  const y = Pay.withholdingYTD(S, single, { left: 11, prior: P0, regular: 30000, irregular: 0, sso: 875, pvd: 0 });
  assert.strictEqual(y.tax, 164.58);
  assert.strictEqual(y.tax, Pay.withholding(S, single, 30000, 0, 875, 0).tax);
});
t('true-up in December settles to annual tax', () => {
  const prior = { income: 330000, tax: 1810.38, sso: 9625, pvd: 0 }; // 11 เดือน × 164.58
  const y = Pay.withholdingYTD(S, single, { left: 0, prior, regular: 30000, irregular: 0, sso: 875, pvd: 0 });
  assert.strictEqual(y.method, 'TRUEUP');
  assert.strictEqual(y.annualTax, 1975);
  assert.strictEqual(y.tax, 164.62);
});
t('true-up negative when over-withheld', () => {
  const prior = { income: 330000, tax: 3000, sso: 9625, pvd: 0 };
  assert.strictEqual(Pay.withholdingYTD(S, single, { left: 0, prior, regular: 30000, irregular: 0, sso: 875, pvd: 0 }).tax, -1025);
});
t('YTD with bonus: increment taken in full that month', () => {
  const a = Pay.withholdingYTD(S, single, { left: 5, prior: { income: 180000, tax: 987.48, sso: 5250, pvd: 0 }, regular: 30000, irregular: 0, sso: 875, pvd: 0 });
  const b = Pay.withholdingYTD(S, single, { left: 5, prior: { income: 180000, tax: 987.48, sso: 5250, pvd: 0 }, regular: 30000, irregular: 60000, sso: 875, pvd: 0 });
  assert.strictEqual(U.r2(b.tax - a.tax), 3000);
});

const withRuns = (st, empId, months, f) => {
  for (const m of months) {
    const pk = `2026-${U.pad(m)}`;
    st.pay.runs[pk] = { pk, status: 'APPROVED', approvedAt: '2026-01-01T00:00:00Z', rows: [Object.assign({ e: empId, taxIncome: 30000, tax: 164.58, sso: 875, pvd: 0, base: 30000, earn: [] }, f && f(m))] };
  }
};
const calcAt = (st, emp, pk, x = {}) => {
  const perDay = emp.salary / 30;
  const tp = { emp, x: Object.assign({ sched: 22, present: 22, absent: 0, lateCnt: 0, lateMin: 0, earlyCnt: 0, earlyMin: 0, inc: 0, leave: {}, leaveDays: 0, ot1: 0, ot15: 0, ot2: 0, ot3: 0, ot: 0, holidays: 0 }, x), perDay, hourly: perDay / 8, unpaid: 0, payDays: null, base: emp.salary, dAbsent: 0, dUnpaid: 0, dLate: 0, dEarly: 0 };
  return Pay.calcEmployee(st, pk, tp, [], Pay.itemMap(st));
};
const baseState = (emp) => {
  const st = Seed.base();
  st.employees.push(emp);
  Pay.ensure(st);
  st.pay.settings.taxWithhold = true; // ชุดทดสอบภาษีเปิดสวิตช์หักภาษี
  return st;
};
t('December run uses true-up from approved months', () => {
  const emp = M(30000), st = baseState(emp);
  withRuns(st, emp.id, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const r = calcAt(st, emp, '2026-12');
  assert.strictEqual(r.taxCalc.method, 'TRUEUP');
  assert.strictEqual(r.tax, 164.62);
  assert.ok(/ปรับปลายปี/.test(r.deductions.find((d) => d.code === 'TAX').name));
});
t('December refund capped at tax this employer withheld', () => {
  const emp = M(30000), st = baseState(emp);
  withRuns(st, emp.id, [10, 11], () => ({ tax: 400 })); // หักไว้ 800 แต่เงินได้ทั้งปี 90,000 → ภาษี 0
  const r = calcAt(st, emp, '2026-12');
  assert.strictEqual(r.tax, -800);
  assert.strictEqual(r.net, U.r2(30000 - 875 + 800));
  st.pay.settings.trueUpRefund = false;
  assert.strictEqual(calcAt(st, emp, '2026-12').tax, 0);
});
t('mid-year hire: previous employer income counted in YTD', () => {
  const emp = M(30000, { prevYear: '2026', prevIncome: 270000, prevTax: 1481.22, prevSso: 7875 }), st = baseState(emp);
  st.pay.settings.taxMethod = 'YTD';
  const p = Pay.prior(st, '2026-10', emp);
  assert.strictEqual(p.income, 270000);
  assert.strictEqual(p.ownTax, 0);
  const r = calcAt(st, emp, '2026-10');
  assert.strictEqual(r.taxCalc.method, 'YTD');
  assert.strictEqual(r.taxCalc.annualIncome, 360000);
  assert.strictEqual(r.tax, U.r2((1975 - 1481.22) / 3));
  emp.pay.prevYear = '2025'; // คนละปี → ไม่นับ
  assert.strictEqual(Pay.prior(st, '2026-10', emp).income, 0);
});
t('leaver final period gets true-up; ×12 method elsewhere unchanged', () => {
  const emp = M(30000), st = baseState(emp);
  assert.strictEqual(calcAt(st, emp, '2026-10').taxCalc.method, 'ANNUAL12');
  emp.end = '2026-10-31';
  const r = calcAt(st, emp, '2026-10');
  assert.strictEqual(r.taxCalc.method, 'TRUEUP');
  assert.strictEqual(r.tax, 0); // เงินได้ทั้งปีจริง 30,000 → ไม่ถึงเกณฑ์
});
t('pending earlier period flagged in checks', () => {
  const st = Seed.build();
  const P = st.periods['2026-10'];
  P.transfers.push({ at: U.nowISO(), seq: P.calcSeq, rows: 48 });
  P.locked = true;
  st.pay.runs['2026-09'].status = 'DRAFT';
  Pay.run(st, '2026-10');
  const c = Pay.checks(st, '2026-10').checks.find((x) => /งวดก่อนหน้า/.test(x.label));
  assert.ok(c && !c.ok && /ก.ย./.test(c.detail));
});
t('deductOn: สวิตช์รวมและปิดรายบริษัท', () => {
  const S = { deductLate: true, deductLateCo: { CMN: false } };
  assert.equal(E.deductOn(S, { company: 'CMN' }, 'Late'), false);
  assert.equal(E.deductOn(S, { company: 'CIL' }, 'Late'), true);
  assert.equal(E.deductOn(S, {}, 'Late'), true);
  assert.equal(E.deductOn({ deductLate: false }, { company: 'CIL' }, 'Late'), false);
  assert.equal(E.deductOn({ deductEarly: true }, { company: 'CIL' }, 'Early'), true);
});

console.log('เงินกู้ · เบี้ยขยันขั้นบันได · ค่าชดเชย/พักร้อน · ตกเบิกเต็ม');
t('loan: หักงวดละ perPeriod จนหมดแล้วหยุดเอง', () => {
  const st = baseState({ id: 'L1', code: 'L1', name: 'ผู้กู้', dept: 'x', payType: 'M', salary: 30000, start: '2020-01-01', pay: Object.assign(Pay.profile(), { loans: [{ id: 'LN1', type: 'LOAN', name: 'เงินกู้สวัสดิการ', principal: 2500, perPeriod: 1000, from: '2026-01' }] }) });
  const e = st.employees[st.employees.length - 1];
  const r1 = calcAt(st, e, '2026-01');
  assert.strictEqual(r1.deductions.find((d) => d.loanId === 'LN1').amount, 1000);
  st.pay.runs['2026-01'] = { status: 'APPROVED', rows: [r1] };
  st.pay.runs['2026-02'] = { status: 'APPROVED', rows: [calcAt(st, e, '2026-02')] };
  const r3 = calcAt(st, e, '2026-03');
  assert.strictEqual(r3.deductions.find((d) => d.loanId === 'LN1').amount, 500); // งวดสุดท้ายหักเท่าที่คงเหลือ
  st.pay.runs['2026-03'] = { status: 'APPROVED', rows: [r3] };
  assert.ok(!calcAt(st, e, '2026-04').deductions.some((d) => d.loanId === 'LN1')); // ครบแล้วไม่หัก
  assert.ok(!calcAt(st, e, '2025-12').deductions.some((d) => d.loanId === 'LN1')); // ก่อนเริ่มไม่หัก
  e.pay.loans[0].stopped = true;
  assert.ok(!calcAt(st, e, '2026-03').deductions.some((d) => d.loanId === 'LN1'));
});
t('loan: ยอดที่หักไปก่อนใช้ระบบ (paid0) ถูกหักออกจากคงเหลือ', () => {
  const st = baseState({ id: 'L2', code: 'L2', name: 'x', dept: 'x', payType: 'M', salary: 30000, start: '2020-01-01', pay: Object.assign(Pay.profile(), { loans: [{ id: 'S1', type: 'STU', principal: 3000, paid0: 2500, perPeriod: 1000, from: '2026-01' }] }) });
  const e = st.employees[st.employees.length - 1];
  const d = calcAt(st, e, '2026-01').deductions.find((x) => x.loanId === 'S1');
  assert.strictEqual(d.amount, 500);
  assert.strictEqual(d.code, 'STU');
});
t('เบี้ยขยันขั้นบันได: ต่อเนื่องแล้วเพิ่ม ขาดแล้วเริ่มใหม่', () => {
  const st = baseState({ id: 'D1', code: 'D1', name: 'x', dept: 'x', payType: 'M', salary: 30000, start: '2020-01-01', pay: Object.assign(Pay.profile(), { dilig: true }) });
  const e = st.employees[st.employees.length - 1];
  st.pay.settings.diligTiers = '1:300,3:500,6:800';
  const dil = (pk) => (calcAt(st, e, pk).earn.find((x) => x.code === 'DILIG') || {}).amount;
  assert.strictEqual(dil('2026-01'), 300);
  for (const m of [1, 2]) st.pay.runs[`2026-0${m}`] = { status: 'APPROVED', rows: [{ e: e.id, dilig: true, earn: [], deductions: [] }] };
  assert.strictEqual(dil('2026-03'), 500); // เดือนที่ 3 ต่อเนื่อง
  st.pay.runs['2026-02'].rows[0].dilig = false; // เดือน ก.พ. ไม่ได้เบี้ยขยัน → นับใหม่
  assert.strictEqual(dil('2026-03'), 300);
  st.pay.settings.diligTiers = '';
  assert.strictEqual(dil('2026-03'), st.pay.settings.diligAmount);
});
t('ค่าชดเชยตามกฎหมาย และพักร้อนคงเหลือ', () => {
  const emp = { start: '2020-01-01', end: '2026-10-31', payType: 'M', salary: 30000 };
  assert.strictEqual(Pay.severanceDays(emp, '2026-10-31'), 240); // 6 ปี 10 เดือน
  assert.strictEqual(Pay.severanceDays({ start: '2026-08-01' }, '2026-10-31'), 0); // ไม่ครบ 120 วัน
  assert.strictEqual(Pay.severanceDays({ start: '2026-01-01' }, '2026-10-31'), 30); // เกิน 120 วัน ไม่ครบปี
  assert.strictEqual(Pay.severanceDays({ start: '2000-01-01' }, '2026-10-31'), 400);
  const st = fresh(), e = monthly(st);
  const x = Pay.exitPay(st, '2026-10', e, { dismissed: false });
  assert.strictEqual(x.sev, 0);
  assert.ok(x.vac.left <= x.vac.quota && x.vacPay === U.r2(x.vac.left * x.perDay));
});

console.log('เงินได้ / เงินหักประจำ');
const recurCase = () => {
  const st = fresh(), e = monthly(st);
  e.pay = Pay.profile();
  st.pay.runs = {};
  st.pay.inputs = {};
  return { st, e, set: (r) => Pay.setRecur(st, e, { code: 'STU', to: '', note: '', ...r }, 'hr'), on: (pk) => Pay.recurOn(e.pay, pk).map((r) => r.amount) };
};
t('มีช่วงงวด: คิดเฉพาะงวดในช่วง', () => {
  const { set, on } = recurCase();
  assert.strictEqual(set({ amount: '1020', from: '2026-11', to: '2027-01' }), '');
  assert.deepStrictEqual(['2026-10', '2026-11', '2027-01', '2027-02'].map((k) => on(k)[0] || 0), [0, 1020, 1020, 0]);
});
t('เปลี่ยนยอดเก็บประวัติเดิม · ยอดชั่วคราวจบแล้วกลับเป็นยอดเดิม · หยุด', () => {
  const { e, set, on } = recurCase();
  set({ amount: 1000, from: '2026-10' });
  set({ amount: 1500, from: '2027-01' });
  assert.deepStrictEqual([on('2026-12'), on('2027-01')], [[1000], [1500]]);
  set({ amount: 0, from: '2026-11', to: '2026-11' }); // งดงวดเดียว
  assert.deepStrictEqual([on('2026-10'), on('2026-11'), on('2026-12')], [[1000], [], [1000]]);
  set({ amount: 0, from: '2027-03' });
  assert.deepStrictEqual([on('2027-02'), on('2027-03')], [[1500], []]);
  assert.strictEqual(new Set(e.pay.regs.map((r) => r.id)).size, e.pay.regs.length);
});
t('งวดที่ปิดแล้วแก้ไม่ได้ · ยอดเท่าเดิม/ว่าง/ติดลบไม่ให้บันทึก', () => {
  const { st, e, set } = recurCase();
  st.pay.runs['2026-12'] = { status: 'APPROVED', rows: [] };
  assert.match(set({ amount: 500, from: '2026-12' }), /ปิดไปแล้ว.*ม\.ค\. 2570/);
  assert.strictEqual(set({ amount: 500, from: '2027-01' }), '');
  ['', -5, 500].forEach((amount) => assert.ok(set({ amount, from: '2027-01' })));
  assert.ok(set({ code: 'COMM', amount: 5, from: '2027-01' }), 'รายการรายงวดตั้งเป็นประจำไม่ได้');
  assert.strictEqual(e.pay.regs.length, 1);
});
t('ยอดแบบเดิม (ไม่มีช่วงงวด) ยังคิด และย้ายเมื่อแก้โดยไม่หาย', () => {
  const { e, set, on } = recurCase();
  e.pay.recur = { STU: 700, POS: 3000 };
  assert.deepStrictEqual(on('2026-10').sort(), [3000, 700]);
  set({ amount: 900, from: '2026-12' });
  assert.deepStrictEqual(e.pay.recur, { POS: 3000 });
  assert.deepStrictEqual([on('2026-11').sort(), on('2026-12').sort()], [[3000, 700], [3000, 900]]);
});
t('คำนวณจริง: เข้างวดเอง และถ้าคีย์รายการเดียวกันในงวดใช้ยอดที่คีย์ ไม่หักซ้ำ', () => {
  const st = Seed.build(), pk = '2026-10', e = monthly(st);
  st.pay.runs = {};
  st.pay.inputs = {};
  e.pay = Pay.profile();
  Pay.setRecur(st, e, { code: 'STU', amount: 1020, from: pk, to: '' });
  E._cache = {};
  E.touch(st, 'config');
  E.calcPeriod(st, pk);
  const P = E.P(st, pk);
  P.locked = true;
  P.transfers.push({ seq: P.calcSeq });
  const stu = () => { Pay.run(st, pk); return st.pay.runs[pk].rows.find((r) => r.e === e.id).deductions.filter((d) => d.code === 'STU').map((d) => d.amount); };
  assert.deepStrictEqual(stu(), [1020]);
  st.pay.inputs[pk] = [{ id: 'PI-1', e: e.id, code: 'STU', amount: 800 }];
  assert.deepStrictEqual(stu(), [800]);
});

console.log('เงินเดือนเป็น 0 / คนลาออกระหว่างงวด');
const zeroCase = (end, salary) => {
  const st = Seed.build(), pk = '2026-10';
  const e = st.employees.find((x) => x.payType === 'M' && x.active !== false);
  Object.assign(e, { end, active: false, salary, rates: [] });
  const P = E.P(st, pk);
  E._cache = {};
  E.touch(st, 'config');
  E.calcPeriod(st, pk);
  P.locked = true;
  P.transfers.push({ seq: P.calcSeq });
  Pay.run(st, pk);
  const check = () => Pay.checks(st, pk).checks.find((c) => c.label === 'มีอัตราเงินเดือนครบทุกคน');
  return { st, pk, e, check };
};
t('ลาออกระหว่างงวด เงินเดือน 0 → ได้ 0 บาทและมีคำเตือนพร้อมรหัส (ไม่ห้ามปิดงวด)', () => {
  const { st, pk, e, check } = zeroCase('2026-10-05', 0);
  assert.strictEqual(st.pay.runs[pk].rows.find((r) => r.e === e.id).base, 0);
  const c = check();
  assert.deepStrictEqual([c.ok, c.level, c.link], [false, 'warn', 'paysetup']);
  assert.ok(c.detail.includes(`${e.code} (ลาออก)`), c.detail);
  assert.strictEqual(Pay.checks(st, pk).errors, 0);
});
t('ใส่เงินเดือนตั้งแต่ต้นงวดแล้วคำนวณใหม่ → ได้เงินตามสัดส่วน คำเตือนหาย', () => {
  const { st, pk, e, check } = zeroCase('2026-10-05', 0);
  Pay.setRate(e, 15000, E.range(st, pk).start);
  E.touch(st, 'config');
  E.calcPeriod(st, pk);
  Pay.run(st, pk);
  assert.ok(st.pay.runs[pk].rows.find((r) => r.e === e.id).base > 0);
  assert.strictEqual(check().ok, true);
});
t('หน้าข้อมูลเงินเดือน: เห็นคนลาออกในงวด ไม่เห็นคนลาออกก่อนงวดหรือปิดใช้งานโดยไม่มีวันลาออก', () => {
  const seen = (end) => { const { st, pk, e } = zeroCase(end, 0); return Pay.setupStaff(st, pk).includes(e); };
  const start = E.range(Seed.build(), '2026-10').start;
  assert.deepStrictEqual([seen('2026-10-05'), seen(start), seen(U.addDays(start, -1)), seen('')], [true, true, false, false]);
});

console.log('รายงานเสนออนุมัติ');
t('memo: เงินได้ − รายการหัก = สุทธิ และยอดแผนกรวมตรงยอดรวม', () => {
  const s = fresh();
  const run = s.pay.runs['2026-09'];
  const d = globalThis.PL.Memo.data(s, run, 'CIL');
  const sum = (a, k) => U.r2(U.sum(a, (x) => x[k]));
  assert.strictEqual(U.r2(sum(d.earn, 'amount')), d.gross);
  assert.strictEqual(U.r2(sum(d.ded, 'amount')), d.totalDed);
  assert.strictEqual(U.r2(d.gross - d.totalDed), d.net);
  assert.strictEqual(sum(d.depts, 'net'), d.net);
  assert.ok(globalThis.PL.Memo.html(d).includes(Pay.bahtText(d.net)));
});
t('รายละเอียดรายคน: ทุกแถวและยอดรวม เงินได้ − หัก = สุทธิ, ไม่มีคอลัมน์รายการที่ว่างทั้งคอลัมน์', () => {
  const s = fresh(), run = s.pay.runs['2026-09'];
  const d = globalThis.PL.Memo.detail(s, run, 'CIL', null, true);
  const at = (name) => d.cols.findIndex((c) => c.name === name);
  const all = [...d.groups.flatMap((g) => g.rows.map((r) => r.v)), d.total];
  all.forEach((v) => assert.strictEqual(U.r2(v[at('รวมเงินได้')] - v[at('รวมรายการหัก')]), v[d.cols.length - 1]));
  d.cols.forEach((c, i) => c.grp !== 'sum' && c.grp !== 'net' && assert.ok(d.groups.some((g) => g.rows.some((r) => r.v[i])), c.name));
  assert.strictEqual(d.n, run.rows.length);
});
t('Dashboard: ยอดรวมตรงกับทะเบียน ส่วนประกอบ/แผนกรวมกันเท่าต้นทุน และ OT เกิน 36 ชม./สัปดาห์', () => {
  const s = Seed.build(); // ข้อมูลตัวอย่าง ก.ย.–ต.ค. 2569
  Pay.ensure(s);
  const run = Pay.run(s, '2026-10');
  const D = globalThis.PL.Insight.data(s, '2026-10');
  assert.strictEqual(D.now.cost, run.totals.cost);
  assert.strictEqual(D.now.net, run.totals.net);
  assert.ok(Math.abs(U.sum(D.parts, (p) => p.value) - D.now.timeDed - D.now.cost) < 0.01);
  assert.ok(Math.abs(U.sum(D.byDept, (d) => d.cost) - D.now.cost) < 0.01);
  assert.strictEqual(U.sum(D.bands, (b) => b.value), D.monthlyN);
  const ids = new Set(['A']);
  const day = (d, min) => ({ e: 'A', d, ot1: 0, ot15: min, ot2: 0, ot3: 0 });
  // จ. 5 – อา. 11 ต.ค. 2569 = สัปดาห์เดียว: 36 ชม. พอดีไม่เกิน, เกิน 1 นาทีถือว่าเกิน · จันทร์ถัดไปนับใหม่
  const week = ['05', '06', '07', '08', '09', '10'].map((d) => day('2026-10-' + d, 360));
  assert.strictEqual(globalThis.PL.Insight.otOverLimit(week, ids).length, 0);
  const over = globalThis.PL.Insight.otOverLimit(week.concat(day('2026-10-11', 1), day('2026-10-12', 600)), ids);
  assert.deepStrictEqual([over.length, over[0].weeks, over[0].max, over[0].from], [1, 1, 2161, '2026-10-05']);
});
t('Dashboard: รายการหักรวมกันเท่าเงินสุทธิ กรองแผนกแล้วยอดรวมครบ เทียบงวดก่อน และปิดงวดทันวันจ่าย', () => {
  const s = Seed.build(), I = globalThis.PL.Insight;
  Pay.ensure(s);
  s.pay.runs = {};
  Pay.run(s, '2026-09');
  const run = Pay.run(s, '2026-10');
  const D = I.data(s, '2026-10'), v = Object.fromEntries(D.ded.map((x) => [x.key, x.value]));
  assert.ok(Math.abs(v.gross - v.sso - v.tax - v.loan - v.time - v.pvd - v.other - v.net) < 0.01);
  assert.strictEqual(v.net, run.totals.net);
  assert.strictEqual(D.ded[0].prev, s.pay.runs['2026-09'].totals.gross);
  assert.ok(Math.abs(U.sum(D.deptAll, (d) => d.cost) - D.now.cost) < 0.01);
  assert.ok(Math.abs(U.sum(D.deptAll, (d) => d.net) - run.totals.net) < 0.01);
  assert.ok(Math.abs(U.sum(D.deptAll, (d) => I.data(s, '2026-10', { dept: d.dept }).now.cost) - D.now.cost) < 0.01);
  assert.deepStrictEqual(I.data(s, '2026-10', { dept: D.deptAll[0].dept }).deptAll, D.deptAll);
  assert.ok(D.topSalary.length === 5 && D.topSalary.every((r, i, a) => r.payType !== 'D' && (!i || a[i - 1].salary >= r.salary)));
  // หัก กยศ. แยกจากหักอื่น ๆ
  const base = [{ gross: 100, sso: 5, tax: 0, timeDed: 0, pvd: 0, other: 30, net: 65, deductions: [{ code: 'STU', amount: 20 }, { code: 'ADV', amount: 10 }] }];
  assert.deepStrictEqual(I.deductions(s, base).filter((x) => ['loan', 'other'].includes(x.key)).map((x) => x.value), [20, 10]);
  assert.strictEqual(D.onTime.pct, null); // ยังไม่ปิดงวด = ไม่มีตัวเลข
  Object.assign(s.pay.runs['2026-09'], { status: 'APPROVED', payDate: '2026-09-30', approvedAt: '2026-09-29T05:00:00.000Z' });
  Object.assign(s.pay.runs['2026-10'], { status: 'APPROVED', payDate: '2026-10-31', approvedAt: '2026-11-02T05:00:00.000Z' });
  assert.deepStrictEqual(I.onTime(s, '2026-10'), { n: 2, ok: 1, pct: 50 });
});
console.log('รายงานเงินเดือน (payrep)');
{
  const s = Seed.base();
  Pay.ensure(s);
  s.pay.settings.taxWithhold = true;
  const row = (id, salary, stu) => {
    const emp = { id, code: id, name: id, dept: 'X', payType: 'M', salary, shift: 'D', active: true, pay: Object.assign(Pay.profile(), { pvd: 3 }) };
    s.employees.push(emp);
    Pay.ensure(s);
    const tp = { emp, x: { sched: 22, present: 22, absent: 1, lateCnt: 0, lateMin: 0, earlyCnt: 0, earlyMin: 0, inc: 0, leave: {}, leaveDays: 0, ot: 0, ot1: 0, ot15: 0, ot2: 0, ot3: 0 }, base: salary, perDay: salary / 30, hourly: salary / 240, payDays: 30, dAbsent: salary / 30, dUnpaid: 0, dLate: 0, dEarly: 0, unpaid: 0 };
    const inputs = stu ? [{ id: 'I1', e: id, code: 'STU', amount: stu }] : [];
    return Pay.calcEmployee(s, '2026-10', tp, inputs, Pay.itemMap(s));
  };
  const mk = (rows, pk) => ({ pk, rows, totals: Pay.totals(rows), payDate: pk + '-31' });
  const a = row('E1', 30000, 1200), b = row('E2', 18000), run = mk([a, b], '2026-10');
  const R = globalThis.PL.PayRep;
  t('net pay steps reconcile to net, row by row', () => {
    for (const r of R.netpay(s, run).rows) assert.strictEqual(U.r2(r.gross - r.timeDed - r.sso - r.pvd - r.tax - r.loan - r.other), r.net);
  });
  t('STU keyed in the period (no loan schedule) is in the กยศ. report', () => {
    const rows = R.stu(s, run).rows;
    assert.deepStrictEqual(rows.map((x) => [x.code, x.amount, x.source]), [['E1', 1200, 'คีย์ในงวด']]);
  });
  t('itemised columns add up to the run totals', () => {
    const d = R.itemised(s, run, 'ded');
    assert.strictEqual(d.summary(d.rows).total.amount, run.totals.totalDed);
    const e = R.itemised(s, run, 'earn');
    assert.strictEqual(e.summary(e.rows).total.amount, run.totals.gross);
  });
  t('compare flags who joined, who left and why the amount moved', () => {
    const c = row('E3', 20000), less = JSON.parse(JSON.stringify(a));
    less.earn[0].amount -= 1000; less.gross -= 1000; less.net -= 1000;
    const out = R.compare(s, mk([a, c], '2026-10'), mk([less, b], '2026-09'));
    const by = Object.fromEntries(out.rows.map((r) => [r.code, r]));
    assert.deepStrictEqual([by.E1.status, by.E2.status, by.E3.status], ['ยอดเปลี่ยน', 'ไม่มีในงวดนี้', 'เพิ่มในงวดนี้']);
    assert.strictEqual(by.E1.dNet, 1000);
    assert.match(by.E1.why, /\+1,000\.00/);
  });
  t('cost by company and cost center equals Pay.totals', () => {
    s.pay.settings.costCenters = { 'CMN|X': 'CC-1' };
    const out = R.cost(s, run, (r) => (r.e === 'E1' ? 'CMN' : 'CIL'));
    assert.deepStrictEqual(out.rows.map((r) => [r.company, r.cc, r.n]), [['CIL', '', 1], ['CMN', 'CC-1', 1]]);
    assert.strictEqual(out.summary(out.rows).total.amount, run.totals.cost);
  });
}

console.log('ตัวส่งออกเอกสารหัวบริษัท');
{
  const X = require('../../shared/report-export.js');
  const cols = [{ label: 'ชื่อ', get: (r) => r[0] }, { label: 'จำนวนเงิน', get: (r) => r[1], sum: true, dec: 2 }];
  const spec = { title: 'ทะเบียนเงินเดือน', rows: [['ก', 1000], ['ข', 0]], cols, sign: true, brand: { company: 'บริษัท ก\nบริษัท ข', logos: ['/a.png'], info: [['งวด', 'ก.ย. 2569']], highlight: ['สุทธิ', '1,000.00'] } };
  t('CSV opens with the letterhead and ends with the total row', () => {
    const out = X.csv(spec);
    assert.ok(out.startsWith('\ufeffบริษัท ก · บริษัท ข\r\nทะเบียนเงินเดือน'));
    assert.ok(out.endsWith('รวม,1000'));
  });
  t('print and Excel carry the letterhead; other reports keep the plain layout', () => {
    assert.match(X.html(spec), /class="br"><div class="bh">.*<img src="\/a\.png"/);
    assert.match(X.html(spec), /1,000\.00.*–/);
    const png = new Uint8Array(24); png.set([0, 0, 0, 100, 0, 0, 0, 50], 16);
    const zip = Buffer.from(X.xlsx(spec, [png])).toString('utf8');
    assert.ok(zip.includes('xl/drawings/drawing1.xml') && zip.includes('cx="838200"'));
    const plain = Buffer.from(X.xlsx({ title: 'x', rows: spec.rows, cols }, [png])).toString('utf8');
    assert.ok(!plain.includes('drawing1.xml'));
    assert.ok(!X.html({ title: 'x', rows: spec.rows, cols }).includes('class="br"'));
  });
}

console.log('ชื่อธนาคาร');
t('bank short codes become the Thai name; anything else is kept', () => {
  assert.deepStrictEqual(['SCB', ' scb ', 'ไทยพาณิชย์', 'KBANK', 'ธนาคารอื่น', null].map(Pay.bankName), ['ไทยพาณิชย์', 'ไทยพาณิชย์', 'ไทยพาณิชย์', 'กสิกรไทย', 'ธนาคารอื่น', '']);
});

console.log(`\n${pass} passed`);
