/* รายชื่อรอบจ่าย: ใครอยู่ในงวดนี้ และดึงคนที่ลาออกแล้วแต่ยังมีเงินค้างกลับเข้ามา */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, UI = PL.UI, Store = PL.Store, Pay = PL.Payroll;
  PL.Views = PL.Views || {};
  const esc = U.esc;
  const st = { type: '', dept: '', q: '' };
  const TYPE = {
    NORMAL: { label: 'ทำงานปกติ', cls: 'off' },
    NEW: { label: 'เข้าใหม่ในงวด', cls: 'info' },
    LEAVER: { label: 'ออกในงวด', cls: 'warn' },
    EXTRA: { label: 'จ่ายเงินค้าง', cls: 'purple' },
  };

  const mine = (list) => (PL.Co ? PL.Co.rows(list) : list);
  const who = (id) => Store.emp(id) || {};
  const lastDay = (e) => (e.end ? U.fmtDate(e.end) : e.active === false ? 'ไม่ระบุ' : '');
  const earnKind = (items, code) => ((items[code] || {}).kind === 'DED' ? 'DED' : 'EARN');

  PL.Views.roster = {
    render(el) {
      const s = Store.s, pk = Store.pk, ix = Store.ix();
      const ps = Pay.status(s, pk), ro = ps.approved;
      const items = Pay.itemMap(s);
      const P = s.periods[pk];
      const timed = P && P.calc ? new Set(P.calc.map((r) => r.e)) : null;
      const inputs = s.pay.inputs[pk] || [];
      const rows = Pay.members(s, pk).map((m) => {
        const own = inputs.filter((i) => i.e === m.emp.id);
        const sum = (kind) => U.r2(U.sum(own.filter((i) => earnKind(items, i.code) === kind), (i) => i.amount));
        return { ...m, earn: sum('EARN'), ded: sum('DED'), n: own.length, noTime: m.type !== 'EXTRA' && !!timed && !timed.has(m.emp.id) };
      });
      const seen = mine(rows);
      const count = (f) => seen.filter(f).length;
      const lostIds = [...new Set(Pay.unpaidInputs(s, pk).map((i) => i.e))];
      const mini = (label, val, cls = '') => `<div class="mini ${cls}"><div class="m-label">${label}</div><div class="m-val">${U.num(val)}</div><div class="m-sub">คน</div></div>`;

      el.innerHTML = `${UI.stepHeader(
        'roster',
        `${UI.pill(ps.label, ps.cls)}
         <button class="btn primary" data-act="add" ${ro ? 'disabled' : ''}>${UI.icon('plus', 16)} ดึงคนที่ลาออกแล้วกลับมาจ่าย</button>`
      )}
      ${ro ? UI.banner('info', 'งวดนี้ปิดแล้ว — ยกเลิกการปิดงวดที่หน้า "คำนวณเงินเดือน" ก่อนจึงจะแก้รายชื่อได้') : ''}
      ${lostIds.length
        ? UI.banner('bad', `<b>${lostIds.length} คนมีรายการเงินในงวดนี้แต่ไม่อยู่ในรายชื่อ จะไม่ได้รับเงิน:</b> ${lostIds
            .map((id) => `${esc(who(id).code || id)} ${esc(who(id).name || '')}${!ro && who(id).id && Pay.canAddExtra(s, pk, who(id)) ? ` <button class="btn xs primary" data-pull="${id}">เพิ่มเข้ารอบ</button>` : ''}`)
            .join(' · ')}`)
        : ''}
      <div class="mini-stats">
        ${mini('อยู่ในรอบจ่าย', seen.length, 'm-ok')}
        ${mini('ทำงานปกติ', count((r) => r.type === 'NORMAL'))}
        ${mini('เข้าใหม่ในงวด', count((r) => r.type === 'NEW'))}
        ${mini('ออกในงวด', count((r) => r.type === 'LEAVER'), 'm-warn')}
        ${mini('ดึงกลับมาจ่ายเงินค้าง', count((r) => r.type === 'EXTRA'), 'm-purple')}
        ${timed ? mini('ยังไม่มีผลเวลา', count((r) => r.noTime), 'm-orange') : ''}
      </div>
      <div class="card">
        <div class="toolbar">
          ${UI.seg('type', [{ key: '', label: 'ทั้งหมด' }, { key: 'NEW', label: 'เข้าใหม่' }, { key: 'LEAVER', label: 'ออกในงวด' }, { key: 'EXTRA', label: 'จ่ายเงินค้าง' }, { key: 'INPUT', label: 'มีรายการประจำงวด' }], st.type)}
          <select class="input sm" data-dept>${UI.deptOptions(st.dept)}</select>
          <input class="input sm search-in" data-q placeholder="ค้นหารหัส / ชื่อ" value="${esc(st.q)}">
        </div>
        <div data-tbl></div>
        <p class="muted" style="font-size:12.5px;margin:12px 0 0">ระบบใส่รายชื่อให้เองจากวันเริ่มงานและวันทำงานวันสุดท้าย · คนที่ <b>ดึงกลับ</b> จะได้เฉพาะรายการประจำงวด (ค่าคอมมิชชั่น โบนัส ฯลฯ) และเงินเดือนตกเบิก — ไม่คิดเงินเดือน ค่าล่วงเวลา เบี้ยขยัน รายการประจำเดือน หรือหักขาดงาน</p>
      </div>
      <div class="step-nav"><a class="btn ghost" href="#/employees">${UI.icon('chevronLeft', 16)} ฐานข้อมูลพนักงาน</a><a class="btn ghost" href="#/import">1. ดึงบันทึกเวลา ${UI.icon('chevronRight', 16)}</a></div>`;

      const t = new UI.DataTable({
        pageSize: 50,
        compact: true,
        sortKey: 'code',
        empty: 'ไม่พบพนักงานตามตัวกรอง',
        columns: [
          { key: 'code', label: 'พนักงาน', sv: (r) => r.emp.code, render: (r) => UI.empCell(r.emp) },
          { key: 'dept', label: 'แผนก', sv: (r) => r.emp.dept, render: (r) => esc(r.emp.dept) },
          { key: 'type', label: 'สถานะในงวด', render: (r) => UI.pill(TYPE[r.type].label, TYPE[r.type].cls) + (r.noTime ? ' ' + UI.pill('ยังไม่มีผลเวลา', 'orange') : '') },
          { key: 'start', label: 'เริ่มงาน', sv: (r) => r.emp.start || '', render: (r) => (r.emp.start ? U.fmtDate(r.emp.start) : '') },
          { key: 'end', label: 'วันทำงานสุดท้าย', sv: (r) => r.emp.end || '', render: (r) => lastDay(r.emp) },
          { key: 'earn', label: 'เงินได้ประจำงวด', align: 'r', render: (r) => (r.earn ? U.money(r.earn) : '<span class="muted">–</span>') },
          { key: 'ded', label: 'เงินหักประจำงวด', align: 'r', render: (r) => (r.ded ? U.money(r.ded) : '<span class="muted">–</span>') },
          { key: 'note', label: 'เหตุผลที่ดึงกลับ', sort: false, render: (r) => (r.extra ? `${esc(r.extra.reason)}<div class="emp-code">${esc(r.extra.by)}${r.n ? '' : ' · ยังไม่มีรายการจ่าย'}</div>` : '') },
          { key: '_', label: '', sort: false, align: 'r', render: (r) => (r.type === 'EXTRA' && !ro ? `<button class="btn xs" data-act="item">${UI.icon('plus', 13)} รายการจ่าย</button> <button class="btn xs icon danger-ghost" data-act="remove" title="เอาออกจากรอบ">${UI.icon('trash', 14)}</button>` : '') },
        ],
        onAction: async (a, r) => {
          if (a === 'item') this.form(r.emp.id);
          if (a !== 'remove') return;
          if (!(await UI.confirm(`เอา <b>${esc(r.emp.code)} ${esc(r.emp.name)}</b> ออกจากรอบจ่ายนี้?${r.n ? `<br><span style="color:var(--bad)">รายการประจำงวดของคนนี้ ${r.n} รายการจะถูกลบด้วย</span>` : ''}`, { danger: true, ok: 'เอาออก' }))) return;
          Pay.removeExtra(s, pk, r.emp.id);
          Store.commit('เอาออกจากรอบจ่าย', `${r.emp.code} ${U.fmtPeriodShort(pk)}`);
          PL.App.rerender();
        },
      });
      el.querySelector('[data-tbl]').appendChild(t.el);
      const apply = () => {
        const q = st.q.toLowerCase();
        t.setRows(rows.filter((r) => (!st.type || (st.type === 'INPUT' ? r.n : r.type === st.type)) && (!st.dept || r.emp.dept === st.dept) && (!q || `${r.emp.code} ${r.emp.name} ${U.nick(r.emp.code)}`.toLowerCase().includes(q))));
      };
      apply();

      el.querySelector('[data-seg="type"]').addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (!b) return;
        st.type = b.dataset.v;
        el.querySelectorAll('[data-seg="type"] button').forEach((x) => x.classList.toggle('active', x === b));
        apply();
      });
      el.querySelector('[data-dept]').addEventListener('change', (e) => ((st.dept = e.target.value), apply()));
      el.querySelector('[data-q]').addEventListener('input', U.debounce((e) => ((st.q = e.target.value.trim()), apply()), 150));
      el.querySelector('[data-act="add"]').addEventListener('click', () => this.form(null));
      el.querySelectorAll('[data-pull]').forEach((b) => b.addEventListener('click', () => this.form(b.dataset.pull)));
    },

    // ดึงกลับ (empId = null → ให้เลือกคน) หรือเพิ่มรายการจ่ายให้คนที่ดึงกลับแล้ว
    form(empId) {
      const s = Store.s, pk = Store.pk, ix = Store.ix();
      const fixed = empId ? ix.emps[empId] : null;
      const already = ((s.pay.extra || {})[pk] || []).find((x) => x.e === empId);
      const pool = mine(s.employees.filter((e) => Pay.canAddExtra(s, pk, e) && !((s.pay.extra || {})[pk] || []).some((x) => x.e === e.id)).map((emp) => ({ emp })))
        .map((r) => r.emp)
        .sort((a, b) => String(b.end || '').localeCompare(String(a.end || '')) || a.code.localeCompare(b.code));
      if (!fixed && !pool.length) return UI.toast('ไม่มีพนักงานที่ลาออกก่อนงวดนี้ให้เลือก — ตรวจวันทำงานวันสุดท้ายที่ฐานข้อมูลพนักงาน', 'info', 6000);
      const items = Pay.itemMap(s);
      const choosable = s.pay.items.filter((x) => !x.sys);
      const opt = (kind) => choosable.filter((x) => x.kind === kind).map((x) => `<option value="${esc(x.code)}" ${x.code === 'COMM' ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
      const m = UI.modal({
        title: already ? 'เพิ่มรายการจ่าย' : 'ดึงพนักงานที่ลาออกแล้วกลับมาจ่าย',
        sub: `รอบ ${U.fmtPeriod(pk)}`,
        body: `<div class="form-grid">
          <label class="field full"><span class="lbl req">พนักงาน</span>${fixed
            ? `<input class="input" value="${esc(fixed.code)} · ${esc(fixed.name)}" disabled>`
            : `<select class="input" name="e"><option value="">— เลือกพนักงาน —</option>${pool.map((e) => `<option value="${e.id}">${esc(e.code)} · ${esc(e.name)} (${e.end ? 'ทำงานวันสุดท้าย ' + U.fmtDate(e.end) : 'ปิดใช้งาน ไม่ระบุวัน'})</option>`).join('')}</select>`}</label>
          ${already ? '' : '<label class="field full"><span class="lbl req">เหตุผล</span><input class="input" name="reason" maxlength="200" value="ค่าคอมมิชชั่นค้างจ่าย"></label>'}
          <label class="field"><span class="lbl">รายการจ่าย</span><select class="input" name="code"><optgroup label="เงินได้">${opt('EARN')}</optgroup><optgroup label="เงินหัก">${opt('DED')}</optgroup></select></label>
          <label class="field"><span class="lbl ${already ? 'req' : ''}">จำนวนเงิน</span><input class="input" type="number" min="0" step="0.01" name="amount"><span class="hint">${already ? '' : 'เว้นว่างได้ แล้วเพิ่มทีหลัง'}</span></label>
          <label class="field full"><span class="lbl">หมายเหตุบนสลิป</span><input class="input" name="note" maxlength="100" placeholder="เช่น ยอดขายเดือน พ.ย."></label></div>`,
        footer: `<button class="btn" data-close>ยกเลิก</button><button class="btn primary" data-ok>${UI.icon('check', 16)} ${already ? 'เพิ่มรายการ' : 'เพิ่มเข้ารอบจ่าย'}</button>`,
      });
      m.$('[data-ok]').addEventListener('click', () => {
        const f = UI.formData(m.el);
        const id = fixed ? fixed.id : f.e;
        const amount = U.r2(+f.amount || 0);
        if (!id) return UI.toast('กรุณาเลือกพนักงาน', 'warn');
        if (!already && !String(f.reason || '').trim()) return UI.toast('กรุณาระบุเหตุผล', 'warn');
        if (amount < 0 || (already && !amount)) return UI.toast('จำนวนเงินต้องมากกว่า 0', 'warn');
        const emp = ix.emps[id];
        if (!already && !Pay.addExtra(s, pk, id, String(f.reason).trim(), s.user.name)) return UI.toast('คนนี้อยู่ในรายชื่อรอบจ่ายตามปกติแล้ว', 'warn');
        if (amount) {
          (s.pay.inputs[pk] = s.pay.inputs[pk] || []).push({ id: E.nextId(s, 'PI'), e: id, code: f.code, amount, note: String(f.note || '').trim() });
          Pay.touch(s, pk);
        }
        Store.commit(already ? 'เพิ่มรายการประจำงวด' : 'ดึงกลับเข้ารอบจ่าย', `${emp.code} ${U.fmtPeriodShort(pk)}${amount ? ` · ${(items[f.code] || {}).name} ${amount}` : ''}`);
        m.close();
        UI.toast(`บันทึกแล้ว — ${amount ? 'กดคำนวณเงินเดือนใหม่เพื่อให้มีผล' : 'อย่าลืมเพิ่มรายการจ่าย'}`, 'ok', 4500);
        PL.App.rerender();
      });
    },
  };
})(window);
