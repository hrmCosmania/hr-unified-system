/* เงินเดือน: ปรับเงินเดือน (เมนูก่อนคำนวณเงินเดือน) — คีย์หลายคนพร้อมกัน ระบุวันที่มีผล เห็นยอดโปรเรทก่อนบันทึก + ประวัติ */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, UI = PL.UI, Store = PL.Store, Pay = PL.Payroll, E = PL.Engine;
  const esc = U.esc;
  const REASONS = ['ปรับประจำปี', 'เลื่อนตำแหน่ง', 'ปรับตามค่าแรงขั้นต่ำ', 'ปรับโครงสร้างเงินเดือน', Pay.PROBATION_NOTE];
  const MODES = { SET: 'อัตราใหม่', AMT: 'เพิ่ม/ลด (บาท)', PCT: 'เพิ่ม/ลด (%)' };
  const st = { rows: [], from: '', note: '', q: '' }; // ร่างที่ยังไม่บันทึก อยู่ในหน้านี้เท่านั้น
  const n0 = (v) => U.num(v, v % 1 ? 2 : 0);
  const empOf = (id) => Store.s.employees.find((e) => e.id === id);
  const planOf = (r) => {
    const emp = empOf(r.e);
    if (!emp) return { error: 'ไม่พบพนักงาน' };
    const old = r.from ? E.rateOn(emp, U.addDays(r.from, -1)) : 0;
    const salary = Pay.raiseTo(old, r.mode, r.val);
    return Object.assign({ old, salary }, Pay.ratePlan(Store.s, emp, salary, r.from, { note: r.note, allowLater: true }), { emp });
  };

  /** ผลคำนวณของหนึ่งแถว */
  const resultHtml = (r, p) => {
    if (p.error) return String(r.val).trim() === '' && p.old ? '<span class="muted">ใส่ยอดเพื่อดูผลคำนวณ</span>' : `<span style="color:var(--bad,#b42318)">${esc(p.error)}</span>`;
    const daily = p.emp.payType === 'D';
    const warn = [
      p.salary < p.old && 'อัตราใหม่ต่ำกว่าอัตราเดิม',
      Math.abs(p.salary - p.old) > p.old * 0.5 && 'เปลี่ยนเกิน 50% ตรวจตัวเลขอีกครั้ง',
      p.dup && `แทนที่อัตรา ${n0(p.dup.salary)} ที่มีผลวันเดียวกัน`,
      p.later && `ตั้งแต่ ${U.fmtDate(p.later.from)} ยังเป็น ${n0(p.later.salary)} ตามที่บันทึกไว้`,
      p.closed.length && (daily ? `งวด ${p.closed.map(U.fmtPeriodShort).join(', ')} ปิดแล้ว ส่วนต่างเป็นตกเบิกงวดถัดไป` : `งวด ${p.closed.map(U.fmtPeriodShort).join(', ')} ปิดแล้ว ตกเบิกเงินเดือนประมาณ ${U.money(p.retro)}`),
    ].filter(Boolean);
    const calc = daily
      ? 'รายวัน: คิดตามอัตราของแต่ละวันที่ทำงาน'
      : `${p.segs.map((x) => `<span class="nowrap">${U.fmtDate(x.from)} – ${U.fmtDate(x.to)} · ${n0(x.rate)} × ${x.days} วัน = ${U.money(x.amount)}</span>`).join(' &nbsp;+&nbsp; ')} &nbsp;→&nbsp; <span class="nowrap"><b>งวด ${U.fmtPeriodShort(p.pk)} ได้ ${U.money(p.base)}</b></span>`;
    return `${calc}${warn.length ? `<div style="color:var(--warn,#b54708)">${warn.map(esc).join(' · ')}</div>` : ''}`;
  };

  PL.Views.raise = { render(el) {
    el.innerHTML = `${UI.stepHeader('raise')}<div data-body></div>`;
    const body = el.querySelector('[data-body]');
    if (!st.from) st.from = Store.range().start;
    st.rows = st.rows.filter((r) => { const e = empOf(r.e); return e && PL.Co.empOk(e); });
    body.innerHTML = `<div class="card"><div class="card-head"><h3>${UI.icon('calendar', 18)} คีย์ปรับเงินเดือน</h3></div>
        <div class="form-grid g3">
          <label class="field"><span class="lbl">วันที่มีผล</span><input class="input" type="date" data-dfrom value="${esc(st.from)}"><span class="hint">วันแรกที่ได้อัตราใหม่ · ใช้กับคนที่เพิ่มต่อจากนี้ แก้รายคนได้</span></label>
          <label class="field"><span class="lbl">เหตุผล</span><input class="input" data-dnote list="raiseReasons" value="${esc(st.note)}" placeholder="เช่น ปรับประจำปี"><datalist id="raiseReasons">${REASONS.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
          <label class="field"><span class="lbl">เพิ่มพนักงาน</span><select class="input" data-add></select></label></div>
        <div data-draft style="margin-top:12px"></div></div>
      <div class="card"><div class="card-head"><h3>${UI.icon('list', 18)} ประวัติการปรับเงินเดือน</h3><span class="spacer"></span><input class="input sm search-in" data-q placeholder="ค้นหาพนักงานหรือเหตุผล" value="${esc(st.q)}"></div><div data-hist></div></div>
      <div class="step-nav"><a class="btn ghost" href="#/export">${UI.icon('chevronLeft', 16)} โอนผลบันทึกเวลา</a><a class="btn ghost" href="#/payitems">รายการเงินได้ / เงินหัก ${UI.icon('chevronRight', 16)}</a></div>`;
    const $ = (k) => body.querySelector(k), draft = $('[data-draft]'), add = $('[data-add]');

    const drawAdd = () => {
      const used = new Set(st.rows.map((r) => r.e));
      const list = PL.Co.employees().filter((e) => e.active !== false && !used.has(e.id)).sort((a, b) => String(a.code).localeCompare(String(b.code)));
      add.innerHTML = `<option value="">— เลือกพนักงาน —</option>${list.map((e) => `<option value="${esc(e.id)}">${esc(e.code)} ${esc(e.name)} · ${esc(e.dept)}</option>`).join('')}`;
    };
    const refresh = (i) => {
      const plans = st.rows.map(planOf);
      draft.querySelectorAll('tr[data-i]').forEach((tr) => {
        const k = +tr.dataset.i, p = plans[k];
        if (i != null && k !== i) return;
        tr.querySelector('[data-old]').textContent = p.old ? n0(p.old) : '–';
        tr.querySelector('[data-new]').innerHTML = p.error || !p.old ? '–' : `<b>${n0(p.salary)}</b><div class="muted" style="font-size:12px">${p.salary >= p.old ? '+' : ''}${n0(U.r2(p.salary - p.old))} (${p.salary >= p.old ? '+' : ''}${U.num(((p.salary - p.old) / p.old) * 100, 2)}%)</div>`;
        draft.querySelector(`tr[data-r="${k}"] [data-res]`).innerHTML = resultHtml(st.rows[k], p);
      });
      const bad = plans.filter((p) => p.error).length, ok = $('[data-save]');
      if (ok) {
        ok.disabled = !!bad;
        ok.textContent = `บันทึก ${st.rows.length} คน`;
        $('[data-state]').textContent = bad ? `ยังไม่ครบหรือไม่ถูกต้อง ${bad} คน` : '';
      }
    };
    const drawRows = () => {
      drawAdd();
      draft.innerHTML = '<style>.tbl tr.raise-in td{border-bottom:0}</style>' + (!st.rows.length ? '<p class="muted" style="margin:0">เลือกพนักงานเพื่อเริ่มคีย์ เพิ่มได้หลายคนแล้วบันทึกพร้อมกัน</p>' : `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>พนักงาน</th><th class="r">อัตราเดิม</th><th>ปรับเป็น</th><th class="r">อัตราใหม่</th><th>วันที่มีผล</th><th>เหตุผล</th><th></th></tr></thead><tbody>${st.rows.map((r, i) => {
        const e = empOf(r.e);
        return `<tr data-i="${i}" class="raise-in"><td><div class="emp-name nowrap">${esc(e.name)}</div><div class="emp-code">${esc(e.code)} · ${e.payType === 'D' ? 'รายวัน' : 'รายเดือน'}</div></td>
          <td class="r" data-old></td>
          <td><div class="nowrap"><select class="input sm" data-f="mode" aria-label="วิธีปรับ" style="width:128px;display:inline-block">${Object.entries(MODES).map(([k, v]) => `<option value="${k}" ${r.mode === k ? 'selected' : ''}>${v}</option>`).join('')}</select> <input class="input sm" type="number" step="any" data-f="val" aria-label="จำนวน" value="${esc(r.val)}" style="width:104px;display:inline-block"></div></td>
          <td class="r nowrap" data-new></td>
          <td><input class="input sm" type="date" data-f="from" aria-label="วันที่มีผล" value="${esc(r.from)}" style="width:140px"></td>
          <td><input class="input sm" data-f="note" aria-label="เหตุผล" list="raiseReasons" value="${esc(r.note)}" style="width:140px"></td>
          <td><button class="btn xs icon danger-ghost" data-del aria-label="เอาออก">${UI.icon('trash', 14)}</button></td></tr>
          <tr data-r="${i}"><td colspan="7" style="font-size:12.5px;padding-top:0" data-res></td></tr>`;
      }).join('')}</tbody></table></div>
        <p class="muted" style="font-size:12.5px;margin:10px 0">ยอดที่แสดงคือเงินเดือนพื้นฐานของงวดที่วันมีผลอยู่ ยังไม่รวมเงินได้อื่นและเงินหัก · OT และเงินหักขาด/ลา/สาย ของงวดนั้นคิดด้วยอัตราล่าสุดของงวดทั้งงวด</p>
        <div class="toolbar"><span class="muted" data-state style="font-size:13px"></span><span class="spacer"></span><button class="btn" data-clear>ล้างรายการ</button> <button class="btn primary" data-save></button></div>`);
      refresh();
    };
    $('[data-dfrom]').addEventListener('input', (e) => (st.from = e.target.value));
    $('[data-dnote]').addEventListener('input', (e) => (st.note = e.target.value));
    add.addEventListener('change', () => {
      if (!add.value) return;
      const last = st.rows[st.rows.length - 1];
      st.rows.push({ e: add.value, mode: last ? last.mode : 'SET', val: '', from: st.from, note: st.note });
      drawRows();
      draft.querySelector(`tr[data-i="${st.rows.length - 1}"] [data-f="val"]`).focus();
    });
    const edit = (ev) => {
      const f = ev.target.dataset.f, tr = ev.target.closest('tr[data-i]');
      if (!f || !tr) return;
      st.rows[+tr.dataset.i][f] = ev.target.value;
      refresh(+tr.dataset.i);
    };
    draft.addEventListener('input', edit);
    draft.addEventListener('click', async (ev) => {
      const del = ev.target.closest('[data-del]');
      if (del) { st.rows.splice(+del.closest('tr').dataset.i, 1); return drawRows(); }
      if (ev.target.closest('[data-clear]')) { st.rows = []; return drawRows(); }
      if (!ev.target.closest('[data-save]')) return;
      const lines = st.rows.map(planOf);
      if (lines.some((p) => p.error)) return refresh();
      const msg = `<p style="margin:0 0 8px">บันทึกปรับเงินเดือน ${lines.length} คน</p>${lines.map((p, i) => `<div>${esc(p.emp.code)} ${esc(p.emp.name)}: ${n0(p.old)} → <b>${n0(p.salary)}</b> มีผล ${U.fmtDate(st.rows[i].from)}</div>`).join('')}`;
      if (!(await UI.confirm(msg, { title: 'ยืนยันปรับเงินเดือน', ok: 'บันทึก' }))) return;
      const now = st.rows.map(planOf); // ตรวจซ้ำกับข้อมูลล่าสุด (อาจมีคนอื่นแก้ระหว่างเปิดหน้าต่างยืนยัน)
      if (now.length !== lines.length || now.some((p, i) => p.error || p.old !== lines[i].old || p.salary !== lines[i].salary)) { drawRows(); return UI.toast('ข้อมูลเงินเดือนเปลี่ยนไประหว่างนี้ กรุณาตรวจอีกครั้ง', 'warn'); }
      now.forEach((p, i) => Pay.setRate(p.emp, p.salary, st.rows[i].from, st.rows[i].note.trim()));
      Store.touch('config');
      Pay.touch(Store.s);
      Store.commit('คีย์ปรับเงินเดือน', now.map((p) => p.emp.code).join(', '));
      st.rows = [];
      UI.toast(`บันทึกแล้ว ${now.length} คน — งวดที่ยังไม่ปิดต้องคำนวณเงินเดือนใหม่`);
      PL.App.rerender();
    });

    const today = U.todayStr();
    const hist = [];
    PL.Co.employees().forEach((e) => (e.rates || []).forEach((h) => hist.push({ id: `${e.id}|${h.from}`, emp: e, h, from: h.from, code: e.code, note: h.note || '', diff: +h.old ? h.salary - h.old : null })));
    const t = new UI.DataTable({
      pageSize: 25,
      compact: true,
      sortKey: 'from',
      sortDir: -1,
      empty: 'ยังไม่มีประวัติการปรับเงินเดือน',
      columns: [
        { key: 'from', label: 'วันที่มีผล', render: (r) => `<span class="nowrap">${U.fmtDate(r.from)}</span> ${r.from > today ? UI.pill('รอมีผล', 'info') : ''}` },
        { key: 'code', label: 'พนักงาน', render: (r) => `<div class="emp-name nowrap">${esc(r.emp.name)}</div><div class="emp-code">${esc(r.code)} · ${esc(r.emp.dept)}</div>` },
        { key: 'old', label: 'อัตราเดิม', align: 'r', sv: (r) => +r.h.old, render: (r) => (+r.h.old ? n0(r.h.old) : '–') },
        { key: 'new', label: 'อัตราใหม่', align: 'r', sv: (r) => +r.h.salary, render: (r) => `<b>${n0(r.h.salary)}</b>` },
        { key: 'diff', label: 'เปลี่ยน', align: 'r', sv: (r) => r.diff || 0, render: (r) => (r.diff == null ? '–' : `${r.diff > 0 ? '+' : ''}${n0(U.r2(r.diff))} <small class="muted">(${U.num((r.diff / r.h.old) * 100, 2)}%)</small>`) },
        { key: 'note', label: 'เหตุผล', render: (r) => esc(r.note) || '<span class="muted">–</span>' },
        { key: 'at', label: 'คีย์เมื่อ', sv: (r) => r.h.at || '', render: (r) => (r.h.at ? `<span class="nowrap">${U.fmtDate(r.h.at.slice(0, 10))}</span>` : '–') },
        { key: '_', label: '', sort: false, align: 'r', render: (r) => (Pay.rateLock(Store.s, r.emp, r.h) ? '' : '<button class="btn xs danger-ghost" data-act="undo">ยกเลิก</button>') },
      ],
      onAction: async (a, r) => {
        if (a !== 'undo') return;
        if (!(await UI.confirm(`ยกเลิกการปรับเงินเดือนของ ${esc(r.emp.name)}<br>${r.h.old ? n0(r.h.old) : '–'} → ${n0(r.h.salary)} มีผล ${U.fmtDate(r.from)}<br>ระบบจะกลับไปใช้อัตราก่อนหน้า`, { title: 'ยกเลิกรายการปรับเงินเดือน', ok: 'ยกเลิกรายการ', cancel: 'ปิด', danger: true }))) return;
        const emp = empOf(r.emp.id), h = emp && (emp.rates || []).find((x) => x.from === r.from && x.at === r.h.at && x.salary === r.h.salary);
        const why = h ? Pay.removeRate(Store.s, emp, h) : 'ไม่พบรายการนี้แล้ว';
        if (why) return UI.toast(why, 'warn');
        Store.touch('config');
        Pay.touch(Store.s);
        Store.commit('ยกเลิกรายการปรับเงินเดือน', emp.code);
        UI.toast(`ยกเลิกแล้ว — ${emp.code} กลับไปใช้อัตราก่อนหน้า`);
        PL.App.rerender();
      },
    });
    $('[data-hist]').appendChild(t.el);
    const search = () => { const q = st.q.toLowerCase(); t.setRows(hist.filter((r) => !q || `${r.code} ${r.emp.name} ${U.nick(r.code)} ${r.note}`.toLowerCase().includes(q))); };
    $('[data-q]').addEventListener('input', U.debounce((e) => ((st.q = e.target.value.trim()), search()), 150));
    search();
    drawRows();
  } };
})(typeof window !== 'undefined' ? window : globalThis);
