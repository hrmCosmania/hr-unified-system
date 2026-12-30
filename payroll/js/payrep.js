/* ตัวเลขของรายงานเงินเดือน (อ่านอย่างเดียว) — ทุกรายงานคืน { cols, rows, summary? } ให้หน้าจอและไฟล์ส่งออกใช้ชุดเดียวกัน
 * cols: { k, label, money|num|pct? }  ·  summary(rows) คิดจากแถวที่กรองอยู่ ยอดบนจอจึงตรงกับตารางเสมอ */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, Pay = PL.Payroll;
  const R = (PL.PayRep = {});

  const sum = (rows, f) => U.r2(U.sum(rows, f));
  const text = (k, label) => ({ k, label });
  const money = (k, label) => ({ k, label, money: true });
  const num = (k, label) => ({ k, label, num: true });
  const WHO = [text('code', 'รหัส'), text('name', 'ชื่อ-สกุล'), text('dept', 'แผนก')];
  const who = (r) => ({ e: r.e, code: r.code, name: r.name, dept: r.dept });
  const ITEM_COLS = [text('name', 'รายการ'), num('n', 'จำนวนคน'), money('amount', 'จำนวนเงิน')];
  // เงินเดือน/ค่าจ้าง = ฐานของงวด + ตกเบิกเงินเดือน
  const baseOf = (r) => {
    const m = Pay.byCode(r);
    return U.r2((m['E:BASE'] || 0) + (m['E:RETRO'] || 0));
  };
  const loanOf = (r) => sum(r.deductions.filter((d) => d.code === 'STU' || d.code === 'LOAN'), (d) => d.amount);

  R.register = (s, run) => ({
    cols: [...WHO, text('position', 'ตำแหน่ง'), money('base', 'เงินเดือน / ค่าจ้าง'), money('ot', 'ค่าล่วงเวลา'), money('other', 'เงินได้อื่น'), money('gross', 'รวมเงินได้'), money('ded', 'รวมรายการหัก'), money('net', 'เงินได้สุทธิ'), text('bank', 'ธนาคาร'), text('acct', 'เลขที่บัญชี')],
    rows: run.rows.map((r) => ({ ...who(r), position: r.position || '', base: baseOf(r), ot: r.otPay, other: U.r2(r.gross - baseOf(r) - r.otPay), gross: r.gross, ded: r.totalDed, net: r.net, bank: r.bank || '', acct: r.acct || '' })),
  });

  // side: 'earn' = รายงานรายได้ · 'ded' = รายงานรายการหัก — หนึ่งคอลัมน์ต่อรายการที่มียอดในงวด
  R.itemised = (s, run, side) => {
    const C = Pay.detailColumns(s, run);
    const items = side === 'earn' ? C.earn.map((c) => money('E:' + c.code, c.name)) : [...C.time, ...C.stat, ...C.ded].map((c) => money('D:' + c.code, c.name));
    const total = money('total', side === 'earn' ? 'รวมเงินได้' : 'รวมรายการหัก');
    const rows = run.rows.map((r) => {
      const m = Pay.byCode(r), o = who(r);
      items.forEach((c) => (o[c.k] = m[c.k] || 0));
      o.total = side === 'earn' ? r.gross : r.totalDed;
      return o;
    }).filter((o) => o.total);
    return {
      cols: [...WHO, ...items, total],
      rows,
      summary: (rs) => ({
        cols: ITEM_COLS,
        rows: items.map((c) => ({ name: c.label, n: rs.filter((r) => r[c.k]).length, amount: sum(rs, (r) => r[c.k]) })).filter((x) => x.n),
        total: { name: total.label, n: rs.length, amount: sum(rs, (r) => r.total) },
      }),
    };
  };

  // เงินได้สุทธิ: รวมเงินได้ แล้วหักทีละชั้นจนถึงยอดรับจริง
  const STEPS = [['timeDed', 'หักขาด / ลา / สาย'], ['sso', 'ประกันสังคม'], ['pvd', 'กองทุนสำรองฯ'], ['tax', 'ภาษีหัก ณ ที่จ่าย'], ['loan', 'กยศ. / เงินกู้'], ['other', 'หักอื่น']];
  R.netpay = (s, run) => {
    const rows = run.rows.map((r) => {
      const loan = loanOf(r);
      return { ...who(r), gross: r.gross, timeDed: r.timeDed, sso: r.sso, pvd: r.pvd, tax: r.tax, loan, other: U.r2(r.totalDed - r.timeDed - r.sso - r.pvd - r.tax - loan), net: r.net };
    });
    return {
      cols: [...WHO, money('gross', 'รวมเงินได้ (Gross)'), ...STEPS.map(([k, l]) => money(k, l)), money('net', 'เงินได้สุทธิ (Net)')],
      rows,
      summary: (rs) => {
        let left = sum(rs, (r) => r.gross);
        const out = [{ name: 'รวมเงินได้ (Gross Pay)', amount: left, left }];
        STEPS.forEach(([k, name]) => {
          const v = sum(rs, (r) => r[k]);
          if (!v) return;
          left = U.r2(left - v);
          out.push({ name: 'หัก ' + name.replace(/^หัก\s*/, ''), amount: -v, left });
        });
        return { cols: [text('name', 'ขั้น'), money('amount', 'จำนวนเงิน'), money('left', 'คงเหลือ')], rows: out, total: { name: 'เงินได้สุทธิ (Net Pay)', amount: null, left: sum(rs, (r) => r.net) } };
      },
    };
  };

  // เทียบกับงวดก่อน: ใครเข้า ใครหาย ใครยอดเปลี่ยน และเปลี่ยนเพราะรายการไหน
  R.compare = (s, run, prev) => {
    const names = {};
    [run, prev].forEach((x) => {
      const C = Pay.detailColumns(s, x);
      C.earn.forEach((c) => (names['E:' + c.code] = c.name));
      [...C.time, ...C.stat, ...C.ded].forEach((c) => (names['D:' + c.code] = c.name));
    });
    const index = (x) => Object.fromEntries(x.rows.map((r) => [r.e, r]));
    const A = index(prev), B = index(run);
    const signed = (v) => (v > 0 ? '+' : '−') + U.money(Math.abs(v));
    const rows = [...new Set([...run.rows, ...prev.rows].map((r) => r.e))].map((id) => {
      const a = A[id], b = B[id], ma = a ? Pay.byCode(a) : {}, mb = b ? Pay.byCode(b) : {};
      const moved = Object.keys(names).map((k) => ({ k, d: U.r2((mb[k] || 0) - (ma[k] || 0)) })).filter((x) => x.d).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
      const prevNet = a ? a.net : 0, net = b ? b.net : 0, dNet = U.r2(net - prevNet);
      return {
        ...who(b || a), prevGross: a ? a.gross : 0, gross: b ? b.gross : 0, dGross: U.r2((b ? b.gross : 0) - (a ? a.gross : 0)), prevNet, net, dNet,
        pct: a && b && prevNet ? U.r2((dNet / prevNet) * 100) : null,
        status: !a ? 'เพิ่มในงวดนี้' : !b ? 'ไม่มีในงวดนี้' : moved.length ? 'ยอดเปลี่ยน' : 'เท่าเดิม',
        why: a && b ? moved.slice(0, 3).map((x) => `${names[x.k]} ${signed(x.d)}`).join(' · ') + (moved.length > 3 ? ' · …' : '') : '',
      };
    });
    return {
      cols: [...WHO, money('prevGross', 'เงินได้งวดก่อน'), money('gross', 'เงินได้งวดนี้'), money('dGross', 'ผลต่างเงินได้'), money('prevNet', 'สุทธิงวดก่อน'), money('net', 'สุทธิงวดนี้'), money('dNet', 'ผลต่างสุทธิ'), { k: 'pct', label: '% สุทธิ', pct: true }, text('status', 'สถานะ'), text('why', 'รายการที่ทำให้เปลี่ยน')],
      rows,
      summary: (rs) => {
        const ids = new Set(rs.map((r) => r.e));
        const of = (x, f) => sum(x.rows.filter((r) => ids.has(r.e)), f);
        const line = (name, f) => {
          const before = of(prev, f), now = of(run, f);
          return { name, before, now, diff: U.r2(now - before) };
        };
        return {
          cols: [text('name', 'รายการ'), money('before', 'งวดก่อน'), money('now', 'งวดนี้'), money('diff', 'ผลต่าง')],
          rows: [...Object.keys(names).map((k) => line((k[0] === 'D' ? 'หัก: ' : '') + names[k].replace(/^หัก\s*/, ''), (r) => Pay.byCode(r)[k] || 0)).filter((x) => x.diff), line('รวมเงินได้', (r) => r.gross), line('รวมรายการหัก', (r) => r.totalDed)],
          total: line('เงินได้สุทธิ', (r) => r.net),
        };
      },
    };
  };

  R.ccKey = (company, dept) => `${company}|${dept}`;
  // ต้นทุน = เงินได้ − หักขาด/สาย + นายจ้างสมทบ (สูตรเดียวกับ Pay.totals) แยกบริษัท > แผนก > Cost Center
  R.cost = (s, run, companyOf) => {
    const map = s.pay.settings.costCenters || {};
    const groups = {};
    run.rows.forEach((r) => {
      const company = companyOf(r) || '';
      const key = R.ccKey(company, r.dept);
      (groups[key] = groups[key] || { company, dept: r.dept, cc: map[key] || '', list: [] }).list.push(r);
    });
    const costOf = (r) => U.r2(r.gross - r.timeDed + r.ssoEr + r.pvdEr);
    const all = sum(run.rows, costOf);
    const rows = Object.values(groups).map(({ list, ...x }) => {
      const base = sum(list, baseOf), ot = sum(list, (r) => r.otPay), cost = sum(list, costOf);
      return { ...x, n: list.length, base, ot, other: U.r2(sum(list, (r) => r.gross) - base - ot), timeDed: -sum(list, (r) => r.timeDed), ssoEr: sum(list, (r) => r.ssoEr), pvdEr: sum(list, (r) => r.pvdEr), cost, share: all ? U.r2((cost / all) * 100) : 0 };
    }).sort((a, b) => a.company.localeCompare(b.company) || a.cc.localeCompare(b.cc) || a.dept.localeCompare(b.dept));
    return {
      cols: [text('company', 'บริษัท'), text('cc', 'Cost Center'), text('dept', 'แผนก'), num('n', 'คน'), money('base', 'เงินเดือน / ค่าจ้าง'), money('ot', 'ค่าล่วงเวลา'), money('other', 'เงินได้อื่น'), money('timeDed', 'หักขาด / สาย'), money('ssoEr', 'ปกส. นายจ้าง'), money('pvdEr', 'กองทุนฯ นายจ้าง'), money('cost', 'ต้นทุนรวม'), { k: 'share', label: '% ของต้นทุน', pct: true }],
      rows,
      summary: (rs) => ({
        cols: [text('name', 'บริษัท'), num('n', 'คน'), money('amount', 'ต้นทุนรวม')],
        rows: [...new Set(rs.map((r) => r.company))].map((c) => {
          const g1 = rs.filter((r) => r.company === c);
          return { name: c || 'ไม่ระบุบริษัท', n: U.sum(g1, (r) => r.n), amount: sum(g1, (r) => r.cost) };
        }),
        total: { name: 'รวมทั้งหมด', n: U.sum(rs, (r) => r.n), amount: sum(rs, (r) => r.cost) },
      }),
    };
  };

  // กยศ.: ทุกบรรทัดรหัส STU ไม่ว่าจะมาจากตารางผ่อน รายการประจำ หรือคีย์ในงวด
  R.stu = (s, run) => {
    const rows = [];
    run.rows.forEach((r) => r.deductions.filter((d) => d.code === 'STU').forEach((d) => {
      rows.push({ ...who(r), taxId: r.taxId || '', source: d.loanId ? 'ตารางผ่อน' : d.recur ? 'รายการประจำ' : 'คีย์ในงวด', amount: d.amount });
    }));
    rows.forEach((x, i) => (x.no = i + 1));
    return { cols: [num('no', 'ลำดับ'), text('taxId', 'เลขประจำตัวประชาชน'), ...WHO, text('source', 'ที่มา'), money('amount', 'ยอดหักและนำส่ง')], rows };
  };
})(typeof window !== 'undefined' ? window : globalThis);
