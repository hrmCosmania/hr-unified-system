/* Payroll Full Loop — เอนจินคำนวณเงินเดือน (ไม่มี DOM: ทดสอบด้วย Node ได้)
 *  - เงินได้: เงินเดือน/ค่าแรง, OT แยกอัตรา, ค่ากะดึก, เบี้ยขยัน, เงินได้ประจำ, เงินได้ประจำงวด
 *  - เงินหัก: ขาด/ลาไม่รับค่าจ้าง/สาย/กลับก่อน, ประกันสังคม, กองทุนสำรองเลี้ยงชีพ, ภาษีหัก ณ ที่จ่าย, หักอื่น
 *  - ภาษี: วิธีกรมสรรพากร — เงินได้แน่นอน × 12 ÷ 12, เงินได้ไม่แน่นอนคิดส่วนเพิ่มของภาษีทั้งปี
 */
(function (g) {
  'use strict';
  const PL = (g.PL = g.PL || {});
  const U = PL.U, E = PL.Engine;

  // รายการเงินได้/เงินหัก — sys = ระบบคำนวณเอง, RECUR = ประจำรายเดือนตามข้อมูลพนักงาน, ONCE = ป้อนรายงวด
  const ITEMS = [
    { code: 'BASE', name: 'เงินเดือน / ค่าแรง', kind: 'EARN', sys: true, taxable: true, sso: true, regular: true },
    { code: 'OT', name: 'ค่าล่วงเวลา', kind: 'EARN', sys: true, taxable: true, sso: false, regular: false },
    { code: 'SHIFT', name: 'ค่ากะดึก', kind: 'EARN', sys: true, taxable: true, sso: false, regular: false },
    { code: 'DILIG', name: 'เบี้ยขยัน', kind: 'EARN', sys: true, taxable: true, sso: false, regular: false },
    // ตกเบิก: ส่วนต่างเงินเดือนของงวดที่ปิดไปแล้ว (ปรับอัตราย้อนหลัง) — จ่ายครั้งเดียว คิดภาษีแบบเงินได้ไม่แน่นอน
    { code: 'RETRO', name: 'เงินเดือนตกเบิก', kind: 'EARN', sys: true, taxable: true, sso: false, regular: false },
    { code: 'POS', name: 'ค่าตำแหน่ง', kind: 'EARN', mode: 'RECUR', taxable: true, sso: true, regular: true },
    { code: 'COL', name: 'ค่าครองชีพ', kind: 'EARN', mode: 'RECUR', taxable: true, sso: true, regular: true },
    { code: 'TRAVEL', name: 'ค่าเดินทาง', kind: 'EARN', mode: 'RECUR', taxable: true, sso: false, regular: true },
    { code: 'BONUS', name: 'โบนัส', kind: 'EARN', mode: 'ONCE', taxable: true, sso: false, regular: false },
    { code: 'COMM', name: 'ค่าคอมมิชชั่น', kind: 'EARN', mode: 'ONCE', taxable: true, sso: false, regular: false },
    { code: 'SEV', name: 'ค่าชดเชยเลิกจ้าง', kind: 'EARN', mode: 'ONCE', taxable: false, sso: false, regular: false },
    { code: 'VACPAY', name: 'ค่าพักร้อนคงเหลือ (จ่ายเมื่อออก)', kind: 'EARN', mode: 'ONCE', taxable: true, sso: false, regular: false },
    { code: 'INC', name: 'รายได้อื่น', kind: 'EARN', mode: 'ONCE', taxable: true, sso: false, regular: false },
    { code: 'LOAN', name: 'หักเงินกู้สวัสดิการ', kind: 'DED', mode: 'RECUR' },
    { code: 'STU', name: 'หักเงินกู้ กยศ.', kind: 'DED', mode: 'RECUR' },
    { code: 'ADV', name: 'หักเงินเบิกล่วงหน้า', kind: 'DED', mode: 'ONCE' },
    { code: 'DED', name: 'หักอื่นๆ', kind: 'DED', mode: 'ONCE' },
  ];
  // ค่าตั้งต้นปีภาษี 2569 (ประกันสังคม: เพดานค่าจ้าง 17,500 บาท ตั้งแต่ 1 ม.ค. 2569)
  const DEFAULTS = {
    ssoRate: 5, ssoErRate: 5, ssoMin: 1650, ssoMax: 17500,
    ssoWholeFrom: {}, // { CIL: 'YYYY-MM' } = ปัดค่าจ้างเป็นบาทเต็มก่อนคิดประกันสังคม ตั้งแต่งวดนั้น (ว่าง = คิดจากค่าจ้างจริง)
    expensePct: 50, expenseMax: 100000,
    personal: 60000, spouse: 60000, child: 30000, parent: 30000,
    lifeMax: 100000, healthMax: 25000, pvdMaxPct: 15, pvdMax: 500000,
    brackets: [[150000, 0], [300000, 5], [500000, 10], [750000, 15], [1000000, 20], [2000000, 25], [5000000, 30], [0, 35]],
    nightRate: 60, nightCodes: 'N',
    diligAmount: 500, diligAllowLeave: ['VACATION'],
    // เบี้ยขยันขั้นบันได: '1:300,3:500,6:800' = ครบเดือนที่ 1 ได้ 300 · ต่อเนื่อง 3 เดือนได้ 500 · 6 เดือนขึ้นไปได้ 800 (ว่าง = ใช้ diligAmount เท่ากันทุกเดือน)
    diligTiers: '',
    retroFull: true, // ตกเบิกรวมส่วนต่าง OT และเงินหักขาด/สาย/กลับก่อน (ไม่ใช่แค่เงินเดือน)
    payDay: 0, // 0 = วันสุดท้ายของรอบ
    pvdErMatch: true,
    // วิธีหักภาษีรายเดือน: ANNUAL12 = เงินได้แน่นอน × 12 ÷ 12 · YTD = สะสมจริงตั้งแต่ต้นปี + ประมาณการเดือนที่เหลือ
    taxMethod: 'ANNUAL12',
    // สวิตช์หักภาษี ณ ที่จ่าย: นโยบายบริษัทปัจจุบัน = ไม่หัก/ไม่นำส่ง (false) · เปิดแล้วหักตั้งแต่งวด taxFrom (ว่าง = ทุกงวด)
    // ปิดอยู่ระบบยังคำนวณ "ภาษีที่จะหัก" ไว้ดูประมาณการ (taxEst) แต่ไม่ตัดจากเงินสุทธิ
    taxWithhold: false, taxFrom: '',
    trueUp: true, // งวด ธ.ค. และงวดสุดท้ายของคนที่ลาออก: ปรับภาษีให้เท่าภาษีทั้งปีจริง
    trueUpRefund: true, // หักไว้เกิน → คืนในงวดนั้น (ไม่เกินภาษีที่บริษัทหักไว้ในปี)
    companyTaxId: '', companyBranch: '00000', ssoAccount: '', companyBank: '', companyAccount: '',
  };
  const BANKS = ['กสิกรไทย', 'กรุงเทพ', 'ไทยพาณิชย์', 'กรุงไทย', 'กรุงศรีอยุธยา', 'ทหารไทยธนชาต', 'ออมสิน'];
  const STATUS = {
    NOTIME: { label: 'รอผลบันทึกเวลา', cls: 'off' },
    READY: { label: 'พร้อมคำนวณ', cls: 'info' },
    DRAFT: { label: 'รออนุมัติ', cls: 'warn' },
    STALE: { label: 'ต้องคำนวณใหม่', cls: 'orange' },
    APPROVED: { label: 'ปิดงวดแล้ว', cls: 'ok' },
  };

  const Pay = (PL.Payroll = { ITEMS, DEFAULTS, BANKS, STATUS });

  // ชื่อย่อธนาคารจากไฟล์นำเข้า/ระบบอื่น → ชื่อไทยชุดเดียวกับ BANKS (ชื่อที่ไม่รู้จักคงไว้ตามเดิม)
  const BANK_ALIAS = { SCB: 'ไทยพาณิชย์', KBANK: 'กสิกรไทย', BBL: 'กรุงเทพ', KTB: 'กรุงไทย', BAY: 'กรุงศรีอยุธยา', TTB: 'ทหารไทยธนชาต', TMB: 'ทหารไทยธนชาต', GSB: 'ออมสิน' };
  Pay.bankName = (v) => { const t = String(v == null ? '' : v).trim(); return BANK_ALIAS[t.toUpperCase()] || t; };

  /* ---------------- state ---------------- */
  // extra[pk] = คนที่ดึงกลับเข้ารอบจ่าย (ลาออก/ปิดใช้งานก่อนเริ่มงวด แต่ยังมีเงินค้างจ่าย)
  Pay.base = () => ({ settings: JSON.parse(JSON.stringify(DEFAULTS)), items: ITEMS.map((x) => ({ ...x })), runs: {}, inputs: {}, extra: {}, stamps: {}, configSeq: 0 });
  // regs = เงินได้/เงินหักประจำแบบมีช่วงงวด (ดู Pay.setRecur) · recur = แบบเดิม {รหัส: ยอด} ไม่มีช่วงงวด ยังคิดให้ และย้ายเป็น regs เมื่อแก้
  Pay.profile = () => ({ recur: {}, regs: [], loans: [], sso: true, pvd: 0, dilig: false, taxId: '', bank: '', acct: '', spouse: false, children: 0, parents: 0, life: 0, health: 0, otherDed: 0,
    address: '', // ที่อยู่ผู้ถูกหักภาษี (50 ทวิ / ภ.ง.ด.1ก)
    // เงินได้จากนายจ้างเดิมในปีเดียวกัน (เข้างานระหว่างปี) ใช้กับวิธีสะสมและการปรับปลายปี
    prevYear: '', prevIncome: 0, prevTax: 0, prevSso: 0, prevPvd: 0 });
  Pay.ensure = (s) => {
    const p = (s.pay = s.pay || Pay.base());
    p.settings = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), p.settings);
    p.items = p.items && p.items.length ? p.items : ITEMS.map((x) => ({ ...x }));
    ITEMS.filter((x) => x.sys && !p.items.some((y) => y.code === x.code)).forEach((x) => p.items.unshift({ ...x }));
    ITEMS.filter((x) => (x.code === 'SEV' || x.code === 'VACPAY') && !p.items.some((y) => y.code === x.code)).forEach((x) => p.items.push({ ...x })); // รายการที่เพิ่มภายหลัง
    ['runs', 'inputs', 'extra', 'stamps'].forEach((k) => (p[k] = p[k] || {}));
    p.configSeq = p.configSeq || 0;
    s.employees.forEach((e) => (e.pay = Object.assign(Pay.profile(), e.pay)));
    return p;
  };
  // หักภาษี ณ ที่จ่ายจริงในงวดนี้ไหม (นโยบายบริษัท: เปิด/ปิด + เริ่มตั้งแต่งวดไหน)
  Pay.taxOn = (S, pk) => S.taxWithhold === true && (!S.taxFrom || pk >= S.taxFrom);
  Pay.touch = (s, pk) => {
    const seq = E.bump(s);
    if (pk) s.pay.stamps[pk] = seq;
    else s.pay.configSeq = seq;
  };
  Pay.itemMap = (s) => {
    const m = {};
    s.pay.items.forEach((x) => (m[x.code] = x));
    return m;
  };
  Pay.payDate = (s, pk) => {
    const R = E.range(s, pk), d = +s.pay.settings.payDay;
    if (!d) return R.end;
    const last = U.daysBetween(`${R.end.slice(0, 7)}-01`, R.end).length;
    return `${R.end.slice(0, 7)}-${U.pad(Math.min(d, last))}`;
  };

  /* ---------------- ภาษีเงินได้บุคคลธรรมดา ---------------- */
  Pay.pit = (net, brackets) => {
    let tax = 0, prev = 0;
    for (const [cap, rate] of brackets) {
      const top = cap ? cap : Infinity;
      if (net > prev) tax += (Math.min(net, top) - prev) * (rate / 100);
      prev = top;
      if (net <= top) break;
    }
    return tax;
  };
  // ภาษีหัก ณ ที่จ่ายรายเดือน: regular × 12 คิดภาษีทั้งปี ÷ 12 + ภาษีส่วนเพิ่มของเงินได้ไม่แน่นอน
  // ค่าลดหย่อนทั้งปี (ประกันสังคมและกองทุนฯ เป็นยอดทั้งปี)
  Pay.allowances = (S, prof, ssoAnnual, pvdAnnual, income) => {
    const life = Math.min(+prof.life || 0, S.lifeMax);
    const health = Math.min(+prof.health || 0, S.healthMax, Math.max(0, S.lifeMax - life));
    const pvd = Math.min(pvdAnnual, income * (S.pvdMaxPct / 100), S.pvdMax);
    return S.personal + (prof.spouse ? S.spouse : 0) + (+prof.children || 0) * S.child + (+prof.parents || 0) * S.parent +
      life + health + ssoAnnual + pvd + (+prof.otherDed || 0);
  };
  Pay.netIncome = (S, income, allowances) => Math.max(0, income - Math.min(income * (S.expensePct / 100), S.expenseMax) - allowances);

  Pay.withholding = (S, prof, regular, irregular, ssoMonthly, pvdMonthly) => {
    const annualReg = Math.max(0, regular) * 12;
    const allowances = Pay.allowances(S, prof, ssoMonthly * 12, pvdMonthly * 12, annualReg);
    const netOf = (income) => Pay.netIncome(S, income, allowances);
    const regNet = netOf(annualReg);
    const regTax = Pay.pit(regNet, S.brackets);
    const irr = Math.max(0, irregular);
    const irrTax = irr ? Pay.pit(netOf(annualReg + irr), S.brackets) - regTax : 0;
    return { method: 'ANNUAL12', annualReg, allowances, regNet, regTax, monthly: regTax / 12, irrTax, tax: U.r2(regTax / 12 + irrTax) };
  };

  // วิธีสะสม (YTD) และการปรับปลายปี (true-up)
  //  o = { left: จำนวนเดือนที่เหลือหลังงวดนี้ (0 = ปรับปลายปี), prior: ยอดสะสมก่อนงวดนี้ (รวมนายจ้างเดิม), regular, irregular, sso, pvd }
  //  ประมาณการทั้งปี = สะสม + เงินได้แน่นอน × (เดือนที่เหลือ + 1) → ภาษีทั้งปี − ภาษีที่หักแล้ว เฉลี่ยเดือนที่เหลือ
  //  เงินได้ไม่แน่นอน: หักภาษีส่วนเพิ่มทั้งก้อนในเดือนที่จ่าย · left = 0: ภาษีทั้งปีจริง − ภาษีที่หักแล้ว (ติดลบได้ = หักไว้เกิน)
  Pay.withholdingYTD = (S, prof, o) => {
    const left = Math.max(0, o.left | 0), k = left + 1, P = o.prior;
    const reg = Math.max(0, o.regular), irr = Math.max(0, o.irregular);
    const incA = P.income + reg * k;
    const allowances = Pay.allowances(S, prof, P.sso + o.sso * k, P.pvd + o.pvd * k, incA + irr);
    const netA = Pay.netIncome(S, incA, allowances), netB = Pay.netIncome(S, incA + irr, allowances);
    const taxA = Pay.pit(netA, S.brackets), taxB = Pay.pit(netB, S.brackets);
    const irrTax = taxB - taxA;
    const regPart = left ? Math.max(0, (taxA - P.tax) / k) : taxA - P.tax;
    return {
      method: left ? 'YTD' : 'TRUEUP', left, annualIncome: U.r2(incA + irr), allowances, regNet: netA, annualNet: netB,
      regTax: taxA, annualTax: U.r2(taxB), priorTax: U.r2(P.tax), irrTax, tax: U.r2(regPart + irrTax),
    };
  };

  // ยอดสะสมของปีภาษีก่อนงวด pk (เฉพาะงวดที่ปิดแล้ว) + เงินได้จากนายจ้างเดิม
  Pay.prior = (s, pk, emp) => {
    const y = pk.slice(0, 4);
    const t = { income: 0, tax: 0, sso: 0, pvd: 0, ownTax: 0, months: 0, prevIncome: 0, prevTax: 0, pending: [] };
    for (const [k, run] of Object.entries(s.pay.runs)) {
      if (k.slice(0, 4) !== y || k >= pk) continue;
      const r = run.rows.find((x) => x.e === emp.id);
      if (!r) continue;
      if (run.status !== 'APPROVED') {
        t.pending.push(k);
        continue;
      }
      t.income += r.taxIncome;
      t.tax += r.tax;
      t.sso += r.sso;
      t.pvd += r.pvd;
      t.months++;
    }
    t.ownTax = t.tax;
    const p = emp.pay || {};
    if (p.prevYear && String(p.prevYear) === y) {
      t.prevIncome = +p.prevIncome || 0;
      t.prevTax = +p.prevTax || 0;
      t.income += t.prevIncome;
      t.tax += t.prevTax;
      t.sso += +p.prevSso || 0;
      t.pvd += +p.prevPvd || 0;
    }
    ['income', 'tax', 'sso', 'pvd', 'ownTax', 'prevIncome', 'prevTax'].forEach((k) => (t[k] = U.r2(t[k])));
    return t;
  };

  /* ---------------- เงินกู้ / เบี้ยขยันขั้นบันได / ค่าชดเชย-พักร้อนเมื่อออก ---------------- */
  // ยอดที่หักไปแล้วจากงวดที่ปิด (อนุมัติ) ก่อนงวดนี้ + ยอดตั้งต้นที่หักไปก่อนใช้ระบบ (paid0)
  Pay.loanPaid = (s, pk, empId, loanId) => {
    let t = 0;
    for (const [k, run] of Object.entries(s.pay.runs)) {
      if (k >= pk || run.status !== 'APPROVED') continue;
      const r = run.rows.find((x) => x.e === empId);
      if (r) for (const d of r.deductions || []) if (d.loanId === loanId) t += d.amount;
    }
    return U.r2(t);
  };
  // สถานะเงินกู้ ณ งวด pk: due = ยอดที่หักงวดนี้ (ไม่เกินคงเหลือ), left = คงเหลือก่อนหักงวดนี้
  Pay.loanState = (s, pk, emp, ln) => {
    const paid = U.r2((+ln.paid0 || 0) + Pay.loanPaid(s, pk, emp.id, ln.id));
    const left = Math.max(0, U.r2((+ln.principal || 0) - paid));
    const on = !ln.stopped && (!ln.from || pk >= ln.from) && (!ln.to || pk <= ln.to);
    const due = on ? Math.min(left, U.r2(+ln.perPeriod || 0)) : 0;
    return { paid, left, due, done: left <= 0, on };
  };
  Pay.parseTiers = (txt) => String(txt || '').split(/[,\s;]+/).map((t) => t.split(':')).filter((a) => a.length === 2 && +a[0] > 0 && +a[1] >= 0).map((a) => ({ months: +a[0], amount: +a[1] })).sort((a, b) => a.months - b.months);
  // เบี้ยขยันขั้นบันได: นับเดือนต่อเนื่องที่ได้เบี้ยขยันในงวดที่ปิดแล้วติดกันก่อนงวดนี้ + งวดนี้
  Pay.diligAmount = (s, pk, emp) => {
    const S = s.pay.settings, tiers = Pay.parseTiers(S.diligTiers);
    if (!tiers.length) return { amount: +S.diligAmount || 0, streak: 1, tiered: false };
    let streak = 1;
    const prev = Object.keys(s.pay.runs).filter((k) => k < pk).sort().reverse();
    for (const k of prev) {
      const run = s.pay.runs[k];
      const r = run.status === 'APPROVED' && run.rows.find((x) => x.e === emp.id);
      if (!r || !r.dilig) break;
      streak++;
    }
    let amount = 0;
    for (const t of tiers) if (streak >= t.months) amount = t.amount;
    return { amount, streak, tiered: true };
  };
  // อายุงานเป็นวัน ณ วันที่ end
  const svcDays = (emp, end) => (emp.start ? Math.max(0, U.dnum(end) - U.dnum(emp.start)) : 0);
  // ค่าชดเชยตาม พ.ร.บ.คุ้มครองแรงงาน ม.118: 120 วัน=30 · 1 ปี=90 · 3 ปี=180 · 6 ปี=240 · 10 ปี=300 · 20 ปี=400 (วันค่าจ้างล่าสุด)
  Pay.severanceDays = (emp, end) => {
    const d = svcDays(emp, end), y = d / 365.25;
    return d < 120 ? 0 : y < 1 ? 30 : y < 3 ? 90 : y < 6 ? 180 : y < 10 ? 240 : y < 20 ? 300 : 400;
  };
  // พักร้อนคงเหลือ (วัน) = สิทธิ์ต่อปี − ใช้ไปแล้วในปีของงวดนี้ (นับจากผลคำนวณทุกงวดของปีนั้น)
  Pay.vacationLeft = (s, pk, emp, code) => {
    code = code || 'VACATION';
    const lt = s.leaveTypes.find((l) => l.code === code);
    const quota = lt ? +lt.quota || 0 : 0;
    const y = pk.slice(0, 4);
    let used = 0;
    for (const [k, P] of Object.entries(s.periods)) {
      if (k.slice(0, 4) !== y || !P.calc) continue;
      for (const r of P.calc) if (r.e === emp.id && r.leave) for (const [t, v] of E.leaveParts(r)) if (t === code) used += v;
    }
    return { quota, used, left: Math.max(0, U.r2(quota - used)) };
  };
  // ข้อเสนอจ่ายเมื่อออกงาน: ค่าชดเชย (กรณีเลิกจ้าง) และพักร้อนคงเหลือ — ผู้ใช้ยืนยันก่อนเพิ่มเป็นรายการประจำงวด
  Pay.exitPay = (s, pk, emp, o) => {
    o = o || {};
    const end = emp.end || E.range(s, pk).end;
    const perDay = emp.payType === 'D' ? E.rateOn(emp, end) : E.rateOn(emp, end) / (+s.settings.monthDivisor || 30);
    const sevDays = o.dismissed ? Pay.severanceDays(emp, end) : 0;
    const vac = Pay.vacationLeft(s, pk, emp, o.vacCode);
    return { end, perDay: U.r2(perDay), sevDays, sev: U.r2(sevDays * perDay), vac, vacPay: U.r2(vac.left * perDay), svcYears: U.r2(svcDays(emp, end) / 365.25) };
  };

  /* ---------------- คำนวณรายคน ---------------- */
  Pay.nights = (s, pk, empId, codes) => {
    const P = s.periods[pk];
    const set = new Set(String(codes || '').split(/[,\s]+/).filter(Boolean));
    if (!P || !P.calc || !set.size) return 0;
    return P.calc.filter((r) => r.e === empId && r.type === 'WORK' && set.has(r.code) && (r.in != null || r.out != null) && r.leave < 1).length;
  };
  // คิดภาษีหรือไม่: เงินได้ = ค่าตั้งต้นคิดภาษี (ยกเว้นตั้งไม่คิด) · เงินหัก = ค่าตั้งต้นหักหลังภาษี (ยกเว้นตั้งให้หักก่อนภาษี)
  Pay.itemTaxable = (it) => (it && it.kind === 'DED' ? it.taxable === true : !it || it.taxable !== false);
  Pay.inputTaxable = (inp, it) => (typeof inp.taxable === 'boolean' ? inp.taxable : Pay.itemTaxable(it));

  Pay.calcEmployee = (s, pk, tp, inputs, items) => {
    const S = s.pay.settings, emp = tp.emp, x = tp.x;
    const prof = Object.assign(Pay.profile(), emp.pay);
    const earn = [], ded = [];
    const mny = E.moneyFn(s.settings, emp, pk); // ปัดบาทเต็มทีละรายการเมื่อเปิดใช้ (ยกเว้นเงินกู้ที่มียอดคงเหลือ)
    const add = (arr, code, amount, name, extra) => {
      amount = (extra && extra.loanId ? U.r2 : mny)(+amount || 0);
      if (!amount) return;
      const it = items[code] || {};
      arr.push(Object.assign({ code, name: name || it.name || code, amount, taxable: Pay.itemTaxable(it), sso: !!it.sso || code === 'RETRO', regular: !!it.regular }, extra));
    };
    add(earn, 'BASE', tp.base, Pay.baseLabel(emp, tp));
    for (const rt of tp.retro || []) add(earn, 'RETRO', rt.amount, `${rt.amount < 0 ? 'ปรับลดเงินเดือนจ่ายเกิน' : 'เงินเดือนตกเบิก'} งวด ${U.fmtPeriodShort(rt.pk)}`, { retroPk: rt.pk });
    [['ot1', 1], ['ot15', 1.5], ['ot2', 2], ['ot3', 3]].forEach(([k, rate]) => {
      if (x[k]) add(earn, 'OT', tp.otBy ? tp.otBy[k] : (x[k] / 60) * rate * (tp.hourlyOt != null ? tp.hourlyOt : tp.hourlyRaw != null ? tp.hourlyRaw : tp.hourly), `ค่าล่วงเวลา ${rate} เท่า (${U.hrs(x[k])} ชม.)${tp.otFirst ? ' · อัตราต้นงวด' : ''}`, { hours: x[k] / 60, rate });
    });
    const nights = Pay.nights(s, pk, emp.id, S.nightCodes);
    if (nights && +S.nightRate) add(earn, 'SHIFT', nights * S.nightRate, `ค่ากะดึก ${nights} คืน × ${U.num(S.nightRate)}`);
    const allowLeave = new Set(S.diligAllowLeave || []);
    const breakingLeave = Object.entries(x.leave).reduce((t, [lt, v]) => t + (allowLeave.has(lt) ? 0 : v), 0);
    const off = !!tp.offCycle; // จ่ายเฉพาะเงินค้าง: ไม่มีเบี้ยขยันและรายการประจำเดือน
    const dilig = !off && !!prof.dilig && !x.lateCnt && !x.earlyCnt && !x.absent && !x.inc && !breakingLeave;
    if (dilig) {
      const dl = Pay.diligAmount(s, pk, emp);
      if (dl.amount) add(earn, 'DILIG', dl.amount, dl.streak > 1 || dl.tiered ? `เบี้ยขยัน (ต่อเนื่อง ${dl.streak} เดือน)` : undefined);
    }
    // รายการเดียวกันที่คีย์ไว้ในงวดนี้ ใช้แทนยอดประจำ (ไม่จ่าย/หักซ้ำสองครั้ง)
    const keyed = new Set(inputs.map((i) => i.code));
    for (const r of off ? [] : Pay.recurOn(prof, pk)) {
      const it = items[r.code];
      if (it && !it.sys && !keyed.has(r.code)) add(it.kind === 'DED' ? ded : earn, r.code, r.amount, undefined, { recur: true });
    }
    // รายการประจำงวด: เลือกคิด/ไม่คิดภาษีรายบรรทัดได้ (ไม่ระบุ = ตามค่าของรายการ)
    // หมายเหตุของรายการ (ที่มา/เหตุผลที่ HR จด) เก็บแยกใน note — ไม่ต่อท้ายชื่อ จึงไม่ขึ้นบนสลิป
    for (const inp of inputs) {
      const it = items[inp.code];
      if (!it || it.sys) continue;
      const tx = Pay.inputTaxable(inp, it);
      const flag = tx === Pay.itemTaxable(it) ? '' : it.kind === 'DED' ? (tx ? ' · หักก่อนภาษี' : ' · หักหลังภาษี') : tx ? ' · คิดภาษี' : ' · ไม่คิดภาษี';
      add(it.kind === 'DED' ? ded : earn, inp.code, inp.amount, it.name + flag, { input: inp.id, taxable: tx, note: inp.note || undefined });
    }
    // เงินกู้/กยศ. แบบมีตารางผ่อน: หักงวดละ perPeriod จนยอดคงเหลือหมด แล้วหยุดเอง
    if (!off) {
      for (const ln of prof.loans || []) {
        const st = Pay.loanState(s, pk, emp, ln);
        if (st.due > 0) add(ded, ln.type === 'STU' ? 'STU' : 'LOAN', st.due, `${ln.name || (ln.type === 'STU' ? 'กยศ.' : 'เงินกู้')} (คงเหลือหลังหัก ${U.num(st.left - st.due, 2)})`, { loanId: ln.id });
      }
    }
    // หักตามเวลา (ลดฐานเงินได้ ประกันสังคม และภาษี)
    const time = [];
    const addT = (code, amount, name) => (amount = mny(amount)) && time.push({ code, name, amount, time: true });
    addT('ABS', tp.dAbsent, `หักขาดงาน ${U.num(x.absent, x.absent % 1 ? 1 : 0)} วัน`);
    addT('UNP', tp.dUnpaid, `หักลาไม่รับค่าจ้าง ${U.num(tp.unpaid, tp.unpaid % 1 ? 1 : 0)} วัน`);
    addT('LATE', tp.dLate, `หักมาสาย ${x.lateMin} นาที`);
    addT('EARLY', tp.dEarly, `หักกลับก่อน ${x.earlyMin} นาที`);
    const timeDed = U.r2(U.sum(time, (t) => t.amount));
    const gross = U.r2(U.sum(earn, (e) => e.amount));

    // ประกันสังคม (ปัดเศษตามระเบียบ: ≥ 50 สตางค์ปัดขึ้น)
    // ฐานประกันสังคม = เงินได้ที่นับ − หักขาด/ลาไม่รับค่าจ้าง (ไม่หักค่ามาสาย/กลับก่อน) · เงินเดือนตกเบิกนับรวม
    const ssoTimeDed = U.r2(U.sum(time.filter((t) => t.code !== 'LATE' && t.code !== 'EARLY'), (t) => t.amount));
    const ssoWage = U.r2(U.sum(earn.filter((e) => e.sso), (e) => e.amount) - ssoTimeDed);
    let ssoBase = 0, sso = 0, ssoEr = 0;
    if (prof.sso !== false && ssoWage > 0) {
      const wage = E.onFrom(S.ssoWholeFrom, emp, pk) ? Math.round(ssoWage) : ssoWage;
      ssoBase = Math.min(Math.max(wage, S.ssoMin), S.ssoMax);
      sso = Math.round((ssoBase * S.ssoRate) / 100);
      ssoEr = Math.round((ssoBase * S.ssoErRate) / 100);
    }
    // กองทุนสำรองเลี้ยงชีพ: % ของเงินเดือน (รายวัน: % ของค่าแรงที่ได้รับ)
    const pvdBasis = emp.payType === 'D' ? Math.max(0, tp.base - timeDed) : +tp.base;
    const pvd = +prof.pvd ? U.r2((pvdBasis * prof.pvd) / 100) : 0;
    const pvdEr = S.pvdErMatch ? pvd : 0;

    // ภาษีหัก ณ ที่จ่าย
    //  เงินได้ "ไม่คิดภาษี" ไม่นับเป็นเงินได้พึงประเมิน (ไม่อยู่ใน ภ.ง.ด.1 / 50 ทวิ / ภ.ง.ด.1ก)
    //  เงินหัก "คิดภาษี" (หักก่อนภาษี) ลดเงินได้พึงประเมิน: ประจำทุกเดือน → ลดเงินได้แน่นอน · รายงวด → ลดเงินได้ไม่แน่นอนก่อน
    const taxable = earn.filter((e) => e.taxable);
    const taxDedRecur = U.sum(ded.filter((d) => d.taxable && d.recur), (d) => d.amount);
    const taxDedOnce = U.sum(ded.filter((d) => d.taxable && !d.recur), (d) => d.amount);
    let regular = U.sum(taxable.filter((e) => e.regular), (e) => e.amount) - timeDed - taxDedRecur;
    let irregular = U.sum(taxable.filter((e) => !e.regular), (e) => e.amount) - taxDedOnce;
    if (irregular < 0) {
      regular += irregular;
      irregular = 0;
    }
    const nonTaxEarn = U.r2(U.sum(earn.filter((e) => !e.taxable), (e) => e.amount));
    const taxDed = U.r2(taxDedRecur + taxDedOnce);
    const month = +pk.slice(5, 7);
    const final = !!emp.end && emp.end <= E.range(s, pk).end; // งวดสุดท้ายของคนที่พ้นสภาพ
    const trueUp = S.trueUp !== false && (month === 12 || final || off);
    const prior = Pay.prior(s, pk, emp);
    // จ่ายเฉพาะเงินค้าง: ไม่มีเงินเดือนงวดต่อไปแล้ว จึงคิดจากเงินได้รวมทั้งปีเสมอ (ไม่คูณ 12)
    const w = S.taxMethod === 'YTD' || trueUp || off
      ? Pay.withholdingYTD(S, prof, { left: trueUp || off ? 0 : 12 - month, prior, regular, irregular, sso, pvd })
      : Pay.withholding(S, prof, regular, irregular, sso, pvd);
    let tax = w.tax;
    if (tax < 0) tax = trueUp && S.trueUpRefund !== false ? Math.max(tax, -prior.ownTax) : 0;
    tax = U.r2(tax) || 0;
    const taxEst = tax; // ภาษีที่ควรหักตามสูตร (ใช้ดูประมาณการ แม้ยังไม่เปิดหักจริง)
    if (!Pay.taxOn(S, pk)) tax = 0;
    const taxIncome = U.r2(Math.max(0, regular + irregular));

    const other = U.r2(U.sum(ded, (d) => d.amount));
    const statutory = [];
    if (sso) statutory.push({ code: 'SSO', name: `ประกันสังคม ${S.ssoRate}%`, amount: sso });
    if (pvd) statutory.push({ code: 'PVD', name: `กองทุนสำรองเลี้ยงชีพ ${prof.pvd}%`, amount: pvd });
    if (tax) statutory.push({ code: 'TAX', name: tax < 0 ? 'คืนภาษีที่หักไว้เกิน (ปรับปลายปี)' : trueUp ? 'ภาษีหัก ณ ที่จ่าย (ปรับปลายปี)' : 'ภาษีหัก ณ ที่จ่าย', amount: tax });
    const deductions = time.concat(statutory, ded);
    const totalDed = U.r2(timeDed + sso + pvd + tax + other);
    const net = U.r2(gross - totalDed);
    return {
      e: emp.id, code: emp.code, name: emp.name, dept: emp.dept, position: emp.position || '', payType: emp.payType, salary: E.rateOn(emp, E.range(s, pk).end), // อัตรา ณ สิ้นงวด (ไม่ใช่อัตราที่คีย์ล่วงหน้า)
      perDay: tp.perDay, hourly: tp.hourly, payDays: tp.payDays, base: U.r2(+tp.base || 0),
      prorate: tp.prorate || null, rateChanged: !!tp.rateChanged, start: emp.start || '', end: emp.end || '',
      retro: (tp.retro || []).map((r) => ({ pk: r.pk, amount: r.amount })),
      earn, deductions, gross, timeDed, ssoWage, ssoBase, sso, ssoEr, pvd, pvdEr, tax, taxEst, taxIncome, nonTaxEarn, taxDed, other, totalDed, net,
      otPay: U.r2(U.sum(earn.filter((e) => e.code === 'OT'), (e) => e.amount)), nights, dilig,
      taxCalc: {
        method: w.method, pending: prior.pending, regular: U.r2(regular), irregular: U.r2(irregular), nonTaxEarn, taxDed, allowances: U.r2(w.allowances), annualNet: U.r2(w.regNet), annualTax: U.r2(w.regTax), irrTax: U.r2(w.irrTax),
        ...(w.method !== 'ANNUAL12' ? { left: w.left, annualIncome: w.annualIncome, annualTaxAll: w.annualTax, priorIncome: prior.income, priorTax: prior.tax, prevIncome: prior.prevIncome, prevTax: prior.prevTax } : {}),
      },
      time: { sched: x.sched, present: x.present, absent: x.absent, lateCnt: x.lateCnt, lateMin: x.lateMin, earlyMin: x.earlyMin, leaveDays: x.leaveDays, ot: x.ot },
      bank: Pay.bankName(prof.bank), acct: prof.acct, taxId: prof.taxId,
      ...(off ? { offCycle: true, priorMonths: prior.months + (prior.prevIncome ? 1 : 0) } : {}),
    };
  };

  /* ---------------- รายชื่อรอบจ่าย ---------------- */
  // ในงวดตามปกติ = ยังทำงาน เข้าใหม่ หรือออกระหว่าง/หลังงวด (E.activeIn) · extra = ดึงกลับมาจ่ายเงินค้าง
  Pay.members = (s, pk) => {
    const R = E.range(s, pk);
    const out = [];
    const seen = new Set();
    for (const emp of s.employees) {
      if (!E.activeIn(emp, R)) continue;
      seen.add(emp.id);
      const type = emp.end && emp.end <= R.end ? 'LEAVER' : emp.start && emp.start > R.start ? 'NEW' : 'NORMAL';
      out.push({ emp, type });
    }
    for (const x of (s.pay.extra || {})[pk] || []) {
      const emp = s.employees.find((e) => e.id === x.e);
      if (!emp || seen.has(emp.id)) continue;
      seen.add(emp.id);
      out.push({ emp, type: 'EXTRA', extra: x });
    }
    return out;
  };
  // ดึงกลับได้: ไม่อยู่ในงวดตามปกติ และเริ่มงานมาแล้วก่อนสิ้นงวด
  Pay.canAddExtra = (s, pk, emp) => {
    const R = E.range(s, pk);
    return !E.activeIn(emp, R) && !(emp.start && emp.start > R.end);
  };
  Pay.addExtra = (s, pk, empId, reason, by) => {
    const emp = s.employees.find((e) => e.id === empId);
    if (!emp || !Pay.canAddExtra(s, pk, emp)) return false;
    const list = (s.pay.extra[pk] = s.pay.extra[pk] || []);
    if (!list.some((x) => x.e === empId)) {
      list.push({ e: empId, reason: reason || '', by: by || '', at: U.nowISO() });
      Pay.touch(s, pk);
    }
    return true;
  };
  // เอาออกจากรอบจ่าย พร้อมรายการประจำงวดของคนนั้น (ไม่ให้เหลือเงินค้างที่ไม่มีคนรับ)
  Pay.removeExtra = (s, pk, empId) => {
    s.pay.extra[pk] = (s.pay.extra[pk] || []).filter((x) => x.e !== empId);
    s.pay.inputs[pk] = (s.pay.inputs[pk] || []).filter((x) => x.e !== empId);
    Pay.touch(s, pk);
  };
  // รายการประจำงวดของคนที่ไม่อยู่ในรายชื่อ (ids = รายชื่อที่จ่ายจริง)
  Pay.unpaidInputs = (s, pk, ids) => {
    const set = ids || new Set(Pay.members(s, pk).map((m) => m.emp.id));
    return (s.pay.inputs[pk] || []).filter((i) => !set.has(i.e));
  };

  Pay.baseLabel = (emp, tp) => {
    if (emp.payType === 'D') return `ค่าแรง ${U.num(tp.payDays, tp.payDays % 1 ? 1 : 0)} วัน` + (tp.rateChanged ? ' (มีปรับอัตราในงวด)' : ` × ${U.money(tp.perDay)}`);
    let t = 'เงินเดือน';
    const p = tp.prorate;
    if (p) t += ` ตามสัดส่วน ${p.days}/${p.by === 'DIV' ? p.div : p.total} วัน`;
    if (tp.rateChanged && tp.segs) t += ` (${tp.segs.map((g) => `${U.num(g.rate)} × ${g.days} วัน`).join(' + ')})`;
    return t;
  };

  /* ---------------- ตกเบิก (ปรับอัตราย้อนหลังไปยังงวดที่ปิดแล้ว) ---------------- */
  // เทียบฐานเงินเดือนที่ควรได้ตามประวัติอัตราปัจจุบัน กับที่จ่ายจริงในงวดที่ปิดแล้ว
  // นับเฉพาะงวดที่มีการบันทึกปรับอัตรา "หลัง" ปิดงวด และหักส่วนที่จ่ายตกเบิกไปแล้วในงวดอื่น
  // (ครอบคลุมเงินเดือน/ค่าแรงพื้นฐาน ไม่รวมส่วนต่าง OT และเงินหักตามเวลา)
  Pay.retro = (s, pk, emp) => {
    const hist = emp.rates || [];
    if (!hist.length) return [];
    const runs = Object.entries(s.pay.runs).filter(([, r]) => r.status === 'APPROVED');
    const out = [];
    for (const [k, run] of runs) {
      if (k >= pk) continue;
      const row = run.rows.find((r) => r.e === emp.id);
      if (!row) continue;
      const R = E.range(s, k);
      if (!hist.some((h) => h.from <= R.end && (!run.approvedAt || !h.at || h.at > run.approvedAt))) continue;
      const paid = row.base != null ? row.base : U.sum(row.earn.filter((x) => x.code === 'BASE'), (x) => x.amount);
      let settled = 0;
      for (const [k2, run2] of runs) {
        if (k2 === pk) continue;
        const r2 = run2.rows.find((r) => r.e === emp.id);
        ((r2 && r2.retro) || []).forEach((x) => x.pk === k && (settled += x.amount));
      }
      let diff = U.r2(E.payBase(s, k, emp).base - paid - settled);
      // ตกเบิกเต็ม: รวมส่วนต่าง OT และเงินหักขาด/สาย/กลับก่อน ที่เปลี่ยนไปตามอัตราใหม่
      if (s.pay.settings.retroFull !== false) {
        const tp = E.payroll(s, k).find((t) => t.emp.id === emp.id);
        if (tp) {
          const paidOt = row.otPay != null ? row.otPay : U.sum(row.earn.filter((x) => x.code === 'OT'), (x) => x.amount);
          const paidTd = row.timeDed != null ? row.timeDed : 0;
          diff = U.r2(diff + (tp.otPay - paidOt) - (tp.dAbsent + tp.dUnpaid + tp.dLate + tp.dEarly - paidTd));
        }
      }
      if (Math.abs(diff) >= 0.01) out.push({ pk: k, amount: diff });
    }
    return out.sort((a, b) => a.pk.localeCompare(b.pk));
  };
  // บันทึกปรับอัตราค่าจ้าง มีผลตั้งแต่วันที่ from (ถ้าย้อนไปงวดที่ปิดแล้ว จะเกิดตกเบิกในงวดถัดไปที่คำนวณ)
  Pay.setRate = (emp, salary, from, note) => {
    salary = +salary || 0;
    const old = E.rateOn(emp, U.addDays(from, -1));
    emp.rates = (emp.rates || []).filter((h) => h.from !== from);
    emp.rates.push({ from, old, salary, at: U.nowISO(), note: note || '' });
    emp.rates.sort((a, b) => a.from.localeCompare(b.from));
    // อัตราของวันหลังจาก from ที่บันทึกไว้แล้ว ให้ old ต่อเนื่องกัน
    for (let i = 1; i < emp.rates.length; i++) emp.rates[i].old = emp.rates[i - 1].salary;
    emp.salary = emp.rates[emp.rates.length - 1].salary;
    return emp;
  };

  // อัตราแรกยังแก้ตัวเลขตรงๆ ได้ไหม: ยังไม่มีเงินเดือน หรือมีอัตราเดียวและยังไม่เคยจ่ายในงวดที่ปิดแล้ว
  Pay.firstRate = (s, emp) => {
    const h = emp.rates || [];
    if (!(+emp.salary) && !h.length) return true;
    if (h.length > 1 || (h.length && +h[0].old)) return false;
    return !Object.values(s.pay.runs || {}).some((r) => r.status === 'APPROVED' && r.rows.some((x) => x.e === emp.id));
  };
  // อัตราแรกใช้กับทุกวันตั้งแต่เริ่มงาน ไม่สร้างประวัติการปรับ (แบบเดียวกับนำเข้าจาก Excel)
  Pay.setFirstRate = (emp, salary) => {
    emp.salary = +salary || 0;
    if ((emp.rates || []).length) emp.rates[0].salary = emp.salary;
  };

  /* ---------------- ปรับเงินเดือนผ่านทดลองงาน ---------------- */
  // วันแรกหลังครบทดลองงาน = วันเริ่มงาน + จำนวนวันทดลองงาน (120 วัน: เริ่ม 1 ส.ค. → ครบวันที่ 28 พ.ย. → อัตราใหม่ 29 พ.ย.)
  Pay.PROBATION_NOTE = 'ผ่านทดลองงาน';
  Pay.probationFrom = (emp, days) => (emp.start ? U.addDays(emp.start, +days || 120) : '');
  Pay.probationPlan = (s, emp, salary, from) => Pay.ratePlan(s, emp, salary, from, { note: Pay.PROBATION_NOTE });

  /* ---------------- คีย์ปรับเงินเดือน (ทุกกรณี) ---------------- */
  // อัตราใหม่จากวิธีคีย์: SET = ใส่อัตราใหม่ · AMT = เพิ่ม/ลดเป็นบาท · PCT = เพิ่ม/ลดเป็น %
  Pay.raiseTo = (old, mode, val) => {
    const v = String(val == null ? '' : val).trim() === '' ? NaN : +val;
    if (!Number.isFinite(v)) return 0;
    return U.r2(mode === 'AMT' ? old + v : mode === 'PCT' ? old * (1 + v / 100) : v);
  };
  // ลองคำนวณก่อนบันทึก (ไม่แก้ข้อมูลจริง) → { error } หรือ { old, pk, base, segs, retro… }
  // allowLater = ให้แทรกก่อนอัตราที่มีผลทีหลังได้ (อัตราทีหลังคงเดิม)
  Pay.ratePlan = (s, emp, salary, from, { note = '', allowLater = false } = {}) => {
    salary = +salary || 0;
    if (!from) return { error: 'กรุณาระบุวันที่อัตราใหม่มีผล' };
    if (emp.start && from < emp.start) return { error: 'วันที่มีผลอยู่ก่อนวันเริ่มงาน' };
    if (emp.end && from > emp.end) return { error: 'วันที่มีผลอยู่หลังวันทำงานวันสุดท้าย' };
    const later = (emp.rates || []).find((h) => h.from > from);
    if (later && !allowLater) return { error: `มีอัตรา ${U.num(later.salary)} ที่มีผลหลังจากวันนี้แล้ว (${U.fmtDate(later.from)}) — ถ้าต้องแก้ย้อนหลัง ให้คีย์ในตารางของเมนู ปรับเงินเดือน` };
    const old = E.rateOn(emp, U.addDays(from, -1));
    if (!old) return { error: 'พนักงานคนนี้ยังไม่มีเงินเดือนเดิมในระบบ — ใส่ครั้งแรกที่ ตั้งค่าเงินเดือน > ข้อมูลเงินเดือนพนักงาน ก่อน' };
    const pk = E.periodOf(s, from), dup = (emp.rates || []).find((h) => h.from === from);
    const out = { old, pk, dup: dup || null, later: later || null, done: (emp.rates || []).some((h) => h.note === Pay.PROBATION_NOTE) };
    if (!(salary > 0)) return Object.assign(out, { error: 'กรุณาใส่เงินเดือนใหม่' });
    if (salary === E.rateOn(emp, from)) return Object.assign(out, { error: 'เงินเดือนใหม่เท่ากับอัตราที่มีอยู่แล้ว' });
    const next = Pay.setRate(JSON.parse(JSON.stringify(emp)), salary, from, note);
    const pb = E.payBase(s, pk, next);
    out.base = pb.base;
    // เงินต่อช่วง: ช่วงสุดท้าย = ยอดรวม − ช่วงก่อนหน้า เพื่อให้รวมกันตรงยอดเสมอ
    const div = pb.prorate && pb.prorate.by === 'DIV' ? pb.prorate.div : E.range(s, pk).days.length;
    let left = pb.base;
    out.segs = pb.segs.map((g, i) => {
      const amount = i === pb.segs.length - 1 ? U.r2(left) : U.r2((g.rate * g.days) / div);
      left -= amount;
      return Object.assign({}, g, { amount });
    });
    out.closed = Object.entries(s.pay.runs).filter(([k, r]) => k >= pk && r.status === 'APPROVED' && r.rows.some((x) => x.e === emp.id)).map(([k]) => k).sort();
    out.retro = U.r2(U.sum(out.closed, (k) => E.payBase(s, k, next).base - E.payBase(s, k, emp).base));
    return out;
  };

  // ยกเลิกรายการปรับอัตราได้ไหม: '' = ได้ · ข้อความ = เหตุผลที่ไม่ได้ (จ่ายไปแล้วในงวดที่ปิด / เป็นอัตราตั้งต้น)
  Pay.rateLock = (s, emp, h) => {
    const i = (emp.rates || []).indexOf(h);
    if (i < 0) return 'ไม่พบรายการนี้แล้ว';
    if (i === 0 && !(+h.old > 0)) return 'เป็นอัตราแรกของพนักงาน ยกเลิกไม่ได้';
    const pk = E.periodOf(s, h.from);
    const paid = Object.entries(s.pay.runs).find(([k, r]) => k >= pk && r.status === 'APPROVED' && (!r.approvedAt || !h.at || r.approvedAt >= h.at) && r.rows.some((x) => x.e === emp.id));
    return paid ? `จ่ายในงวด ${U.fmtPeriodShort(paid[0])} ที่ปิดแล้ว — ถ้าต้องแก้ ให้คีย์ปรับรายการใหม่` : '';
  };
  Pay.removeRate = (s, emp, h) => {
    const why = Pay.rateLock(s, emp, h);
    if (why) return why;
    const list = emp.rates, i = list.indexOf(h), first = +list[0].old || 0;
    list.splice(i, 1);
    list.forEach((x, k) => (x.old = k ? list[k - 1].salary : first));
    emp.salary = list.length ? list[list.length - 1].salary : first;
    return '';
  };

  /* ---------------- เงินได้ / เงินหักประจำ (ยอดตามช่วงงวด) ----------------
     regs = [{ id, code, amount, from, to, note, at, by }] · from/to เป็นงวด 'YYYY-MM' (ว่าง = ไม่จำกัด)
     ทุกการแก้ = "ตั้งยอดของช่วงงวด" ด้วย Pay.setRecur: เปลี่ยนยอด หยุด (ยอด 0) งดบางงวด (0 เฉพาะงวดนั้น)
     ช่วงของรายการเดียวกันจึงไม่ทับกัน และยอดของงวดที่ปิดแล้วไม่ถูกแก้ */
  Pay.pkAdd = (pk, n) => {
    const m = +pk.slice(0, 4) * 12 + +pk.slice(5, 7) - 1 + n;
    return `${Math.floor(m / 12)}-${U.pad((m % 12) + 1)}`;
  };
  Pay.recurAll = (prof) =>
    ((prof && prof.regs) || []).concat(Object.entries((prof && prof.recur) || {}).filter(([, v]) => +v > 0).map(([code, v]) => ({ id: 'old:' + code, code, amount: +v, from: '', to: '', note: '' })));
  const covers = (r, pk) => (!r.from || r.from <= pk) && (!r.to || r.to >= pk);
  Pay.recurOn = (prof, pk) => Pay.recurAll(prof).filter((r) => +r.amount > 0 && covers(r, pk));
  /** ข้อความช่วงงวด */
  Pay.recurSpan = (r) => (r.from && r.from === r.to ? `เฉพาะ ${U.fmtPeriodShort(r.from)}` : `${r.from ? `ตั้งแต่ ${U.fmtPeriodShort(r.from)}` : 'ทุกงวด'}${r.to ? ` ถึง ${U.fmtPeriodShort(r.to)}` : r.from ? ' ไม่มีกำหนด' : ''}`);
  /** งวดแรกที่ยังแก้ได้ = งวดถัดจากงวดล่าสุดที่ปิดแล้ว ('' = ยังไม่เคยปิดงวด) */
  Pay.firstOpen = (s) => {
    const last = Object.entries(s.pay.runs).filter(([, r]) => r.status === 'APPROVED').map(([k]) => k).sort().pop();
    return last ? Pay.pkAdd(last, 1) : '';
  };
  /** ลองตั้งยอดก่อนบันทึก (ไม่แก้ข้อมูลจริง) → { error } หรือ { old, amount, regs, keyed, loan, rest } */
  Pay.recurPlan = (s, emp, r) => {
    const it = Pay.itemMap(s)[r.code], raw = String(r.amount == null ? '' : r.amount).trim();
    const from = r.from || '', to = r.to || '', PK = /^\d{4}-(0[1-9]|1[0-2])$/;
    const same = Pay.recurAll(emp.pay).filter((x) => x.code === r.code);
    if (!it || it.sys || (it.mode !== 'RECUR' && !same.length)) return { error: 'กรุณาเลือกรายการ' };
    if (!PK.test(from)) return { error: 'กรุณาระบุงวดเริ่ม' };
    const out = { item: it, old: U.sum(same.filter((x) => covers(x, from)), (x) => +x.amount) };
    const bad = (error) => Object.assign(out, { error });
    if (to && !PK.test(to)) return bad('งวดสุดท้ายไม่ถูกต้อง');
    if (to && to < from) return bad('งวดสุดท้ายอยู่ก่อนงวดเริ่ม');
    const open = Pay.firstOpen(s);
    if (open && from < open) return bad(`งวด ${U.fmtPeriodShort(from)} ปิดไปแล้ว เริ่มได้ตั้งแต่งวด ${U.fmtPeriodShort(open)}`);
    if (emp.end && emp.end < E.range(s, from).start) return bad(`ออกงานแล้ว ${U.fmtDate(emp.end)}`);
    if (raw === '' || !Number.isFinite(+raw) || +raw < 0) return bad('กรุณาใส่จำนวนเงิน');
    const amount = (out.amount = U.r2(+raw));
    // ช่วงเดิมที่ถูกทับ: เหลือส่วนก่อนและส่วนหลังไว้ตามเดิม
    const hit = same.filter((x) => (!x.to || x.to >= from) && (!to || !x.from || x.from <= to));
    if (!amount && !hit.length) return bad('ไม่มียอดประจำในช่วงนี้ให้หยุด');
    if (hit.some((x) => +x.amount === amount && covers(x, from) && (!x.to || (to && x.to >= to)))) return bad('ยอดเท่ากับที่ตั้งไว้แล้ว');
    const kept = [];
    same.forEach((x) => {
      if (!hit.includes(x)) return kept.push(x);
      if (!x.from || x.from < from) kept.push({ ...x, to: Pay.pkAdd(from, -1) });
      if (to && (!x.to || x.to > to)) kept.push({ ...x, id: x.id + '+' + to, from: Pay.pkAdd(to, 1) });
    });
    if (amount) kept.push({ id: 'new', code: r.code, amount, from, to, note: String(r.note || '').trim() });
    out.regs = kept.sort((a, b) => a.from.localeCompare(b.from));
    out.rest = to ? U.sum(out.regs.filter((x) => covers(x, Pay.pkAdd(to, 1))), (x) => +x.amount) : 0; // ยอดหลังจบช่วงนี้
    out.keyed = Object.keys(s.pay.inputs).filter((k) => k >= from && (!to || k <= to) && s.pay.inputs[k].some((i) => i.e === emp.id && i.code === r.code)).sort();
    out.loan = !!amount && ((emp.pay || {}).loans || []).some((l) => (l.type === 'STU' ? 'STU' : 'LOAN') === r.code && !l.stopped && Pay.loanState(s, from, emp, l).left > 0);
    return out;
  };
  /** บันทึกตาม recurPlan · คืนข้อความผิดพลาด ('' = สำเร็จ) */
  Pay.setRecur = (s, emp, r, by) => {
    const p = Pay.recurPlan(s, emp, r);
    if (p.error) return p.error;
    const at = U.nowISO(), pay = (emp.pay = Object.assign(Pay.profile(), emp.pay));
    const uid = () => 'RG' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const known = new Set((pay.regs || []).map((x) => x.id));
    pay.regs = (pay.regs || []).filter((x) => x.code !== r.code)
      .concat(p.regs.map((x) => (known.has(x.id) ? x : { ...x, id: uid(), at, by: by || '' })));
    pay.recur = Object.assign({}, pay.recur);
    delete pay.recur[r.code];
    return '';
  };

  /* ---------------- รันงวดเงินเดือน ---------------- */
  Pay.status = (s, pk) => {
    const P = s.periods[pk];
    const run = s.pay.runs[pk] || null;
    const last = P && P.transfers.length ? P.transfers[P.transfers.length - 1] : null;
    const timeReady = !!(P && P.locked && P.calc && last && last.seq === P.calcSeq);
    const approved = !!run && run.status === 'APPROVED';
    const stale = !!run && !approved && (!P || run.timeSeq !== P.calcSeq || run.seq < Math.max(s.pay.stamps[pk] || 0, s.pay.configSeq || 0));
    const key = approved ? 'APPROVED' : !timeReady ? 'NOTIME' : !run ? 'READY' : stale ? 'STALE' : 'DRAFT';
    return { run, timeReady, approved, stale, key, ...STATUS[key] };
  };
  Pay.run = (s, pk) => {
    const P = s.periods[pk];
    const items = Pay.itemMap(s);
    const inputs = s.pay.inputs[pk] || [];
    const R = E.range(s, pk);
    const rows = E.payroll(s, pk)
      .filter((tp) => E.activeIn(tp.emp, R))
      .map((tp) => Pay.calcEmployee(s, pk, Object.assign(tp, { retro: Pay.retro(s, pk, tp.emp) }), inputs.filter((i) => i.e === tp.emp.id), items));
    // คนที่ดึงกลับ: ไม่มีผลเวลา จ่ายเฉพาะรายการประจำงวดและตกเบิก
    for (const { emp, type } of Pay.members(s, pk)) {
      if (type !== 'EXTRA') continue;
      const tp = { emp, x: E.zeroSummary(emp.id), offCycle: true, base: 0, hourly: 0, perDay: 0, payDays: emp.payType === 'D' ? 0 : null,
        dAbsent: 0, dUnpaid: 0, dLate: 0, dEarly: 0, unpaid: 0, retro: Pay.retro(s, pk, emp) };
      const row = Pay.calcEmployee(s, pk, tp, inputs.filter((i) => i.e === emp.id), items);
      if (row.earn.length || row.deductions.length) rows.push(row);
    }
    const prev = s.pay.runs[pk];
    const run = {
      pk, seq: E.bump(s), at: U.nowISO(), by: s.user.name, timeSeq: P ? P.calcSeq : 0, status: 'DRAFT',
      payDate: (prev && prev.payDate) || Pay.payDate(s, pk), rows, totals: Pay.totals(rows),
      essPreview: !!(prev && prev.essPreview), // HR เปิดให้พนักงานดูสลิปร่างในแอพพนักงานก่อนปิดงวด
    };
    s.pay.runs[pk] = run;
    return run;
  };
  Pay.totals = (rows) => {
    const t = { n: rows.length };
    ['gross', 'otPay', 'timeDed', 'sso', 'ssoEr', 'pvd', 'pvdEr', 'tax', 'taxIncome', 'other', 'totalDed', 'net'].forEach((k) => (t[k] = U.r2(U.sum(rows, (r) => r[k]))));
    t.cost = U.r2(t.gross - t.timeDed + t.ssoEr + t.pvdEr);
    t.negative = rows.filter((r) => r.net < 0).length;
    return t;
  };

  /* ---------------- รายงานรายละเอียด / สรุปสำหรับฝ่ายบัญชี ---------------- */
  const TIME_DED = { ABS: 'หักขาดงาน', UNP: 'หักลาไม่รับค่าจ้าง', LATE: 'หักมาสาย', EARLY: 'หักกลับก่อน' };
  const STAT = { SSO: 'ประกันสังคม', PVD: 'กองทุนสำรองเลี้ยงชีพ', TAX: 'ภาษีหัก ณ ที่จ่าย' };
  // ผังบัญชีตั้งต้น (แก้ได้ที่ ตั้งค่าเงินเดือน > อัตรา) — รายการเงินได้/เงินหักกำหนดรหัสบัญชีเองได้ที่ตัวรายการ
  Pay.ACCOUNTS = {
    EXP: ['5110', 'เงินเดือนและค่าจ้าง'],
    OT: ['5120', 'ค่าล่วงเวลา'],
    ALLOW: ['5130', 'สวัสดิการและค่าตอบแทนอื่น'],
    BONUS: ['5140', 'โบนัสและค่านายหน้า'],
    SSO_ER: ['5150', 'เงินสมทบประกันสังคม (ส่วนนายจ้าง)'],
    PVD_ER: ['5160', 'เงินสมทบกองทุนสำรองเลี้ยงชีพ (ส่วนนายจ้าง)'],
    TAX_PAY: ['2130', 'ภาษีเงินได้หัก ณ ที่จ่ายค้างจ่าย (ภ.ง.ด.1)'],
    SSO_PAY: ['2140', 'เงินประกันสังคมค้างจ่าย'],
    PVD_PAY: ['2150', 'เงินกองทุนสำรองเลี้ยงชีพค้างจ่าย'],
    DED: ['2160', 'เงินหักพนักงานรอนำส่ง/ลูกหนี้พนักงาน'],
    NET_PAY: ['2110', 'เงินเดือนค้างจ่าย'],
  };
  // บัญชีตั้งต้นของรายการ (ถ้ารายการไม่ได้ระบุรหัสบัญชีเอง)
  const ITEM_ACCT = { BASE: 'EXP', RETRO: 'EXP', OT: 'OT', BONUS: 'BONUS', COMM: 'BONUS' };
  Pay.accounts = (s) => {
    const m = {};
    const own = (s.pay.settings && s.pay.settings.accounts) || {};
    for (const [k, [code, name]] of Object.entries(Pay.ACCOUNTS)) m[k] = { code: (own[k] && own[k].code) || code, name: (own[k] && own[k].name) || name };
    return m;
  };

  // คอลัมน์ของรายงานรายละเอียด: เฉพาะรายการที่มีในงวด เรียงตามลำดับในตั้งค่า
  // all = true: แสดงทุกรายการที่ตั้งไว้ในระบบ (รายงานรายละเอียด) แม้งวดนี้ไม่มีตัวเลข
  Pay.detailColumns = (s, run, all) => {
    const items = s.pay.items, seen = { EARN: new Set(), DED: new Set(), TIME: new Set(), STAT: new Set() };
    if (all) {
      items.forEach((x) => (x.kind === 'DED' ? seen.DED : seen.EARN).add(x.code));
      Object.keys(TIME_DED).forEach((c) => seen.TIME.add(c));
      Object.keys(STAT).forEach((c) => seen.STAT.add(c));
    }
    for (const r of run.rows) {
      r.earn.forEach((e) => seen.EARN.add(e.code));
      r.deductions.forEach((d) => (d.time ? seen.TIME : STAT[d.code] ? seen.STAT : seen.DED).add(d.code));
    }
    const name = (c) => (items.find((x) => x.code === c) || {}).name || c;
    const order = (set) => [...set].sort((a, b) => {
      const ia = items.findIndex((x) => x.code === a), ib = items.findIndex((x) => x.code === b);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
    return {
      earn: order(seen.EARN).map((c) => ({ code: c, name: name(c) })),
      time: Object.keys(TIME_DED).filter((c) => seen.TIME.has(c)).map((c) => ({ code: c, name: TIME_DED[c] })),
      stat: Object.keys(STAT).filter((c) => seen.STAT.has(c)).map((c) => ({ code: c, name: STAT[c] })),
      ded: order(seen.DED).map((c) => ({ code: c, name: name(c) })),
    };
  };
  // ยอดรายคนตามรหัส (รวมหลายบรรทัดรหัสเดียวกัน เช่น OT หลายอัตรา)
  Pay.byCode = (r) => {
    const m = {};
    for (const x of r.earn) m['E:' + x.code] = U.r2((m['E:' + x.code] || 0) + x.amount);
    for (const x of r.deductions) m['D:' + x.code] = U.r2((m['D:' + x.code] || 0) + x.amount);
    return m;
  };

  // สรุปสำหรับฝ่ายบัญชี: ยอดตามรายการ + รายการบันทึกบัญชี (Dr = Cr) + ยอดที่ต้องจ่าย/นำส่ง
  Pay.accountingSummary = (s, run) => {
    const A = Pay.accounts(s), items = Pay.itemMap(s), T = run.totals;
    const cols = Pay.detailColumns(s, run);
    const sumCode = (kind, code) => U.r2(U.sum(run.rows, (r) => Pay.byCode(r)[kind + code] || 0));
    const earn = cols.earn.map((c) => ({ ...c, amount: sumCode('E:', c.code), n: run.rows.filter((r) => Pay.byCode(r)['E:' + c.code]).length, taxable: c.code === 'BASE' || Pay.itemTaxable(items[c.code]) }));
    const time = cols.time.map((c) => ({ ...c, amount: sumCode('D:', c.code) }));
    const ded = cols.ded.map((c) => ({ ...c, amount: sumCode('D:', c.code), n: run.rows.filter((r) => Pay.byCode(r)['D:' + c.code]).length }));
    const acctOf = (code, kind) => {
      const it = items[code] || {};
      if (it.acct) return { code: it.acct, name: it.acctName || it.name || code };
      const key = kind === 'DED' ? 'DED' : ITEM_ACCT[code] || (it.sys ? 'EXP' : 'ALLOW');
      return A[key];
    };
    // รวมบรรทัดบัญชีเดียวกัน
    const lines = [];
    const post = (acct, dr, cr, memo) => {
      if (!U.r2(dr) && !U.r2(cr)) return;
      let l = lines.find((x) => x.code === acct.code && x.name === acct.name);
      if (!l) lines.push((l = { code: acct.code, name: acct.name, dr: 0, cr: 0, memo: [] }));
      l.dr = U.r2(l.dr + dr);
      l.cr = U.r2(l.cr + cr);
      if (memo && !l.memo.includes(memo)) l.memo.push(memo);
    };
    earn.forEach((e) => post(acctOf(e.code, 'EARN'), e.amount, 0, e.name));
    time.forEach((t) => post(acctOf('BASE', 'EARN'), 0, t.amount, t.name)); // หักขาด/สาย ลดค่าใช้จ่ายเงินเดือน
    post(A.SSO_ER, T.ssoEr, 0);
    post(A.PVD_ER, T.pvdEr, 0);
    post(A.TAX_PAY, 0, T.tax);
    post(A.SSO_PAY, 0, U.r2(T.sso + T.ssoEr), `ลูกจ้าง ${U.money(T.sso)} + นายจ้าง ${U.money(T.ssoEr)}`);
    post(A.PVD_PAY, 0, U.r2(T.pvd + T.pvdEr), `ลูกจ้าง ${U.money(T.pvd)} + นายจ้าง ${U.money(T.pvdEr)}`);
    ded.forEach((d) => post(acctOf(d.code, 'DED'), 0, d.amount, d.name));
    post(A.NET_PAY, 0, T.net, 'จ่ายสุทธิพนักงาน');
    // ยอดติดลบ (เช่น คืนภาษีปลายปี) ย้ายข้าง
    for (const l of lines) {
      const v = U.r2(l.dr - l.cr);
      l.dr = v > 0 ? v : 0;
      l.cr = v < 0 ? -v : 0;
    }
    const dr = U.r2(U.sum(lines, (l) => l.dr)), cr = U.r2(U.sum(lines, (l) => l.cr));
    // การจ่ายเงิน
    const pay = run.rows.filter((r) => r.net > 0);
    const banks = {};
    pay.filter((r) => r.acct).forEach((r) => {
      const b = (banks[r.bank || '-'] = banks[r.bank || '-'] || { n: 0, amount: 0 });
      b.n++;
      b.amount = U.r2(b.amount + r.net);
    });
    const cash = pay.filter((r) => !r.acct);
    // ตามแผนก (ศูนย์ต้นทุน)
    const depts = {};
    run.rows.forEach((r) => {
      const d = (depts[r.dept] = depts[r.dept] || { dept: r.dept, n: 0, gross: 0, timeDed: 0, ssoEr: 0, pvdEr: 0, cost: 0, net: 0 });
      d.n++;
      ['gross', 'timeDed', 'ssoEr', 'pvdEr', 'net'].forEach((k) => (d[k] = U.r2(d[k] + r[k])));
      d.cost = U.r2(d.gross - d.timeDed + d.ssoEr + d.pvdEr);
    });
    return {
      earn, time, ded, totals: T, lines, dr, cr, balanced: Math.abs(dr - cr) < 0.005,
      banks, bankTotal: U.r2(U.sum(Object.values(banks), (b) => b.amount)), cash: { n: cash.length, amount: U.r2(U.sum(cash, (r) => r.net)) },
      depts: Object.values(depts).sort((a, b) => a.dept.localeCompare(b.dept)),
      remit: [
        { what: 'ภาษีหัก ณ ที่จ่าย (ภ.ง.ด.1)', amount: T.tax, due: `${U.periodShift(run.payDate.slice(0, 7), 1)}-07`, note: 'ยื่นออนไลน์ขยายถึงวันที่ 15' },
        { what: 'เงินสมทบประกันสังคม (สปส.1-10)', amount: U.r2(T.sso + T.ssoEr), due: `${U.periodShift(run.pk, 1)}-15` },
        { what: 'กองทุนสำรองเลี้ยงชีพ', amount: U.r2(T.pvd + T.pvdEr), due: '', note: 'ตามกำหนดของกองทุน' },
      ].filter((x) => x.amount),
    };
  };

  // คนที่แสดงในหน้าข้อมูลเงินเดือน: พนักงานปัจจุบัน + คนลาออกที่ยังมีวันทำงานในงวดที่เลือก (ต้องจ่ายงวดสุดท้าย)
  Pay.setupStaff = (s, pk) => {
    const R = E.range(s, pk);
    return s.employees.filter((e) => e.active !== false || E.activeIn(e, R));
  };
  // แถวที่ไม่มีอัตราค่าจ้าง → ค่าแรง OT และเงินหักเป็น 0 ทั้งหมด (ไม่รวมคนที่ดึงกลับมาจ่ายเฉพาะเงินค้าง) · คนลาออกในงวดขึ้นก่อน
  Pay.noRate = (s, pk, rows) => {
    const R = E.range(s, pk), emp = (r) => s.employees.find((e) => e.id === r.e) || {};
    const leaver = (r) => !!emp(r).end && emp(r).end <= R.end;
    return rows
      .filter((r) => !r.offCycle && !(+r.base > 0) && !(E.rateOn(emp(r), leaver(r) ? emp(r).end : R.end) > 0))
      .map((r) => ({ e: r.e, code: r.code, leaver: leaver(r) }))
      .sort((a, b) => b.leaver - a.leaver || String(a.code).localeCompare(String(b.code)));
  };

  // ตรวจความพร้อมก่อนอนุมัติ
  Pay.checks = (s, pk) => {
    const st = Pay.status(s, pk), run = st.run;
    const out = [];
    const add = (ok, level, label, detail, link) => out.push({ ok, level, label, detail, link });
    add(st.timeReady || st.approved, 'error', 'ได้รับผลบันทึกเวลาแล้ว (ขั้นตอนที่ 7)', st.timeReady || st.approved ? 'ส่งและล็อกรอบแล้ว' : 'ยังไม่ได้ส่งผลบันทึกเวลา', 'export');
    add(!!run && !st.stale, 'error', 'คำนวณเงินเดือนเป็นปัจจุบัน', !run ? 'ยังไม่ได้คำนวณ' : st.stale ? 'มีการเปลี่ยนแปลงหลังคำนวณ' : 'เป็นปัจจุบัน', 'payroll');
    if (run) {
      const neg = run.rows.filter((r) => r.net < 0);
      add(!neg.length, 'error', 'ไม่มีเงินได้สุทธิติดลบ', neg.length ? `${neg.length} คน: ${neg.slice(0, 3).map((r) => r.code).join(', ')}` : 'ทุกคนสุทธิ ≥ 0', 'payroll');
      // เงินของคนที่ไม่อยู่ในทะเบียนจะไม่ถูกจ่าย — ต้องแก้ก่อนปิดงวด
      const whole = s.pay.runs[pk] || run; // run อาจเป็นมุมมองเฉพาะบริษัท
      const inRun = new Set(whole.rows.map((r) => r.e));
      const codeOf = (id) => (s.employees.find((e) => e.id === id) || {}).code || id;
      const some = (ids) => `${ids.slice(0, 5).map(codeOf).join(', ')}${ids.length > 5 ? ' …' : ''}`;
      const lost = [...new Set(Pay.unpaidInputs(s, pk, inRun).map((i) => i.e))];
      add(!lost.length, 'error', 'รายการประจำงวดถูกจ่ายครบทุกคน', lost.length ? `${lost.length} คนมีรายการแต่ไม่อยู่ในทะเบียน จะไม่ได้รับเงิน: ${some(lost)} — เพิ่มเข้ารอบที่ "รายชื่อรอบจ่าย" แล้วคำนวณใหม่ หรือลบรายการ` : 'ครบ', 'roster');
      const noTime = Pay.members(s, pk).filter((m) => m.type !== 'EXTRA' && !inRun.has(m.emp.id)).map((m) => m.emp.id);
      if (noTime.length) add(false, 'warn', 'พนักงานในงวดแต่ไม่มีผลเวลา จึงไม่อยู่ในทะเบียน', `${noTime.length} คน: ${some(noTime)}`, 'roster');
      const noYtd = whole.rows.filter((r) => r.offCycle && !r.priorMonths && (s.employees.find((e) => e.id === r.e) || {}).end >= `${pk.slice(0, 4)}-01-01`);
      if (noYtd.length) add(false, 'warn', 'คนที่ดึงกลับไม่มียอดสะสมของปีนี้ในระบบ', `ภาษีคิดจากเงินก้อนนี้อย่างเดียว ควรตรวจก่อนจ่าย: ${some(noYtd.map((r) => r.e))}`, 'payroll');
      // เตือนอย่างเดียว ไม่ห้ามปิดงวด: บางคนตั้งใจไม่จ่ายผ่านระบบ (เช่น ผู้บริหาร พาร์ตไทม์)
      const noRate = Pay.noRate(s, pk, run.rows);
      add(!noRate.length, 'warn', 'มีอัตราเงินเดือนครบทุกคน', noRate.length ? `เงินเดือนเป็น 0 จำนวน ${noRate.length} คน จะไม่ได้ค่าจ้างงวดนี้: ${noRate.map((x) => x.code + (x.leaver ? ' (ลาออก)' : '')).join(', ')} — ถ้าต้องจ่าย ให้ใส่เงินเดือนแล้วคำนวณใหม่` : 'ครบทุกคน', 'paysetup');
      const noBank = run.rows.filter((r) => r.net > 0 && (!r.bank || !r.acct));
      add(!noBank.length, 'warn', 'มีบัญชีธนาคารครบ', noBank.length ? `ไม่มีบัญชี ${noBank.length} คน` : 'ครบทุกคน', 'paysetup');
      const noTax = run.rows.filter((r) => (r.tax > 0 || r.sso > 0) && !r.taxId);
      add(!noTax.length, 'warn', 'มีเลขประจำตัวผู้เสียภาษีครบ', noTax.length ? `ไม่มีเลข ${noTax.length} คน` : 'ครบทุกคน', 'paysetup');
      const badTax = run.rows.filter((r) => r.taxId && !U.taxIdValid(r.taxId));
      add(!badTax.length, 'warn', 'เลขประจำตัวผู้เสียภาษีถูกต้อง (หลักตรวจสอบ)', badTax.length ? `ไม่ถูกต้อง ${badTax.length} คน: ${badTax.slice(0, 3).map((r) => r.code).join(', ')}` : 'ถูกต้องทุกคน', 'paysetup');
      const co = s.pay.settings.companyTaxId;
      add(!!co && U.taxIdValid(co), 'warn', 'ข้อมูลนายจ้างครบ (เลขผู้เสียภาษีบริษัท)', !co ? 'ยังไม่ได้กรอก — ตั้งค่าเงินเดือน > อัตรา' : U.taxIdValid(co) ? 'ถูกต้อง' : 'หลักตรวจสอบไม่ถูกต้อง', 'paysetup');
      const pend = [...new Set(run.rows.flatMap((r) => (r.taxCalc && r.taxCalc.pending) || []))].sort();
      if (pend.length) add(false, 'warn', 'งวดก่อนหน้าในปีเดียวกันปิดครบ', `ภาษีสะสม/ปรับปลายปีไม่นับงวดที่ยังไม่ปิด: ${pend.map(U.fmtPeriodShort).join(', ')}`, 'payroll');
      const tu = run.rows.filter((r) => r.taxCalc && r.taxCalc.method === 'TRUEUP');
      if (tu.length) {
        const refund = tu.filter((r) => r.tax < 0);
        add(true, 'info', 'ปรับภาษีปลายปี (true-up)', `${tu.length} คน${refund.length ? ` · คืนภาษี ${refund.length} คน รวม ${U.money(-U.sum(refund, (r) => r.tax))} บาท` : ''}`, 'payroll');
      }
      const prorated = run.rows.filter((r) => r.prorate);
      const retro = run.rows.filter((r) => r.retro && r.retro.length);
      if (prorated.length || retro.length)
        add(true, 'info', 'เข้า-ออกระหว่างงวด / ตกเบิก', [prorated.length ? `ตามสัดส่วนวัน ${prorated.length} คน (${prorated.slice(0, 3).map((r) => r.code).join(', ')})` : '', retro.length ? `ตกเบิก ${retro.length} คน` : ''].filter(Boolean).join(' · '), 'payroll');
    }
    return { checks: out, errors: out.filter((c) => !c.ok && c.level === 'error').length, warns: out.filter((c) => !c.ok && c.level === 'warn').length, st };
  };

  /* ---------------- สะสมทั้งปี ---------------- */
  // รวมงวดที่ปิดแล้วในปีเดียวกันก่อนหน้า + งวดนี้ (แม้ยังไม่อนุมัติ)
  Pay.ytd = (s, empId, pk) => {
    const y = pk.slice(0, 4);
    const t = { gross: 0, taxIncome: 0, tax: 0, sso: 0, pvd: 0, net: 0, months: 0 };
    for (const [k, run] of Object.entries(s.pay.runs)) {
      if (k.slice(0, 4) !== y || k > pk || (k !== pk && run.status !== 'APPROVED')) continue;
      const r = run.rows.find((x) => x.e === empId);
      if (!r) continue;
      ['gross', 'taxIncome', 'tax', 'sso', 'pvd', 'net'].forEach((f) => (t[f] += r[f]));
      t.months++;
    }
    Object.keys(t).forEach((k) => (t[k] = U.r2(t[k])));
    return t;
  };
  Pay.yearSummary = (s, year) => {
    const by = {};
    const runs = Object.entries(s.pay.runs).filter(([k, r]) => k.slice(0, 4) === String(year) && r.status === 'APPROVED').sort();
    for (const [k, run] of runs) {
      for (const r of run.rows) {
        const x = (by[r.e] = by[r.e] || { e: r.e, code: r.code, name: r.name, dept: r.dept, taxId: r.taxId, months: [], gross: 0, taxIncome: 0, tax: 0, sso: 0, pvd: 0, net: 0 });
        x.months.push(k);
        ['gross', 'taxIncome', 'tax', 'sso', 'pvd', 'net'].forEach((f) => (x[f] = U.r2(x[f] + r[f])));
      }
    }
    return { periods: runs.map(([k]) => k), rows: Object.values(by) };
  };

  /* ---------------- จำนวนเงินเป็นตัวอักษร ---------------- */
  const DIG = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const POS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
  const readInt = (n, higher) => {
    if (n >= 1e6) {
      const rest = n % 1e6;
      return readInt(Math.floor(n / 1e6), higher) + 'ล้าน' + (rest ? readInt(rest, true) : '');
    }
    const str = String(n);
    let out = '';
    for (let i = 0; i < str.length; i++) {
      const d = +str[i], p = str.length - i - 1;
      if (!d) continue;
      if (p === 1 && d === 1) out += 'สิบ';
      else if (p === 1 && d === 2) out += 'ยี่สิบ';
      else if (p === 0 && d === 1 && (str.length > 1 || higher)) out += 'เอ็ด';
      else out += DIG[d] + POS[p];
    }
    return out;
  };
  Pay.bahtText = (amount) => {
    let a = Math.round((+amount || 0) * 100);
    const neg = a < 0;
    a = Math.abs(a);
    const baht = Math.floor(a / 100), satang = a % 100;
    let t = baht ? readInt(baht) + 'บาท' : satang ? '' : 'ศูนย์บาท';
    t += satang ? readInt(satang) + 'สตางค์' : 'ถ้วน';
    return (neg ? 'ลบ' : '') + t;
  };
  Pay.maskAcct = (a) => (a ? String(a).replace(/\d(?=[\d-]{4})/g, '•') : '');
})(typeof window !== 'undefined' ? window : globalThis);
