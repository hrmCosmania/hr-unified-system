/* เงินเดือน: เงินได้ / เงินหักประจำ — ตั้งยอดครั้งเดียวตามช่วงงวด ระบบใส่ให้ทุกงวดที่คำนวณ (กติกาอยู่ใน Pay.recurPlan) */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, UI = PL.UI, Store = PL.Store, Pay = PL.Payroll, PI = PL.PeriodImport;
  const esc = U.esc;
  const st = { rows: [], code: '', amount: '', from: '', to: '', note: '', q: '', all: false }; // ร่างที่ยังไม่บันทึก อยู่ในหน้านี้เท่านั้น
  const n0 = (v) => U.num(v, v % 1 ? 2 : 0);
  const empOf = (id) => Store.s.employees.find((e) => e.id === id);
  const staff = () => PL.Co.employees().filter((e) => e.active !== false).sort((a, b) => String(a.code).localeCompare(String(b.code)));
  const kindPill = (it) => UI.pill(it.kind === 'DED' ? 'เงินหัก' : 'เงินได้', it.kind === 'DED' ? 'bad' : 'ok');
  const openPk = (pk) => { const o = Pay.firstOpen(Store.s); return o && o > pk ? o : pk; };
  const itemOptions = (sel) => {
    const list = PI.recurItems(Store.s), opt = (k) => list.filter((x) => (x.kind === 'DED') === (k === 'DED')).map((x) => `<option value="${esc(x.code)}" ${x.code === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    return `<option value="">— เลือกรายการ —</option><optgroup label="เงินได้">${opt('EARN')}</optgroup><optgroup label="เงินหัก">${opt('DED')}</optgroup>`;
  };

  /** แผนของทุกแถว: แถวที่คน+รายการซ้ำกันในร่าง บันทึกพร้อมกันไม่ได้ */
  const plans = () => {
    const count = {};
    st.rows.forEach((r) => r.code && (count[r.e + r.code] = (count[r.e + r.code] || 0) + 1));
    return st.rows.map((r) => {
      const emp = empOf(r.e);
      if (!emp) return { error: 'ไม่พบพนักงาน' };
      const p = count[r.e + r.code] > 1 ? { error: 'มีรายการนี้ของพนักงานคนเดียวกันมากกว่า 1 แถว' } : Pay.recurPlan(Store.s, emp, r);
      return Object.assign(p, { emp });
    });
  };
  const resultHtml = (r, p) => {
    if (p.error) return `<span style="color:var(--bad,#b42318)">${esc(p.error)}</span>`;
    const warn = [
      p.keyed.length && `งวด ${p.keyed.map(U.fmtPeriodShort).join(', ')} คีย์รายการนี้ไว้แล้ว งวดนั้นใช้ยอดที่คีย์ ไม่คิดซ้ำ`,
      p.loan && 'มีตารางผ่อนของรายการนี้อยู่แล้วในข้อมูลเงินเดือน จะถูกหักทั้งสองยอด',
    ].filter(Boolean);
    const span = Pay.recurSpan({ from: r.from, to: r.to });
    const what = p.amount ? `${p.old ? `${n0(p.old)} → ` : ''}<b>${n0(p.amount)}</b> บาท/งวด` : `<b>${r.to ? 'งด' : 'หยุด'}</b> (เดิม ${n0(p.old)})`;
    return `${what} · ${esc(span)}${r.to ? (p.rest ? ` · หลังจากนั้นเป็น ${n0(p.rest)}` : p.amount ? ' · แล้วหยุดเอง' : '') : ''}${warn.length ? `<div style="color:var(--warn,#b54708)">${warn.map(esc).join(' · ')}</div>` : ''}`;
  };

  PL.Views.recurring = {
    render(el) {
      const s = Store.s, pk = Store.pk, items = Pay.itemMap(s);
      if (!st.from) st.from = openPk(pk);
      st.rows = st.rows.filter((r) => { const e = empOf(r.e); return e && PL.Co.empOk(e); });
      el.innerHTML = `${UI.stepHeader('recurring')}
        <div class="card"><div class="card-head"><h3>${UI.icon('edit', 18)} ตั้งยอดประจำ</h3><span class="spacer"></span>
            <button class="btn sm" data-pull>${UI.icon('refresh', 15)} ดึงจากรายการงวด ${U.fmtPeriodShort(pk)}</button>
            <button class="btn sm" data-xl>${UI.icon('upload', 15)} นำเข้าจาก Excel</button></div>
          <div class="form-grid g3">
            <label class="field"><span class="lbl">รายการ</span><select class="input" data-d="code">${itemOptions(st.code)}</select></label>
            <label class="field"><span class="lbl">ยอดต่องวด (บาท)</span><input class="input" type="number" min="0" step="0.01" data-d="amount" value="${esc(st.amount)}"></label>
            <label class="field"><span class="lbl">หมายเหตุ</span><input class="input" data-d="note" value="${esc(st.note)}" placeholder="ไม่แสดงในสลิป"></label>
            <label class="field"><span class="lbl">เริ่มงวด</span><input class="input" type="month" data-d="from" value="${esc(st.from)}"></label>
            <label class="field"><span class="lbl">ถึงงวด</span><input class="input" type="month" data-d="to" value="${esc(st.to)}"><span class="hint">เว้นว่าง = ไม่มีกำหนด</span></label>
            <label class="field"><span class="lbl">เพิ่มพนักงาน</span><select class="input" data-add></select></label></div>
          <div data-draft style="margin-top:12px"></div></div>
        <div class="card"><div class="card-head"><h3>${UI.icon('list', 18)} ยอดประจำที่ตั้งไว้</h3><span class="spacer"></span>
            <label class="check"><input type="checkbox" data-all ${st.all ? 'checked' : ''}> รวมที่สิ้นสุดแล้ว</label>
            <input class="input sm search-in" data-q placeholder="ค้นหาพนักงานหรือรายการ" value="${esc(st.q)}"></div>
          <p style="margin:0 0 10px" data-sum></p><div data-list></div>
          <p class="muted" style="font-size:12.5px;margin:12px 0 0">รายการที่เลือกได้คือรายการแบบ "ประจำทุกเดือน" — เพิ่มหรือเปลี่ยนรูปแบบที่ <a href="#/paysetup?tab=items">ตั้งค่าเงินเดือน</a> · คนเข้าหรือออกกลางงวดได้ยอดเต็ม ไม่โปรเรท · งวดที่ปิดแล้วไม่เปลี่ยนตาม</p></div>
        <div class="step-nav"><a class="btn ghost" href="#/raise">${UI.icon('chevronLeft', 16)} ปรับเงินเดือน</a><a class="btn ghost" href="#/payitems">รายการเงินได้ / เงินหัก ${UI.icon('chevronRight', 16)}</a></div>`;
      const $ = (k) => el.querySelector(k), draft = $('[data-draft]'), add = $('[data-add]');
      const list = staff(), depts = [...new Set(list.map((e) => e.dept).filter(Boolean))].sort();
      add.innerHTML = `<option value="">— เลือกพนักงานหรือทั้งแผนก —</option><optgroup label="ทั้งแผนก"><option value="*">พนักงานทุกคน (${list.length})</option>${depts.map((d) => `<option value="d:${esc(d)}">ทั้งแผนก ${esc(d)} (${list.filter((e) => e.dept === d).length})</option>`).join('')}</optgroup><optgroup label="รายคน">${list.map((e) => `<option value="e:${esc(e.id)}">${esc(e.code)} ${esc(e.name)} · ${esc(e.dept)}</option>`).join('')}</optgroup>`;

      const refresh = () => {
        const ps = plans(), bad = ps.filter((p) => p.error).length, ok = $('[data-save]');
        draft.querySelectorAll('tr[data-r]').forEach((tr) => (tr.querySelector('[data-res]').innerHTML = resultHtml(st.rows[+tr.dataset.r], ps[+tr.dataset.r])));
        if (!ok) return;
        ok.disabled = !!bad;
        ok.textContent = `บันทึก ${st.rows.length} รายการ`;
        $('[data-state]').textContent = bad ? `ยังไม่ครบหรือไม่ถูกต้อง ${bad} รายการ` : '';
      };
      const drawRows = () => {
        draft.innerHTML = !st.rows.length ? '<p class="muted" style="margin:0">เลือกรายการ ใส่ยอด แล้วเลือกพนักงาน เพิ่มได้หลายคนก่อนบันทึกพร้อมกัน</p>' : `<style>.tbl tr.recur-in td{border-bottom:0}</style>
          <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>พนักงาน</th><th>รายการ</th><th>ยอดต่องวด</th><th>เริ่มงวด</th><th>ถึงงวด</th><th>หมายเหตุ</th><th></th></tr></thead><tbody>${st.rows.map((r, i) => {
            const e = empOf(r.e);
            return `<tr data-i="${i}" class="recur-in"><td><div class="emp-name nowrap">${esc(e.name)}</div><div class="emp-code">${esc(e.code)} · ${esc(e.dept)}</div></td>
              <td><select class="input sm" data-f="code" aria-label="รายการ" style="width:170px">${itemOptions(r.code)}</select></td>
              <td><input class="input sm" type="number" min="0" step="0.01" data-f="amount" aria-label="ยอดต่องวด" value="${esc(r.amount)}" style="width:110px"></td>
              <td><input class="input sm" type="month" data-f="from" aria-label="เริ่มงวด" value="${esc(r.from)}" style="width:145px"></td>
              <td><input class="input sm" type="month" data-f="to" aria-label="ถึงงวด" value="${esc(r.to)}" style="width:145px"></td>
              <td><input class="input sm" data-f="note" aria-label="หมายเหตุ" value="${esc(r.note)}" style="width:130px"></td>
              <td><button class="btn xs icon danger-ghost" data-del aria-label="เอาออก">${UI.icon('trash', 14)}</button></td></tr>
              <tr data-r="${i}"><td colspan="7" style="font-size:12.5px;padding-top:0" data-res></td></tr>`;
          }).join('')}</tbody></table></div>
          <div class="toolbar" style="margin-top:10px"><span class="muted" data-state style="font-size:13px"></span><span class="spacer"></span><button class="btn" data-clear>ล้างรายการ</button> <button class="btn primary" data-save></button></div>`;
        refresh();
      };
      const addRows = (rows) => {
        const have = new Set(st.rows.map((r) => r.e + r.code)), fresh = rows.filter((r) => !have.has(r.e + r.code));
        st.rows.push(...fresh);
        drawRows();
        return fresh.length;
      };

      el.querySelectorAll('[data-d]').forEach((x) => x.addEventListener('input', () => (st[x.dataset.d] = x.value)));
      add.addEventListener('change', () => {
        const v = add.value;
        add.value = '';
        const who = v === '*' ? list : v.startsWith('d:') ? list.filter((e) => e.dept === v.slice(2)) : list.filter((e) => 'e:' + e.id === v);
        if (!who.length) return;
        if (!addRows(who.map((e) => ({ e: e.id, code: st.code, amount: st.amount, from: st.from, to: st.to, note: st.note })))) UI.toast('มีอยู่ในร่างแล้ว', 'info');
      });
      draft.addEventListener('input', (ev) => {
        const f = ev.target.dataset.f, tr = ev.target.closest('tr[data-i]');
        if (f && tr) { st.rows[+tr.dataset.i][f] = ev.target.value; refresh(); }
      });
      draft.addEventListener('click', async (ev) => {
        const del = ev.target.closest('[data-del]');
        if (del) { st.rows.splice(+del.closest('tr').dataset.i, 1); return drawRows(); }
        if (ev.target.closest('[data-clear]')) { st.rows = []; return drawRows(); }
        if (!ev.target.closest('[data-save]')) return;
        const ps = plans();
        if (ps.some((p) => p.error)) return refresh();
        const sig = (a) => JSON.stringify(a.map((p) => [p.error, p.old, p.amount, (p.regs || []).length]));
        const msg = `<div style="max-height:45vh;overflow:auto">${ps.map((p, i) => `<div style="margin-bottom:6px">${esc(p.emp.code)} ${esc(p.emp.name)} · ${esc(p.item.name)}<br><span style="font-size:12.5px">${resultHtml(st.rows[i], p)}</span></div>`).join('')}</div>`;
        if (!(await UI.confirm(msg, { title: `ยืนยันยอดประจำ ${ps.length} รายการ`, ok: 'บันทึก' }))) return;
        const now = plans(); // ตรวจซ้ำกับข้อมูลล่าสุด (อาจมีคนอื่นแก้ระหว่างเปิดหน้าต่างยืนยัน)
        if (sig(now) !== sig(ps)) { drawRows(); return UI.toast('ข้อมูลเปลี่ยนไประหว่างนี้ กรุณาตรวจอีกครั้ง', 'warn'); }
        save(st.rows.map((r) => [empOf(r.e), r]), 'ตั้งเงินได้/เงินหักประจำ');
        st.rows = [];
      });
      const save = (pairs, what) => {
        const S = Store.s, log = [];
        pairs.forEach(([emp, r]) => {
          const why = Pay.setRecur(S, emp, r, S.user.name);
          log.push(why ? `${emp.code} ไม่สำเร็จ: ${why}` : `${emp.code} ${r.code} ${r.amount} ${r.from}${r.to ? '–' + r.to : '+'}`);
        });
        Pay.touch(S);
        Store.commit(what, log.slice(0, 20).join(', ') + (log.length > 20 ? ` และอีก ${log.length - 20} รายการ` : ''));
        UI.toast(`บันทึกแล้ว ${pairs.length} รายการ — งวดที่ยังไม่ปิดต้องคำนวณเงินเดือนใหม่`);
        PL.App.rerender();
      };

      // กยศ./เงินกู้ที่เคยคีย์เป็นรายงวด → ร่างยอดประจำ เริ่มงวดถัดไป
      $('[data-pull]').addEventListener('click', () => {
        const from = openPk(Pay.pkAdd(pk, 1)), sum = new Map();
        (s.pay.inputs[pk] || []).forEach((i) => {
          const emp = empOf(i.e), it = items[i.code];
          if (!emp || emp.active === false || !PL.Co.empOk(emp) || !it || it.mode !== 'RECUR') return;
          const k = i.e + '|' + i.code;
          sum.set(k, U.r2((sum.get(k) || 0) + (+i.amount || 0)));
        });
        const rows = [...sum].map(([k, amount]) => { const [e, code] = k.split('|'); return { e, code, amount, from, to: '', note: '' }; })
          .filter((r) => Pay.recurPlan(s, empOf(r.e), r).error !== 'ยอดเท่ากับที่ตั้งไว้แล้ว');
        if (!rows.length) return UI.toast(`งวด ${U.fmtPeriodShort(pk)} ไม่มีรายการแบบประจำที่ยังไม่ได้ตั้ง`, 'info');
        UI.toast(`ดึงมา ${addRows(rows)} รายการ เริ่มงวด ${U.fmtPeriodShort(from)} — ตรวจแล้วกดบันทึก`);
      });
      $('[data-xl]').addEventListener('click', () => this.importXlsx(addRows));

      /* ---------- รายการที่ตั้งไว้ ---------- */
      const all = [];
      PL.Co.employees().forEach((e) => Pay.recurAll(e.pay).forEach((r) => {
        const it = items[r.code] || { name: r.code };
        const state = r.to && r.to < pk ? 'END' : r.from && r.from > pk ? 'WAIT' : 'ON';
        all.push({ id: `${e.id}|${r.id}`, emp: e, r, it, state, code: e.code, item: it.name, amount: +r.amount, from: r.from, keyed: state === 'ON' && (s.pay.inputs[pk] || []).some((i) => i.e === e.id && i.code === r.code) });
      }));
      const on = all.filter((x) => x.state === 'ON' && x.emp.active !== false), tot = (k) => U.sum(on.filter((x) => (x.it.kind === 'DED') === (k === 'DED')), (x) => x.amount);
      $('[data-sum]').innerHTML = `งวด ${U.fmtPeriod(pk)}: ${new Set(on.map((x) => x.emp.id)).size} คน · เงินได้ประจำ <b>${U.money(tot('EARN'))}</b> · เงินหักประจำ <b>${U.money(tot('DED'))}</b>`;
      const t = new UI.DataTable({
        pageSize: 50, compact: true, sortKey: 'code', empty: 'ยังไม่มีเงินได้ / เงินหักประจำ',
        columns: [
          { key: 'code', label: 'พนักงาน', render: (x) => `<div class="emp-name nowrap">${esc(x.emp.name)}</div><div class="emp-code">${esc(x.code)} · ${esc(x.emp.dept)}</div>` },
          { key: 'item', label: 'รายการ', render: (x) => `${kindPill(x.it)} ${esc(x.item)}` },
          { key: 'amount', label: 'ยอดต่องวด', align: 'r', render: (x) => `<b>${U.money(x.amount)}</b>` },
          { key: 'from', label: 'ช่วงงวด', render: (x) => esc(Pay.recurSpan(x.r)) },
          { key: 'state', label: 'สถานะ', render: (x) => (x.emp.active === false ? UI.pill('พนักงานออกแล้ว', 'off') : x.state === 'END' ? UI.pill('สิ้นสุดแล้ว', 'off') : x.state === 'WAIT' ? UI.pill('รอเริ่ม', 'info') : x.keyed ? UI.pill('งวดนี้ใช้ยอดที่คีย์แทน', 'warn') : UI.pill('ใช้อยู่', 'ok')) },
          { key: 'note', label: 'หมายเหตุ', sv: (x) => x.r.note || '', render: (x) => esc(x.r.note) || '<span class="muted">–</span>' },
          { key: '_', label: '', sort: false, align: 'r', render: (x) => (x.state === 'END' || x.emp.active === false ? '' : `<div class="row-actions nowrap"><button class="btn xs" data-act="edit">แก้ยอด</button> ${x.state === 'ON' ? '<button class="btn xs" data-act="skip">งดงวดนี้</button> ' : ''}<button class="btn xs danger-ghost" data-act="stop">หยุด</button></div>`) },
        ],
        onAction: async (a, x) => {
          const from = openPk(x.from > pk ? x.from : pk);
          if (a === 'edit') {
            addRows([{ e: x.emp.id, code: x.r.code, amount: x.amount, from, to: x.r.to || '', note: x.r.note || '' }]);
            return draft.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }
          const r = { e: x.emp.id, code: x.r.code, amount: 0, from, to: a === 'skip' ? from : x.r.to || '' };
          if (a === 'skip' && from !== pk) return UI.toast(`งวด ${U.fmtPeriodShort(pk)} ปิดแล้ว`, 'warn');
          const p = Pay.recurPlan(s, x.emp, r);
          if (p.error) return UI.toast(p.error, 'warn');
          const ask = a === 'skip' ? `งด${esc(x.item)} ${U.money(x.amount)} ของ ${esc(x.emp.name)} เฉพาะงวด ${U.fmtPeriodShort(from)}?` : `หยุด${esc(x.item)} ${U.money(x.amount)} ของ ${esc(x.emp.name)} ตั้งแต่งวด ${U.fmtPeriodShort(from)}?`;
          if (!(await UI.confirm(ask, { ok: a === 'skip' ? 'งดงวดนี้' : 'หยุด', danger: a === 'stop' }))) return;
          save([[empOf(x.emp.id), r]], a === 'skip' ? 'งดรายการประจำ' : 'หยุดรายการประจำ');
        },
      });
      $('[data-list]').appendChild(t.el);
      const filter = () => { const q = st.q.toLowerCase(); t.setRows(all.filter((x) => (st.all || (x.state !== 'END' && x.emp.active !== false)) && (!q || `${x.code} ${x.emp.name} ${x.item} ${x.r.note || ''}`.toLowerCase().includes(q)))); };
      $('[data-q]').addEventListener('input', U.debounce((e) => ((st.q = e.target.value.trim()), filter()), 150));
      $('[data-all]').addEventListener('change', (e) => ((st.all = e.target.checked), filter()));
      filter();
      drawRows();
    },

    /* ---------- Excel → ร่าง (ตรวจและบันทึกในหน้าหลัก) ---------- */
    importXlsx(addRows) {
      let got = null;
      const m = UI.modal({
        title: 'นำเข้าเงินได้ / เงินหักประจำ',
        sub: 'ไฟล์ถูกอ่านในเครื่องนี้ แล้วเข้าเป็นร่างให้ตรวจ ยังไม่บันทึก',
        body: `<p class="muted" style="font-size:13px;margin:0 0 8px">หนึ่งแถวต่อพนักงาน หนึ่งคอลัมน์ต่อรายการ · <b>ว่าง = ไม่แก้</b> · <b>0 = หยุด</b></p>
          <button class="btn sm" data-template>${UI.icon('download', 15)} ดาวน์โหลดแบบฟอร์ม</button>
          <div class="form-grid" style="margin-top:14px"><label class="field"><span class="lbl">มีผลตั้งแต่งวด</span><input class="input" type="month" data-from value="${esc(st.from)}"></label>
          <label class="field"><span class="lbl">ไฟล์ (.xlsx, .xls, .csv)</span><input class="input" type="file" accept=".xlsx,.xls,.csv" data-file></label></div><div data-out></div>`,
        footer: `<button class="btn" data-close>ยกเลิก</button><button class="btn primary" data-ok disabled>เข้าเป็นร่าง</button>`,
      });
      const ok = m.$('[data-ok]'), out = m.$('[data-out]'), from = () => m.$('[data-from]').value || st.from;
      let sheets = null;
      const read = () => {
        got = null;
        ok.disabled = true;
        if (!sheets) return (out.innerHTML = '');
        const res = sheets.map((r) => PI.recurRows(Store.s, from(), r, staff())), r = res.find((x) => !x.error) || res[0];
        if (!r || r.error) return (out.innerHTML = UI.banner('warn', esc(r ? r.error : 'ไฟล์ว่าง')));
        got = r;
        ok.disabled = !r.rows.length;
        out.innerHTML = `<p><b>จะแก้ ${r.rows.length} รายการ</b> · เท่าเดิม ${r.unchanged}</p>
          ${r.ignored.length ? `<p class="muted" style="font-size:12.5px">คอลัมน์ที่ไม่ใช่รายการประจำ (ไม่นำเข้า): ${esc(r.ignored.join(', '))}</p>` : ''}
          ${r.problems.length ? UI.banner('warn', r.problems.slice(0, 15).map((x) => `แถว ${x.line} ${esc(x.code)}: ${esc(x.msg)}`).join('<br>') + (r.problems.length > 15 ? `<br>และอีก ${r.problems.length - 15} แถว` : '')) : ''}`;
      };
      m.$('[data-from]').addEventListener('change', read);
      m.$('[data-file]').addEventListener('change', async (ev) => {
        sheets = null;
        read();
        if (!ev.target.files[0]) return;
        try { sheets = await PL.readSheets(ev.target.files[0]); read(); } catch (e) { out.innerHTML = UI.banner('warn', 'อ่านไฟล์ไม่ได้: ' + esc(e.message)); }
      });
      m.$('[data-template]').addEventListener('click', async () => {
        try {
          const X = await PL.loadXlsx(), aoa = PI.recurSheet(Store.s, from(), staff()), ws = X.utils.aoa_to_sheet(aoa);
          aoa.slice(1).forEach((row, i) => (ws[X.utils.encode_cell({ r: i + 1, c: 0 })] = { t: 's', v: String(row[0] || ''), z: '@' }));
          ws['!cols'] = aoa[0].map((h, i) => ({ wch: i === 1 ? 30 : Math.max(14, String(h).length + 2) }));
          const wb = X.utils.book_new();
          X.utils.book_append_sheet(wb, ws, 'รายการประจำ');
          X.writeFile(wb, 'recurring-items.xlsx');
        } catch (e) { UI.toast(e.message, 'warn'); }
      });
      ok.addEventListener('click', () => {
        if (!got) return;
        const n = addRows(got.rows.map((r) => ({ ...r, from: from(), to: '', note: '' })));
        m.close();
        UI.toast(`เข้าเป็นร่าง ${n} รายการ — ตรวจแล้วกดบันทึก`);
      });
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
