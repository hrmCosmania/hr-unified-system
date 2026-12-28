/* เงินเดือน: ตั้งค่า — ข้อมูลเงินเดือนพนักงาน / รายการเงินได้-เงินหัก / อัตราภาษีและประกันสังคม */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, UI = PL.UI, Store = PL.Store, Pay = PL.Payroll;
  PL.Views = PL.Views || {};
  const esc = U.esc;
  const st = { tab: 'emps', dept: '', q: '', missing: false };
  const MODE = { RECUR: 'ประจำทุกเดือน', ONCE: 'รายงวด' };
  const ACCT_USE = {
    EXP: 'Dr เงินเดือน ค่าแรง ตกเบิก (หักขาด/สายลดยอด) และเงินได้ระบบอื่น', OT: 'Dr ค่าล่วงเวลา', ALLOW: 'Dr เงินได้อื่นที่ไม่ได้ระบุบัญชี (ค่าตำแหน่ง ค่าเดินทาง ฯลฯ)',
    BONUS: 'Dr โบนัส / ค่าคอมมิชชั่น', SSO_ER: 'Dr ประกันสังคมส่วนนายจ้าง', PVD_ER: 'Dr กองทุนสำรองฯ ส่วนนายจ้าง',
    TAX_PAY: 'Cr ภาษีหัก ณ ที่จ่ายรอนำส่ง', SSO_PAY: 'Cr ประกันสังคมรอนำส่ง (ลูกจ้าง + นายจ้าง)', PVD_PAY: 'Cr กองทุนสำรองฯ รอนำส่ง (ลูกจ้าง + นายจ้าง)',
    DED: 'Cr เงินหักอื่นที่ไม่ได้ระบุบัญชี', NET_PAY: 'Cr เงินเดือนค้างจ่าย (ยอดโอนสุทธิ)',
  };

  const changed = (msg, detail) => {
    Pay.touch(Store.s);
    Store.commit(msg, detail);
  };

  // ไลบรารีอ่าน Excel โหลดเฉพาะตอนใช้ (รุ่นเดียวกับหน้าหลักของระบบ HR)
  let xlsxLoading = null;
  const loadXlsx = () =>
    g.XLSX ? Promise.resolve(g.XLSX) : (xlsxLoading = xlsxLoading || new Promise((res, rej) => {
      const el = document.createElement('script');
      el.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      el.onload = () => res(g.XLSX);
      el.onerror = () => { xlsxLoading = null; el.remove(); rej(new Error('โหลดตัวอ่าน Excel ไม่ได้ — ตรวจอินเทอร์เน็ตแล้วลองใหม่')); };
      document.head.appendChild(el);
    }));
  const readSheets = async (file) => {
    const X = await loadXlsx();
    const buf = new Uint8Array(await file.arrayBuffer());
    const isExcel = (buf[0] === 0x50 && buf[1] === 0x4b) || (buf[0] === 0xd0 && buf[1] === 0xcf);
    let wb;
    if (isExcel) wb = X.read(buf, { type: 'array' });
    else {
      // CSV จาก Excel ภาษาไทยอาจเป็น UTF-8 หรือ TIS-620 · raw = เก็บเป็นข้อความ (เลข 0 ข้างหน้าไม่หาย)
      let str;
      try { str = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { str = new TextDecoder('windows-874').decode(buf); }
      wb = X.read(str.replace(/^\uFEFF/, ''), { type: 'string', raw: true });
    }
    return wb.SheetNames.map((n) => X.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true }));
  };
  PL.loadXlsx = loadXlsx;
  PL.readSheets = readSheets;
  const readRows = async (file) => {
    const sheets = await readSheets(file);
    return sheets.find((r) => !PL.SalaryImport.plan(PL.Store.s, r).error) || sheets[0] || [];
  };

  PL.Views.paysetup = {
    render(el, params) {
      if (params.tab === 'raise') return PL.App.go('raise'); // ลิงก์เดิม: ย้ายเป็นเมนูของตัวเองแล้ว
      if (params.tab) st.tab = params.tab;
      el.innerHTML = `${UI.stepHeader('paysetup')}
        ${UI.tabs([
          { key: 'emps', label: 'ข้อมูลเงินเดือนพนักงาน', icon: 'users' },
          { key: 'items', label: 'รายการเงินได้ / เงินหัก', icon: 'list' },
          { key: 'rates', label: 'อัตราภาษีและประกันสังคม', icon: 'calculator' },
        ], st.tab)}<div data-body></div>`;
      el.querySelector('.tabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-tab]');
        if (b) PL.App.go('paysetup', { tab: b.dataset.tab });
      });
      this[st.tab](el.querySelector('[data-body]'));
      // ลิงก์จากโปรไฟล์พนักงานในระบบ HR: #/paysetup?tab=emps&emp=<รหัสพนักงาน> → เปิดฟอร์มของคนนั้นเลย
      // (ยังไม่พบ = อาจกำลังซิงก์รายชื่อจาก HR อยู่ จะลองอีกครั้งตอน route ใหม่หลังซิงก์เสร็จ)
      if (params.emp && st.tab === 'emps') {
        const emp = Store.s.employees.find((x) => x.code === params.emp);
        if (emp) {
          history.replaceState(null, '', '#/paysetup?tab=emps');
          setTimeout(() => this.empForm(emp), 0);
        }
      }
    },

    /* ---------- ข้อมูลเงินเดือนพนักงาน ---------- */
    emps(body) {
      const s = Store.s, items = Pay.itemMap(s);
      const missing = (e) => !e.pay.acct || !e.pay.taxId || !U.taxIdValid(e.pay.taxId);
      const recurTxt = (e) => Pay.recurOn(e.pay, Store.pk).map((r) => `${(items[r.code] || {}).name || r.code} ${U.num(r.amount, r.amount % 1 ? 2 : 0)}`).join(' · ');
      const allowTxt = (p) => [p.spouse && 'คู่สมรส', p.children && `บุตร ${p.children}`, p.parents && `บิดามารดา ${p.parents}`, p.life && `ประกันชีวิต ${U.num(p.life)}`, p.health && `ประกันสุขภาพ ${U.num(p.health)}`].filter(Boolean).join(' · ');
      // รวมคนที่ลาออกระหว่างงวดที่เลือก (ยังต้องจ่ายงวดสุดท้าย) · คนที่ลาออกก่อนงวดยังซ่อนตามเดิม
      const staff = Pay.setupStaff(s, Store.pk);
      const nMissing = staff.filter(missing).length;
      body.innerHTML = `${nMissing ? UI.banner('warn', `ข้อมูลไม่ครบ ${nMissing} คน (ไม่มีเลขบัญชี หรือเลขผู้เสียภาษีไม่มี/ไม่ถูกต้อง)`) : ''}
        <div class="card"><div class="toolbar">
          <select class="input sm" data-dept>${UI.deptOptions(st.dept)}</select>
          <input class="input sm search-in" data-q placeholder="ค้นหาพนักงาน" value="${esc(st.q)}">
          <label class="check"><input type="checkbox" data-missing ${st.missing ? 'checked' : ''}> เฉพาะข้อมูลไม่ครบ</label>
          <span class="spacer"></span><span class="muted" style="font-size:12.5px">คลิกแถวเพื่อแก้ไข</span><button class="btn sm primary" data-probation>${UI.icon('calendar', 15)} ปรับเงินเดือนผ่านโปร</button> <button class="btn sm" data-import>${UI.icon('upload', 15)} นำเข้าจาก Excel</button></div><div data-tbl></div></div>`;
      const t = new UI.DataTable({
        pageSize: 50,
        compact: true,
        sortKey: 'code',
        onRow: (e) => this.empForm(e),
        columns: [
          { key: 'code', label: 'พนักงาน', render: (e) => `<div class="emp-name nowrap">${esc(e.name)}${e.end ? ' ' + UI.pill(`ทำงานวันสุดท้าย ${U.fmtDate(e.end)}`, 'orange') : ''}</div><div class="emp-code">${esc(e.code)} · ${esc(e.dept)}</div>` },
          { key: 'salary', label: 'อัตรา', align: 'r', render: (e) => {
            const today = U.todayStr(), now = PL.Engine.rateOn(e, today), next = (e.rates || []).find((h) => h.from > today);
            if (!now && !next) return UI.pill('ยังไม่มีเงินเดือน', 'bad');
            return `${U.num(now)} <small class="muted">${e.payType === 'D' ? '/วัน' : '/เดือน'}</small>${next ? `<div class="muted" style="font-size:12px">${U.num(next.salary)} เริ่ม ${U.fmtDate(next.from)}</div>` : ''}`;
          } },
          { key: 'recur', label: 'เงินได้/หักประจำ', sort: false, render: (e) => `<span style="font-size:12.5px">${esc(recurTxt(e)) || '<span class="muted">–</span>'}</span>` },
          { key: 'pvd', label: 'กองทุนฯ', align: 'r', sv: (e) => +e.pay.pvd, render: (e) => (+e.pay.pvd ? `${e.pay.pvd}%` : '<span class="muted">–</span>') },
          { key: 'sso', label: 'ปกส.', sort: false, render: (e) => (e.pay.sso !== false ? UI.icon('check', 15) : '<span class="muted">ไม่หัก</span>') },
          { key: 'dilig', label: 'เบี้ยขยัน', sort: false, render: (e) => (e.pay.dilig ? UI.icon('check', 15) : '') },
          { key: 'allow', label: 'ลดหย่อน', sort: false, render: (e) => `<span class="muted" style="font-size:12px">${esc(allowTxt(e.pay)) || 'ส่วนตัว'}</span>` },
          { key: 'bank', label: 'บัญชีธนาคาร', sort: false, render: (e) => (e.pay.acct ? `<span class="nowrap" style="font-size:12.5px">${esc(e.pay.bank)} <span class="mono">${esc(Pay.maskAcct(e.pay.acct))}</span></span>` : UI.pill('ไม่มีบัญชี', 'bad')) },
          { key: 'taxId', label: 'เลขผู้เสียภาษี', sort: false, render: (e) => (!e.pay.taxId ? UI.pill('ไม่มี', 'bad') : U.taxIdValid(e.pay.taxId) ? UI.icon('check', 15) : UI.pill('ไม่ถูกต้อง', 'bad')) },
        ],
      });
      body.querySelector('[data-tbl]').appendChild(t.el);
      const apply = () => {
        const q = st.q.toLowerCase();
        t.setRows(staff.filter((e) => (!st.dept || e.dept === st.dept) && (!q || `${e.code} ${e.name} ${U.nick(e.code)}`.toLowerCase().includes(q)) && (!st.missing || missing(e))));
      };
      apply();
      body.querySelector('[data-dept]').addEventListener('change', (e) => ((st.dept = e.target.value), apply()));
      body.querySelector('[data-q]').addEventListener('input', U.debounce((e) => ((st.q = e.target.value.trim()), apply()), 150));
      body.querySelector('[data-missing]').addEventListener('change', (e) => ((st.missing = e.target.checked), apply()));
      body.querySelector('[data-import]').addEventListener('click', () => this.importForm());
      body.querySelector('[data-probation]').addEventListener('click', () => this.probationForm());
    },

    /* ---------- นำเข้าเงินเดือน/บัญชีจาก Excel (ตรวจก่อน แล้วจึงบันทึก) ---------- */
    importForm() {
      const I = PL.SalaryImport;
      let rows = null;
      const m = UI.modal({
        title: 'นำเข้าเงินเดือนและบัญชีธนาคาร',
        sub: 'ไฟล์ถูกอ่านในเครื่องนี้ ยังไม่บันทึกจนกว่าจะกด "นำเข้า"',
        size: 'lg',
        body: `<div class="form-sec">1. ดาวน์โหลดแบบฟอร์ม แล้วกรอกใน Excel</div>
          <p class="muted" style="font-size:13px;margin:0 0 8px">มีรายชื่อพนักงานของบริษัทที่เลือกอยู่ให้แล้ว · ช่องที่เว้นว่าง = ไม่แก้ค่าเดิม · ไฟล์นี้มีข้อมูลเงินเดือน ห้ามส่งต่อหรือวางในโฟลเดอร์โค้ด</p>
          <button class="btn sm" data-template>${UI.icon('download', 15)} ดาวน์โหลดแบบฟอร์ม</button>
          <div class="form-sec">2. เลือกไฟล์ที่กรอกแล้ว (.xlsx, .xls, .csv)</div>
          <input class="input" type="file" accept=".xlsx,.xls,.csv" data-file>
          <div class="form-grid g3" style="margin-top:10px"><label class="field"><span class="lbl">อัตราใหม่มีผลตั้งแต่</span><input class="input" type="date" data-from value="${esc(Store.range().start)}"><span class="hint">ใช้เฉพาะคนที่มีอัตราเดิมอยู่แล้ว</span></label></div>
          <div data-preview></div>`,
        footer: `<button class="btn" data-close>ยกเลิก</button><button class="btn primary" data-ok disabled>นำเข้า</button>`,
      });
      const ok = m.$('[data-ok]'), out = m.$('[data-preview]');
      const show = (v) => (typeof v === 'number' ? U.num(v, v % 1 ? 2 : 0) : esc(v || '–'));
      const preview = () => {
        const r = I.plan(Store.s, rows);
        ok.disabled = !r.changes.length;
        ok.textContent = r.changes.length ? `นำเข้า ${r.changes.length} คน` : 'นำเข้า';
        if (r.error) return (out.innerHTML = UI.banner('warn', esc(r.error)));
        const skipped = r.problems.filter((x) => x.skip).length;
        out.innerHTML = `<div class="form-sec">3. ตรวจก่อนนำเข้า</div>
          <p style="margin:0 0 8px">ในไฟล์ ${r.total} แถว · <b>จะแก้ ${r.changes.length} คน</b> · ไม่เปลี่ยน ${r.unchanged} คน · ข้ามทั้งแถว ${skipped}</p>
          ${r.ignored.length ? `<p class="muted" style="font-size:12.5px">คอลัมน์ที่ระบบไม่รู้จัก (ไม่นำเข้า): ${esc(r.ignored.join(', '))}</p>` : ''}
          ${r.problems.length ? `<div class="tbl-wrap" style="max-height:28vh;margin-bottom:10px"><table class="tbl compact"><thead><tr><th>แถว</th><th>รหัส</th><th>ปัญหา</th></tr></thead><tbody>${r.problems.map((x) => `<tr><td>${x.line}</td><td class="mono">${esc(x.code)}</td><td>${x.skip ? UI.pill('ข้ามทั้งแถว', 'bad') : UI.pill('ตรวจสอบ', 'warn')} ${esc(x.msg)}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${r.changes.length ? `<div class="tbl-wrap" style="max-height:36vh"><table class="tbl compact"><thead><tr><th>พนักงาน</th><th>สิ่งที่จะเปลี่ยน</th></tr></thead><tbody>${r.changes.map((c) => `<tr><td><div class="emp-name nowrap">${esc(c.name)}</div><div class="emp-code">${esc(c.code)}</div></td><td style="font-size:12.5px">${c.diff.map((d) => `${esc(d.label)}: <span class="muted">${show(d.from)}</span> → <b>${show(d.to)}</b>`).join(' · ')}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
      };
      m.$('[data-template]').addEventListener('click', async () => {
        try {
          const X = await loadXlsx();
          const list = PL.Co.employees().filter((e) => e.active !== false).sort((a, b) => a.code.localeCompare(b.code));
          const head = I.headers(Store.s), data = I.templateRows(Store.s, list);
          const ws = X.utils.aoa_to_sheet([head, ...data]);
          // ช่องเลขบัญชี/เลขผู้เสียภาษีเป็น "ข้อความ" เพื่อไม่ให้เลข 0 ข้างหน้าหาย
          const textCols = ['acct', 'taxId'].map((k) => I.FIELDS.findIndex((f) => f.key === k));
          data.forEach((row, i) => textCols.forEach((c) => (ws[X.utils.encode_cell({ r: i + 1, c })] = { t: 's', v: String(row[c] || ''), z: '@' })));
          ws['!cols'] = head.map((h, i) => ({ wch: i === 1 ? 28 : Math.max(14, h.length + 2) }));
          const wb = X.utils.book_new();
          X.utils.book_append_sheet(wb, ws, 'เงินเดือน');
          X.writeFile(wb, `salary-form_${U.todayStr()}.xlsx`);
        } catch (e) {
          UI.toast(e.message, 'warn');
        }
      });
      m.$('[data-file]').addEventListener('change', async (ev) => {
        const file = ev.target.files[0];
        rows = null;
        ok.disabled = true;
        ok.textContent = 'นำเข้า';
        out.innerHTML = '';
        if (!file) return;
        try {
          rows = await readRows(file);
          preview();
        } catch (e) {
          rows = null;
          out.innerHTML = UI.banner('warn', 'อ่านไฟล์ไม่ได้: ' + esc(e.message));
        }
      });
      ok.addEventListener('click', () => {
        if (!rows) return;
        const r = I.plan(Store.s, rows); // คำนวณใหม่จากข้อมูลล่าสุด
        const from = m.$('[data-from]').value;
        if (I.needsDate(Store.s, r.changes) && !from) return UI.toast('กรุณาระบุวันที่อัตราใหม่มีผล', 'warn');
        const n = I.apply(Store.s, r.changes, from, 'นำเข้าจากไฟล์');
        if (!n) return UI.toast('ไม่มีรายการให้นำเข้า', 'warn');
        changed('นำเข้าข้อมูลเงินเดือนจากไฟล์', `${n} คน`);
        m.close();
        UI.toast(`นำเข้าแล้ว ${n} คน — งวดที่ยังไม่ปิดต้องคำนวณเงินเดือนใหม่`);
        PL.App.rerender();
      });
    },
    /* ---------- ปรับเงินเดือนผ่านทดลองงาน: เติมวันที่ให้ แสดงยอดโปรเรทก่อนบันทึก ---------- */
    async probationForm() {
      const s = Store.s;
      let info = {}, noHr = false;
      try { if (PL.Cloud && PL.Cloud.enabled) info = await PL.Cloud.hruProbation(); } catch (e) { noHr = true; }
      const R = Store.range(), lo = U.addDays(R.start, -31), hi = U.addDays(R.end, 31);
      const list = PL.Co.employees().filter((e) => e.active !== false && e.start)
        .map((e) => ({ e, from: Pay.probationFrom(e, (info[e.code] || {}).days), done: (e.rates || []).some((h) => h.note === Pay.PROBATION_NOTE) }))
        .sort((a, b) => b.from.localeCompare(a.from) || a.e.code.localeCompare(b.e.code));
      const near = list.filter((x) => x.from >= lo && x.from <= hi), rest = list.filter((x) => !near.includes(x)).sort((a, b) => a.e.code.localeCompare(b.e.code));
      const opt = (x) => `<option value="${esc(x.e.id)}">${esc(x.e.code)} ${esc(x.e.name)} · อัตราใหม่เริ่ม ${U.fmtDate(x.from)}${x.done ? ' · ปรับแล้ว' : ''}</option>`;
      const m = UI.modal({
        title: 'ปรับเงินเดือนผ่านโปร',
        sub: 'ระบบเติมวันที่ให้และคิดเงินตามสัดส่วนวันในงวด · ตรวจยอดก่อนกดบันทึก',
        size: 'lg',
        body: `<label class="field"><span class="lbl">พนักงาน</span><select class="input" data-emp><option value="">— เลือกพนักงาน —</option>
            ${near.length ? `<optgroup label="ผ่านโปรช่วงนี้ (${near.length} คน)">${near.map(opt).join('')}</optgroup>` : ''}
            <optgroup label="พนักงานคนอื่น">${rest.map(opt).join('')}</optgroup></select></label>
          <div data-info style="margin:8px 0"></div>
          <div class="form-grid g3">
            <label class="field"><span class="lbl">อัตราเดิม</span><input class="input" data-old readonly tabindex="-1"></label>
            <label class="field"><span class="lbl">อัตราใหม่ (บาท)</span><input class="input" type="number" min="0" step="any" data-salary></label>
            <label class="field"><span class="lbl">วันแรกที่ได้อัตราใหม่</span><input class="input" type="date" data-from><span class="hint">วันถัดจากวันครบทดลองงาน · แก้ได้</span></label></div>
          <div data-preview></div>`,
        footer: `<button class="btn" data-close>ปิด</button><button class="btn primary" data-ok disabled>บันทึก</button>`,
      });
      const $ = m.$, ok = $('[data-ok]'), out = $('[data-preview]');
      const cur = () => list.find((x) => x.e.id === $('[data-emp]').value);
      const plan = () => Pay.probationPlan(Store.s, cur().e, $('[data-salary]').value, $('[data-from]').value);
      const preview = () => {
        const x = cur();
        ok.disabled = true;
        out.innerHTML = '';
        if (!x) return ($('[data-old]').value = '');
        const p = plan();
        $('[data-old]').value = p.old ? U.num(p.old, p.old % 1 ? 2 : 0) : '';
        if (p.error) return (out.innerHTML = $('[data-salary]').value || !p.old ? UI.banner('warn', esc(p.error)) : '');
        ok.disabled = false;
        const warn = [p.done && 'พนักงานคนนี้เคยบันทึกปรับผ่านทดลองงานแล้ว', p.dup && `มีอัตรา ${U.num(p.dup.salary)} มีผลวันเดียวกันอยู่แล้ว จะถูกแทนที่`, +$('[data-salary]').value < p.old && 'อัตราใหม่ต่ำกว่าอัตราเดิม'].filter(Boolean);
        const body = x.e.payType === 'D'
          ? '<p style="margin:0">พนักงานรายวัน: คิดค่าแรงตามอัตราของแต่ละวันที่ทำงาน</p>'
          : `<table class="tbl compact"><thead><tr><th>ช่วงวันที่</th><th style="text-align:right">อัตรา</th><th style="text-align:right">จำนวนวัน</th><th style="text-align:right">เป็นเงิน</th></tr></thead><tbody>${p.segs.map((g) => `<tr><td>${U.fmtDate(g.from)} – ${U.fmtDate(g.to)}</td><td class="r">${U.num(g.rate, g.rate % 1 ? 2 : 0)}</td><td class="r">${g.days}</td><td class="r">${U.money(g.amount)}</td></tr>`).join('')}
              <tr><td colspan="3"><b>เงินเดือนงวด ${U.fmtPeriod(p.pk)}</b></td><td class="r"><b>${U.money(p.base)}</b></td></tr></tbody></table>`;
        out.innerHTML = `${warn.length ? UI.banner('warn', esc(warn.join(' · '))) : ''}<div class="form-sec">ยอดก่อนบันทึก</div>${body}
          <p class="muted" style="font-size:12.5px;margin:8px 0 0">${p.closed.length ? `งวดที่ปิดแล้ว (${p.closed.map(U.fmtPeriodShort).join(', ')}) ไม่ถูกแก้ · ${x.e.payType === 'D' ? 'ส่วนต่าง' : `ส่วนต่างเงินเดือนประมาณ ${U.money(p.retro)} บาท`}จะเป็นตกเบิกในงวดถัดไปที่คำนวณ<br>` : ''}ยังไม่รวมเงินได้อื่นและเงินหัก · OT และเงินหักขาด/ลา/สาย ของงวดนี้คิดด้วยอัตราใหม่ทั้งงวด</p>`;
      };
      $('[data-emp]').addEventListener('change', () => {
        const x = cur();
        $('[data-salary]').value = '';
        $('[data-from]').value = x ? x.from : '';
        const h = x && info[x.e.code];
        $('[data-info]').innerHTML = !x ? '' : `<span class="muted" style="font-size:13px">เริ่มงาน ${U.fmtDate(x.e.start)} · ทดลองงาน ${(h && h.days) || 120} วัน · ครบวันที่ ${U.fmtDate(U.addDays(x.from, -1))}</span> ${h && h.result === 'PASS' ? UI.pill('HR ยืนยันผ่านแล้ว', 'ok') : h && h.result === 'FAIL' ? UI.pill('HR บันทึกว่าไม่ผ่าน', 'bad') : UI.pill('ยังไม่มีผลประเมินในระบบ HR', 'off')}${noHr ? ' <span class="muted" style="font-size:12.5px">(อ่านข้อมูล HR ไม่ได้ ใช้ 120 วัน)</span>' : ''}`;
        preview();
      });
      ['[data-salary]', '[data-from]'].forEach((k) => $(k).addEventListener('input', preview));
      ok.addEventListener('click', () => {
        const x = cur();
        if (!x) return;
        const emp = Store.s.employees.find((e) => e.id === x.e.id), salary = U.r2(+$('[data-salary]').value), from = $('[data-from]').value;
        const p = emp ? Pay.probationPlan(Store.s, emp, salary, from) : { error: 'ไม่พบพนักงาน' }; // ตรวจซ้ำกับข้อมูลล่าสุด
        if (p.error) return UI.toast(p.error, 'warn');
        const fail = (info[emp.code] || {}).result === 'FAIL';
        if (fail && !confirm('ระบบ HR บันทึกว่าพนักงานคนนี้ไม่ผ่านทดลองงาน ยืนยันปรับเงินเดือน?')) return;
        Pay.setRate(emp, salary, from, Pay.PROBATION_NOTE);
        Store.touch('config');
        changed('ปรับเงินเดือนผ่านทดลองงาน', emp.code);
        m.close();
        UI.toast(`บันทึก ${emp.code} แล้ว — งวดที่ยังไม่ปิดต้องคำนวณเงินเดือนใหม่`);
        PL.App.rerender();
      });
    },

    empForm(emp) {
      const loanRow = (l, i) => `<div class="form-grid g3" data-loan="${i}" style="padding:8px;border:1px solid var(--line);border-radius:10px;margin-bottom:8px">
        <label class="field"><span class="lbl">ประเภท</span><select class="input" data-lf="type"><option value="LOAN" ${l.type !== 'STU' ? 'selected' : ''}>เงินกู้สวัสดิการ</option><option value="STU" ${l.type === 'STU' ? 'selected' : ''}>กยศ.</option></select></label>
        <label class="field"><span class="lbl">ชื่อ/อ้างอิง</span><input class="input" data-lf="name" value="${esc(l.name || '')}"></label>
        <label class="field"><span class="lbl">ยอดเงินกู้ทั้งหมด</span><input class="input" type="number" min="0" step="any" data-lf="principal" value="${esc(l.principal || 0)}"></label>
        <label class="field"><span class="lbl">หักงวดละ</span><input class="input" type="number" min="0" step="any" data-lf="perPeriod" value="${esc(l.perPeriod || 0)}"></label>
        <label class="field"><span class="lbl">เริ่มหักงวด</span><input class="input" type="month" data-lf="from" value="${esc(l.from || Store.pk)}"></label>
        <label class="field"><span class="lbl">หักไปแล้วก่อนใช้ระบบ</span><input class="input" type="number" min="0" step="any" data-lf="paid0" value="${esc(l.paid0 || 0)}"></label>
        <label class="check"><input type="checkbox" data-lf="stopped" ${l.stopped ? 'checked' : ''}> หยุดหักชั่วคราว</label>
        <button type="button" class="btn sm" data-delloan="${i}">${UI.icon('trash', 15)} ลบ</button>
        <span class="hint">${l.id ? `หักแล้ว ${U.num(PL.Payroll.loanState(Store.s, Store.pk, emp, l).paid, 2)} · คงเหลือ ${U.num(PL.Payroll.loanState(Store.s, Store.pk, emp, l).left, 2)}` : 'รายการใหม่'}</span></div>`;
      const s = Store.s, p = Object.assign(Pay.profile(), emp.pay);
      const itemBy = Pay.itemMap(s), regs = Pay.recurAll(p).filter((r) => !r.to || r.to >= Store.pk);
      const num = (name, label, val, hint = '') => `<label class="field"><span class="lbl">${label}</span><input class="input" type="number" min="0" step="any" name="${name}" value="${esc(val || 0)}">${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
      const m = UI.modal({
        title: `ข้อมูลเงินเดือน · ${esc(emp.name)}`,
        sub: `${esc(emp.code)} · ${esc(emp.dept)} · ${esc(emp.position || '')}`,
        size: 'lg',
        body: `<div class="form-sec">อัตราค่าจ้าง</div><div class="form-grid g3">
            <label class="field"><span class="lbl">ประเภทการจ้าง</span><select class="input" name="payType"><option value="M" ${emp.payType !== 'D' ? 'selected' : ''}>รายเดือน</option><option value="D" ${emp.payType === 'D' ? 'selected' : ''}>รายวัน</option></select></label>
            ${num('salary', 'เงินเดือน / ค่าแรงต่อวัน (บาท)', emp.salary)}
            <label class="field"><span class="lbl">อัตราใหม่มีผลตั้งแต่</span><input class="input" type="date" name="rateFrom" value="${esc(Store.range().start)}"><span class="hint">ใช้เมื่อแก้อัตรา · ย้อนไปงวดที่ปิดแล้ว = ตกเบิก</span></label>
            ${num('pvd', 'กองทุนสำรองเลี้ยงชีพ (% ของเงินเดือน)', p.pvd, 'นายจ้างสมทบเท่ากัน')}
            <label class="check"><input type="checkbox" name="sso" ${p.sso !== false ? 'checked' : ''}> หักประกันสังคม</label>
            <label class="check"><input type="checkbox" name="dilig" ${p.dilig ? 'checked' : ''}> มีสิทธิ์เบี้ยขยัน</label></div>
          ${(emp.rates || []).length ? `<div class="hint" style="margin:-4px 0 8px">ประวัติอัตรา: ${emp.rates.map((h) => `${U.fmtDate(h.from)} ${U.num(h.old)} → <b>${U.num(h.salary)}</b>`).join(' · ')}</div>` : ''}
          ${emp.start || emp.end ? `<div class="hint" style="margin:-4px 0 8px">${emp.start ? `เริ่มงาน ${U.fmtDate(emp.start)}` : ''}${emp.end ? ` · ทำงานวันสุดท้าย ${U.fmtDate(emp.end)}` : ''} (แก้ที่ ตั้งค่า > พนักงาน)</div>` : ''}
          <div class="form-sec">เงินได้ / เงินหักประจำ</div>
          <p style="margin:0 0 10px;font-size:13px">${regs.length ? regs.map((r) => `${esc((itemBy[r.code] || {}).name || r.code)} <b>${U.num(r.amount, r.amount % 1 ? 2 : 0)}</b> <span class="muted">(${esc(Pay.recurSpan(r))})</span>`).join(' · ') : '<span class="muted">ไม่มีรายการประจำ</span>'} — <a href="#/recurring" data-close>แก้ที่เมนู เงินได้ / เงินหักประจำ</a></p>
          <div class="form-sec">เงินกู้ / กยศ. (หักงวดละเท่ากันจนครบ แล้วหยุดเอง)</div>
          <div data-loans>${(p.loans || []).map((l, i) => loanRow(l, i)).join('')}</div>
          <div class="row" style="margin:-2px 0 10px"><button type="button" class="btn sm" data-addloan>${UI.icon('plus', 15)} เพิ่มเงินกู้ / กยศ.</button><span class="hint">คงเหลือคำนวณจากยอดที่หักในงวดที่ปิดแล้ว · ถ้าผ่อนมาก่อนใช้ระบบ ใส่ "หักไปแล้ว"</span></div>
          <div class="form-sec">ภาษีและค่าลดหย่อน</div><div class="form-grid g3">
            <label class="field"><span class="lbl">เลขประจำตัวผู้เสียภาษี (13 หลัก)</span><input class="input" name="taxId" maxlength="17" value="${esc(p.taxId)}"></label>
            ${num('children', 'บุตร (คน)', p.children, '30,000 บาท/คน')}
            ${num('parents', 'บิดามารดาที่อุปการะ (คน)', p.parents, '30,000 บาท/คน')}
            <label class="check"><input type="checkbox" name="spouse" ${p.spouse ? 'checked' : ''}> คู่สมรสไม่มีเงินได้ (60,000)</label>
            ${num('life', 'เบี้ยประกันชีวิต/ปี', p.life, 'ไม่เกิน 100,000')}
            ${num('health', 'เบี้ยประกันสุขภาพ/ปี', p.health, 'ไม่เกิน 25,000')}
            ${num('otherDed', 'ค่าลดหย่อนอื่น/ปี', p.otherDed, 'เช่น ดอกเบี้ยบ้าน RMF SSF')}
            <label class="field full"><span class="lbl">ที่อยู่ (สำหรับ 50 ทวิ / ภ.ง.ด.1ก)</span><input class="input" name="address" value="${esc(p.address || '')}"></label></div>
          <div class="form-sec">เงินได้จากนายจ้างเดิมในปีนี้ <span class="muted" style="font-weight:400">(เข้างานระหว่างปี — ดูจาก 50 ทวิ ของนายจ้างเดิม)</span></div><div class="form-grid g3">
            <label class="field"><span class="lbl">ปีภาษี (ค.ศ.)</span><input class="input" type="number" name="prevYear" value="${esc(p.prevYear || '')}" placeholder="${Store.pk.slice(0, 4)}"><span class="hint">ใช้เฉพาะปีที่ตรงกัน</span></label>
            ${num('prevIncome', 'เงินได้ 40(1)', p.prevIncome)}
            ${num('prevTax', 'ภาษีที่ถูกหักแล้ว', p.prevTax)}
            ${num('prevSso', 'ประกันสังคมที่จ่ายแล้ว', p.prevSso)}
            ${num('prevPvd', 'กองทุนสำรองฯ ที่จ่ายแล้ว', p.prevPvd)}
            <span class="hint" style="grid-column:1/-1">ใช้กับวิธีคำนวณแบบสะสม (YTD) และการปรับภาษีปลายปี · ไม่แสดงใน 50 ทวิ / ภ.ง.ด.1ก ของบริษัท</span></div>
          <div class="form-sec">บัญชีรับเงินเดือน</div><div class="form-grid">
            <label class="field"><span class="lbl">ธนาคาร</span><input class="input" name="bank" list="bankList" value="${esc(p.bank)}"><datalist id="bankList">${Pay.BANKS.map((b) => `<option value="${b}">`).join('')}</datalist></label>
            <label class="field"><span class="lbl">เลขที่บัญชี</span><input class="input" name="acct" value="${esc(p.acct)}" placeholder="xxx-x-xxxxx-x"></label></div>`,
        footer: `<button class="btn" data-close>ยกเลิก</button><button class="btn primary" data-ok>บันทึก</button>`,
      });
      const loansEl = m.$('[data-loans]');
      const readLoans = () => [...loansEl.querySelectorAll('[data-loan]')].map((row) => {
        const g = (k) => row.querySelector(`[data-lf="${k}"]`);
        return { type: g('type').value, name: g('name').value.trim(), principal: +g('principal').value || 0, perPeriod: +g('perPeriod').value || 0, from: g('from').value, paid0: +g('paid0').value || 0, stopped: g('stopped').checked, id: row.dataset.id || '' };
      });
      const drawLoans = (arr) => {
        loansEl.innerHTML = arr.map((l, i) => loanRow(l, i)).join('');
        loansEl.querySelectorAll('[data-loan]').forEach((row, i) => (row.dataset.id = arr[i].id || ''));
      };
      drawLoans(p.loans || []);
      m.el.addEventListener('click', (e) => {
        if (e.target.closest('[data-addloan]')) drawLoans(readLoans().concat([{ type: 'LOAN', from: Store.pk }]));
        const d = e.target.closest('[data-delloan]');
        if (d) {
          const arr = readLoans();
          arr.splice(+d.dataset.delloan, 1);
          drawLoans(arr);
        }
      });
      m.$('[data-ok]').addEventListener('click', () => {
        const f = UI.formData(m.el);
        const taxId = f.taxId.replace(/\D/g, '');
        const tErr = U.taxIdError(taxId);
        if (tErr) return UI.toast('เลขประจำตัวผู้เสียภาษี: ' + tErr, 'warn');
        if (+emp.salary !== +f.salary && !f.rateFrom) return UI.toast('กรุณาระบุวันที่อัตราใหม่มีผล', 'warn');
        const loans = readLoans().filter((l) => l.principal > 0 && l.perPeriod > 0).map((l) => Object.assign(l, { id: l.id || 'LN' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }));
        emp.pay = Object.assign(p, {
          loans, sso: f.sso, dilig: f.dilig, pvd: Math.min(15, +f.pvd || 0), taxId, spouse: f.spouse,
          children: +f.children || 0, parents: Math.min(4, +f.parents || 0), life: +f.life || 0, health: +f.health || 0, otherDed: +f.otherDed || 0,
          bank: f.bank, acct: f.acct, address: (f.address || '').trim(),
          prevYear: +f.prevYear ? String(+f.prevYear) : '', prevIncome: +f.prevIncome || 0, prevTax: +f.prevTax || 0, prevSso: +f.prevSso || 0, prevPvd: +f.prevPvd || 0,
        });
        if (emp.payType !== f.payType || +emp.salary !== +f.salary) {
          emp.payType = f.payType;
          if (+emp.salary !== +f.salary) Pay.setRate(emp, f.salary, f.rateFrom);
          Store.touch('config');
        }
        changed('แก้ไขข้อมูลเงินเดือน', emp.code);
        m.close();
        UI.toast('บันทึกแล้ว — งวดที่ยังไม่ปิดต้องคำนวณเงินเดือนใหม่');
        PL.App.rerender();
      });
    },

    /* ---------- รายการเงินได้ / เงินหัก ---------- */
    items(body) {
      const s = Store.s;
      const used = (code) => s.employees.some((e) => e.pay && Pay.recurAll(e.pay).some((r) => r.code === code)) || Object.values(s.pay.inputs).some((l) => l.some((i) => i.code === code));
      const yes = (v) => (v ? UI.icon('check', 15) : '<span class="muted">–</span>');
      body.innerHTML = `<div class="card"><div class="card-head"><h3>${UI.icon('list', 18)} รายการเงินได้และเงินหัก</h3><span class="spacer"></span><button class="btn primary sm" data-add>${UI.icon('plus', 15)} เพิ่มรายการ</button></div>
        <div data-tbl></div>
        <p class="muted" style="font-size:12.5px;margin:12px 0 0"><b>คิดภาษี</b> — เงินได้: นับเป็นเงินได้พึงประเมิน แสดงใน ภ.ง.ด.1 / 50 ทวิ / ภ.ง.ด.1ก (ไม่คิดภาษี = ไม่แสดงในแบบภาษี) · เงินหัก: <b>หักก่อนภาษี</b> ลดเงินได้พึงประเมินในแบบภาษี / <b>หักหลังภาษี</b> หักจากเงินสุทธิเท่านั้น ไม่แสดงในแบบภาษี · ตอนบันทึกรายการประจำงวดเปลี่ยนได้รายบรรทัด<br><b>คิดประกันสังคม</b> = เป็นค่าจ้างตามกฎหมายประกันสังคม · <b>เงินได้แน่นอน</b> = จ่ายเท่ากันทุกเดือน ใช้ประมาณการภาษีทั้งปี (×12) ส่วนเงินได้ไม่แน่นอนหักภาษีส่วนเพิ่มในเดือนที่จ่าย</p></div>`;
      const t = new UI.DataTable({
        pageSize: 50,
        columns: [
          { key: 'code', label: 'รหัส', render: (x) => `<span class="mono">${esc(x.code)}</span>` },
          { key: 'name', label: 'ชื่อรายการ' },
          { key: 'kind', label: 'ประเภท', render: (x) => UI.pill(x.kind === 'DED' ? 'เงินหัก' : 'เงินได้', x.kind === 'DED' ? 'bad' : 'ok') },
          { key: 'mode', label: 'รูปแบบ', render: (x) => (x.sys ? UI.pill('ระบบคำนวณ', 'brand') : esc(MODE[x.mode] || '')) },
          { key: 'taxable', label: 'คิดภาษี', sort: false, render: (x) => (x.kind === 'DED' ? (Pay.itemTaxable(x) ? UI.pill('หักก่อนภาษี', 'info') : '<span class="muted" style="font-size:12px">หักหลังภาษี</span>') : Pay.itemTaxable(x) ? UI.icon('check', 15) : UI.pill('ไม่คิดภาษี', 'warn')) },
          { key: 'sso', label: 'คิดประกันสังคม', sort: false, render: (x) => (x.kind === 'DED' ? '' : yes(x.sso)) },
          { key: 'regular', label: 'เงินได้แน่นอน', sort: false, render: (x) => (x.kind === 'DED' ? '' : yes(x.regular)) },
          { key: 'acct', label: 'บัญชี', sort: false, render: (x) => (x.acct ? `<span class="mono">${esc(x.acct)}</span>` : '<span class="muted" style="font-size:12px">ตั้งต้น</span>') },
          { key: '_', label: '', sort: false, align: 'r', render: (x) => `<div class="row-actions"><button class="btn xs icon" data-act="edit">${UI.icon('edit', 14)}</button>${x.sys ? '' : `<button class="btn xs icon danger-ghost" data-act="del">${UI.icon('trash', 14)}</button>`}</div>` },
        ],
        onRow: (x) => this.itemForm(x),
        onAction: async (a, x) => {
          if (a === 'edit') return this.itemForm(x);
          if (used(x.code)) return UI.toast('รายการนี้ถูกใช้อยู่ ลบไม่ได้', 'warn');
          if (!(await UI.confirm(`ลบรายการ ${esc(x.name)}?`, { danger: true, ok: 'ลบ' }))) return;
          s.pay.items = s.pay.items.filter((y) => y !== x);
          changed('ลบรายการเงินได้/เงินหัก', x.code);
          PL.App.rerender();
        },
      });
      t.setRows(s.pay.items);
      body.querySelector('[data-tbl]').appendChild(t.el);
      body.querySelector('[data-add]').addEventListener('click', () => this.itemForm(null));
    },
    itemForm(it) {
      const s = Store.s;
      const x = it || { code: '', name: '', kind: 'EARN', mode: 'ONCE', taxable: true, sso: false, regular: false };
      const m = UI.modal({
        title: it ? `แก้ไขรายการ ${esc(it.code)}` : 'เพิ่มรายการเงินได้ / เงินหัก',
        body: `<div class="form-grid">
          <label class="field"><span class="lbl req">รหัส</span><input class="input" name="code" value="${esc(x.code)}" ${it ? 'readonly' : ''} maxlength="8"></label>
          <label class="field"><span class="lbl req">ชื่อรายการ</span><input class="input" name="name" value="${esc(x.name)}"></label>
          <label class="field"><span class="lbl">ประเภท</span><select class="input" name="kind" ${x.sys ? 'disabled' : ''}><option value="EARN" ${x.kind !== 'DED' ? 'selected' : ''}>เงินได้</option><option value="DED" ${x.kind === 'DED' ? 'selected' : ''}>เงินหัก</option></select></label>
          <label class="field"><span class="lbl">รูปแบบ</span><select class="input" name="mode" ${x.sys ? 'disabled' : ''}>${x.sys ? '<option>ระบบคำนวณ</option>' : Object.entries(MODE).map(([k, v]) => `<option value="${k}" ${x.mode === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label class="check full"><input type="checkbox" name="taxable" ${Pay.itemTaxable(x) ? 'checked' : ''}> <span data-taxlbl></span></label>
          <label class="check" data-earn><input type="checkbox" name="sso" ${x.sso ? 'checked' : ''}> คิดประกันสังคม</label>
          <label class="check" data-earn><input type="checkbox" name="regular" ${x.regular ? 'checked' : ''}> เงินได้แน่นอน (×12)</label>
          <label class="field"><span class="lbl">รหัสบัญชี (บันทึกบัญชี)</span><input class="input" name="acct" value="${esc(x.acct || '')}" placeholder="เว้นว่าง = ตามผังบัญชีตั้งต้น"></label>
          <label class="field"><span class="lbl">ชื่อบัญชี</span><input class="input" name="acctName" value="${esc(x.acctName || '')}" placeholder="เช่น ลูกหนี้เงินกู้พนักงาน"></label></div>`,
        footer: `<button class="btn" data-close>ยกเลิก</button><button class="btn primary" data-ok>บันทึก</button>`,
      });
      // ป้ายตัวเลือกภาษีเปลี่ยนตามประเภท (เงินหักไม่มีประกันสังคม/เงินได้แน่นอน)
      const kindSel = m.$('[name="kind"]');
      const syncKind = () => {
        const isDed = kindSel.value === 'DED';
        m.$('[data-taxlbl]').innerHTML = isDed
          ? '<b>หักก่อนคำนวณภาษี</b> <span class="muted">— ลดเงินได้พึงประเมินในแบบภาษี (ไม่ติ๊ก = หักหลังภาษี ไม่แสดงในแบบภาษี)</span>'
          : '<b>คำนวณภาษี</b> <span class="muted">— นับเป็นเงินได้พึงประเมิน แสดงใน ภ.ง.ด.1 / 50 ทวิ (ไม่ติ๊ก = ไม่คิดภาษี ไม่แสดงในแบบภาษี)</span>';
        m.el.querySelectorAll('[data-earn]').forEach((el) => (el.style.display = isDed ? 'none' : ''));
      };
      kindSel.addEventListener('change', () => {
        m.$('[name="taxable"]').checked = kindSel.value !== 'DED'; // ค่าตั้งต้นตามประเภท
        syncKind();
      });
      syncKind();
      m.$('[data-ok]').addEventListener('click', () => {
        const f = UI.formData(m.el);
        const code = U.normCode(f.code);
        if (!code || !f.name) return UI.toast('กรุณาระบุรหัสและชื่อ', 'warn');
        if (!it && s.pay.items.some((y) => y.code === code)) return UI.toast('รหัสนี้มีอยู่แล้ว', 'warn');
        const obj = it || { code };
        const isDed = (obj.sys ? obj.kind : f.kind) === 'DED';
        Object.assign(obj, { name: f.name, taxable: f.taxable, sso: isDed ? false : f.sso, regular: isDed ? false : f.regular, acct: (f.acct || '').trim(), acctName: (f.acctName || '').trim() });
        if (!obj.acct) delete obj.acct;
        if (!obj.acctName) delete obj.acctName;
        if (!obj.sys) Object.assign(obj, { kind: f.kind, mode: f.mode });
        if (!it) s.pay.items.push(obj);
        changed(it ? 'แก้ไขรายการเงินได้/เงินหัก' : 'เพิ่มรายการเงินได้/เงินหัก', code);
        m.close();
        PL.App.rerender();
      });
    },

    /* ---------- อัตรา ---------- */
    rates(body) {
      const s = Store.s, S = s.pay.settings;
      const num = (name, label, hint = '', step = 'any') => `<label class="field"><span class="lbl">${label}</span><input class="input" type="number" step="${step}" min="0" name="${name}" value="${esc(S[name])}">${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
      const txt = (name, label, hint = '') => `<label class="field"><span class="lbl">${label}</span><input class="input" name="${name}" value="${esc(S[name] || '')}">${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
      body.innerHTML = `<div class="grid">
        <div class="card span-6"><div class="card-head"><h3>${UI.icon('users', 18)} ประกันสังคม (มาตรา 33)</h3></div><div class="form-grid">
          ${num('ssoRate', 'อัตราลูกจ้าง (%)')}${num('ssoErRate', 'อัตรานายจ้าง (%)')}
          ${num('ssoMin', 'ฐานค่าจ้างขั้นต่ำ (บาท)')}${num('ssoMax', 'ฐานค่าจ้างสูงสุด (บาท)', 'ปี 2569–2571: 17,500 · 2572–2574: 20,000 · 2575 เป็นต้นไป: 23,000')}
          ${txt('ssoAccount', 'เลขที่บัญชีนายจ้าง (ประกันสังคม)')}
          ${['CMN', 'CIL'].map((c) => `<label class="field"><span class="lbl">${c}: ปัดค่าจ้างเป็นบาทเต็มก่อนคิด ตั้งแต่งวด</span><input class="input" type="month" data-ssowhole="${c}" value="${esc((S.ssoWholeFrom || {})[c] || '')}"></label>`).join('')}
          <span class="hint full">ว่าง = คิดจากค่าจ้างจริง แล้วปัดเงินสมทบ (ค่าตั้งต้น) · เลือกงวด = ปัดค่าจ้างก่อน ตาม HumanSoft (ต่างกันไม่เกิน 1 บาท)</span></div></div>
        <div class="card span-6"><div class="card-head"><h3>${UI.icon('file', 18)} ภาษีเงินได้หัก ณ ที่จ่าย</h3></div><div class="form-grid">
          ${num('expensePct', 'หักค่าใช้จ่าย (%)')}${num('expenseMax', 'ค่าใช้จ่ายสูงสุด (บาท)')}
          ${num('personal', 'ลดหย่อนส่วนตัว')}${num('spouse', 'ลดหย่อนคู่สมรส')}${num('child', 'ลดหย่อนบุตร/คน')}${num('parent', 'ลดหย่อนบิดามารดา/คน')}
          ${num('lifeMax', 'ประกันชีวิตสูงสุด')}${num('healthMax', 'ประกันสุขภาพสูงสุด')}
          <label class="check full"><input type="checkbox" name="taxWithhold" ${S.taxWithhold === true ? 'checked' : ''}> <b>หักภาษี ณ ที่จ่ายจากเงินเดือนพนักงาน</b> (ปิดอยู่ = บริษัทไม่หัก ไม่นำส่ง — ระบบยังคำนวณ "ภาษีที่จะหัก" ไว้ให้ดูประมาณการ)</label>
          <label class="field full"><span class="lbl">เริ่มหักตั้งแต่งวด</span><input class="input" type="month" name="taxFrom" value="${esc(S.taxFrom || '')}"><span class="hint">ว่าง = หักทุกงวดที่เปิดสวิตช์ · เลือกงวดเพื่อเริ่มหักกลางปี (งวดก่อนหน้าไม่หัก) · วิธี YTD จะกระจายภาษีที่ยังไม่ได้หักตลอดปีไปในเดือนที่เหลือ</span></label>
          <label class="field full"><span class="lbl">วิธีคำนวณภาษีหัก ณ ที่จ่ายรายเดือน</span><select class="input" name="taxMethod">
            <option value="ANNUAL12" ${S.taxMethod !== 'YTD' ? 'selected' : ''}>เงินได้แน่นอน × 12 ÷ 12 (วิธีกรมสรรพากร)</option>
            <option value="YTD" ${S.taxMethod === 'YTD' ? 'selected' : ''}>สะสมจริงตั้งแต่ต้นปี + ประมาณการเดือนที่เหลือ (YTD)</option></select>
            <span class="hint">YTD เหมาะกับคนเข้างานระหว่างปี / มีเงินได้จากนายจ้างเดิม / เงินเดือนเปลี่ยนบ่อย</span></label>
          <label class="check full"><input type="checkbox" name="trueUp" ${S.trueUp !== false ? 'checked' : ''}> ปรับภาษีปลายปี (true-up) ในงวด ธ.ค. และงวดสุดท้ายของคนที่ลาออก ให้ภาษีหักทั้งปีเท่าภาษีที่ต้องเสียจริง</label>
          <label class="check full"><input type="checkbox" name="trueUpRefund" ${S.trueUpRefund !== false ? 'checked' : ''}> ถ้าหักไว้เกิน คืนให้พนักงานในงวดนั้น (ไม่เกินภาษีที่บริษัทหักไว้ในปี)</label>
          ${txt('companyTaxId', 'เลขประจำตัวผู้เสียภาษีบริษัท', S.companyTaxId ? (U.taxIdValid(S.companyTaxId) ? '✓ หลักตรวจสอบถูกต้อง' : '⚠ หลักตรวจสอบไม่ถูกต้อง') : '13 หลัก — ต้องกรอกก่อนใช้งานจริง')}${txt('companyBranch', 'สาขา', '00000 = สำนักงานใหญ่')}</div></div>
        <div class="card span-6"><div class="card-head"><h3>${UI.icon('bars', 18)} อัตราภาษีก้าวหน้า</h3></div>
          <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>เงินได้สุทธิไม่เกิน (บาท)</th><th class="r">อัตรา (%)</th></tr></thead><tbody>
          ${S.brackets.map(([cap, rate], i) => `<tr><td><input class="input sm" type="number" data-cap="${i}" value="${cap || ''}" placeholder="ไม่จำกัด"></td><td class="r"><input class="input sm" type="number" data-rate="${i}" value="${rate}" style="width:90px;text-align:right"></td></tr>`).join('')}
          </tbody></table></div></div>
        <div class="card span-6"><div class="card-head"><h3>${UI.icon('timer', 18)} สวัสดิการและการจ่าย</h3></div><div class="form-grid">
          ${num('nightRate', 'ค่ากะดึก (บาท/คืน)')}${txt('nightCodes', 'รหัสกะที่ได้ค่ากะดึก', 'คั่นด้วยจุลภาค เช่น N')}
          ${num('diligAmount', 'เบี้ยขยัน (บาท/เดือน)', 'ได้เมื่อไม่สาย ไม่ขาด ไม่กลับก่อน ไม่ลา')}
          ${txt('diligTiers', 'เบี้ยขยันขั้นบันได (เดือนต่อเนื่อง:บาท)', 'เช่น 1:300,3:500,6:800 = เดือนแรก 300 · ต่อเนื่อง 3 เดือน 500 · 6 เดือนขึ้นไป 800 · ว่าง = ใช้ยอดเท่ากันทุกเดือนด้านบน · ขาดเบี้ยขยันเดือนไหนนับใหม่')}
          <label class="check full"><input type="checkbox" name="retroFull" ${S.retroFull !== false ? 'checked' : ''}> ตกเบิกรวมส่วนต่าง OT และเงินหักขาด/สาย/กลับก่อน เมื่อปรับอัตราย้อนหลัง (ปิด = ตกเบิกเฉพาะเงินเดือน)</label>
          <div class="field"><span class="lbl">ประเภทลาที่ไม่ตัดเบี้ยขยัน</span><div class="row">${s.leaveTypes.map((l) => `<label class="check"><input type="checkbox" data-dl="${l.code}" ${(S.diligAllowLeave || []).includes(l.code) ? 'checked' : ''}> ${esc(l.name)}</label>`).join('')}</div></div>
          ${num('payDay', 'วันที่จ่ายเงินเดือน', '0 = วันสุดท้ายของรอบ', '1')}
          <label class="check"><input type="checkbox" name="pvdErMatch" ${S.pvdErMatch ? 'checked' : ''}> นายจ้างสมทบกองทุนฯ เท่ากับลูกจ้าง</label>
          ${txt('companyBank', 'ธนาคารบัญชีบริษัท')}${txt('companyAccount', 'เลขที่บัญชีบริษัท')}</div></div>
        <div class="card span-12"><div class="card-head"><h3>${UI.icon('list', 18)} ผังบัญชีสำหรับบันทึกบัญชีเงินเดือน</h3></div>
          <p class="muted" style="font-size:12.5px;margin-top:0">ใช้ในรายงานสรุปเงินเดือนสำหรับฝ่ายบัญชี — รายการเงินได้/เงินหักแต่ละตัวกำหนดรหัสบัญชีเองได้ที่แท็บ "รายการเงินได้ / เงินหัก"</p>
          <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>ใช้กับ</th><th style="width:140px">รหัสบัญชี</th><th>ชื่อบัญชี</th></tr></thead><tbody>
          ${Object.entries(Pay.accounts(s)).map(([k, a]) => `<tr><td class="muted" style="font-size:12.5px">${ACCT_USE[k] || k}</td><td><input class="input sm" data-acode="${k}" value="${esc(a.code)}"></td><td><input class="input sm" data-aname="${k}" value="${esc(a.name)}" style="width:100%"></td></tr>`).join('')}
          </tbody></table></div></div>
      </div><div class="row" style="justify-content:flex-end"><button class="btn primary" data-save>${UI.icon('check', 16)} บันทึกอัตรา</button></div>`;
      body.querySelector('[data-save]').addEventListener('click', () => {
        const f = UI.formData(body);
        f.companyTaxId = String(f.companyTaxId || '').replace(/\D/g, '');
        const tErr = U.taxIdError(f.companyTaxId);
        if (tErr) return UI.toast('เลขประจำตัวผู้เสียภาษีบริษัท: ' + tErr, 'warn');
        Object.entries(f).forEach(([k, v]) => {
          if (!(k in S)) return;
          S[k] = typeof S[k] === 'number' ? +v || 0 : v;
        });
        S.ssoWholeFrom = {};
        body.querySelectorAll('[data-ssowhole]').forEach((i) => i.value && (S.ssoWholeFrom[i.dataset.ssowhole] = i.value));
        S.brackets = S.brackets.map((_, i) => [+body.querySelector(`[data-cap="${i}"]`).value || 0, +body.querySelector(`[data-rate="${i}"]`).value || 0]);
        S.diligAllowLeave = [...body.querySelectorAll('[data-dl]')].filter((c) => c.checked).map((c) => c.dataset.dl);
        // ผังบัญชี: เก็บเฉพาะที่ต่างจากค่าตั้งต้น
        const accts = {};
        Object.entries(Pay.ACCOUNTS).forEach(([k, [code, name]]) => {
          const c = body.querySelector(`[data-acode="${k}"]`).value.trim(), n = body.querySelector(`[data-aname="${k}"]`).value.trim();
          if ((c && c !== code) || (n && n !== name)) accts[k] = { code: c || code, name: n || name };
        });
        S.accounts = accts;
        changed('แก้ไขอัตราเงินเดือน');
        UI.toast('บันทึกแล้ว — งวดที่ยังไม่ปิดต้องคำนวณเงินเดือนใหม่');
        PL.App.rerender();
      });
    },
  };
})(window);
