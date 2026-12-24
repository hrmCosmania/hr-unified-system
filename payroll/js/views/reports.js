/* ขั้นตอนที่ 6–7: รายงานบันทึกเวลา (รวมรายงานสถิติ) / บันทึกเวลาไม่สมบูรณ์ */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, UI = PL.UI, Store = PL.Store;
  PL.Views = PL.Views || {};
  const esc = U.esc;

  // ส่วนหัวรายงาน: แจ้งเตือนถ้ายังไม่คำนวณ / ผลไม่เป็นปัจจุบัน
  const calcGate = (el, key, actions) => {
    const s = Store.s, pk = Store.pk, P = Store.P();
    if (!P.calc) {
      el.innerHTML = `${UI.stepHeader(key)}<div class="card">${UI.empty('ยังไม่มีผลคำนวณของรอบนี้ — รายงานจะแสดงหลังคำนวณบันทึกเวลา', '<a class="btn primary" href="#/calc">ไปขั้นตอนที่ 5 คำนวณบันทึกเวลา</a>')}</div>${UI.stepNav(key)}`;
      return null;
    }
    const stale = !Store.isLocked() && E.calcStale(s, pk);
    return {
      head: UI.stepHeader(key, actions) + (stale ? UI.banner('warn', `ผลคำนวณไม่เป็นปัจจุบัน (คำนวณเมื่อ ${U.fmtStamp(P.calcAt)}) — รายงานอาจไม่ตรงกับข้อมูลล่าสุด`, '<a class="btn sm primary" href="#/calc">คำนวณใหม่</a>') : ''),
      printHead: `<div class="print-only" style="margin-bottom:8px"><b>${esc(s.company.name)}</b> · รอบ ${U.fmtPeriod(pk)} · พิมพ์เมื่อ ${U.fmtStamp(U.nowISO())}</div>`,
    };
  };
  const ROW_STATUSES = ['NORMAL', 'LATE', 'EARLY', 'LATE_EARLY', 'ABSENT', 'INCOMPLETE', 'LEAVE', 'HALF_LEAVE', 'HOLIDAY_WORK', 'OFF', 'HOLIDAY', 'NO_SHIFT'];
  const ot = (r) => r.ot1 + r.ot15 + r.ot2 + r.ot3;

  /* ================= 6. รายงานบันทึกเวลา ================= */
  const s6 = { view: 'daily', dept: '', q: '', from: '', to: '', status: '', pk: '' };
  const timeReport = {
    render(el, params) {
      const s = Store.s, pk = Store.pk, ix = Store.ix(), R = Store.range();
      if (s6.pk !== pk) Object.assign(s6, { from: R.start, to: R.end, pk });
      if (params.view) s6.view = params.view;
      if (params.dept != null) s6.dept = params.dept;
      const g0 = calcGate(el, 'report', `<button class="btn" data-act="csv">${UI.icon('download', 16)} ส่งออก CSV</button><button class="btn" data-act="print">${UI.icon('printer', 16)} พิมพ์</button>`);
      if (!g0) return;
      const P = Store.P(), sm = E.summary(s, pk);
      const lt = ix.leaveTypes;
      const title = { daily: 'รายงานบันทึกเวลารายวัน', summary: 'รายงานสรุปเวลาการทำงานรายพนักงาน', ot: 'รายงาน OT และเวลาทำงานล่วงเวลา' }[s6.view];
      el.innerHTML = `${g0.head}
        <div class="card">${g0.printHead}
          <div class="toolbar">
            ${UI.seg('view', [{ key: 'daily', label: 'รายวัน' }, { key: 'summary', label: 'สรุปรายพนักงาน' }, { key: 'ot', label: 'OT' }], s6.view)}
            <select class="input sm" data-k="dept">${UI.deptOptions(s6.dept)}</select>
            <input class="input sm search-in" data-k="q" placeholder="ค้นหาพนักงาน" value="${esc(s6.q)}">
            ${s6.view !== 'summary' ? `<input class="input sm" type="date" data-k="from" value="${s6.from}" min="${R.start}" max="${R.end}"> – <input class="input sm" type="date" data-k="to" value="${s6.to}" min="${R.start}" max="${R.end}">` : ''}
            ${s6.view === 'daily' ? `<select class="input sm" data-k="status"><option value="">ทุกสถานะ</option>${ROW_STATUSES.map((k) => `<option value="${k}" ${s6.status === k ? 'selected' : ''}>${E.STATUS[k].label}</option>`).join('')}</select>` : ''}
          </div>
          <h3 class="print-only" style="margin-bottom:6px">${title}</h3>
          <div data-tbl></div></div>${UI.stepNav('report')}`;

      let cols, csvCols, rows;
      const E_ = (r) => ix.emps[r.e] || {};
      if (s6.view === 'summary') {
        rows = s.employees.filter((e) => sm.emps[e.id]).map((e) => ({ emp: e, x: sm.emps[e.id] }));
        cols = [
          { key: 'code', label: 'พนักงาน', sv: (r) => r.emp.code, render: (r) => UI.empCell(r.emp) },
          { key: 'dept', label: 'แผนก', sv: (r) => r.emp.dept, render: (r) => esc(r.emp.dept) },
          { key: 'sched', label: 'วันตามกะ', align: 'r', sv: (r) => r.x.sched, render: (r) => r.x.sched },
          { key: 'present', label: 'วันมาทำงาน', align: 'r', sv: (r) => r.x.present, render: (r) => U.num(r.x.present, r.x.present % 1 ? 1 : 0) },
          { key: 'work', label: 'ชม.ทำงาน', align: 'r', sv: (r) => r.x.work, render: (r) => U.hrs(r.x.work) },
          { key: 'lateCnt', label: 'สาย (ครั้ง)', align: 'r', sv: (r) => r.x.lateCnt, render: (r) => r.x.lateCnt || '' },
          { key: 'lateMin', label: 'สาย (นาที)', align: 'r', sv: (r) => r.x.lateMin, render: (r) => r.x.lateMin || '' },
          { key: 'earlyCnt', label: 'กลับก่อน (ครั้ง)', align: 'r', sv: (r) => r.x.earlyCnt, render: (r) => r.x.earlyCnt || '' },
          { key: 'earlyMin', label: 'กลับก่อน (นาที)', align: 'r', sv: (r) => r.x.earlyMin, render: (r) => r.x.earlyMin || '' },
          { key: 'absent', label: 'ขาดงาน (วัน)', align: 'r', sv: (r) => r.x.absent, render: (r) => (r.x.absent ? `<b style="color:var(--bad)">${U.num(r.x.absent, r.x.absent % 1 ? 1 : 0)}</b>` : '') },
          ...s.leaveTypes.map((l) => ({ key: 'lv_' + l.code, label: esc(l.name) + ' (วัน)', align: 'r', sv: (r) => r.x.leave[l.code] || 0, render: (r) => (r.x.leave[l.code] ? U.num(r.x.leave[l.code], r.x.leave[l.code] % 1 ? 1 : 0) : '') })),
          { key: 'leave', label: 'รวมลา (วัน)', align: 'r', sv: (r) => r.x.leaveDays, render: (r) => (r.x.leaveDays ? U.num(r.x.leaveDays, r.x.leaveDays % 1 ? 1 : 0) : '') },
          { key: 'ot', label: 'OT รวม (ชม.)', align: 'r', sv: (r) => r.x.ot, render: (r) => (r.x.ot ? `<b>${U.hrs(r.x.ot)}</b>` : '') },
          ...['ot1', 'ot15', 'ot2', 'ot3'].map((k, n) => ({ key: k, label: `OT ${['1', '1.5', '2', '3'][n]}× (ชม.)`, align: 'r', sv: (r) => r.x[k], render: (r) => (r.x[k] ? U.hrs(r.x[k]) : '') })),
          { key: 'inc', label: 'ไม่สมบูรณ์', align: 'r', sv: (r) => r.x.inc, render: (r) => r.x.inc || '' },
        ];
        csvCols = [
          { label: 'รหัสพนักงาน', get: (r) => r.emp.code }, { label: 'ชื่อ-สกุล', get: (r) => r.emp.name }, { label: 'แผนก', get: (r) => r.emp.dept },
          { label: 'วันทำงานตามกะ', get: (r) => r.x.sched }, { label: 'วันมาทำงาน', get: (r) => r.x.present }, { label: 'ชั่วโมงทำงาน', get: (r) => U.r2(r.x.work / 60) },
          { label: 'ขาดงาน(วัน)', get: (r) => r.x.absent }, { label: 'สาย(ครั้ง)', get: (r) => r.x.lateCnt }, { label: 'สาย(นาที)', get: (r) => r.x.lateMin },
          { label: 'กลับก่อน(ครั้ง)', get: (r) => r.x.earlyCnt }, { label: 'กลับก่อน(นาที)', get: (r) => r.x.earlyMin }, { label: 'ลา(วัน)', get: (r) => r.x.leaveDays },
          { label: 'OT 1x(ชม.)', get: (r) => U.r2(r.x.ot1 / 60) }, { label: 'OT 1.5x(ชม.)', get: (r) => U.r2(r.x.ot15 / 60) }, { label: 'OT 2x(ชม.)', get: (r) => U.r2(r.x.ot2 / 60) }, { label: 'OT 3x(ชม.)', get: (r) => U.r2(r.x.ot3 / 60) },
          ...s.leaveTypes.map((l) => ({ label: `${l.name}(วัน)`, get: (r) => r.x.leave[l.code] || 0 })),
          { label: 'ไม่สมบูรณ์(รายการ)', get: (r) => r.x.inc },
        ];
      } else {
        rows = P.calc.filter((r) => r.d >= s6.from && r.d <= s6.to && (s6.view !== 'ot' || ot(r) > 0));
        const base = [
          { key: 'd', label: 'วันที่', render: (r) => `<span class="nowrap">${U.fmtDay(r.d)}</span>` },
          { key: 'e', label: 'พนักงาน', sv: (r) => E_(r).code, render: (r) => `<div class="emp-name">${esc(E_(r).name)}</div><div class="emp-code">${esc(E_(r).code)}</div>` },
          { key: 'dept', label: 'แผนก', sv: (r) => E_(r).dept, render: (r) => esc(E_(r).dept) },
          { key: 'code', label: 'กะ / เวลากะ', render: (r) => `<span class="nowrap">${UI.shiftChip(r.code, ix)}${r.type === 'WORK' && r.ps != null ? ` <span class="mono muted">${U.clock(r.ps)}–${U.clock(r.pe)}</span>` : ''}</span>` },
          { key: 'in', label: 'สแกนเข้า', render: (r) => (r.in != null ? `<span class="mono">${U.clock(r.in)}</span>` : r.inc === 'IN' ? '<span class="miss">--:--</span>' : '') },
          { key: 'out', label: 'สแกนออก', render: (r) => (r.out != null ? `<span class="mono">${U.clock(r.out)}</span>` : r.inc === 'OUT' ? '<span class="miss">--:--</span>' : '') },
        ];
        const csvBase = [
          { label: 'วันที่', get: (r) => r.d }, { label: 'รหัสพนักงาน', get: (r) => E_(r).code }, { label: 'ชื่อ-สกุล', get: (r) => E_(r).name }, { label: 'แผนก', get: (r) => E_(r).dept },
          { label: 'กะ', get: (r) => r.code }, { label: 'เวลาเข้า', get: (r) => (r.in != null ? U.tstr(r.in) : '') }, { label: 'เวลาออก', get: (r) => (r.out != null ? U.tstr(r.out) : '') },
        ];
        if (s6.view === 'ot') {
          cols = base.concat([
            { key: 'type', label: 'ประเภทวัน', render: (r) => UI.pill(E.DAY_TYPE[r.type], r.type === 'WORK' ? 'off' : 'purple') },
            ...['ot1', 'ot15', 'ot2', 'ot3'].map((k, i) => ({ key: k, label: `OT ${['1', '1.5', '2', '3'][i]}×`, align: 'r', render: (r) => (r[k] ? U.dur(r[k]) : '') })),
            { key: 'ot', label: 'รวม (ชม.)', align: 'r', sv: ot, render: (r) => `<b>${U.hrs(ot(r))}</b>` },
            { key: 'notes', label: 'หมายเหตุ', sort: false, render: (r) => `<span class="notes">${r.notes.map(esc).join('<br>')}</span>` },
          ]);
          csvCols = csvBase.concat([
            { label: 'ประเภทวัน', get: (r) => E.DAY_TYPE[r.type] },
            ...['ot1', 'ot15', 'ot2', 'ot3'].map((k, i) => ({ label: `OT ${['1', '1.5', '2', '3'][i]}x(ชม.)`, get: (r) => U.r2(r[k] / 60) })),
            { label: 'รวม OT(ชม.)', get: (r) => U.r2(ot(r) / 60) },
          ]);
        } else {
          if (s6.status) rows = rows.filter((r) => r.st === s6.status);
          cols = base.concat([
            { key: 'late', label: 'สาย (นาที)', align: 'r', render: (r) => (r.late ? `<b style="color:var(--warn)">${r.late}</b>` : '') },
            { key: 'early', label: 'กลับก่อน (นาที)', align: 'r', render: (r) => r.early || '' },
            { key: 'absent', label: 'ขาดงาน (วัน)', align: 'r', render: (r) => (r.absent ? `<b style="color:var(--bad)">${U.num(r.absent, r.absent % 1 ? 1 : 0)}</b>` : '') },
            { key: 'work', label: 'ชม.ทำงาน', align: 'r', render: (r) => U.dur(r.work) },
            { key: 'ot', label: 'OT (ชม.)', align: 'r', sv: ot, render: (r) => U.dur(ot(r)) },
            { key: 'leave', label: 'การลา', render: (r) => esc(UI.leaveText(r, lt)) },
            { key: 'st', label: 'สถานะ', render: (r) => UI.status(r.st) },
            { key: 'notes', label: 'หมายเหตุ', sort: false, render: (r) => `<span class="notes">${r.notes.map(esc).join('<br>')}</span>` },
          ]);
          csvCols = csvBase.concat([
            { label: 'เวลากะ', get: (r) => (r.type === 'WORK' && r.ps != null ? `${U.clock(r.ps)}-${U.clock(r.pe)}` : '') },
            { label: 'ชั่วโมงทำงาน', get: (r) => U.r2(r.work / 60) }, { label: 'สาย(นาที)', get: (r) => r.late }, { label: 'กลับก่อน(นาที)', get: (r) => r.early },
            { label: 'OT รวม(ชม.)', get: (r) => U.r2(ot(r) / 60) }, { label: 'ลา', get: (r) => E.leaveParts(r).map(([c, v]) => `${(lt[c] || {}).name || c} ${v}`).join(' + ') },
            { label: 'ขาด(วัน)', get: (r) => r.absent }, { label: 'สถานะ', get: (r) => E.STATUS[r.st].label }, { label: 'หมายเหตุ', get: (r) => r.notes.join('; ') },
          ]);
        }
      }
      const q = s6.q.toLowerCase();
      const empOf = (r) => r.emp || ix.emps[r.e] || {};
      rows = rows.filter((r) => {
        const e = empOf(r);
        if (s6.dept && e.dept !== s6.dept) return false;
        if (q && !`${e.code} ${e.name} ${U.nick(e.code)}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const sumFoot = s6.view === 'summary' ? (rs) => {
        const S = (f) => rs.reduce((a, r) => a + (f(r) || 0), 0), n1 = (v) => U.num(v, v % 1 ? 1 : 0);
        return `<tr><td colspan="2"><b>รวม ${U.num(rs.length)} คน</b></td><td class="r"><b>${U.num(S((r) => r.x.sched))}</b></td><td class="r"><b>${n1(S((r) => r.x.present))}</b></td><td class="r"><b>${U.hrs(S((r) => r.x.work))}</b></td><td class="r"><b>${U.num(S((r) => r.x.lateCnt))}</b></td><td class="r"><b>${U.num(S((r) => r.x.lateMin))}</b></td><td class="r"><b>${U.num(S((r) => r.x.earlyCnt))}</b></td><td class="r"><b>${U.num(S((r) => r.x.earlyMin))}</b></td><td class="r"><b>${n1(S((r) => r.x.absent))}</b></td>${s.leaveTypes.map((l) => `<td class="r"><b>${n1(S((r) => r.x.leave[l.code]))}</b></td>`).join('')}<td class="r"><b>${n1(S((r) => r.x.leaveDays))}</b></td><td class="r"><b>${U.hrs(S((r) => r.x.ot))}</b></td>${['ot1', 'ot15', 'ot2', 'ot3'].map((k) => `<td class="r"><b>${U.hrs(S((r) => r.x[k]))}</b></td>`).join('')}<td class="r"><b>${U.num(S((r) => r.x.inc))}</b></td></tr>`;
      } : undefined;
      const t = new UI.DataTable({ pageSize: 50, compact: true, footer: sumFoot, columns: cols, sortKey: s6.view === 'summary' ? 'code' : 'd', onRow: (r) => UI.timecard(empOf(r).id), rowClass: (r) => (r.type && r.type !== 'WORK' && r.st !== 'HOLIDAY_WORK' ? 'row-off' : '') });
      t.setRows(rows);
      el.querySelector('[data-tbl]').appendChild(t.el);

      el.querySelector('[data-seg="view"]').addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b) PL.App.go('report', { view: b.dataset.v });
      });
      el.querySelectorAll('[data-k]').forEach((inp) =>
        inp.addEventListener(inp.dataset.k === 'q' ? 'input' : 'change', U.debounce(() => {
          s6[inp.dataset.k] = inp.value.trim();
          PL.App.rerender();
          if (inp.dataset.k === 'q') {
            const i = document.querySelector('[data-k="q"]');
            i.focus();
            i.setSelectionRange(i.value.length, i.value.length);
          }
        }, inp.dataset.k === 'q' ? 350 : 0))
      );
      el.querySelector('[data-act="csv"]').addEventListener('click', () => UI.exportCSV(`time-report-${s6.view}_${pk}.csv`, csvCols, t._rows));
      el.querySelector('[data-act="print"]').addEventListener('click', () => {
        if (window.HRPdf) window.HRPdf.next(window.HRPdf.name('รายงานเวลาทำงาน', pk));
        t.o.pageSize = 100000;
        t.render();
        window.print();
        t.o.pageSize = 50;
        t.render();
      });
    },
  };

    /* ===== รายงานบันทึกเวลา + รายงานสถิติ รวมเป็นหน้าเดียว (สลับด้วยปุ่มด้านบน) ===== */
  PL.Views.report = {
    render(el, params) {
      const sec = params && params.section === 'stats' ? 'stats' : 'time';
      el.innerHTML = `<div class="card no-print" style="padding:10px 14px;margin-bottom:14px">${UI.seg('sec', [{ key: 'time', label: 'รายงานบันทึกเวลา' }, { key: 'stats', label: 'รายงานสถิติ' }], sec)}</div><div data-sub></div>`;
      el.querySelector('[data-seg="sec"]').addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b && b.dataset.v !== sec) PL.App.go('report', b.dataset.v === 'stats' ? { section: 'stats' } : {});
      });
      (sec === 'stats' ? statsReport : timeReport).render(el.querySelector('[data-sub]'), params || {});
    },
  };

  /* ================= 7. รายงานบันทึกเวลาไม่สมบูรณ์ ================= */
  const s7 = { dept: '', q: '', side: '' };
  PL.Views.incomplete = {
    render(el) {
      const s = Store.s, pk = Store.pk, ix = Store.ix();
      const g0 = calcGate(el, 'incomplete', `<button class="btn" data-act="csv">${UI.icon('download', 16)} ส่งออก CSV</button><button class="btn" data-act="print">${UI.icon('printer', 16)} พิมพ์</button>`);
      if (!g0) return;
      const P = Store.P(), locked = Store.isLocked();
      // คำขอแก้ไขเวลาที่รออนุมัติ หรืออนุมัติแล้วแต่ยังไม่ได้คำนวณใหม่
      const pendAdj = {};
      const doneAdj = {};
      const calcAdj = {};
      Store.P().calc.forEach((r) => r.adj && (calcAdj[r.e + '|' + r.d] = r.adj));
      s.requests.forEach((r) => {
        if (r.kind !== 'ADJ') return;
        const k = r.e + '|' + r.date;
        if (r.status === 'PENDING') pendAdj[k] = r;
        else if (r.status === 'APPROVED' && calcAdj[k] !== r.id && (r.adjIn || r.adjOut)) doneAdj[k] = r;
      });
      // ไม่สมบูรณ์ (มีแค่ขาเข้าหรือขาออก) + วันที่ประมวลผลแล้วขึ้นเป็น "ขาดงาน" (ไม่มีบันทึกเลย) เพื่อให้ตรวจสอบพร้อมกัน
      const all = P.calc.filter((r) => r.inc || r.st === 'ABSENT');
      const nInc = all.filter((r) => r.inc).length, nAbs = all.length - nInc;
      const ms = P.mapStats || {};
      const byDept = {};
      all.forEach((r) => {
        const d = (ix.emps[r.e] || {}).dept || '-';
        byDept[d] = (byDept[d] || 0) + 1;
      });
      const emps = new Set(all.map((r) => r.e)).size;
      const withReq = all.filter((r) => pendAdj[r.e + '|' + r.d]).length;

      el.innerHTML = `${g0.head}
        ${all.length ? UI.banner('warn', `พบบันทึกเวลาไม่ครบขาเข้า-ขาออก <b>${nInc}</b> รายการ${nAbs ? ` และวันที่ประมวลผลแล้วขึ้น <b>ขาดงาน ${nAbs}</b> รายการ (ไม่มีบันทึกเวลาเลย)` : ''} (${emps} คน) — ${nInc ? 'วันไม่ครบเข้า-ออกยังคำนวณชั่วโมงทำงาน/OT ไม่ได้ ' : ''}ควรตรวจและสร้าง <b>คำขอแก้ไขเวลา</b> หรือคำขอลา แล้วอนุมัติก่อนส่งเงินเดือน${nAbs ? ' · วันขาดงานที่เป็นการขาดจริงไม่ต้องแก้' : ''}`) : UI.banner('ok', 'บันทึกเวลาครบขาเข้า-ขาออกทุกรายการ ไม่มีวันขาดงาน 🎉')}
        ${ms.orphanCount ? UI.banner('info', `มีเวลาสแกน ${ms.orphanCount} ครั้งที่ไม่อยู่ในช่วงกะใด — ดูได้ที่ <a href="#/mapping">ขั้นตอนที่ 3</a>`) : ''}
        <div class="mini-stats">
          <div class="mini m-orange"><div class="m-label">รายการไม่สมบูรณ์</div><div class="m-val">${nInc}</div></div>
          <div class="mini m-bad"><div class="m-label">ประมวลผลแล้วขึ้นขาดงาน</div><div class="m-val">${nAbs}</div></div>
          <div class="mini"><div class="m-label">พนักงาน</div><div class="m-val">${emps} คน</div></div>
          <div class="mini m-orange"><div class="m-label">ไม่มีขาเข้า</div><div class="m-val">${all.filter((r) => r.inc === 'IN').length}</div></div>
          <div class="mini m-orange"><div class="m-label">ไม่มีขาออก</div><div class="m-val">${all.filter((r) => r.inc === 'OUT').length}</div></div>
          <div class="mini m-warn"><div class="m-label">มีคำขอแก้ไขรออนุมัติ</div><div class="m-val">${withReq}</div><div class="m-sub">${withReq ? '<a href="#/requests?kind=ADJ">ไปอนุมัติ →</a>' : ''}</div></div>
        </div>
        <div class="grid">
          <div class="card span-12">${g0.printHead}
            <div class="toolbar">
              <select class="input sm" data-dept>${UI.deptOptions(s7.dept)}</select>
              <input class="input sm search-in" data-q placeholder="ค้นหาพนักงาน" value="${esc(s7.q)}">
              ${UI.seg('side', [{ key: '', label: 'ทั้งหมด' }, { key: 'IN', label: 'ไม่มีขาเข้า' }, { key: 'OUT', label: 'ไม่มีขาออก' }, { key: 'ABSENT', label: 'ขาดงาน' }], s7.side)}
              <span class="spacer"></span>
              ${locked ? '' : `<button class="btn sm primary" data-act="bulk" disabled>${UI.icon('edit', 15)} สร้างคำขอแก้ไขตามเวลากะ</button>`}
            </div>
            <h3 class="print-only">รายงานบันทึกเวลาไม่สมบูรณ์</h3>
            <div data-tbl></div></div>
          <div class="card span-6 no-print"><div class="card-head"><h3>${UI.icon('bars', 18)} แยกตามแผนก</h3></div>
            ${UI.hbars(Object.entries(byDept).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value, color: '#f97316' })), { fmt: (v) => `${v} รายการ` })}</div>
        </div>${UI.stepNav('incomplete')}`;

      const t = new UI.DataTable({
        pageSize: 50,
        compact: true,
        selectable: !locked,
        rowKey: (r) => r.e + '|' + r.d,
        canSelect: (r) => !!r.inc && !pendAdj[r.e + '|' + r.d] && !doneAdj[r.e + '|' + r.d],
        sortKey: 'd',
        onSelect: (sel) => {
          const b = el.querySelector('[data-act="bulk"]');
          if (b) {
            b.disabled = !sel.length;
            b.innerHTML = `${UI.icon('edit', 15)} สร้างคำขอแก้ไขตามเวลากะ${sel.length ? ` (${sel.length})` : ''}`;
          }
        },
        columns: [
          { key: 'd', label: 'วันที่', render: (r) => `<span class="nowrap">${U.fmtDay(r.d)}</span>` },
          { key: 'e', label: 'พนักงาน', sv: (r) => (ix.emps[r.e] || {}).code, render: (r) => UI.empCell(ix.emps[r.e]) },
          { key: 'dept', label: 'แผนก', sv: (r) => (ix.emps[r.e] || {}).dept, render: (r) => esc((ix.emps[r.e] || {}).dept) },
          { key: 'code', label: 'กะ', render: (r) => `<span class="nowrap">${UI.shiftChip(r.code, ix)} <span class="mono muted">${U.clock(r.ps)}–${U.clock(r.pe)}</span></span>` },
          { key: 'in', label: 'เข้า', render: (r) => (r.in != null ? `<b class="mono">${U.clock(r.in)}</b>` : '<span class="miss">--:--</span>') },
          { key: 'out', label: 'ออก', render: (r) => (r.out != null ? `<b class="mono">${U.clock(r.out)}</b>` : '<span class="miss">--:--</span>') },
          { key: 'inc', label: 'ขาดส่วน', render: (r) => (r.inc ? UI.pill(r.inc === 'IN' ? 'ไม่มีขาเข้า' : 'ไม่มีขาออก', 'orange') : UI.pill(r.absent && r.absent < 1 ? 'ขาดงาน (ครึ่งวัน)' : 'ขาดงาน · ไม่มีบันทึก', 'bad')) },
          { key: 'req', label: 'คำขอแก้ไข', sort: false, render: (r) => {
            const k = r.e + '|' + r.d, q = pendAdj[k], dn = doneAdj[k];
            if (q) return `${UI.pill('รออนุมัติ', 'warn')} <span class="mono muted">${esc(q.id)}</span>`;
            if (dn) return `${UI.pill('อนุมัติแล้ว · รอคำนวณใหม่', 'ok')} <span class="mono muted">${esc(dn.id)}</span>`;
            return '<span class="muted">–</span>';
          } },
          { key: '_', label: '', sort: false, align: 'r', render: (r) => {
            const k = r.e + '|' + r.d;
            if (locked) return '';
            return `<button class="btn xs primary" data-act="fix">${UI.icon('edit', 13)} ${pendAdj[k] || doneAdj[k] ? 'แก้ไขอีกครั้ง' : 'แก้ไข กะ/เวลา'}</button>`;
          } },
        ],
        onAction: (a, r) => {
          if (a === 'fix') this.quickFix(r);
        },
      });
      el.querySelector('[data-tbl]').appendChild(t.el);
      const apply = () => {
        const q = s7.q.toLowerCase();
        t.setRows(all.filter((r) => {
          const e = ix.emps[r.e] || {};
          if (s7.dept && e.dept !== s7.dept) return false;
          if (s7.side === 'ABSENT' ? r.st !== 'ABSENT' : s7.side && r.inc !== s7.side) return false;
          if (q && !`${e.code} ${e.name} ${U.nick(e.code)}`.toLowerCase().includes(q)) return false;
          return true;
        }));
        t.o.onSelect(t.selected());
      };
      apply();
      el.querySelector('[data-dept]').addEventListener('change', (e) => ((s7.dept = e.target.value), apply()));
      el.querySelector('[data-q]').addEventListener('input', U.debounce((e) => ((s7.q = e.target.value.trim()), apply()), 150));
      el.querySelector('[data-seg="side"]').addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (!b) return;
        s7.side = b.dataset.v;
        el.querySelectorAll('[data-seg="side"] button').forEach((x) => x.classList.toggle('active', x === b));
        apply();
      });
      const csv = [
        { label: 'วันที่', get: (r) => r.d }, { label: 'รหัสพนักงาน', get: (r) => (ix.emps[r.e] || {}).code }, { label: 'ชื่อ-สกุล', get: (r) => (ix.emps[r.e] || {}).name },
        { label: 'แผนก', get: (r) => (ix.emps[r.e] || {}).dept }, { label: 'กะ', get: (r) => r.code }, { label: 'เวลาเข้า', get: (r) => (r.in != null ? U.tstr(r.in) : '') },
        { label: 'เวลาออก', get: (r) => (r.out != null ? U.tstr(r.out) : '') }, { label: 'ขาดส่วน', get: (r) => (r.inc ? (r.inc === 'IN' ? 'ไม่มีขาเข้า' : 'ไม่มีขาออก') : 'ขาดงาน (ไม่มีบันทึก)') },
        { label: 'คำขอแก้ไขที่รออนุมัติ', get: (r) => (pendAdj[r.e + '|' + r.d] || {}).id || '' },
      ];
      el.querySelector('[data-act="csv"]').addEventListener('click', () => UI.exportCSV(`incomplete-time_${pk}.csv`, csv, t._rows));
      el.querySelector('[data-act="print"]').addEventListener('click', () => {
        if (window.HRPdf) window.HRPdf.next(window.HRPdf.name('เวลาทำงานไม่ครบ', pk));
        t.o.pageSize = 100000;
        t.render();
        window.print();
        t.o.pageSize = 50;
        t.render();
      });
      const bulk = el.querySelector('[data-act="bulk"]');
      if (bulk) bulk.addEventListener('click', () => this.bulk(t.selected()));
    },
    // แก้ไขกะและเวลาเข้า-ออกของวันนั้นได้ที่หน้านี้เลย: เปลี่ยนกะ → แก้ตารางกะ · เปลี่ยนเวลา → สร้าง/ปรับคำขอแก้ไขเวลาและอนุมัติให้ → คำนวณใหม่ทันที
    quickFix(r) {
      const s = Store.s, ix = Store.ix(), pk = Store.pk;
      const emp = ix.emps[r.e];
      const P = s.periods[E.periodOf(s, r.d)];
      const mrow = P && P.mapping ? P.mapping.find((m) => m.e === r.e && m.d === r.d) : null;
      const hhmm = (v) => (v == null ? '' : U.clock(v));
      const shiftOpts = s.shifts.filter((c) => (c.type || 'WORK') === 'WORK');
      const sh0 = ix.shifts[r.code];
      const existing = s.requests.find((q) => q.kind === 'ADJ' && q.e === r.e && q.date === r.d && (q.status === 'PENDING' || q.status === 'APPROVED'));
      const m = UI.modal({
        title: `แก้ไขกะ / เวลา · ${esc(emp.name)}`,
        sub: `${esc(emp.code)} · ${U.fmtDate(r.d, true)}`,
        body: `<div class="form-grid">
          <div class="full">${mrow && mrow.p && mrow.p.length ? `<div class="muted" style="font-size:12.5px;margin-bottom:6px">เวลาสแกนจริงของวันนี้ (${mrow.p.length})</div><div class="row">${mrow.p.map((x) => UI.pill(U.fmtDT(U.tstr(x)), 'off')).join('')}</div>` : '<div class="muted">วันนี้ไม่มีเวลาสแกนเลย</div>'}</div>
          <label class="field full"><span class="lbl">กะของวันนี้</span><select class="input" data-shift>${shiftOpts.map((c) => `<option value="${esc(c.code)}" ${c.code === r.code ? 'selected' : ''}>${esc(c.code)} · ${esc(c.name)} (${esc(c.start)}–${esc(c.end)})</option>`).join('')}</select>
            <span class="hint">เปลี่ยนกะ = แก้ตารางกะของวันนี้ (วันเดียว)</span></label>
          <label class="field"><span class="lbl">เวลาเข้า</span><input class="input" type="time" data-in value="${esc(hhmm(r.in))}"></label>
          <label class="field"><span class="lbl">เวลาออก</span><input class="input" type="time" data-out value="${esc(hhmm(r.out))}"></label>
          <div class="full"><button type="button" class="btn xs" data-fill>${UI.icon('timer', 13)} ใส่เวลาตามกะ (${esc(sh0 ? sh0.start + '–' + sh0.end : '')})</button></div>
          <label class="field full"><span class="lbl req">เหตุผล</span><input class="input" data-reason value="${esc(existing ? existing.reason || '' : 'ลืมสแกนนิ้ว (HR แก้ไขที่หน้ารายงานไม่สมบูรณ์)')}"></label>
          <span class="hint full">ระบบสร้างคำขอแก้ไขเวลาและอนุมัติให้ทันที แล้วคำนวณบันทึกเวลาใหม่ · ถ้าวันนี้ลา ให้ใช้ปุ่ม "บันทึกการลา"</span></div>`,
        footer: `<button class="btn" data-close>ยกเลิก</button><button class="btn" data-leave>${UI.icon('calendar', 15)} บันทึกการลา</button><button class="btn primary" data-ok>${UI.icon('check', 15)} บันทึกและคำนวณใหม่</button>`,
      });
      const shiftOf = () => ix.shifts[m.$('[data-shift]').value];
      m.$('[data-fill]').addEventListener('click', () => {
        const sh = shiftOf();
        m.$('[data-in]').value = sh.start;
        m.$('[data-out]').value = sh.end;
      });
      m.$('[data-shift]').addEventListener('change', () => {
        const sh = shiftOf();
        m.$('[data-fill]').innerHTML = `${UI.icon('timer', 13)} ใส่เวลาตามกะ (${esc(sh.start + '–' + sh.end)})`;
      });
      m.$('[data-leave]').addEventListener('click', () => {
        m.close();
        PL.Forms.request('LEAVE', { e: r.e, date: r.d, dateTo: r.d, approveNow: true });
      });
      m.$('[data-ok]').addEventListener('click', () => {
        const code = m.$('[data-shift]').value, inT = m.$('[data-in]').value, outT = m.$('[data-out]').value, reason = m.$('[data-reason]').value.trim();
        const shiftChanged = code !== r.code;
        const inChanged = inT && inT !== hhmm(r.in), outChanged = outT && outT !== hhmm(r.out);
        if (!shiftChanged && !inChanged && !outChanged) return UI.toast('ยังไม่ได้แก้อะไร — เปลี่ยนกะหรือกรอกเวลาเข้า/ออก', 'warn');
        if (!reason) return UI.toast('กรุณาระบุเหตุผล', 'warn');
        if (!Store.guard([r.d])) return;
        const sh = ix.shifts[code];
        // หาวันของเวลา (กะข้ามเที่ยงคืน / ออกน้อยกว่าเข้า → วันถัดไป)
        const resolveT = (t, ref) => {
          const crosses = sh && sh.start && U.hm(sh.end) <= U.hm(sh.start);
          let day = r.d;
          if (ref && U.hm(t) <= U.hm(ref)) day = U.addDays(r.d, 1);
          else if (!ref && crosses && U.hm(t) < U.hm(sh.start) - 180) day = U.addDays(r.d, 1);
          return `${day} ${t}`;
        };
        if (shiftChanged) {
          s.roster[r.e + '|' + r.d] = code;
          Store.touch('roster', [r.d]);
        }
        let req = null;
        if (inChanged || outChanged) {
          const upd = { adjIn: inT ? resolveT(inT, null) : (existing && existing.adjIn) || '', adjOut: outT ? resolveT(outT, inT || sh.start) : (existing && existing.adjOut) || '', reason };
          const now = U.nowISO();
          req = existing || { id: E.nextId(s, 'ADJ'), kind: 'ADJ', e: r.e, date: r.d, createdAt: now, createdBy: s.user.name };
          Object.assign(req, upd, { status: 'APPROVED', decidedAt: now, decidedBy: s.user.name });
          if (!existing) s.requests.push(req);
          Store.touch('requests', [r.d]);
        }
        E.calcPeriod(s, pk); // โอนเทียบกะใหม่ (ถ้ากะ/เวลาเปลี่ยน) และคำนวณ
        Store.commit('แก้ไขกะ/เวลาที่หน้ารายงานไม่สมบูรณ์', `${emp.code} ${r.d}${shiftChanged ? ` กะ ${r.code}→${code}` : ''}${req ? ` ${req.id}` : ''}`);
        m.close();
        UI.toast(`บันทึกแล้ว${shiftChanged ? ` · เปลี่ยนกะเป็น ${code}` : ''}${req ? ` · คำขอ ${req.id} อนุมัติแล้ว` : ''} · คำนวณใหม่เรียบร้อย`, 'ok', 4500);
        PL.App.rerender();
      });
    },

    bulk(list) {
      if (!list.length) return;
      const s = Store.s, ix = Store.ix();
      const m = UI.modal({
        title: 'สร้างคำขอแก้ไขเวลาตามเวลากะ',
        size: 'sm',
        body: `<div class="confirm-msg">สร้างคำขอแก้ไขเวลา <b>${list.length}</b> รายการ โดยใช้ <b>เวลาเข้า/ออกตามกะ</b> แทนส่วนที่ขาด
          <div style="margin-top:12px" class="stack">
            <label class="field"><span class="lbl">เหตุผล</span><input class="input" name="reason" value="ลืมสแกนนิ้ว (HR บันทึกตามเวลากะ)"></label>
            <label class="check"><input type="checkbox" name="approveNow"> อนุมัติทันที</label></div></div>`,
        footer: `<button class="btn" data-close>ยกเลิก</button><button class="btn primary" data-ok>สร้างคำขอ</button>`,
      });
      m.$('[data-ok]').addEventListener('click', () => {
        const f = UI.formData(m.el);
        const dates = list.map((r) => r.d);
        if (!Store.guard(dates)) return;
        const now = U.nowISO();
        list.forEach((r) => {
          s.requests.push({
            id: E.nextId(s, 'ADJ'), kind: 'ADJ', e: r.e, date: r.d,
            adjIn: r.inc === 'IN' ? U.tstr(r.ps) : '', adjOut: r.inc === 'OUT' ? U.tstr(r.pe) : '',
            reason: f.reason, createdAt: now, createdBy: s.user.name,
            status: f.approveNow ? 'APPROVED' : 'PENDING', decidedAt: f.approveNow ? now : null, decidedBy: f.approveNow ? s.user.name : null,
          });
        });
        Store.touch('requests', dates);
        Store.commit('สร้างคำขอแก้ไขเวลาแบบกลุ่ม', `${list.length} รายการ`);
        m.close();
        UI.toast(`สร้างคำขอแก้ไขเวลา ${list.length} รายการ${f.approveNow ? ' และอนุมัติแล้ว — กดคำนวณใหม่เพื่ออัปเดต' : ' (รออนุมัติ)'}`, 'ok', 5000);
        PL.App.rerender();
      });
    },
  };

  /* ================= รายงานสถิติ (ส่วนหนึ่งของรายงานบันทึกเวลา; เดิม: รายงานขาด ลา มาสาย) ================= */
  const s8 = { tab: 'attdetail', dept: '', q: '', type: '', st: '', hideOff: true };
  const statsReport = {
    render(el) {
      const s = Store.s, pk = Store.pk, ix = Store.ix();
      const g0 = calcGate(el, 'report', `<button class="btn" data-act="csv">${UI.icon('download', 16)} ส่งออก CSV</button><button class="btn" data-act="print">${UI.icon('printer', 16)} พิมพ์</button>`);
      if (!g0) return;
      const P = Store.P(), sm = E.summary(s, pk), T = sm.T;
      const LT = s.leaveTypes;
      // Top สาย และสรุปตามแผนก
      const top = s.employees.filter((e) => sm.emps[e.id] && sm.emps[e.id].lateCnt).map((e) => ({ e, x: sm.emps[e.id] })).sort((a, b) => b.x.lateMin - a.x.lateMin).slice(0, 10);
      const depts = {};
      s.employees.forEach((e) => {
        const x = sm.emps[e.id];
        if (!x) return;
        const d = (depts[e.dept] = depts[e.dept] || { n: 0, late: 0, absent: 0, leave: 0 });
        d.n++;
        d.late += x.lateCnt;
        d.absent += x.absent;
        d.leave += x.leaveDays;
      });

      el.innerHTML = `${g0.head}
        <div class="mini-stats">
          <div class="mini m-bad"><div class="m-label">${UI.icon('xCircle', 14)} ขาดงาน</div><div class="m-val">${U.num(T.absent, 1)} วัน</div><div class="m-sub">${T.absentEmp} คน</div></div>
          <div class="mini m-warn"><div class="m-label">${UI.icon('clock', 14)} มาสาย</div><div class="m-val">${U.num(T.lateCnt)} ครั้ง</div><div class="m-sub">${U.num(T.lateMin)} นาที · ${T.lateEmp} คน</div></div>
          <div class="mini m-warn"><div class="m-label">${UI.icon('logout', 14)} กลับก่อน</div><div class="m-val">${U.num(T.earlyCnt)} ครั้ง</div><div class="m-sub">${U.num(T.earlyMin)} นาที</div></div>
          ${LT.map((l) => `<div class="mini"><div class="m-label">${esc(l.name)}</div><div class="m-val">${U.num(T.leave[l.code] || 0, 1)}</div><div class="m-sub">วัน</div></div>`).join('')}
        </div>
        ${UI.tabs([{ key: 'attdetail', label: 'รายงานรายละเอียดการมาปฏิบัติงาน', icon: 'list' }, { key: 'attsummary', label: 'รายงานสรุปการมาปฏิบัติงาน', icon: 'users' }, { key: 'detail', label: 'รายละเอียดรายวัน', icon: 'list' }, { key: 'chart', label: 'วิเคราะห์', icon: 'bars' }], s8.tab)}
        <div data-body></div>${UI.stepNav('report')}`;
      const body = el.querySelector('[data-body]');
      let table, csvCols;

      if (s8.tab === 'chart') {
        body.innerHTML = `<div class="grid"><div class="card span-6"><div class="card-head"><h3>${UI.icon('clock', 18)} มาสายมากที่สุด 10 อันดับ (นาที)</h3></div>
          ${UI.hbars(top.map((r) => ({ label: r.e.name, value: r.x.lateMin, sub: `${r.x.lateCnt} ครั้ง`, color: '#f59e0b' })), { fmt: (v) => U.num(v) })}</div>
          <div class="card span-6"><div class="card-head"><h3>${UI.icon('users', 18)} สรุปตามแผนก</h3></div>
          <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>แผนก</th><th class="r">คน</th><th class="r">สาย (ครั้ง)</th><th class="r">ขาด (วัน)</th><th class="r">ลา (วัน)</th><th class="r">สาย/คน</th></tr></thead><tbody>
          ${Object.entries(depts).sort((a, b) => b[1].late / b[1].n - a[1].late / a[1].n).map(([d, x]) => `<tr><td>${esc(d)}</td><td class="r">${x.n}</td><td class="r">${x.late}</td><td class="r">${U.num(x.absent, 1)}</td><td class="r">${U.num(x.leave, 1)}</td><td class="r"><b>${U.num(x.late / x.n, 1)}</b></td></tr>`).join('')}
          </tbody></table></div></div></div>`;
      } else {
        body.innerHTML = `<div class="card">${g0.printHead}<div class="toolbar">
            <select class="input sm" data-dept>${UI.deptOptions(s8.dept)}</select>
            <input class="input sm search-in" data-q placeholder="ค้นหาพนักงาน" value="${esc(s8.q)}">
            ${s8.tab === 'attdetail' ? `<select class="input sm" data-st><option value="">ทุกสถานะ</option>${Object.entries(E.STATUS).filter(([k]) => ['NORMAL', 'LATE', 'EARLY', 'LATE_EARLY', 'ABSENT', 'INCOMPLETE', 'LEAVE', 'HALF_LEAVE', 'HOLIDAY_WORK'].includes(k)).map(([k, v]) => `<option value="${k}" ${s8.st === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select><label class="check"><input type="checkbox" data-hideoff ${s8.hideOff ? 'checked' : ''}> ซ่อนวันหยุดที่ไม่มีการสแกน</label>` : s8.tab === 'attsummary' ? '' : s8.tab === 'detail' ? `<select class="input sm" data-type><option value="">ทุกประเภท</option><option value="ABSENT" ${s8.type === 'ABSENT' ? 'selected' : ''}>ขาดงาน</option><option value="LATE" ${s8.type === 'LATE' ? 'selected' : ''}>มาสาย</option><option value="EARLY" ${s8.type === 'EARLY' ? 'selected' : ''}>กลับก่อน</option><option value="LEAVE" ${s8.type === 'LEAVE' ? 'selected' : ''}>ลา</option></select>` : ''}
          </div><h3 class="print-only">รายงานสถิติ — ${{ attdetail: 'รายละเอียดการมาปฏิบัติงาน', attsummary: 'สรุปการมาปฏิบัติงาน', detail: 'รายละเอียดรายวัน' }[s8.tab] || ''}</h3><div data-tbl></div></div>`;
        const q = s8.q.toLowerCase();
        const okEmp = (e) => e && (!s8.dept || e.dept === s8.dept) && (!q || `${e.code} ${e.name} ${U.nick(e.code)}`.toLowerCase().includes(q));
        const otOf = (r) => r.ot1 + r.ot15 + r.ot2 + r.ot3;
        const z = (v, dp = 0) => (v ? U.num(v, dp && v % 1 ? 1 : 0) : '<span class="muted">–</span>');
        const hm = (m) => (m ? `<span class="mono">${U.dur(m)}</span>` : '<span class="muted">–</span>');
        if (s8.tab === 'attdetail') {
          const rows = P.calc.filter((r) => {
            const e = ix.emps[r.e];
            if (!okEmp(e)) return false;
            if (s8.st && r.st !== s8.st) return false;
            if (s8.hideOff && r.type !== 'WORK' && r.in == null && r.out == null && !r.leave) return false;
            return true;
          });
          const leaveTxt = (r) => E.leaveParts(r).map(([c, v, part]) => `${(ix.leaveTypes[c] || {}).name || c}${part && part !== 'FULL' ? ' ' + E.LEAVE_PART[part] : ''}`).join(' + ');
          table = new UI.DataTable({
            pageSize: 50,
            compact: true,
            sortKey: 'd',
            onRow: (r) => UI.timecard(r.e),
            footer: (rs) => {
              const S = (f) => rs.reduce((a, r) => a + (f(r) || 0), 0);
              return `<tr><td colspan="6"><b>รวม ${U.num(rs.length)} รายการ</b></td><td class="r"><b>${U.num(S((r) => r.late))}</b></td><td class="r"><b>${U.num(S((r) => r.early))}</b></td><td class="r"><b>${U.num(S((r) => r.absent), 1)}</b></td><td class="r"><b>${U.dur(S((r) => r.work)) || '–'}</b></td><td class="r"><b>${U.dur(S(otOf)) || '–'}</b></td><td><b>${U.num(S((r) => r.leave), 1)} วัน</b></td><td></td></tr>`;
            },
            columns: [
              { key: 'd', label: 'วันที่', render: (r) => `<span class="nowrap">${U.fmtDay(r.d)}</span>` },
              { key: 'e', label: 'พนักงาน', sv: (r) => (ix.emps[r.e] || {}).code, render: (r) => UI.empCell(ix.emps[r.e]) },
              { key: 'dept', label: 'แผนก', sv: (r) => (ix.emps[r.e] || {}).dept, render: (r) => esc((ix.emps[r.e] || {}).dept) },
              { key: 'code', label: 'กะ', render: (r) => `<span class="nowrap">${UI.shiftChip(r.code, ix)}${r.type === 'WORK' && r.ps != null ? ` <span class="mono muted">${U.clock(r.ps)}–${U.clock(r.pe)}</span>` : ''}</span>` },
              { key: 'in', label: 'สแกนเข้า', sv: (r) => (r.in == null ? -1 : r.in), render: (r) => (r.in != null ? `<b class="mono">${U.clock(r.in)}</b>` : r.type === 'WORK' ? '<span class="miss">--:--</span>' : '') },
              { key: 'out', label: 'สแกนออก', sv: (r) => (r.out == null ? -1 : r.out), render: (r) => (r.out != null ? `<b class="mono">${U.clock(r.out)}</b>${r.out >= (U.dnum(r.d) + 1) * 1440 ? ' <small class="muted">+1</small>' : ''}` : r.type === 'WORK' ? '<span class="miss">--:--</span>' : '') },
              { key: 'late', label: 'สาย (นาที)', align: 'r', render: (r) => (r.late ? `<b style="color:var(--warn)">${r.late}</b>` : z(0)) },
              { key: 'early', label: 'กลับก่อน (นาที)', align: 'r', render: (r) => z(r.early) },
              { key: 'absent', label: 'ขาดงาน (วัน)', align: 'r', render: (r) => (r.absent ? `<b style="color:var(--bad)">${U.num(r.absent, r.absent % 1 ? 1 : 0)}</b>` : z(0)) },
              { key: 'work', label: 'ชม.ทำงาน', align: 'r', render: (r) => hm(r.work) },
              { key: 'ot', label: 'OT (ชม.)', align: 'r', sv: otOf, render: (r) => hm(otOf(r)) },
              { key: 'leave', label: 'การลา', sv: (r) => r.leave, render: (r) => (r.leave ? esc(leaveTxt(r)) : '<span class="muted">–</span>') },
              { key: 'st', label: 'สถานะ', render: (r) => { const m = E.STATUS[r.st]; return m ? UI.pill(m.label, m.cls) : esc(r.st || ''); } },
            ],
          });
          table.setRows(rows);
          csvCols = [
            { label: 'วันที่', get: (r) => r.d }, { label: 'รหัสพนักงาน', get: (r) => (ix.emps[r.e] || {}).code }, { label: 'ชื่อ-สกุล', get: (r) => (ix.emps[r.e] || {}).name },
            { label: 'แผนก', get: (r) => (ix.emps[r.e] || {}).dept }, { label: 'กะ', get: (r) => r.code }, { label: 'เวลากะ', get: (r) => (r.type === 'WORK' && r.ps != null ? `${U.clock(r.ps)}-${U.clock(r.pe)}` : '') },
            { label: 'สแกนเข้า', get: (r) => (r.in != null ? U.clock(r.in) : '') }, { label: 'สแกนออก', get: (r) => (r.out != null ? U.clock(r.out) : '') },
            { label: 'สาย(นาที)', get: (r) => r.late }, { label: 'กลับก่อน(นาที)', get: (r) => r.early }, { label: 'ขาดงาน(วัน)', get: (r) => r.absent },
            { label: 'ชม.ทำงาน', get: (r) => U.dur(r.work) }, { label: 'OT(ชม.)', get: (r) => U.dur(otOf(r)) },
            { label: 'OT x1', get: (r) => U.dur(r.ot1) }, { label: 'OT x1.5', get: (r) => U.dur(r.ot15) }, { label: 'OT x2', get: (r) => U.dur(r.ot2) }, { label: 'OT x3', get: (r) => U.dur(r.ot3) },
            { label: 'การลา', get: (r) => leaveTxt(r) }, { label: 'ลา(วัน)', get: (r) => r.leave }, { label: 'สถานะ', get: (r) => (E.STATUS[r.st] || {}).label || r.st },
          ];
        } else if (s8.tab === 'attsummary') {
          const rows = s.employees.filter((e) => sm.emps[e.id] && okEmp(e)).map((e) => ({ emp: e, x: sm.emps[e.id] }));
          table = new UI.DataTable({
            pageSize: 50,
            compact: true,
            sortKey: 'code',
            onRow: (r) => UI.timecard(r.emp.id),
            footer: (rs) => {
              const S = (f) => rs.reduce((a, r) => a + (f(r) || 0), 0);
              return `<tr><td colspan="2"><b>รวม ${U.num(rs.length)} คน</b></td><td class="r"><b>${U.num(S((r) => r.x.sched))}</b></td><td class="r"><b>${U.num(S((r) => r.x.present), 1)}</b></td><td class="r"><b>${U.dur(S((r) => r.x.work)) || '–'}</b></td><td class="r"><b>${U.dur(S((r) => r.x.ot)) || '–'}</b></td><td class="r"><b>${U.dur(S((r) => r.x.ot1)) || '–'}</b></td><td class="r"><b>${U.dur(S((r) => r.x.ot15)) || '–'}</b></td><td class="r"><b>${U.dur(S((r) => r.x.ot2)) || '–'}</b></td><td class="r"><b>${U.dur(S((r) => r.x.ot3)) || '–'}</b></td><td class="r"><b>${U.num(S((r) => r.x.lateCnt))}</b></td><td class="r"><b>${U.num(S((r) => r.x.lateMin))}</b></td><td class="r"><b>${U.num(S((r) => r.x.absent), 1)}</b></td>${LT.map((l) => `<td class="r"><b>${U.num(S((r) => r.x.leave[l.code]), 1)}</b></td>`).join('')}<td class="r"><b>${U.num(S((r) => r.x.leaveDays), 1)}</b></td></tr>`;
            },
            columns: [
              { key: 'code', label: 'พนักงาน', sv: (r) => r.emp.code, render: (r) => UI.empCell(r.emp) },
              { key: 'dept', label: 'แผนก', sv: (r) => r.emp.dept, render: (r) => esc(r.emp.dept) },
              { key: 'sched', label: 'วันตามกะ', align: 'r', sv: (r) => r.x.sched, render: (r) => z(r.x.sched) },
              { key: 'present', label: 'วันมาทำงาน', align: 'r', sv: (r) => r.x.present, render: (r) => z(r.x.present, 1) },
              { key: 'work', label: 'ชม.ทำงาน', align: 'r', sv: (r) => r.x.work, render: (r) => hm(r.x.work) },
              { key: 'ot', label: 'OT รวม (ชม.)', align: 'r', sv: (r) => r.x.ot, render: (r) => (r.x.ot ? `<b class="mono">${U.dur(r.x.ot)}</b>` : hm(0)) },
              { key: 'ot1', label: 'OT x1', align: 'r', sv: (r) => r.x.ot1, render: (r) => hm(r.x.ot1) },
              { key: 'ot15', label: 'OT x1.5', align: 'r', sv: (r) => r.x.ot15, render: (r) => hm(r.x.ot15) },
              { key: 'ot2', label: 'OT x2', align: 'r', sv: (r) => r.x.ot2, render: (r) => hm(r.x.ot2) },
              { key: 'ot3', label: 'OT x3', align: 'r', sv: (r) => r.x.ot3, render: (r) => hm(r.x.ot3) },
              { key: 'lateCnt', label: 'สาย (ครั้ง)', align: 'r', sv: (r) => r.x.lateCnt, render: (r) => z(r.x.lateCnt) },
              { key: 'lateMin', label: 'สาย (นาที)', align: 'r', sv: (r) => r.x.lateMin, render: (r) => z(r.x.lateMin) },
              { key: 'absent', label: 'ขาด (วัน)', align: 'r', sv: (r) => r.x.absent, render: (r) => (r.x.absent ? `<b style="color:var(--bad)">${U.num(r.x.absent, r.x.absent % 1 ? 1 : 0)}</b>` : z(0)) },
              ...LT.map((l) => ({ key: 'lv_' + l.code, label: esc(l.name), align: 'r', sv: (r) => r.x.leave[l.code] || 0, render: (r) => z(r.x.leave[l.code], 1) })),
              { key: 'leaveDays', label: 'รวมลา (วัน)', align: 'r', sv: (r) => r.x.leaveDays, render: (r) => z(r.x.leaveDays, 1) },
            ],
          });
          table.setRows(rows);
          csvCols = [
            { label: 'รหัสพนักงาน', get: (r) => r.emp.code }, { label: 'ชื่อ-สกุล', get: (r) => r.emp.name }, { label: 'แผนก', get: (r) => r.emp.dept },
            { label: 'วันตามกะ', get: (r) => r.x.sched }, { label: 'วันมาทำงาน', get: (r) => r.x.present }, { label: 'ชม.ทำงาน', get: (r) => U.dur(r.x.work) },
            { label: 'OT รวม(ชม.)', get: (r) => U.dur(r.x.ot) }, { label: 'OT x1', get: (r) => U.dur(r.x.ot1) }, { label: 'OT x1.5', get: (r) => U.dur(r.x.ot15) },
            { label: 'OT x2', get: (r) => U.dur(r.x.ot2) }, { label: 'OT x3', get: (r) => U.dur(r.x.ot3) },
            { label: 'สาย(ครั้ง)', get: (r) => r.x.lateCnt }, { label: 'สาย(นาที)', get: (r) => r.x.lateMin }, { label: 'ขาดงาน(วัน)', get: (r) => r.x.absent },
            ...LT.map((l) => ({ label: `${l.name}(วัน)`, get: (r) => r.x.leave[l.code] || 0 })), { label: 'รวมลา(วัน)', get: (r) => r.x.leaveDays },
          ];
        } else {
          const ev = [];
          for (const r of P.calc) {
            const e = ix.emps[r.e];
            if (!okEmp(e)) continue;
            if (r.absent) ev.push({ r, e, type: 'ABSENT', label: 'ขาดงาน', cls: 'bad', detail: r.absent < 1 ? 'ครึ่งวัน' : 'เต็มวัน', v: r.absent });
            if (r.late) ev.push({ r, e, type: 'LATE', label: 'มาสาย', cls: 'warn', detail: `${r.late} นาที (เข้า ${U.clock(r.in)})`, v: r.late });
            if (r.early) ev.push({ r, e, type: 'EARLY', label: 'กลับก่อน', cls: 'warn', detail: `${r.early} นาที (ออก ${U.clock(r.out)})`, v: r.early });
            for (const [c, v, part] of E.leaveParts(r)) ev.push({ r, e, type: 'LEAVE', label: (ix.leaveTypes[c] || {}).name || 'ลา', cls: 'info', detail: E.LEAVE_PART[part] || '', v });
          }
          const rows = ev.filter((x) => !s8.type || x.type === s8.type);
          table = new UI.DataTable({
            pageSize: 50,
            compact: true,
            sortKey: 'd',
            onRow: (x) => UI.timecard(x.e.id),
            columns: [
              { key: 'd', label: 'วันที่', sv: (x) => x.r.d, render: (x) => `<span class="nowrap">${U.fmtDay(x.r.d)}</span>` },
              { key: 'code', label: 'พนักงาน', sv: (x) => x.e.code, render: (x) => UI.empCell(x.e) },
              { key: 'dept', label: 'แผนก', sv: (x) => x.e.dept, render: (x) => esc(x.e.dept) },
              { key: 'shift', label: 'กะ', sv: (x) => x.r.code, render: (x) => UI.shiftChip(x.r.code, ix) },
              { key: 'type', label: 'ประเภท', render: (x) => UI.pill(x.label, x.cls) },
              { key: 'detail', label: 'รายละเอียด', sort: false, render: (x) => esc(x.detail) },
            ],
          });
          table.setRows(rows);
          csvCols = [
            { label: 'วันที่', get: (x) => x.r.d }, { label: 'รหัสพนักงาน', get: (x) => x.e.code }, { label: 'ชื่อ-สกุล', get: (x) => x.e.name },
            { label: 'แผนก', get: (x) => x.e.dept }, { label: 'กะ', get: (x) => x.r.code }, { label: 'ประเภท', get: (x) => x.label }, { label: 'รายละเอียด', get: (x) => x.detail },
          ];
        }
        body.querySelector('[data-tbl]').appendChild(table.el);
        const re = () => PL.App.rerender();
        body.querySelector('[data-dept]').addEventListener('change', (e) => ((s8.dept = e.target.value), re()));
        body.querySelector('[data-q]').addEventListener('input', U.debounce((e) => {
          s8.q = e.target.value.trim();
          re();
          const i = document.querySelector('[data-q]');
          i.focus();
          i.setSelectionRange(i.value.length, i.value.length);
        }, 350));
        const ty = body.querySelector('[data-type]');
        if (ty) ty.addEventListener('change', (e) => ((s8.type = e.target.value), re()));
        const stSel = body.querySelector('[data-st]');
        if (stSel) stSel.addEventListener('change', (e) => ((s8.st = e.target.value), re()));
        const hOff = body.querySelector('[data-hideoff]');
        if (hOff) hOff.addEventListener('change', (e) => ((s8.hideOff = e.target.checked), re()));
      }
      el.querySelector('.tabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-tab]');
        if (b) {
          s8.tab = b.dataset.tab;
          PL.App.rerender();
        }
      });
      el.querySelector('[data-act="csv"]').addEventListener('click', () => {
        if (!table) return UI.toast('แท็บ "วิเคราะห์" ไม่มีตารางให้ส่งออก — เลือกแท็บรายงานอื่น', 'info');
        UI.exportCSV(`stats-${s8.tab}_${pk}.csv`, csvCols, table._rows);
      });
      el.querySelector('[data-act="print"]').addEventListener('click', () => {
        if (table) {
          table.o.pageSize = 100000;
          table.render();
        }
        window.print();
        if (table) {
          table.o.pageSize = 50;
          table.render();
        }
      });
    },
  };
  // ลิงก์เดิม #/absence
  PL.Views.absence = { render: (el, params) => PL.Views.report.render(el, Object.assign({}, params, { section: 'stats' })) };
})(window);
