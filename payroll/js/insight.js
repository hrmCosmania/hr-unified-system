/* ตัวเลขของ Dashboard เงินเดือน: อ่านจากทะเบียนเงินเดือนที่คำนวณแล้ว (กรองตามบริษัทผ่าน Pay.status) ไม่เขียนข้อมูล */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, Pay = PL.Payroll;
  const I = (PL.Insight = {});
  const sum = (rows, f) => U.r2(U.sum(rows, f));
  const codeSum = (r, codes) => U.sum(r.earn.filter((x) => codes.includes(x.code)), (x) => x.amount);
  const BASE = ['BASE', 'RETRO'], VAR = ['BONUS', 'COMM'];

  // ต้นทุนนายจ้างต่อคน (นิยามเดียวกับ Pay.totals.cost)
  I.costOf = (r) => r.gross - r.timeDed + r.ssoEr + r.pvdEr;
  I.BANDS = [[0, 12000, 'ต่ำกว่า 12,000'], [12000, 15000, '12,000–14,999'], [15000, 20000, '15,000–19,999'], [20000, 30000, '20,000–29,999'], [30000, 50000, '30,000–49,999'], [50000, Infinity, '50,000 ขึ้นไป']];
  I.OT_WEEK_LIMIT = 36 * 60; // กฎกระทรวง: ล่วงเวลา + ทำงานวันหยุด + OT วันหยุด รวมไม่เกิน 36 ชม./สัปดาห์

  const median = (a) => {
    if (!a.length) return 0;
    const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const headline = (rows) => {
    const n = rows.filter((r) => !r.offCycle).length;
    const cost = sum(rows, I.costOf), gross = sum(rows, (r) => r.gross), ot = sum(rows, (r) => r.otPay);
    return {
      n, cost, gross, ot, net: sum(rows, (r) => r.net), timeDed: sum(rows, (r) => r.timeDed),
      perHead: n ? U.r2(cost / n) : 0, otPct: gross ? (ot / gross) * 100 : 0,
      otHours: U.sum(rows, (r) => (r.time && r.time.ot) || 0) / 60,
    };
  };

  /* คน-สัปดาห์ (จ.–อา.) ที่ OT เกินเพดานกฎหมาย — นับเฉพาะวันที่อยู่ในรอบ */
  I.otOverLimit = (calc, ids) => {
    const week = {};
    for (const r of calc || []) {
      if (!ids.has(r.e)) continue;
      const min = r.ot1 + r.ot15 + r.ot2 + r.ot3;
      if (!min) continue;
      const k = r.e + '|' + U.addDays(r.d, -((U.dow(r.d) + 6) % 7));
      week[k] = (week[k] || 0) + min;
    }
    const by = {};
    for (const [k, min] of Object.entries(week)) {
      if (min <= I.OT_WEEK_LIMIT) continue;
      const [e, from] = k.split('|');
      const x = by[e] || (by[e] = { e, weeks: 0, max: 0, from });
      x.weeks++;
      if (min > x.max) Object.assign(x, { max: min, from });
    }
    return Object.values(by).sort((a, b) => b.max - a.max);
  };

  /* รายการหักเงินเดือน: เงินได้รวม − ทุกรายการ = เงินสุทธิพอดี (กยศ. = รายการรหัส STU หรือชื่อมีคำว่า กยศ) */
  I.deductions = (s, rows) => {
    const stu = new Set(['STU', ...((s.pay && s.pay.items) || []).filter((x) => x.kind === 'DED' && /กยศ/.test(x.name)).map((x) => x.code)]);
    const loan = sum(rows, (r) => U.sum(r.deductions.filter((d) => !d.time && stu.has(d.code)), (d) => d.amount));
    return [
      { key: 'gross', label: 'เงินเดือนรวม (Gross Pay)', value: sum(rows, (r) => r.gross) },
      { key: 'sso', label: 'ประกันสังคม (SSO)', value: sum(rows, (r) => r.sso) },
      { key: 'tax', label: 'ภาษีหัก ณ ที่จ่าย', value: sum(rows, (r) => r.tax) },
      { key: 'loan', label: 'กยศ.', value: loan },
      { key: 'time', label: 'หักขาด / ลา / สาย', value: sum(rows, (r) => r.timeDed) },
      { key: 'pvd', label: 'กองทุนสำรองเลี้ยงชีพ', value: sum(rows, (r) => r.pvd) },
      { key: 'other', label: 'อื่น ๆ', value: U.r2(sum(rows, (r) => r.other) - loan) },
      { key: 'net', label: 'เงินเดือนสุทธิ (Net Pay)', value: sum(rows, (r) => r.net) },
    ];
  };

  /* งวดที่ปิดทันวันจ่าย (อนุมัติไม่เกินวันที่จ่าย) — ระบบไม่ได้บันทึกว่าโอนเงินจริงเมื่อไร จึงวัดจากวันปิดงวด */
  I.onTime = (s, pk) => {
    const L = Object.keys(s.pay.runs).filter((k) => k <= pk).sort().slice(-12).map((k) => s.pay.runs[k])
      .filter((r) => r.status === 'APPROVED' && r.approvedAt && r.payDate);
    const day = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`; };
    const ok = L.filter((r) => day(r.approvedAt) <= r.payDate).length;
    return { n: L.length, ok, pct: L.length ? (ok / L.length) * 100 : null };
  };

  /* opt.all = รวมทุกบริษัท (ไม่กรองตามบริษัทที่เลือก) · opt.dept = เฉพาะแผนก */
  I.data = (s, pk, opt = {}) => {
    const deptOf = (r) => r.dept || 'ไม่ระบุแผนก';
    const viewOf = (k) => (s.pay.runs[k] ? (opt.all && PL.Co ? PL.Co.all(() => Pay.status(s, k).run) : Pay.status(s, k).run) : null);
    const runOf = (k) => {
      const v = viewOf(k);
      return v && opt.dept ? { ...v, rows: v.rows.filter((r) => deptOf(r) === opt.dept) } : v;
    };
    const run = runOf(pk);
    if (!run) return null;
    const rows = run.rows, now = headline(rows), R = E.range(s, pk);
    const prevRun = runOf(Pay.pkAdd(pk, -1));
    const prev = prevRun ? headline(prevRun.rows) : null;
    const trend = Object.keys(s.pay.runs).filter((k) => k <= pk).sort().slice(-12)
      .map((k) => ({ pk: k, status: s.pay.runs[k].status, ...headline(runOf(k).rows) }))
      .filter((x) => x.n);

    const inR = (d) => !!d && d >= R.start && d <= R.end;
    const depts = {};
    for (const r of rows) {
      const d = depts[r.dept || 'ไม่ระบุแผนก'] || (depts[r.dept || 'ไม่ระบุแผนก'] = []);
      d.push(r);
    }
    const prevCost = {};
    (prevRun ? prevRun.rows : []).forEach((r) => (prevCost[r.dept || 'ไม่ระบุแผนก'] = (prevCost[r.dept || 'ไม่ระบุแผนก'] || 0) + I.costOf(r)));
    const byDept = Object.entries(depts)
      .map(([dept, list]) => {
        const h = headline(list);
        return { dept, ...h, share: now.cost ? (h.cost / now.cost) * 100 : 0, prevCost: prev ? U.r2(prevCost[dept] || 0) : null };
      })
      .sort((a, b) => b.cost - a.cost);

    // ส่วนประกอบต้นทุน: รวมกันแล้วเท่ากับต้นทุนนายจ้างพอดี
    const base = sum(rows, (r) => codeSum(r, BASE)), ot = now.ot, variable = sum(rows, (r) => codeSum(r, VAR));
    const parts = [
      { label: 'เงินเดือน / ค่าจ้าง', value: base },
      { label: 'ค่าล่วงเวลา', value: ot },
      { label: 'โบนัส / ค่าคอมมิชชั่น', value: variable },
      { label: 'ค่าตอบแทนและสวัสดิการอื่น', value: U.r2(now.gross - base - ot - variable) },
      { label: 'นายจ้างสมทบ ประกันสังคม + กองทุน', value: sum(rows, (r) => r.ssoEr + r.pvdEr) },
    ];

    const salaried = (list) => list.filter((r) => r.payType !== 'D' && !r.offCycle && r.salary > 0);
    const mean = (list) => (list.length ? U.r2(U.sum(list, (r) => r.salary) / list.length) : null);
    const monthly = salaried(rows);
    const bands = I.BANDS.map(([lo, hi, label]) => ({ label, value: monthly.filter((r) => r.salary >= lo && r.salary < hi).length }));

    const ids = new Set(rows.map((r) => r.e)), row = Object.fromEntries(rows.map((r) => [r.e, r]));
    // แผนกทั้งหมด (ไม่กรองแผนก) ใช้กับกราฟวงกลมและตัวเลือกแผนก
    const allRows = viewOf(pk).rows, allCost = {}, allNet = {};
    allRows.forEach((r) => { const d = deptOf(r); allCost[d] = (allCost[d] || 0) + I.costOf(r); allNet[d] = (allNet[d] || 0) + r.net; });
    const deptAll = Object.entries(allCost).map(([dept, cost]) => ({ dept, cost: U.r2(cost), net: U.r2(allNet[dept]) })).sort((a, b) => b.net - a.net);
    const prevDed = prevRun ? I.deductions(s, prevRun.rows) : null;
    const ded = I.deductions(s, rows).map((x, i) => ({ ...x, pct: now.gross ? (x.value / now.gross) * 100 : 0, prev: prevDed ? prevDed[i].value : null }));
    return {
      pk, run, now, prev, trend, byDept, deptAll, ded, onTime: I.onTime(s, pk),
      avgSalary: mean(monthly), prevAvgSalary: prevRun ? mean(salaried(prevRun.rows)) : null,
      topSalary: monthly.slice().sort((a, b) => b.salary - a.salary).slice(0, 5), parts, bands,
      joined: rows.filter((r) => inR(r.start)), left: rows.filter((r) => inR(r.end)),
      daily: rows.filter((r) => r.payType === 'D' && !r.offCycle).length,
      monthlyN: monthly.length, median: median(monthly.map((r) => r.salary)),
      topOt: rows.filter((r) => r.otPay > 0).sort((a, b) => b.otPay - a.otPay).slice(0, 10),
      otOver: I.otOverLimit((s.periods[pk] || {}).calc, ids).map((x) => ({ ...x, row: row[x.e] })),
      negative: rows.filter((r) => r.net < 0),
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
