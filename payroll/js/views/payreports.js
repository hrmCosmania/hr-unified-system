/* เงินเดือน: รายงาน — Payroll Reports / ภาษีและการเงิน / เอกสารและสรุป (ตัวเลขของรายงานตารางอยู่ใน payrep.js) */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, UI = PL.UI, Store = PL.Store, Pay = PL.Payroll;
  PL.Views = PL.Views || {};
  const esc = U.esc;
  const m2 = (n) => U.money(n);
  const st = { tab: 'register', taxOnly: false, year: '', q: '', dept: '', group: true, find: '', changed: true };
  const who = (r) => `<div class="emp-name nowrap">${esc(r.name)}</div><div class="emp-code">${esc(r.code)}</div>`;
  const total = (rows, ...keys) => m2(U.sum(rows, (r) => U.sum(keys, (k) => r[k] || 0)));
  // [คีย์, ชื่อรายงาน, คำอธิบาย] — เลขที่รายงานเรียงต่อกันทุกหมวด
  const GROUPS = [
    ['Payroll Reports', [
      ['register', 'Payroll Register', 'สรุปเงินเดือนพนักงานทุกคนในงวด: เงินได้ รายการหัก และยอดสุทธิ'],
      ['earn', 'รายได้ (Earnings)', 'เงินได้แยกตามรายการของแต่ละคน พร้อมยอดรวมต่อรายการ'],
      ['deduct', 'รายการหัก (Deductions)', 'ประกันสังคม ภาษี หักขาด/ลา/สาย และเงินหักอื่น แยกตามรายการ'],
      ['netpay', 'เงินได้สุทธิ', 'จากเงินได้รวม หักทีละขั้นจนถึงยอดที่พนักงานได้รับจริง'],
      ['compare', 'เปรียบเทียบเดือนก่อน', 'ใครเข้าใหม่ ใครหายไป ใครยอดเปลี่ยน และเปลี่ยนเพราะรายการไหน'],
      ['cost', 'ต้นทุนเงินเดือน', 'ต้นทุนของบริษัทแยกตามบริษัท แผนก และ Cost Center (แสดงทั้งสองบริษัทเสมอ)'],
    ]],
    ['ภาษีและการเงิน', [
      ['sso', 'ประกันสังคม (สปส.1-10)', 'ค่าจ้างและเงินสมทบของลูกจ้างและนายจ้างรายคน ที่ต้องนำส่งประกันสังคม'],
      ['pnd1', 'ภาษีหัก ณ ที่จ่าย (ภ.ง.ด.1)', 'ใบแนบ ภ.ง.ด.1 เงินได้ตามมาตรา 40(1) ของเดือนที่จ่าย'],
      ['stu', 'กยศ.', 'ยอดหักและยอดนำส่งเงินกู้ กยศ. รายคน'],
      ['bank', 'ธนาคาร / ไฟล์โอน', 'ยอดโอนรายคนตามเลขที่บัญชี พร้อมยอดรวมต่อธนาคาร สำหรับทำไฟล์โอนเงิน'],
      ['pvd', 'กองทุนสำรองเลี้ยงชีพ', 'เงินสะสมของลูกจ้างและเงินสมทบของนายจ้างที่ต้องนำส่ง'],
      ['pnd1k', 'ภ.ง.ด.1ก', 'แบบยื่นภาษีเงินได้หัก ณ ที่จ่ายประจำปี'],
      ['cert', '50 ทวิ', 'เลือกพนักงานเพื่อดูและพิมพ์ทีละฉบับ หรือพิมพ์ทั้งหมดในครั้งเดียว'],
    ]],
    ['เอกสารและสรุป', [
      ['memo', 'รายงานเสนออนุมัติ', 'เอกสารทางการ A4 สำหรับเสนอผู้บริหารอนุมัติงวด'],
      ['detail', 'รายละเอียดเงินเดือน', 'ทุกรายการเงินได้และเงินหักรายคน แยกแผนก · พิมพ์เป็นเอกสาร A4 แนวนอน'],
      ['acct', 'สรุปสำหรับฝ่ายบัญชี', 'ยอดตามประเภท รายการบันทึกบัญชี และเงินที่ต้องจ่าย/นำส่ง'],
      ['loan', 'เงินกู้สวัสดิการ', 'ยอดหักเงินกู้สวัสดิการของงวดและยอดคงเหลือ'],
      ['year', 'สรุปรายปี', 'เงินได้และภาษีทั้งปี นับเฉพาะงวดที่ปิดแล้ว'],
    ]],
  ];
  const TABS = GROUPS.flatMap(([, list]) => list.map(([key, label, desc]) => ({ key, label, desc }))).map((x, i) => ({ ...x, no: U.pad(i + 1) }));
  const BOOK = ['register', 'earn', 'deduct', 'netpay', 'compare', 'cost', 'sso', 'pnd1', 'stu', 'bank', 'pvd', 'detail', 'acct', 'loan']; // รายงานของงวดที่รวมเป็นไฟล์เดียวได้
  // ชื่อบนหัวเอกสารที่ส่งออก [ไทย, อังกฤษ]
  const DOC_TITLES = {
    register: ['ทะเบียนเงินเดือน', 'PAYROLL REGISTER'], earn: ['รายงานรายได้', 'EARNINGS'], deduct: ['รายงานรายการหัก', 'DEDUCTIONS'], netpay: ['รายงานเงินได้สุทธิ', 'NET PAY'],
    compare: ['รายงานเปรียบเทียบเงินเดือน', 'PAYROLL COMPARISON'], cost: ['รายงานต้นทุนเงินเดือน', 'PAYROLL COST'], sso: ['รายงานเงินสมทบประกันสังคม', 'SOCIAL SECURITY (SPS 1-10)'],
    pnd1: ['ใบแนบ ภ.ง.ด.1', 'WITHHOLDING TAX'], stu: ['รายงาน กยศ.', 'STUDENT LOAN FUND'], bank: ['รายงานโอนเงินเดือน', 'BANK TRANSFER'], pvd: ['รายงานกองทุนสำรองเลี้ยงชีพ', 'PROVIDENT FUND'],
    loan: ['รายงานหักเงินกู้สวัสดิการ', 'STAFF LOAN'], acct: ['สรุปเงินเดือนสำหรับฝ่ายบัญชี', 'ACCOUNTING SUMMARY'], year: ['สรุปเงินได้และภาษีทั้งปี', 'ANNUAL SUMMARY'], pnd1k: ['ใบแนบ ภ.ง.ด.1ก', 'ANNUAL WITHHOLDING TAX'],
  };
  const RAW_CSV = ['sso', 'pnd1', 'bank', 'pnd1k', 'acct']; // ไฟล์ที่นำไปอัปโหลด/นำเข้าต่อ
  // หัวเอกสารแบบสลิปเงินเดือน: บริษัทที่กำลังทำงาน (รายงานต้นทุนแสดงทั้งสองบริษัท)
  const brandOf = (s, run, out) => {
    const tab = st.tab, code = PL.Co ? PL.Co.code() : '';
    const codes = tab === 'cost' ? ['CMN', 'CIL'] : code ? [code] : [];
    const firms = codes.map((c) => ({ c, m: PL.Co && PL.Co.legal(c) })).filter((x) => x.m);
    const info = [];
    if (YEAR_TABS.includes(tab)) info.push(['ปีภาษี', String(+st.year + 543)]);
    else {
      const R = E.range(s, run.pk);
      info.push(['งวด', U.fmtPeriod(run.pk)], ['รอบบันทึกเวลา', `${U.fmtDate(R.start)} – ${U.fmtDate(R.end)}`], ['วันที่จ่าย', U.fmtDate(run.payDate)], ['สถานะงวด', run.status === 'APPROVED' ? 'ปิดงวดแล้ว' : 'ยังไม่ปิดงวด']);
    }
    const hi = (out.kv || []).filter(([, v]) => String(v).startsWith('<b>')).pop();
    const plain = (v) => String(v).replace(/<[^>]+>/g, '');
    return {
      logos: firms.map((x) => `/doc-assets/logo-${x.c}.png`),
      company: firms.length ? firms.map((x) => x.m.legal).join('\n') : s.company.name,
      taxId: firms.length === 1 ? U.fmtTaxId((code === s.settings.companyActive && s.pay.settings.companyTaxId) || firms[0].m.taxId) : firms.length ? '' : U.fmtTaxId(s.pay.settings.companyTaxId),
      titleEn: (DOC_TITLES[tab] || [])[1] || '',
      highlight: hi ? [plain(hi[0]), plain(hi[1])] : null,
      info,
      footer: 'เอกสารลับ · มีข้อมูลส่วนบุคคล โปรดเก็บเป็นความลับ',
    };
  };
  // ค่าสรุป [ชื่อ, ค่า] → กล่องตัวเลขแบบเดียวกับรายงานบันทึกเวลา
  const tiles = (kv) => kv.map(([k, v]) => {
    const x = String(v).replace(/<[^>]+>/g, ''), m = x.match(/^([+-]?[\d,]+\.\d\d)(?: \((.+)\))?$/), n = x.match(/^([\d,]+) (คน|ราย|รายการ|งวด)$/);
    const [val, sub, cls] = m ? [m[1], m[2] || 'บาท', ''] : n ? [n[1], n[2], ''] : [v, '', ' rp-text'];
    return `<div class="mini${cls}"><div class="m-label">${k}</div><div class="m-val">${val}</div>${sub ? `<div class="m-sub">${sub}</div>` : ''}</div>`;
  }).join('');
  const YEAR_TABS = ['year', 'pnd1k', 'cert'];
  const years = (s) => [...new Set(Object.keys(s.pay.runs).map((k) => k.slice(0, 4)).concat(Store.pk.slice(0, 4)))].sort();
  const yearSelect = (s) => `<select class="input sm no-print" data-year>${years(s).map((y) => `<option value="${y}" ${y === st.year ? 'selected' : ''}>ปีภาษี ${+y + 543}</option>`).join('')}</select>`;
  // พิมพ์เอกสารทางการ (A4) ผ่าน #print-root — รอโลโก้โหลดก่อน และตั้งชื่อไฟล์ PDF ให้
  const printDoc = async (html, title) => {
    let root = document.getElementById('print-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'print-root';
      document.body.appendChild(root);
    }
    root.innerHTML = `<div class="memo-print">${html}</div>`;
    await Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
    document.body.classList.add('printing-slips');
    const prev = document.title;
    document.title = title;
    window.print();
    document.title = prev;
    document.body.classList.remove('printing-slips');
    root.innerHTML = '';
  };
  const bindYear = (body) =>
    body.querySelector('[data-year]').addEventListener('change', (e) => {
      st.year = e.target.value;
      PL.App.rerender();
    });
  // ข้อมูลรายปีสำหรับ ภ.ง.ด.1ก / 50 ทวิ: งวดที่ปิดแล้ว + ที่อยู่ + สถานะครบปี
  const annual = (s, year) => {
    const ys = Pay.yearSummary(s, year);
    const emp = {};
    s.employees.forEach((e) => (emp[e.id] = e));
    const rows = ys.rows
      .filter((r) => r.taxIncome > 0)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((r, i) => {
        const e = emp[r.e] || {}, p = e.pay || {};
        return { ...r, no: i + 1, ...splitName(r.name), taxId: (p.taxId || r.taxId || ''), address: p.address || '', end: e.end || '' };
      });
    const dec = s.pay.runs[`${year}-12`];
    return { ...ys, rows, complete: !!dec && dec.status === 'APPROVED' };
  };
  const certHtml = (s, yearStr, r) => {
    const S = s.pay.settings, year = +yearStr;
    const box = (on) => `<span class="cb">${on ? '✓' : ''}</span>`;
    const id = (v) => `<span class="mono">${esc(U.fmtTaxId(v) || '–')}</span>`;
    return `<div class="cert">
      <div class="cert-top"><span>ฉบับที่ 1 (สำหรับผู้ถูกหักภาษี ณ ที่จ่าย ใช้แนบพร้อมกับแบบแสดงรายการภาษี)</span><span>เล่มที่ ${year + 543} เลขที่ ${U.pad(r.no, 4)}</span></div>
      <h2>หนังสือรับรองการหักภาษี ณ ที่จ่าย</h2><div class="cert-sub">ตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร</div>
      <div class="cert-box"><b>ผู้มีหน้าที่หักภาษี ณ ที่จ่าย</b>
        <div class="cert-row"><span>ชื่อ</span><b>${esc(s.company.name)}</b><span>เลขประจำตัวผู้เสียภาษีอากร</span>${id(S.companyTaxId)}</div>
        <div class="cert-row"><span>ที่อยู่</span><span class="fill">${esc(s.company.address || '')}</span><span>สาขา</span><span>${esc(S.companyBranch || '00000')}</span></div></div>
      <div class="cert-box"><b>ผู้ถูกหักภาษี ณ ที่จ่าย</b>
        <div class="cert-row"><span>ชื่อ</span><b>${esc(r.name)}</b><span>เลขประจำตัวผู้เสียภาษีอากร</span>${id(r.taxId)}</div>
        <div class="cert-row"><span>ที่อยู่</span><span class="fill">${esc(r.address)}</span></div>
        <div class="cert-row"><span>ลำดับที่ ${r.no} ในแบบ</span><span>${box(true)} (1) ภ.ง.ด.1ก &nbsp; ${box(false)} (2) ภ.ง.ด.1ก พิเศษ &nbsp; ${box(false)} (3) ภ.ง.ด.2 &nbsp; ${box(false)} (4) ภ.ง.ด.3 &nbsp; ${box(false)} (5) ภ.ง.ด.2ก &nbsp; ${box(false)} (6) ภ.ง.ด.3ก &nbsp; ${box(false)} (7) ภ.ง.ด.53</span></div></div>
      <table class="cert-tbl"><thead><tr><th>ประเภทเงินได้พึงประเมินที่จ่าย</th><th>วัน เดือน หรือปีภาษี ที่จ่าย</th><th class="r">จำนวนเงินที่จ่าย</th><th class="r">ภาษีที่หัก<br>และนำส่งไว้</th></tr></thead>
        <tbody><tr><td>1. เงินเดือน ค่าจ้าง เบี้ยเลี้ยง โบนัส ฯลฯ ตามมาตรา 40 (1)</td><td>ปีภาษี ${year + 543}<br><small class="muted">${r.months.length} งวด (${U.fmtPeriodShort(r.months[0])} – ${U.fmtPeriodShort(r.months[r.months.length - 1])})</small></td><td class="r">${m2(r.taxIncome)}</td><td class="r">${m2(r.tax)}</td></tr>
        <tr><td>2. ค่าธรรมเนียม ค่านายหน้า ฯลฯ ตามมาตรา 40 (2)</td><td></td><td></td><td></td></tr>
        <tr><td>3. ค่าแห่งลิขสิทธิ์ ฯลฯ ตามมาตรา 40 (3)</td><td></td><td></td><td></td></tr>
        <tr><td>4. อื่น ๆ (ระบุ)</td><td></td><td></td><td></td></tr></tbody>
        <tfoot><tr><td colspan="2" class="r">รวมเงินที่จ่ายและภาษีที่หักนำส่ง</td><td class="r">${m2(r.taxIncome)}</td><td class="r">${m2(r.tax)}</td></tr>
        <tr><td colspan="4">รวมเงินภาษีที่หักนำส่ง (ตัวอักษร) <b>${Pay.bahtText(r.tax)}</b></td></tr></tfoot></table>
      <div class="cert-row" style="margin-top:8px"><span>เงินที่จ่ายเข้า กบข./กสจ./กองทุนสงเคราะห์ครูโรงเรียนเอกชน</span><span>–</span><span>กองทุนประกันสังคม</span><b>${m2(r.sso)}</b><span>กองทุนสำรองเลี้ยงชีพ</span><b>${m2(r.pvd)}</b></div>
      <div class="cert-row"><span>ผู้จ่ายเงิน</span><span>${box(true)} (1) หัก ณ ที่จ่าย &nbsp; ${box(false)} (2) ออกให้ตลอดไป &nbsp; ${box(false)} (3) ออกให้ครั้งเดียว &nbsp; ${box(false)} (4) อื่น ๆ</span></div>
      <div class="cert-sign"><div class="cert-warn">คำเตือน: ผู้มีหน้าที่ออกหนังสือรับรองการหักภาษี ณ ที่จ่าย ฝ่าฝืนไม่ปฏิบัติตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร ต้องรับโทษทางอาญาตามมาตรา 35 แห่งประมวลรัษฎากร</div>
        <div class="cert-signbox">ขอรับรองว่าข้อความและตัวเลขดังกล่าวข้างต้นถูกต้องตรงกับความจริงทุกประการ<br><br>ลงชื่อ ....................................................... ผู้จ่ายเงิน<br>(.......................................................)<br>วันที่ ........ / ........ / ............<div class="cert-seal">ประทับตรา<br>นิติบุคคล<br>(ถ้ามี)</div></div></div>
    </div>`;
  };

  // แยกคำนำหน้า / ชื่อ / สกุล สำหรับแบบฟอร์มราชการ
  const splitName = (full) => {
    const m = String(full || '').match(/^(นางสาว|นาย|นาง|น\.ส\.)?\s*(\S+)\s*(.*)$/);
    return m ? { prefix: m[1] || '', first: m[2] || '', last: m[3] || '' } : { prefix: '', first: full, last: '' };
  };
  const nextMonthDay = (pk, d) => {
    const n = U.periodShift(pk, 1);
    return `${n}-${U.pad(d)}`;
  };

  PL.Views.payreports = {
    render(el, params) {
      if (params.tab) st.tab = params.tab === 'dept' ? 'cost' : params.tab; // สรุปตามแผนกรวมอยู่ในรายงานต้นทุนแล้ว
      if (!TABS.some((t) => t.key === st.tab)) st.tab = 'register';
      const s = Store.s, pk = Store.pk;
      const ps = Pay.status(s, pk), run = ps.run;
      const yearly = YEAR_TABS.includes(st.tab);
      el.innerHTML = `${UI.stepHeader('payreports', UI.reportBtns())}
        ${yearly ? '' : PL.payBanner(s, pk, ps)}
        <div class="ar-layout">
          <nav class="card ar-side no-print" aria-label="เลือกรายงาน">${GROUPS.map(([g, list]) => `<div class="ar-group">${g}</div>${list.map(([k]) => { const d = TABS.find((x) => x.key === k); return `<button type="button" class="ar-item ${k === st.tab ? 'active' : ''}" data-tab="${k}" ${k === st.tab ? 'aria-current="true"' : ''}><small>${d.no}</small><span>${d.label}</span></button>`; }).join('')}`).join('')}
            ${run ? `<button type="button" class="btn sm ar-all" data-book title="รายงานของงวดนี้ในไฟล์เดียว แยกชีตละรายงาน (ไม่รวมรายงานรายปี 50 ทวิ และเอกสารเสนออนุมัติ)">${UI.icon('download', 15)} Excel รวมรายงานงวดนี้</button>` : ''}</nav>
          <div class="ar-main" data-body></div>
        </div>`;
      el.querySelector('.ar-side').addEventListener('click', (e) => {
        if (e.target.closest('[data-book]')) return this.book(s, run);
        const b = e.target.closest('[data-tab]');
        if (b) {
          if (b.dataset.tab !== st.tab) st.find = ''; // คำค้นใช้เฉพาะรายงานที่กำลังดู (แผนกที่เลือกยังคงอยู่)
          st.tab = b.dataset.tab;
          PL.App.rerender();
        }
      });
      const body = el.querySelector('[data-body]');
      let out = null;
      this._head = null;
      if (yearly) out = this[st.tab](body);
      else if (!run) body.innerHTML = `<div class="card">${UI.empty('ยังไม่มีเงินเดือนงวดนี้', '<a class="btn primary" href="#/payroll">ไปคำนวณเงินเดือน</a>')}</div>`;
      else out = this[st.tab](body, run);
      UI.bindReport(el, () => {
        if (!out) return null;
        const doc = Object.assign({ title: TABS.find((x) => x.key === st.tab).label }, this._head, yearly ? { sub: `ปีภาษี ${+st.year + 543}` } : {}, out, out.table ? { rows: out.table._rows } : {});
        if (!DOC_TITLES[st.tab]) return doc; // รายงานเสนออนุมัติ / รายละเอียด / 50 ทวิ มีแบบพิมพ์ของตัวเอง
        // หัวเอกสารบอกงวด สถานะ และพนักงานแล้ว จึงไม่พิมพ์หมายเหตุประกอบหน้าจอซ้ำ
        return Object.assign(doc, { title: DOC_TITLES[st.tab][0], note: '', sign: true, raw: RAW_CSV.includes(st.tab), brand: brandOf(s, run, doc) });
      });
    },
    // Excel ไฟล์เดียวของทั้งงวด: วาดแต่ละรายงานนอกจอโดยไม่ใช้ตัวกรอง แล้วเอาตารางมาเป็นชีต
    book(s, run) {
      const keep = { ...st }, head = this._head;
      try {
        Object.assign(st, { tab: 'register', dept: '', find: '', changed: false, taxOnly: false });
        const sections = BOOK.map((k) => {
          const d = TABS.find((x) => x.key === k), out = this[k](document.createElement('div'), run);
          return out && { title: `${d.no} ${d.label}`, sheet: `${d.no} ${d.label}`, cols: out.cols, rows: out.table ? out.table._rows : out.rows };
        }).filter(Boolean);
        UI.report('xlsx', { title: 'รายงานเงินเดือน', file: `payroll-reports_${run.pk}.csv`, sections, brand: { ...brandOf(s, run, {}), titleEn: 'PAYROLL REPORTS' } });
      } finally {
        Object.assign(st, keep);
        this._head = head;
      }
    },
    /* หัวการ์ดแบบเดียวกับรายงานบันทึกเวลา: เลขที่ · ชื่อ → คำอธิบาย → แถบกรอง → กล่องตัวเลข (หมายเหตุอยู่ท้ายตาราง ดู tail) */
    head(title, kv, note, bar = '') {
      const s = Store.s, d = TABS.find((x) => x.key === st.tab);
      this._head = { title, kv, note: String(note || '').replace(/— <a[\s\S]*?<\/a>/g, '') }; // ใช้เป็นหัวรายงานตอนพิมพ์/ส่งออก
      this._note = note || '';
      return `<div class="card-head"><h3>${d.no} · ${title}</h3></div>
        <div class="print-only" style="margin-bottom:6px"><b>${esc(s.company.name)}</b></div>
        <p class="muted ar-desc">${d.desc}</p>
        ${bar ? `<div class="toolbar no-print">${bar}</div>` : ''}
        ${kv.length ? `<div class="mini-stats" data-kv>${tiles(kv)}</div>` : ''}`;
    },
    tail() {
      return `<div data-tbl></div>${this._note ? `<p class="muted ar-note">${this._note}</p>` : ''}`;
    },
    // หมายเหตุยอดที่ไม่อยู่ในแบบภาษี (เงินได้ไม่คิดภาษี) และเงินหักก่อนภาษีที่ลดเงินได้ไปแล้ว
    taxNote(rows) {
      const nt = U.sum(rows, (r) => r.nonTaxEarn || 0), td = U.sum(rows, (r) => r.taxDed || 0);
      if (!nt && !td) return '';
      return `<br>${nt ? `ไม่รวมเงินได้ที่ตั้ง "ไม่คิดภาษี" ${m2(nt)} บาท (${rows.filter((r) => r.nonTaxEarn).length} ราย)` : ''}${nt && td ? ' · ' : ''}${td ? `หักเงินหักก่อนภาษีออกแล้ว ${m2(td)} บาท (${rows.filter((r) => r.taxDed).length} ราย)` : ''}`;
    },
    table(body, cols, rows, footer) {
      const t = new UI.DataTable({ pageSize: 50, compact: true, columns: cols, footer });
      t.setRows(rows);
      body.querySelector('[data-tbl]').appendChild(t.el);
      return t;
    },

    /* ---------- รายงานเสนออนุมัติ (เอกสารทางการ A4) ---------- */
    memo(body, run) {
      const s = Store.s, co = PL.Co ? PL.Co.code() : '', pp = U.periodShift(run.pk, -1);
      const prev = s.pay.runs[pp] && PL.Co ? PL.Co.run(s.pay.runs[pp], pp) : s.pay.runs[pp];
      const d = PL.Memo.data(s, run, co, prev);
      const html = PL.Memo.html(d);
      body.innerHTML = `<div class="card">${this.head('รายงานเสนออนุมัติ', [], '')}${html}</div>`;
      return {
        file: `payroll-memo_${run.pk}.csv`, rows: d.depts,
        cols: [{ label: 'แผนก', get: (r) => r.dept }, { label: 'ทะเบียน', get: (r) => r.n }, { label: 'รับเงิน', get: (r) => r.paid }, { label: 'รวมเงินได้', get: (r) => r.gross }, { label: 'รายการหัก', get: (r) => r.ded }, { label: 'สุทธิ', get: (r) => r.net }],
        print: () => printDoc(html, `รายงานเงินเดือน_${co || 'ALL'}_${run.pk}`),
      };
    },

    /* ---------- รายละเอียดเงินเดือน (ทุกรายการรายคน แยกแผนก) ---------- */
    detail(body, run) {
      const s = Store.s;
      const C = Pay.detailColumns(s, run, true);
      const cols = [
        ...C.earn.map((c) => ({ ...c, k: 'E:' + c.code, grp: 'earn' })),
        { k: 'gross', name: 'รวมเงินได้', grp: 'sum' },
        ...C.time.map((c) => ({ ...c, k: 'D:' + c.code, grp: 'ded' })),
        ...C.stat.map((c) => ({ ...c, k: 'D:' + c.code, grp: 'ded' })),
        ...C.ded.map((c) => ({ ...c, k: 'D:' + c.code, grp: 'ded' })),
        { k: 'totalDed', name: 'รวมรายการหัก', grp: 'sum' },
        { k: 'net', name: 'เงินได้สุทธิ', grp: 'net' },
        { k: 'ssoEr', name: 'ปกส. นายจ้าง', grp: 'er' },
        { k: 'pvdEr', name: 'กองทุนฯ นายจ้าง', grp: 'er' },
        { k: 'cost', name: 'ต้นทุนรวม', grp: 'er' },
      ];
      const val = (r, c) => {
        if (c.k === 'cost') return U.r2(r.gross - r.timeDed + r.ssoEr + r.pvdEr);
        return c.k.includes(':') ? r._m[c.k] || 0 : r[c.k] || 0;
      };
      const rows = run.rows
        .filter((r) => !st.dept || r.dept === st.dept)
        .slice()
        .sort((a, b) => (st.group ? a.dept.localeCompare(b.dept) : 0) || a.code.localeCompare(b.code))
        .map((r) => Object.assign({}, r, { _m: Pay.byCode(r) }));
      const cell = (v, c) => `<td class="r${c.grp === 'sum' || c.grp === 'net' ? ' b' : ''}">${v ? m2(v) : '<span class="muted">–</span>'}</td>`;
      const totalRow = (rs, label, cls) => `<tr class="${cls}"><td colspan="3">${label} (${rs.length} คน)</td>${cols.map((c) => cell(U.r2(U.sum(rs, (r) => val(r, c))), c)).join('')}</tr>`;
      let html = '', n = 0;
      const groups = st.group ? [...new Set(rows.map((r) => r.dept))] : [null];
      for (const g of groups) {
        const rs = g === null ? rows : rows.filter((r) => r.dept === g);
        if (g !== null) html += `<tr class="rep-grp"><td colspan="${cols.length + 3}">แผนก${esc(g)}</td></tr>`;
        html += rs.map((r) => `<tr><td class="r muted">${++n}</td><td class="mono">${esc(r.code)}</td><td class="nowrap">${esc(r.name)}${r.prorate ? ' <small class="muted">(ตามสัดส่วน)</small>' : ''}</td>${cols.map((c) => cell(val(r, c), c)).join('')}</tr>`).join('');
        if (g !== null && groups.length > 1) html += totalRow(rs, `รวมแผนก${esc(g)}`, 'rep-sub');
      }
      const grpHead = (grp, label) => {
        const k = cols.filter((c) => c.grp === grp).length;
        return k ? `<th colspan="${k}" class="c">${label}</th>` : '';
      };
      const T = Pay.totals(rows);
      body.innerHTML = `<div class="card">${this.head('รายละเอียดเงินเดือน', [['พนักงาน', `${T.n} คน`], ['รวมเงินได้', m2(T.gross)], ['รวมรายการหัก', m2(T.totalDed)], ['เงินได้สุทธิ', `<b>${m2(T.net)}</b>`], ['ต้นทุนรวม', m2(T.cost)]], '',
        `<select class="input sm" data-dept aria-label="แผนก">${UI.deptOptions(st.dept)}</select>
          <label class="check"><input type="checkbox" data-group ${st.group ? 'checked' : ''}> แยกตามแผนก พร้อมยอดรวมแผนก</label>
          <span class="spacer"></span><span class="muted" style="font-size:12.5px">${cols.length} คอลัมน์</span>`)}
        <div class="tbl-wrap rep-wide"><table class="tbl compact rep-tbl"><thead>
          <tr><th rowspan="2">#</th><th rowspan="2">รหัส</th><th rowspan="2">ชื่อ-สกุล</th>${grpHead('earn', 'เงินได้')}<th rowspan="2" class="r">รวมเงินได้</th>${cols.some((c) => c.grp === 'ded') ? `<th colspan="${cols.filter((c) => c.grp === 'ded').length}" class="c">รายการหัก</th>` : ''}<th rowspan="2" class="r">รวมรายการหัก</th><th rowspan="2" class="r">เงินได้สุทธิ</th>${grpHead('er', 'ส่วนนายจ้าง')}</tr>
          <tr>${cols.filter((c) => !['sum', 'net'].includes(c.grp)).map((c) => `<th class="r">${esc(c.name)}</th>`).join('')}</tr>
        </thead><tbody>${html}</tbody><tfoot>${totalRow(rows, 'รวมทั้งสิ้น', 'rep-total')}</tfoot></table></div></div>`;
      body.querySelector('[data-dept]').addEventListener('change', (e) => ((st.dept = e.target.value), PL.App.rerender()));
      body.querySelector('[data-group]').addEventListener('change', (e) => ((st.group = e.target.checked), PL.App.rerender()));
      return {
        print: () => {
          const co = PL.Co ? PL.Co.code() : '';
          return printDoc(PL.Memo.detailHtml(PL.Memo.detail(s, run, co, rows, st.group)), `รายละเอียดเงินเดือน_${co || 'ALL'}_${run.pk}`);
        },
        rows, file: `payroll-detail_${run.pk}.csv`,
        cols: [
          { label: 'รหัสพนักงาน', get: (r) => r.code }, { label: 'ชื่อ-สกุล', get: (r) => r.name }, { label: 'แผนก', get: (r) => r.dept }, { label: 'ตำแหน่ง', get: (r) => r.position },
          { label: 'ประเภทการจ้าง', get: (r) => (r.payType === 'D' ? 'รายวัน' : 'รายเดือน') }, { label: 'อัตรา', get: (r) => r.salary },
          ...cols.map((c) => ({ label: c.name, get: (r) => val(r, c) })),
          { label: 'เงินได้พึงประเมิน (ภาษี)', get: (r) => r.taxIncome }, { label: 'เงินได้ไม่คิดภาษี', get: (r) => r.nonTaxEarn || 0 },
          { label: 'ธนาคาร', get: (r) => r.bank }, { label: 'เลขที่บัญชี', get: (r) => String(r.acct || '').replace(/\D/g, '') },
        ],
      };
    },

    /* ---------- สรุปเงินเดือนสำหรับฝ่ายบัญชี ---------- */
    acct(body, run) {
      const s = Store.s;
      const A = Pay.accountingSummary(s, run), T = A.totals;
      const earnTotal = U.sum(A.earn, (e) => e.amount), timeTotal = U.sum(A.time, (e) => e.amount);
      const stat = [['ประกันสังคม (ลูกจ้าง)', T.sso], ['กองทุนสำรองเลี้ยงชีพ (ลูกจ้าง)', T.pvd], [T.tax < 0 ? 'คืนภาษีหัก ณ ที่จ่าย (ปรับปลายปี)' : 'ภาษีหัก ณ ที่จ่าย', T.tax]].filter(([, v]) => v);
      const row = (a, b, c, cls = '') => `<tr class="${cls}"><td>${a}</td><td class="r">${b}</td><td class="r">${c}</td></tr>`;
      body.innerHTML = `<div class="card">
        ${this.head('สรุปเงินเดือนสำหรับฝ่ายบัญชี', [['พนักงาน', `${T.n} คน`], ['รวมเงินได้', m2(T.gross)], ['รวมรายการหัก', m2(T.totalDed)], ['จ่ายสุทธิ', `<b>${m2(T.net)}</b>`], ['ต้นทุนนายจ้าง', m2(T.cost)]], '')}
        ${run.status !== 'APPROVED' ? UI.banner('warn', 'งวดนี้ยังไม่ปิด — ตัวเลขอาจเปลี่ยนได้ ควรส่งฝ่ายบัญชีหลังอนุมัติและปิดงวด') : ''}
        <div class="grid" style="margin-top:14px">
          <div class="span-6"><h4 class="rep-h4">1. เงินได้และรายการหักตามประเภท</h4>
            <table class="tbl compact rep-tbl"><thead><tr><th>รายการ</th><th class="r">คน</th><th class="r">จำนวนเงิน</th></tr></thead><tbody>
            ${A.earn.map((e) => row(`${esc(e.name)}${e.taxable ? '' : ' <small class="muted">(ไม่คิดภาษี)</small>'}`, e.n, m2(e.amount))).join('')}
            ${row('<b>รวมเงินได้</b>', '', `<b>${m2(earnTotal)}</b>`, 'rep-sub')}
            ${A.time.map((e) => row(`หัก ${esc(e.name.replace(/^หัก/, ''))}`, '', `(${m2(e.amount)})`)).join('')}
            ${A.time.length ? row('<b>เงินเดือนค่าจ้างหลังหักขาด/ลา/สาย</b>', '', `<b>${m2(earnTotal - timeTotal)}</b>`, 'rep-sub') : ''}
            ${stat.map(([n, v]) => row(esc(n), '', `(${m2(v)})`)).join('')}
            ${A.ded.map((d) => row(esc(d.name), d.n, `(${m2(d.amount)})`)).join('')}
            ${row('<b>จ่ายสุทธิให้พนักงาน</b>', T.n, `<b>${m2(T.net)}</b>`, 'rep-total')}
            ${row('เงินสมทบประกันสังคม (นายจ้าง)', '', m2(T.ssoEr))}
            ${T.pvdEr ? row('เงินสมทบกองทุนสำรองฯ (นายจ้าง)', '', m2(T.pvdEr)) : ''}
            ${row('<b>ต้นทุนเงินเดือนรวมของนายจ้าง</b>', '', `<b>${m2(T.cost)}</b>`, 'rep-total')}
            </tbody></table></div>
          <div class="span-6"><h4 class="rep-h4">3. การจ่ายเงินและการนำส่ง</h4>
            <table class="tbl compact rep-tbl"><thead><tr><th>รายการ</th><th>กำหนด</th><th class="r">จำนวนเงิน</th></tr></thead><tbody>
            ${Object.entries(A.banks).map(([b, x]) => `<tr><td>โอนเงินเดือน ธ.${esc(b)} <small class="muted">${x.n} คน</small></td><td class="nowrap">${U.fmtDate(run.payDate)}</td><td class="r">${m2(x.amount)}</td></tr>`).join('')}
            ${A.cash.n ? `<tr><td>จ่ายเงินสด/เช็ค <small class="muted">${A.cash.n} คน</small></td><td class="nowrap">${U.fmtDate(run.payDate)}</td><td class="r">${m2(A.cash.amount)}</td></tr>` : ''}
            <tr class="rep-sub"><td><b>รวมจ่ายพนักงาน</b></td><td></td><td class="r"><b>${m2(A.bankTotal + A.cash.amount)}</b></td></tr>
            ${A.remit.map((x) => `<tr><td>นำส่ง${esc(x.what)}</td><td class="nowrap">${x.due ? 'ภายใน ' + U.fmtDate(x.due) : ''}${x.note ? ` <small class="muted">${esc(x.note)}</small>` : ''}</td><td class="r">${m2(x.amount)}</td></tr>`).join('')}
            <tr class="rep-total"><td><b>รวมจ่ายพนักงาน + นำส่งราชการ/กองทุน</b></td><td></td><td class="r"><b>${m2(A.bankTotal + A.cash.amount + U.sum(A.remit, (x) => x.amount))}</b></td></tr>
            ${A.ded.length ? `<tr class="rep-grp"><td colspan="3">เงินหักอื่นจากพนักงาน — ตัดชำระลูกหนี้ หรือนำส่งหน่วยงาน (เช่น กยศ.) ตามประเภท</td></tr>
              ${A.ded.map((d) => `<tr><td>${esc(d.name)} <small class="muted">${d.n} คน</small></td><td></td><td class="r">${m2(d.amount)}</td></tr>`).join('')}` : ''}
            </tbody></table>
            <h4 class="rep-h4" style="margin-top:16px">4. ต้นทุนตามแผนก (ศูนย์ต้นทุน)</h4>
            <table class="tbl compact rep-tbl"><thead><tr><th>แผนก</th><th class="r">คน</th><th class="r">เงินได้หลังหักขาด/สาย</th><th class="r">สมทบนายจ้าง</th><th class="r">ต้นทุนรวม</th></tr></thead><tbody>
            ${A.depts.map((d) => `<tr><td>${esc(d.dept)}</td><td class="r">${d.n}</td><td class="r">${m2(d.gross - d.timeDed)}</td><td class="r">${m2(d.ssoEr + d.pvdEr)}</td><td class="r">${m2(d.cost)}</td></tr>`).join('')}
            <tr class="rep-total"><td>รวม</td><td class="r">${T.n}</td><td class="r">${m2(T.gross - T.timeDed)}</td><td class="r">${m2(T.ssoEr + T.pvdEr)}</td><td class="r">${m2(T.cost)}</td></tr></tbody></table></div>
          <div class="span-12"><h4 class="rep-h4">2. รายการบันทึกบัญชี (สมุดรายวันทั่วไป) ${A.balanced ? UI.pill('เดบิต = เครดิต', 'ok') : UI.pill('ไม่สมดุล — ตรวจสอบ', 'bad')}</h4>
            <table class="tbl compact rep-tbl"><thead><tr><th style="width:110px">รหัสบัญชี</th><th>ชื่อบัญชี</th><th>คำอธิบาย</th><th class="r">เดบิต</th><th class="r">เครดิต</th></tr></thead><tbody>
            ${A.lines.map((l) => `<tr><td class="mono">${esc(l.code)}</td><td>${l.cr && !l.dr ? '&nbsp;&nbsp;&nbsp;&nbsp;' : ''}${esc(l.name)}</td><td class="muted" style="font-size:12px">${esc(l.memo.join(', '))}</td><td class="r">${l.dr ? m2(l.dr) : ''}</td><td class="r">${l.cr ? m2(l.cr) : ''}</td></tr>`).join('')}
            </tbody><tfoot><tr class="rep-total"><td colspan="3">รวม · บันทึกค่าใช้จ่ายเงินเดือนงวด ${U.fmtPeriod(run.pk)} วันที่ ${U.fmtDate(run.payDate)}</td><td class="r">${m2(A.dr)}</td><td class="r">${m2(A.cr)}</td></tr></tfoot></table>
            <p class="muted no-print" style="font-size:12px;margin:8px 0 0">รหัสบัญชีตั้งที่ <a href="#/paysetup?tab=rates">ตั้งค่าเงินเดือน > อัตรา (ผังบัญชี)</a> และรายการเงินได้/เงินหักแต่ละตัว · ปุ่ม "ส่งออก CSV" ด้านบนส่งออกรายการบันทึกบัญชี <button class="btn xs" data-items>${UI.icon('download', 13)} CSV สรุปตามรายการ</button></p></div>
        </div>
        </div>`;
      body.querySelector('[data-items]').addEventListener('click', () =>
        UI.exportCSV(`payroll-summary-items_${run.pk}.csv`, [{ label: 'หมวด', get: (x) => x.g }, { label: 'รายการ', get: (x) => x.name }, { label: 'จำนวนคน', get: (x) => x.n || '' }, { label: 'จำนวนเงิน', get: (x) => x.amount }], [
          ...A.earn.map((e) => ({ g: 'เงินได้', ...e })), ...A.time.map((e) => ({ g: 'หักขาด/ลา/สาย', ...e })),
          ...stat.map(([name, amount]) => ({ g: 'เงินหักตามกฎหมาย', name, amount })), ...A.ded.map((d) => ({ g: 'เงินหักอื่น', ...d })),
          { g: 'สุทธิ', name: 'จ่ายสุทธิให้พนักงาน', n: T.n, amount: T.net }, { g: 'ส่วนนายจ้าง', name: 'ประกันสังคม (นายจ้าง)', amount: T.ssoEr },
          { g: 'ส่วนนายจ้าง', name: 'กองทุนสำรองฯ (นายจ้าง)', amount: T.pvdEr }, { g: 'ต้นทุน', name: 'ต้นทุนเงินเดือนรวม', amount: T.cost },
        ])
      );
      const jCols = [
          { label: 'วันที่', get: () => run.payDate }, { label: 'รหัสบัญชี', get: (l) => l.code }, { label: 'ชื่อบัญชี', get: (l) => l.name },
          { label: 'คำอธิบาย', get: (l) => `เงินเดือนงวด ${U.fmtPeriodShort(run.pk)}${l.memo.length ? ' - ' + l.memo.join(', ') : ''}` }, { label: 'เดบิต', get: (l) => l.dr || '' }, { label: 'เครดิต', get: (l) => l.cr || '' },
      ];
      const two = [{ label: 'รายการ', get: (x) => x[0] }, { label: 'คน', get: (x) => x[1] }, { label: 'จำนวนเงิน', get: (x) => x[2] }].map((c) => ({ ...c, noSum: true }));
      return {
        rows: A.lines, cols: jCols, file: `payroll-journal_${run.pk}.csv`, sign: true,
        title: 'สรุปเงินเดือนสำหรับฝ่ายบัญชี',
        sub: `งวด ${U.fmtPeriod(run.pk)} · วันที่จ่าย ${U.fmtDate(run.payDate)} · ${run.status === 'APPROVED' ? 'ปิดงวดแล้ว' : 'ฉบับร่าง — ยังไม่ปิดงวด'}`,
        kv: [['พนักงาน', `${T.n} คน`], ['รวมเงินได้', m2(T.gross)], ['รวมรายการหัก', m2(T.totalDed)], ['จ่ายสุทธิ', m2(T.net)], ['ต้นทุนนายจ้าง', m2(T.cost)]],
        sections: [
          { title: '1. เงินได้และรายการหักตามประเภท', sheet: 'เงินได้-รายการหัก', cols: two, rows: [
            ...A.earn.map((e) => [e.name, e.n, e.amount]), ['รวมเงินได้', '', U.r2(earnTotal)], ...A.time.map((e) => [`หัก ${e.name.replace(/^หัก/, '')}`, '', -e.amount]),
            ...stat.map(([n, v]) => [n, '', -v]), ...A.ded.map((d) => [d.name, d.n, -d.amount]), ['จ่ายสุทธิให้พนักงาน', T.n, T.net],
            ['เงินสมทบประกันสังคม (นายจ้าง)', '', T.ssoEr], ...(T.pvdEr ? [['เงินสมทบกองทุนสำรองฯ (นายจ้าง)', '', T.pvdEr]] : []), ['ต้นทุนเงินเดือนรวมของนายจ้าง', '', T.cost],
          ] },
          { title: '2. รายการบันทึกบัญชี (สมุดรายวันทั่วไป)', sheet: 'สมุดรายวัน', cols: jCols, rows: A.lines },
          { title: '3. การจ่ายเงินและการนำส่ง', sheet: 'การจ่าย-นำส่ง', cols: [{ label: 'รายการ', get: (x) => x[0] }, { label: 'กำหนด', get: (x) => x[1] }, { label: 'จำนวนเงิน', get: (x) => x[2] }], rows: [
            ...Object.entries(A.banks).map(([b, x]) => [`โอนเงินเดือน ธ.${b} (${x.n} คน)`, run.payDate, x.amount]), ...(A.cash.n ? [[`จ่ายเงินสด/เช็ค (${A.cash.n} คน)`, run.payDate, A.cash.amount]] : []),
            ...A.remit.map((x) => [`นำส่ง${x.what}`, x.due || x.note || '', x.amount]),
          ] },
          { title: '4. ต้นทุนตามแผนก', sheet: 'ต้นทุนตามแผนก', cols: [
            { label: 'แผนก', get: (d) => d.dept }, { label: 'คน', get: (d) => d.n }, { label: 'เงินได้หลังหักขาด/สาย', get: (d) => U.r2(d.gross - d.timeDed) },
            { label: 'สมทบนายจ้าง', get: (d) => U.r2(d.ssoEr + d.pvdEr) }, { label: 'ต้นทุนรวม', get: (d) => d.cost },
          ], rows: A.depts },
        ],
      };
    },

    sso(body, run) {
      const s = Store.s, S = s.pay.settings;
      const rows = run.rows.filter((r) => r.sso > 0).map((r, i) => ({ ...r, no: i + 1, ...splitName(r.name) }));
      const sum = (f) => U.sum(rows, f);
      body.innerHTML = `<div class="card">${this.head('รายละเอียดการนำส่งเงินสมทบ (สปส.1-10 ส่วนที่ 2)', [
        ['งวดค่าจ้าง', U.fmtPeriod(run.pk)], ['เลขที่บัญชีนายจ้าง', esc(S.ssoAccount || '– (ระบุที่ตั้งค่าเงินเดือน)')],
        ['จำนวนผู้ประกันตน', `${rows.length} คน`], ['ค่าจ้างที่ใช้คำนวณรวม', m2(sum((r) => r.ssoBase))],
        ['เงินสมทบผู้ประกันตน', m2(sum((r) => r.sso))], ['เงินสมทบนายจ้าง', m2(sum((r) => r.ssoEr))],
        ['รวมเงินที่ต้องนำส่ง', `<b>${m2(sum((r) => r.sso + r.ssoEr))}</b>`], ['กำหนดนำส่ง', `ภายใน ${U.fmtDate(nextMonthDay(run.pk, 15))}`],
      ], `อัตรา ${S.ssoRate}% ฐานค่าจ้างขั้นต่ำ ${U.num(S.ssoMin)} สูงสุด ${U.num(S.ssoMax)} บาท · ค่าจ้างจริงที่สูงกว่าเพดานจะคำนวณที่ ${U.num(S.ssoMax)} บาท`)}${this.tail()}</div>`;
      const cols = [
        { key: 'no', label: 'ลำดับ', align: 'r' },
        { key: 'taxId', label: 'เลขประจำตัวประชาชน', render: (r) => `<span class="mono">${esc(r.taxId || '—')}</span>` },
        { key: 'name', label: 'ชื่อ-สกุล', render: (r) => who(r) },
        { key: 'ssoWage', label: 'ค่าจ้างที่จ่ายจริง', align: 'r', render: (r) => m2(r.ssoWage) },
        { key: 'ssoBase', label: 'ค่าจ้างที่ใช้คำนวณ', align: 'r', render: (r) => m2(r.ssoBase) },
        { key: 'sso', label: 'สมทบลูกจ้าง', align: 'r', render: (r) => m2(r.sso) },
        { key: 'ssoEr', label: 'สมทบนายจ้าง', align: 'r', render: (r) => m2(r.ssoEr) },
      ];
      const table = this.table(body, cols, rows, (rs) => `<tr><td colspan="3">รวม ${rs.length} คน</td><td class="r">${m2(U.sum(rs, (r) => r.ssoWage))}</td><td class="r">${m2(U.sum(rs, (r) => r.ssoBase))}</td><td class="r">${m2(U.sum(rs, (r) => r.sso))}</td><td class="r">${m2(U.sum(rs, (r) => r.ssoEr))}</td></tr>`);
      return {
        table, rows, file: `sso-1-10_${run.pk}.csv`,
        cols: [
          { label: 'ลำดับ', get: (r) => r.no }, { label: 'เลขประจำตัวประชาชน', get: (r) => r.taxId }, { label: 'คำนำหน้า', get: (r) => r.prefix },
          { label: 'ชื่อ', get: (r) => r.first }, { label: 'สกุล', get: (r) => r.last }, { label: 'ค่าจ้างที่จ่ายจริง', get: (r) => r.ssoWage },
          { label: 'ค่าจ้างที่ใช้คำนวณ', get: (r) => r.ssoBase }, { label: 'เงินสมทบผู้ประกันตน', get: (r) => r.sso }, { label: 'เงินสมทบนายจ้าง', get: (r) => r.ssoEr },
        ],
      };
    },

    pvd(body, run) {
      const rows = run.rows.filter((r) => r.pvd > 0 || r.pvdEr > 0).map((r, i) => ({ ...r, no: i + 1, pct: (r.pvdPct != null ? r.pvdPct : ((Store.ix().emps[r.e] || {}).pay || {}).pvd) || 0 }));
      const sum = (f) => U.sum(rows, f);
      body.innerHTML = `<div class="card">${this.head('รายงานนำส่งกองทุนสำรองเลี้ยงชีพ', [
        ['งวด', U.fmtPeriod(run.pk)], ['จำนวนสมาชิก', `${rows.length} คน`],
        ['ลูกจ้างสะสม', m2(sum((r) => r.pvd))], ['นายจ้างสมทบ', m2(sum((r) => r.pvdEr))], ['รวมที่ต้องนำส่ง', `<b>${m2(sum((r) => r.pvd + r.pvdEr))}</b>`],
      ], 'นำส่งให้ผู้จัดการกองทุนตามกำหนดของกองทุน · ฐานคำนวณ = เงินเดือน (รายวัน = ค่าแรงที่ได้รับ)')}${this.tail()}</div>`;
      const cols = [
        { key: 'no', label: 'ลำดับ', align: 'r' },
        { key: 'name', label: 'ชื่อ-สกุล', render: (r) => who(r) },
        { key: 'pct', label: '% สะสม', align: 'r', render: (r) => U.num(r.pct, 1) },
        { key: 'pvd', label: 'ลูกจ้างสะสม', align: 'r', render: (r) => m2(r.pvd) },
        { key: 'pvdEr', label: 'นายจ้างสมทบ', align: 'r', render: (r) => m2(r.pvdEr) },
        { key: 'tot', label: 'รวม', align: 'r', sv: (r) => r.pvd + r.pvdEr, render: (r) => m2(r.pvd + r.pvdEr) },
      ];
      const table = this.table(body, cols, rows, (rs) => `<tr><td colspan="3">รวม ${rs.length} คน</td><td class="r">${m2(U.sum(rs, (r) => r.pvd))}</td><td class="r">${m2(U.sum(rs, (r) => r.pvdEr))}</td><td class="r">${m2(U.sum(rs, (r) => r.pvd + r.pvdEr))}</td></tr>`);
      return {
        table, rows, file: `pvd_${run.pk}.csv`,
        cols: [{ label: 'ลำดับ', get: (r) => r.no }, { label: 'รหัสพนักงาน', get: (r) => r.code }, { label: 'ชื่อ-สกุล', get: (r) => r.name }, { label: '% สะสม', get: (r) => r.pct },
          { label: 'ลูกจ้างสะสม', get: (r) => r.pvd }, { label: 'นายจ้างสมทบ', get: (r) => r.pvdEr }, { label: 'รวม', get: (r) => U.r2(r.pvd + r.pvdEr) }],
      };
    },

    // หักเงินกู้สวัสดิการ / กยศ. ของงวด + ยอดคงเหลือ (กยศ. ใช้ส่งให้กองทุนตามรอบ)
    loan(body, run) {
      const emps = Store.ix().emps;
      const rows = [];
      run.rows.forEach((r) => (r.deductions || []).filter((d) => d.code !== 'STU' && (d.loanId || d.code === 'LOAN')).forEach((d) => {
        const emp = emps[r.e], ln = emp && ((emp.pay || {}).loans || []).find((l) => l.id === d.loanId);
        const left = ln ? Math.max(0, U.r2((+ln.principal || 0) - (+ln.paid0 || 0) - Pay.loanPaid(Store.s, run.pk, r.e, ln.id) - d.amount)) : null;
        rows.push({ e: r.e, code: r.code, name: r.name, taxId: r.taxId, type: 'เงินกู้สวัสดิการ', ref: (ln && ln.name) || '', amount: d.amount, left });
      }));
      rows.forEach((r, i) => (r.no = i + 1));
      body.innerHTML = `<div class="card">${this.head('รายงานหักเงินกู้สวัสดิการ', [
        ['งวด', U.fmtPeriod(run.pk)], ['จำนวนรายการ', `${rows.length} รายการ`], ['ยอดหักรวม', `<b>${m2(U.sum(rows, (r) => r.amount))}</b>`],
      ], 'ตั้งยอดกู้/งวดละ/เริ่มหักได้ที่ ตั้งค่าเงินเดือน > ข้อมูลพนักงาน · หยุดหักเองเมื่อครบยอด · กยศ. แยกอยู่ที่รายงาน กยศ.')}${this.tail()}</div>`;
      const cols = [
        { key: 'no', label: 'ลำดับ', align: 'r' }, { key: 'taxId', label: 'เลขประจำตัวประชาชน', render: (r) => `<span class="mono">${esc(r.taxId || '—')}</span>` },
        { key: 'name', label: 'ชื่อ-สกุล', render: (r) => who(r) },
        { key: 'type', label: 'ประเภท' }, { key: 'ref', label: 'อ้างอิง' },
        { key: 'amount', label: 'หักงวดนี้', align: 'r', render: (r) => m2(r.amount) },
        { key: 'left', label: 'คงเหลือ', align: 'r', render: (r) => (r.left == null ? '—' : m2(r.left)) },
      ];
      const table = this.table(body, cols, rows, (rs) => `<tr><td colspan="5">รวม ${rs.length} รายการ</td><td class="r">${m2(U.sum(rs, (r) => r.amount))}</td><td></td></tr>`);
      return {
        table, rows, file: `loans_${run.pk}.csv`,
        cols: [{ label: 'ลำดับ', get: (r) => r.no }, { label: 'เลขประจำตัวประชาชน', get: (r) => r.taxId }, { label: 'รหัสพนักงาน', get: (r) => r.code }, { label: 'ชื่อ-สกุล', get: (r) => r.name },
          { label: 'ประเภท', get: (r) => r.type }, { label: 'อ้างอิง', get: (r) => r.ref }, { label: 'หักงวดนี้', get: (r) => r.amount }, { label: 'คงเหลือ', get: (r) => r.left }],
      };
    },

    pnd1(body, run) {
      const s = Store.s, S = s.pay.settings;
      const rows = run.rows.filter((r) => r.taxIncome > 0 && (!st.taxOnly || r.tax > 0)).map((r, i) => ({ ...r, no: i + 1, ...splitName(r.name) }));
      const taxOff = !Pay.taxOn(S, run.payDate.slice(0, 7)) ? UI.banner('info', `งวดนี้บริษัท<b>ไม่หักภาษี ณ ที่จ่าย</b> (ตั้งค่า "หักภาษี" ที่ ตั้งค่าเงินเดือน → อัตรา) — ไม่มีภาษีให้นำส่ง · ภาษีตามสูตรที่ยังไม่ได้หัก ${m2(U.sum(run.rows, (r) => r.taxEst || 0))} บาท`) : '';
      body.innerHTML = `${taxOff}<div class="card">${this.head('ใบแนบ ภ.ง.ด.1 — ภาษีเงินได้หัก ณ ที่จ่าย (มาตรา 40(1))', [
        ['เดือนที่จ่าย', U.fmtPeriod(run.payDate.slice(0, 7))], ['เลขประจำตัวผู้เสียภาษีผู้จ่าย', `${esc(S.companyTaxId || '– (ระบุที่ตั้งค่าเงินเดือน)')} สาขา ${esc(S.companyBranch || '00000')}`],
        ['จำนวนราย', `${rows.length} ราย`], ['เงินได้ที่จ่ายรวม', m2(U.sum(rows, (r) => r.taxIncome))],
        ['ภาษีที่หักและนำส่ง', `<b>${m2(U.sum(rows, (r) => r.tax))}</b>`], ['กำหนดยื่น', `ภายใน ${U.fmtDate(nextMonthDay(run.payDate.slice(0, 7), 7))} (ยื่นออนไลน์ขยายถึง ${U.fmtDate(nextMonthDay(run.payDate.slice(0, 7), 15))})`],
      ], `เงื่อนไขการหักภาษี 1 = หัก ณ ที่จ่าย${this.taxNote(run.rows)}`, `<label class="check"><input type="checkbox" data-taxonly ${st.taxOnly ? 'checked' : ''}> แสดงเฉพาะรายที่มีภาษีหัก</label>`)}${this.tail()}</div>`;
      body.querySelector('[data-taxonly]').addEventListener('change', (e) => {
        st.taxOnly = e.target.checked;
        PL.App.rerender();
      });
      const cols = [
        { key: 'no', label: 'ลำดับ', align: 'r' },
        { key: 'taxId', label: 'เลขประจำตัวผู้เสียภาษี', render: (r) => `<span class="mono">${esc(r.taxId || '—')}</span>` },
        { key: 'name', label: 'ชื่อ-สกุล', render: (r) => who(r) },
        { key: 'payDate', label: 'วันที่จ่าย', sort: false, render: () => U.fmtDateNum(run.payDate) },
        { key: 'taxIncome', label: 'เงินได้ที่จ่าย', align: 'r', render: (r) => m2(r.taxIncome) },
        { key: 'tax', label: 'ภาษีที่หัก', align: 'r', render: (r) => (r.tax ? `<b>${m2(r.tax)}</b>` : '<span class="muted">0.00</span>') },
        { key: 'cond', label: 'เงื่อนไข', sort: false, align: 'r', render: () => '1' },
      ];
      const table = this.table(body, cols, rows, (rs) => `<tr><td colspan="4">รวม ${rs.length} ราย</td><td class="r">${m2(U.sum(rs, (r) => r.taxIncome))}</td><td class="r">${m2(U.sum(rs, (r) => r.tax))}</td><td></td></tr>`);
      return {
        table, rows, file: `pnd1_${run.payDate.slice(0, 7)}.csv`,
        cols: [
          { label: 'ลำดับ', get: (r) => r.no }, { label: 'เลขประจำตัวผู้เสียภาษี', get: (r) => r.taxId }, { label: 'คำนำหน้า', get: (r) => r.prefix },
          { label: 'ชื่อ', get: (r) => r.first }, { label: 'สกุล', get: (r) => r.last }, { label: 'วันที่จ่าย', get: () => U.fmtDateNum(run.payDate) },
          { label: 'เงินได้ที่จ่าย', get: (r) => r.taxIncome }, { label: 'ภาษีที่หัก', get: (r) => r.tax }, { label: 'เงื่อนไข', get: () => 1 },
        ],
      };
    },

    bank(body, run) {
      const s = Store.s, S = s.pay.settings;
      const pay = run.rows.filter((r) => r.net > 0);
      const rows = pay.filter((r) => r.acct).map((r, i) => ({ ...r, no: i + 1 }));
      const missing = pay.filter((r) => !r.acct);
      const byBank = {};
      rows.forEach((r) => {
        const b = (byBank[r.bank || '-'] = byBank[r.bank || '-'] || { n: 0, amt: 0 });
        b.n++;
        b.amt += r.net;
      });
      const noAcct = missing.length ? UI.banner('warn', `ไม่มีบัญชีธนาคาร ${missing.length} คน (จ่ายเงินสด/เช็ค ${m2(U.sum(missing, (r) => r.net))} บาท): ${missing.map((r) => esc(`${r.code} ${r.name}`)).join(', ')} — <a href="#/paysetup">เพิ่มบัญชี</a>`) : '';
      body.innerHTML = `${noAcct}<div class="card">${this.head('รายการโอนเงินเดือนเข้าบัญชีพนักงาน', [
        ['วันที่โอน', U.fmtDate(run.payDate)], ['บัญชีบริษัท', esc(S.companyBank ? `${S.companyBank} ${S.companyAccount}` : '– (ระบุที่ตั้งค่าเงินเดือน)')],
        ['จำนวนรายการ', `${rows.length} รายการ`], ['ยอดโอนรวม', `<b>${m2(U.sum(rows, (r) => r.net))}</b>`],
        ...Object.entries(byBank).map(([b, x]) => [`ธนาคาร${esc(b)}`, `${m2(x.amt)} (${x.n} ราย)`]),
      ])}${this.tail()}</div>`;
      const cols = [
        { key: 'no', label: 'ลำดับ', align: 'r' },
        { key: 'bank', label: 'ธนาคาร' },
        { key: 'acct', label: 'เลขที่บัญชี', render: (r) => `<span class="mono">${esc(r.acct)}</span>` },
        { key: 'name', label: 'ชื่อบัญชี', render: (r) => who(r) },
        { key: 'net', label: 'จำนวนเงิน', align: 'r', render: (r) => `<b>${m2(r.net)}</b>` },
      ];
      const table = this.table(body, cols, rows, (rs) => `<tr><td colspan="4">รวม ${rs.length} รายการ</td><td class="r">${m2(U.sum(rs, (r) => r.net))}</td></tr>`);
      return {
        table, rows, file: `bank-transfer_${run.pk}.csv`,
        cols: [
          { label: 'ลำดับ', get: (r) => r.no }, { label: 'ธนาคาร', get: (r) => r.bank }, { label: 'เลขที่บัญชี', get: (r) => String(r.acct).replace(/\D/g, '') },
          { label: 'ชื่อบัญชี', get: (r) => r.name }, { label: 'จำนวนเงิน', get: (r) => r.net.toFixed(2), num: (r) => r.net }, { label: 'รหัสพนักงาน', get: (r) => r.code },
        ],
      };
    },

    /* ---------- รายงานตาราง: จอ ค้นหา กรองแผนก ยอดรวม และส่งออก ใช้โครงเดียวกัน ---------- */
    grid(body, rep, { title, kv, note = '', file, extra = '', keep, sortKey }) {
      const cell = (c, v) => (c.pct ? (v == null ? '–' : `${U.num(v, 1)}%`) : c.money ? (v ? m2(v) : '<span class="muted">–</span>') : c.num ? U.num(v) : String(v || '').length > 24 ? `<span class="notes">${esc(v)}</span>` : `<span class="nowrap">${esc(v)}</span>`);
      const right = (c) => c.money || c.num || c.pct;
      const isSum = (c) => c.money || (c.num && c.k !== 'no');
      const bar = `${rep.rows.some((r) => r.dept != null) ? `<select class="input sm" data-fdept aria-label="แผนก">${UI.deptOptions(st.dept)}</select>` : ''}<input class="input sm search-in" data-find placeholder="ค้นหาชื่อ / รหัส" aria-label="ค้นหา" value="${esc(st.find)}">${extra}`;
      body.innerHTML = `<div class="card">${this.head(title, kv(rep.rows), note, bar)}
        <div data-sum></div>${this.tail()}</div>`;
      const scr = rep.cols.filter((c) => c.k !== 'name'); // บนจอ รหัส+ชื่อรวมเป็นช่องเดียว (ไฟล์ส่งออกยังแยกช่อง)
      const foot = (rs) => {
        const lead = scr.findIndex(isSum);
        return `<tr><td colspan="${lead}"><b>รวม ${U.num(rs.length)} รายการ</b></td>${scr.slice(lead).map((c) => `<td class="${right(c) ? 'r' : ''}"><b>${isSum(c) ? (c.money ? m2(U.sum(rs, (r) => r[c.k] || 0)) : U.num(U.sum(rs, (r) => r[c.k]))) : ''}</b></td>`).join('')}</tr>`;
      };
      const table = new UI.DataTable({
        pageSize: 50, compact: true, sortKey, footer: foot,
        columns: scr.map((c) => ({ key: c.k, label: c.k === 'code' ? 'พนักงาน' : c.label, align: right(c) ? 'r' : '', render: (r) => (c.k === 'code' ? who(r) : c.k === 'acct' || c.k === 'taxId' ? `<span class="mono nowrap">${esc(r[c.k] || '—')}</span>` : cell(c, r[c.k])) })),
      });
      const sumBox = body.querySelector('[data-sum]'), head = this._head;
      const sumTable = (x) => `<div class="tbl-wrap rp-sum"><table class="tbl compact rep-tbl"><thead><tr>${x.cols.map((c) => `<th class="${right(c) ? 'r' : ''}">${c.label}</th>`).join('')}</tr></thead><tbody>${x.rows.map((r) => `<tr>${x.cols.map((c) => `<td class="${right(c) ? 'r' : ''}">${cell(c, r[c.k])}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr class="rep-total">${x.cols.map((c) => `<td class="${right(c) ? 'r' : ''}">${x.total[c.k] == null ? '' : cell(c, x.total[c.k])}</td>`).join('')}</tr></tfoot></table></div>`;
      const apply = () => {
        const q = st.find.toLowerCase();
        const shown = rep.rows.filter((r) => (!st.dept || r.dept == null || r.dept === st.dept) && (!q || `${r.code || ''} ${r.name || ''} ${r.dept || ''} ${r.cc || ''} ${r.code ? U.nick(r.code) : ''}`.toLowerCase().includes(q)));
        table.setRows(keep ? shown.filter(keep) : shown);
        // ตัวเลขสรุป (จอและไฟล์ส่งออก) = ยอดของคนที่กรองอยู่ ตรงกับตาราง
        head.kv = kv(shown);
        body.querySelector('[data-kv]').innerHTML = tiles(head.kv);
        if (rep.summary) sumBox.innerHTML = sumTable(rep.summary(table._rows));
      };
      body.querySelector('[data-tbl]').appendChild(table.el);
      apply();
      const dept = body.querySelector('[data-fdept]');
      if (dept) dept.addEventListener('change', (e) => ((st.dept = e.target.value), apply()));
      body.querySelector('[data-find]').addEventListener('input', U.debounce((e) => ((st.find = e.target.value.trim()), apply()), 150));
      const xcols = (cols) => cols.map((c) => ({ label: c.label, get: (r) => (r[c.k] == null ? '' : r[c.k]), noSum: !isSum(c) }));
      return {
        table, apply, rows: rep.rows, cols: xcols(rep.cols), file,
        // ไฟล์พิมพ์/Excel ได้ทั้งตารางสรุปและรายการ (CSV = รายการอย่างเดียว)
        get sections() {
          if (!rep.summary) return null;
          const x = rep.summary(table._rows);
          return [
            { title: 'สรุป', sheet: 'สรุป', cols: xcols(x.cols).map((c) => ({ ...c, noSum: true })), rows: [...x.rows, x.total], boldLast: true },
            { title: 'รายละเอียด', sheet: 'รายละเอียด', cols: xcols(rep.cols), rows: table._rows },
          ];
        },
      };
    },
    meta(run) {
      return `งวด ${U.fmtPeriod(run.pk)} · วันที่จ่าย ${U.fmtDate(run.payDate)} · ${run.status === 'APPROVED' ? 'ปิดงวดแล้ว' : 'ฉบับร่าง — ยังไม่ปิดงวด'}`;
    },

    register(body, run) {
      return this.grid(body, PL.PayRep.register(Store.s, run), {
        title: 'Payroll Register', note: this.meta(run), file: `payroll-register_${run.pk}.csv`, sortKey: 'code',
        kv: (rs) => [['พนักงาน', `${rs.length} คน`], ['รวมเงินได้', total(rs, 'gross')], ['รวมรายการหัก', total(rs, 'ded')], ['เงินได้สุทธิ', `<b>${total(rs, 'net')}</b>`]],
      });
    },
    earn(body, run) {
      return this.grid(body, PL.PayRep.itemised(Store.s, run, 'earn'), { title: 'รายงานรายได้ (Earnings)', note: this.meta(run), file: `earnings_${run.pk}.csv`, sortKey: 'code', kv: (rs) => [['พนักงาน', `${rs.length} คน`], ['รวมเงินได้', `<b>${total(rs, 'total')}</b>`], ['ค่าล่วงเวลา', total(rs, 'E:OT')]] });
    },
    deduct(body, run) {
      return this.grid(body, PL.PayRep.itemised(Store.s, run, 'ded'), { title: 'รายงานรายการหัก (Deductions)', note: this.meta(run), file: `deductions_${run.pk}.csv`, sortKey: 'code', kv: (rs) => [['พนักงาน', `${rs.length} คน`], ['รวมรายการหัก', `<b>${total(rs, 'total')}</b>`], ['ประกันสังคม', total(rs, 'D:SSO')], ['ภาษี', total(rs, 'D:TAX')], ['หักขาด / ลา / สาย', total(rs, 'D:ABS', 'D:UNP', 'D:LATE', 'D:EARLY')]] });
    },
    netpay(body, run) {
      return this.grid(body, PL.PayRep.netpay(Store.s, run), { title: 'รายงานเงินได้สุทธิ (Gross → Net)', note: this.meta(run), file: `net-pay_${run.pk}.csv`, sortKey: 'code', kv: (rs) => [['พนักงาน', `${rs.length} คน`], ['Gross Pay', total(rs, 'gross')], ['รวมหัก', m2(U.sum(rs, (r) => r.gross - r.net))], ['Net Pay', `<b>${total(rs, 'net')}</b>`]] });
    },
    compare(body, run) {
      const s = Store.s, pp = U.periodShift(run.pk, -1), raw = s.pay.runs[pp];
      if (!raw) {
        body.innerHTML = `<div class="card">${this.head('รายงานเปรียบเทียบเงินเดือน', [], '')}${UI.empty(`ยังไม่มีเงินเดือนงวด ${U.fmtPeriod(pp)} ให้เทียบ`)}</div>`;
        return null;
      }
      const prev = PL.Co ? PL.Co.run(raw, pp) : raw;
      const out = this.grid(body, PL.PayRep.compare(s, run, prev), {
        title: 'รายงานเปรียบเทียบเงินเดือน', note: `${U.fmtPeriod(run.pk)} เทียบกับ ${U.fmtPeriod(pp)}`, file: `payroll-compare_${run.pk}.csv`, sortKey: 'code',
        kv: (rs) => {
          const d = U.r2(U.sum(rs, (r) => r.dNet));
          return [['สุทธิงวดก่อน', `${total(rs, 'prevNet')} (${rs.filter((r) => r.status !== 'เพิ่มในงวดนี้').length} คน)`], ['สุทธิงวดนี้', `${total(rs, 'net')} (${rs.filter((r) => r.status !== 'ไม่มีในงวดนี้').length} คน)`], ['ผลต่าง', `<b>${d > 0 ? '+' : ''}${m2(d)}</b>`]];
        },
        extra: `<label class="check"><input type="checkbox" data-changed ${st.changed ? 'checked' : ''}> เฉพาะคนที่ยอดเปลี่ยน</label>`,
        keep: (r) => !st.changed || r.status !== 'เท่าเดิม',
      });
      body.querySelector('[data-changed]').addEventListener('change', (e) => ((st.changed = e.target.checked), out.apply()));
      return out;
    },
    // แสดงทั้งสองบริษัทเสมอ (ใช้งวดเต็ม ไม่ใช่มุมมองบริษัทที่เลือก) เพื่อเทียบต้นทุนข้ามบริษัทได้
    cost(body, run) {
      const s = Store.s, ix = Store.ix(), whole = s.pay.runs[run.pk] || run;
      const companyOf = (r) => {
        const e = ix.emps[r.e];
        return !e ? '' : PL.Co && PL.Co.companyAt ? PL.Co.companyAt(e, `${run.pk}-25`) : e.company || '';
      };
      const rep = PL.PayRep.cost(s, whole, companyOf);
      const out = this.grid(body, rep, {
        title: 'รายงานต้นทุนเงินเดือน — บริษัท / แผนก / Cost Center', note: `${this.meta(run)} · ต้นทุน = เงินได้ − หักขาด/สาย + นายจ้างสมทบ`, file: `payroll-cost_${run.pk}.csv`,
        kv: (rs) => [['ต้นทุนรวม', `<b>${total(rs, 'cost')}</b>`], ['พนักงาน', `${U.sum(rs, (r) => r.n)} คน`], ['ค่าล่วงเวลา', total(rs, 'ot')], ['นายจ้างสมทบ', total(rs, 'ssoEr', 'pvdEr')]],
        extra: `<span class="spacer"></span><button type="button" class="btn sm" data-cc>${UI.icon('edit', 14)} กำหนดรหัส Cost Center</button>`,
      });
      body.querySelector('[data-cc]').addEventListener('click', () => this.costCenters(rep.rows));
      return out;
    },
    costCenters(rows) {
      const s = Store.s, map = s.pay.settings.costCenters || {};
      const m = UI.modal({
        title: 'รหัส Cost Center ตามแผนก', sub: 'ใช้ในรายงานต้นทุนเท่านั้น ไม่กระทบการคำนวณเงินเดือน', size: 'md',
        body: `<table class="tbl compact"><thead><tr><th>บริษัท</th><th>แผนก</th><th style="width:170px">Cost Center</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.company || '–')}</td><td>${esc(r.dept)}</td><td><input class="input sm" data-key="${esc(PL.PayRep.ccKey(r.company, r.dept))}" value="${esc(r.cc)}"></td></tr>`).join('')}</tbody></table>`,
        footer: '<button class="btn" data-close>ยกเลิก</button><button class="btn primary" data-ok>บันทึก</button>',
      });
      m.$('[data-ok]').addEventListener('click', () => {
        const next = { ...map };
        m.$$('[data-key]').forEach((i) => (i.value.trim() ? (next[i.dataset.key] = i.value.trim()) : delete next[i.dataset.key]));
        s.pay.settings.costCenters = next; // ไม่เรียก Pay.touch: ตัวเลขเงินเดือนไม่เปลี่ยน งวดจึงไม่ต้องคำนวณใหม่
        Store.commit('กำหนดรหัส Cost Center', `${Object.keys(next).length} แผนก`);
        m.close();
        UI.toast('บันทึกรหัส Cost Center แล้ว');
        PL.App.rerender();
      });
    },

    stu(body, run) {
      const rep = PL.PayRep.stu(Store.s, run);
      const month = run.payDate.slice(0, 7);
      return this.grid(body, rep, {
        title: 'รายงาน กยศ. — ยอดหักและยอดนำส่ง', file: `slf_${run.pk}.csv`, note: `${this.meta(run)} · นำส่งพร้อมภาษีหัก ณ ที่จ่าย (ระบบ e-PaySLF) — ยอดรายคนควรตรงกับหนังสือแจ้งของ กยศ.`,
        kv: (rs) => [['ผู้กู้', `${new Set(rs.map((r) => r.e)).size} คน`], ['ยอดหักรวม', total(rs, 'amount')], ['ยอดนำส่ง', `<b>${total(rs, 'amount')}</b>`], ['กำหนดนำส่ง', `ภายใน ${U.fmtDate(nextMonthDay(month, 7))} (ออนไลน์ถึงวันที่ 15)`]],
      });
    },

    year(body) {
      const s = Store.s;
      if (!st.year) st.year = Store.pk.slice(0, 4);
      const ys = Pay.yearSummary(s, st.year);
      body.innerHTML = `<div class="card">${this.head('สรุปเงินได้และภาษีทั้งปี', [
        ['พนักงาน', `${ys.rows.length} คน`], ['เงินได้รวม', m2(U.sum(ys.rows, (r) => r.taxIncome))], ['ภาษีหัก ณ ที่จ่ายรวม', m2(U.sum(ys.rows, (r) => r.tax))], ['งวดที่ปิดแล้ว', `${ys.periods.length} งวด`],
      ], `นับเฉพาะงวดที่ปิดแล้ว: ${ys.periods.length ? ys.periods.map(U.fmtPeriodShort).join(', ') : '–'} — ใช้เป็นข้อมูลสำหรับหนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) และ ภ.ง.ด.1ก`, yearSelect(s))}${this.tail()}</div>`;
      bindYear(body);
      const c = (key, label) => ({ key, label, align: 'r', render: (r) => m2(r[key]) });
      const cols = [
        { key: 'code', label: 'พนักงาน', render: (r) => who(r) },
        { key: 'taxId', label: 'เลขผู้เสียภาษี', render: (r) => `<span class="mono">${esc(r.taxId || '—')}</span>` },
        { key: 'months', label: 'จำนวนงวด', align: 'r', sv: (r) => r.months.length, render: (r) => r.months.length },
        c('taxIncome', 'เงินได้พึงประเมิน'), c('tax', 'ภาษีหัก ณ ที่จ่าย'), c('sso', 'ประกันสังคม'), c('pvd', 'กองทุนสำรองฯ'), c('net', 'รับสุทธิ'),
      ];
      const table = new UI.DataTable({ pageSize: 50, compact: true, columns: cols, sortKey: 'code' });
      table.setRows(ys.rows);
      body.querySelector('[data-tbl]').appendChild(table.el);
      return {
        table, rows: ys.rows, file: `payroll-year_${st.year}.csv`,
        cols: [
          { label: 'รหัสพนักงาน', get: (r) => r.code }, { label: 'ชื่อ-สกุล', get: (r) => r.name }, { label: 'เลขประจำตัวผู้เสียภาษี', get: (r) => r.taxId },
          { label: 'จำนวนงวด', get: (r) => r.months.length }, { label: 'เงินได้พึงประเมิน', get: (r) => r.taxIncome }, { label: 'ภาษีหัก ณ ที่จ่าย', get: (r) => r.tax },
          { label: 'ประกันสังคม', get: (r) => r.sso }, { label: 'กองทุนสำรองเลี้ยงชีพ', get: (r) => r.pvd }, { label: 'รับสุทธิ', get: (r) => r.net },
        ],
      };
    },

    // คำเตือนก่อนใช้เอกสารรายปี
    yearWarn(s, A) {
      const S = s.pay.settings;
      const w = [];
      if (!A.complete) w.push(`ยังไม่ได้ปิดงวด ธ.ค. ${+st.year + 543} — ตัวเลขยังไม่ครบทั้งปี (ปิดแล้ว: ${A.periods.map(U.fmtPeriodShort).join(', ') || '–'})`);
      if (!U.taxIdValid(S.companyTaxId)) w.push('เลขประจำตัวผู้เสียภาษีบริษัทยังไม่ได้กรอกหรือไม่ถูกต้อง — <a href="#/paysetup?tab=rates">ตั้งค่าเงินเดือน > อัตรา</a>');
      if (!s.company.address) w.push('ยังไม่มีที่อยู่บริษัท — <a href="#/settings">ตั้งค่า > ทั่วไป</a>');
      const badId = A.rows.filter((r) => !U.taxIdValid(r.taxId)).length;
      const noAddr = A.rows.filter((r) => !r.address).length;
      if (badId) w.push(`เลขผู้เสียภาษีพนักงานไม่มี/ไม่ถูกต้อง ${badId} คน`);
      if (noAddr) w.push(`ยังไม่มีที่อยู่พนักงาน ${noAddr} คน — <a href="#/paysetup">ตั้งค่าเงินเดือน</a>`);
      return w.length ? UI.banner('warn', w.join('<br>')) : '';
    },

    pnd1k(body) {
      const s = Store.s, S = s.pay.settings;
      if (!st.year) st.year = Store.pk.slice(0, 4);
      const A = annual(s, st.year), rows = A.rows;
      const y = +st.year;
      body.innerHTML = `${this.yearWarn(s, A)}<div class="card">${this.head('ภ.ง.ด.1ก — ภาษีเงินได้หัก ณ ที่จ่ายประจำปี', [
        ['จำนวนราย', `${rows.length} ราย`], ['เงินได้ตามมาตรา 40(1) รวม', m2(U.sum(rows, (r) => r.taxIncome))], ['ภาษีที่หักนำส่งรวม', `<b>${m2(U.sum(rows, (r) => r.tax))}</b>`],
        ['เลขผู้เสียภาษีผู้มีหน้าที่หัก', `${esc(U.fmtTaxId(S.companyTaxId) || '–')} สาขา ${esc(S.companyBranch || '00000')}`], ['กำหนดยื่น', `ภายใน ${U.fmtDate(`${y + 1}-02-28`)}`],
      ], 'นับจากงวดที่ปิดแล้วในปีภาษี · ไม่รวมเงินได้จากนายจ้างเดิม · เงื่อนไขการหักภาษี 1 = หัก ณ ที่จ่าย · ตรวจกำหนดยื่นล่าสุดกับกรมสรรพากร', yearSelect(s))}${this.tail()}</div>`;
      bindYear(body);
      const cols = [
        { key: 'no', label: 'ลำดับ', align: 'r' },
        { key: 'taxId', label: 'เลขประจำตัวผู้เสียภาษี', render: (r) => `<span class="mono">${esc(U.fmtTaxId(r.taxId) || '—')}</span>${r.taxId && !U.taxIdValid(r.taxId) ? ' ' + UI.pill('ไม่ถูกต้อง', 'bad') : ''}` },
        { key: 'name', label: 'ชื่อ-สกุล', render: (r) => who(r) },
        { key: 'address', label: 'ที่อยู่', render: (r) => (r.address ? `<span style="font-size:12px">${esc(r.address)}</span>` : '<span class="muted">–</span>') },
        { key: 'taxIncome', label: 'เงินได้ทั้งปี', align: 'r', render: (r) => m2(r.taxIncome) },
        { key: 'tax', label: 'ภาษีที่หักทั้งปี', align: 'r', render: (r) => (r.tax ? `<b>${m2(r.tax)}</b>` : '<span class="muted">0.00</span>') },
        { key: 'cond', label: 'เงื่อนไข', sort: false, align: 'r', render: () => '1' },
      ];
      const table = this.table(body, cols, rows, (rs) => `<tr><td colspan="4">รวม ${rs.length} ราย</td><td class="r">${m2(U.sum(rs, (r) => r.taxIncome))}</td><td class="r">${m2(U.sum(rs, (r) => r.tax))}</td><td></td></tr>`);
      return {
        table, rows, file: `pnd1k_${st.year}.csv`,
        cols: [
          { label: 'ลำดับ', get: (r) => r.no }, { label: 'เลขประจำตัวผู้เสียภาษี', get: (r) => r.taxId }, { label: 'คำนำหน้า', get: (r) => r.prefix },
          { label: 'ชื่อ', get: (r) => r.first }, { label: 'สกุล', get: (r) => r.last }, { label: 'ที่อยู่', get: (r) => r.address },
          { label: 'เงินได้ทั้งปี', get: (r) => r.taxIncome }, { label: 'ภาษีที่หักทั้งปี', get: (r) => r.tax }, { label: 'เงื่อนไข', get: () => 1 },
        ],
      };
    },

    cert(body) {
      const s = Store.s;
      if (!st.year) st.year = Store.pk.slice(0, 4);
      const A = annual(s, st.year);
      const list = A.rows;
      if (!list.some((r) => r.e === st.cert)) st.cert = list[0] ? list[0].e : '';
      const cur = list.find((r) => r.e === st.cert);
      body.innerHTML = `${this.yearWarn(s, A)}<div class="card rp-top">${this.head('หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ)', [['จำนวน', `${list.length} ราย`], ['เงินได้รวม', m2(U.sum(list, (r) => r.taxIncome))], ['ภาษีที่หักรวม', m2(U.sum(list, (r) => r.tax))]], '', yearSelect(s))}</div><div class="slip-layout">
        <div class="card slip-list"><div class="row" style="margin-bottom:8px"><input class="input sm" data-q placeholder="ค้นหา" value="${esc(st.q)}" style="flex:1;min-width:0"></div>
          <button class="btn primary sm" data-all style="width:100%;margin-bottom:8px">${UI.icon('printer', 15)} พิมพ์ทั้งหมด (${list.length} ฉบับ)</button>
          ${list.map((r) => `<button class="slip-item ${r.e === st.cert ? 'active' : ''}" data-e="${esc(r.e)}" ${st.q && !`${r.code} ${r.name} ${U.nick(r.code)}`.toLowerCase().includes(st.q.toLowerCase()) ? 'style="display:none"' : ''}><span>${esc(r.name)}<small>${esc(r.code)}${r.end ? ' · ลาออก' : ''}</small></span><small>${m2(r.tax)}</small></button>`).join('') || '<p class="muted">ยังไม่มีงวดที่ปิดแล้วในปีนี้</p>'}</div>
        <div class="card slip-preview">${cur ? `<div class="row" style="justify-content:flex-end;margin-bottom:10px"><button class="btn sm" data-one>${UI.icon('printer', 15)} พิมพ์ฉบับนี้</button></div>${certHtml(s, st.year, cur)}` : UI.empty('ไม่มีข้อมูล')}</div></div>`;
      bindYear(body);
      // กรองรายชื่อในที่ (ไม่ render ใหม่ เพื่อไม่ให้ช่องค้นหาเสียโฟกัส)
      body.querySelector('[data-q]').addEventListener('input', (e) => {
        st.q = e.target.value.trim();
        const qq = st.q.toLowerCase();
        body.querySelectorAll('[data-e]').forEach((b) => (b.style.display = !qq || b.textContent.toLowerCase().includes(qq) ? '' : 'none'));
      });
      body.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => {
        st.cert = b.dataset.e;
        PL.App.rerender();
      }));
      const print = (rows) => {
        if (!rows.length) return UI.toast('ไม่มีหนังสือรับรองให้พิมพ์', 'info');
        let root = document.getElementById('print-root');
        if (!root) {
          root = document.createElement('div');
          root.id = 'print-root';
          document.body.appendChild(root);
        }
        root.innerHTML = `<div class="certs-print">${rows.map((r) => certHtml(s, st.year, r)).join('')}</div>`;
        document.body.classList.add('printing-slips');
        const prev = document.title;
        document.title = rows.length === 1 ? `50ทวิ_${+st.year + 543}_${rows[0].code}` : `50ทวิ_${+st.year + 543}`;
        window.print();
        document.title = prev;
        document.body.classList.remove('printing-slips');
        root.innerHTML = '';
      };
      body.querySelector('[data-all]').addEventListener('click', () => print(list));
      const one = body.querySelector('[data-one]');
      if (one) one.addEventListener('click', () => print([cur]));
      return {
        print: () => print(cur ? [cur] : []), rows: list, file: `50tawi_${st.year}.csv`,
        cols: [
          { label: 'เลขที่', get: (r) => r.no }, { label: 'รหัสพนักงาน', get: (r) => r.code }, { label: 'ชื่อ-สกุล', get: (r) => r.name },
          { label: 'เลขประจำตัวผู้เสียภาษี', get: (r) => r.taxId }, { label: 'ที่อยู่', get: (r) => r.address }, { label: 'เงินได้ 40(1)', get: (r) => r.taxIncome },
          { label: 'ภาษีที่หัก', get: (r) => r.tax }, { label: 'ประกันสังคม', get: (r) => r.sso }, { label: 'กองทุนสำรองเลี้ยงชีพ', get: (r) => r.pvd },
        ],
      };
    },
  };
})(window);
