/* รายงานมาตรฐาน 10 แบบ (ส่วนหนึ่งของหน้ารายงานบันทึกเวลา): เลือกรายงาน กรอง แล้วพิมพ์/ส่งออก — ตัวเลขจาก PL.AttReport */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, UI = PL.UI, Store = PL.Store, AR = PL.AttReport;
  const esc = U.esc;
  const st = { key: 'person', mode: 'detail', dept: '', e: '', tag: '', from: '', to: '', pk: '' };
  const n1 = (v) => U.num(v, v % 1 ? 2 : 0);

  // คอลัมน์ชุดเดียวกัน → ตารางบนจอ (รหัส+ชื่อรวมเป็นช่องเดียว)
  const screenCols = (cols) => cols.filter((c) => c.k !== 'name').map((c) => {
    const o = { key: c.k, label: c.label, sv: (r) => r[c.k] };
    if (c.k === 'code') return Object.assign(o, { label: 'พนักงาน', render: (r) => `<div class="emp-name nowrap">${esc(r.name)}</div><div class="emp-code">${esc(r.code)}</div>` });
    if (c.t === 'd') return Object.assign(o, { render: (r) => (r[c.k] ? `<span class="nowrap">${U.fmtDay(r[c.k])}</span>` : '') });
    if (c.t === 'p') return Object.assign(o, { render: (r) => (r[c.k] ? UI.pill(r[c.k], r[c.k + 'Cls'] || 'off') : '') });
    if (c.t === 'n') return Object.assign(o, { align: 'r', render: (r) => (r[c.k] ? (c.k === 'baht' ? U.money(r[c.k]) : n1(r[c.k])) : '<span class="muted">–</span>') });
    return Object.assign(o, { render: (r) => { const v = esc(r[c.k] || ''); return v.length > 24 ? `<span class="notes">${v}</span>` : `<span class="nowrap">${v}</span>`; } });
  });
  const footer = (cols) => (rs) => {
    const vis = cols.filter((c) => c.k !== 'name'), first = vis.findIndex((c) => c.sum);
    if (first < 1 || !rs.length) return '';
    return `<tr><td colspan="${first}"><b>รวม ${U.num(rs.length)} รายการ</b></td>${vis.slice(first).map((c) => {
      if (!c.sum) return '<td></td>';
      const v = U.r2(U.sum(rs, (r) => r[c.k]));
      return `<td class="r"><b>${c.k === 'baht' ? U.money(v) : n1(v)}</b></td>`;
    }).join('')}</tr>`;
  };
  const outCols = (cols) => cols.map((c) => ({ label: c.label, get: (r) => r[c.k], noSum: !c.sum }));

  PL.StdReport = {
    render(el, params, gate) {
      const s = Store.s, pk = Store.pk, R = Store.range(), today = U.todayStr();
      if (st.pk !== pk) Object.assign(st, { pk, from: R.start, to: R.end });
      if (params.r) Object.assign(st, { key: AR.def(params.r).key, tag: '', mode: 'detail' });
      if (params.e) st.e = params.e;
      if (params.r || params.e) history.replaceState(null, '', '#/report');
      const g0 = gate(el, 'report', UI.reportBtns());
      if (!g0) return;
      const def = AR.def(st.key), money = Store.can('pay');
      const ok = (e) => !PL.Co || PL.Co.empOk(e);
      const has = new Set(Store.P().calc.map((r) => r.e));
      const people = s.employees.filter((e) => has.has(e.id) && ok(e) && (!st.dept || e.dept === st.dept)).sort((a, b) => String(a.code).localeCompare(String(b.code)));
      if (st.e && !people.some((e) => e.id === st.e)) st.e = '';
      if (def.one && !st.e && people.length) st.e = people[0].id;
      const opt = { mode: st.mode, dept: st.dept, e: st.e, from: st.from, to: st.to, today, money, ok };
      const D = AR.build(s, pk, Object.assign({ key: st.key, tag: st.tag }, opt));
      const at = people.findIndex((e) => e.id === st.e), emp = people[at];
      const title = `รายงาน${def.th}${D.mode === 'sum' ? ' (สรุปรายคน)' : ''}`;
      const shownTo = D.to > today ? today : D.to;
      const sel = (k, html, label) => `<select class="input sm" data-k="${k}" aria-label="${label}">${html}</select>`;

      el.innerHTML = `${g0.head}
        <div class="ar-layout">
          <nav class="card ar-side" aria-label="เลือกรายงาน">${AR.DEFS.map((d) => `<button class="ar-item ${d.key === def.key ? 'active' : ''}" data-r="${d.key}" ${d.key === def.key ? 'aria-current="true"' : ''}><small>${d.no}</small><span>${esc(d.th)}</span></button>`).join('')}
            <button class="btn sm ar-all" data-all title="ทุกรายงานในไฟล์เดียว แยกชีตละรายงาน">${UI.icon('download', 15)} Excel ครบ 10 รายงาน</button></nav>
          <div class="ar-main">
            <div class="card">
              <div class="card-head"><h3>${def.no} · ${esc(title)}</h3></div>
              <p class="muted ar-desc">${esc(def.desc)}</p>
              <div class="toolbar">
                ${def.sum ? UI.seg('mode', [{ key: 'detail', label: 'รายละเอียด' }, { key: 'sum', label: 'สรุปรายคน' }], D.mode) : ''}
                ${sel('dept', UI.deptOptions(st.dept), 'แผนก')}
                ${sel('e', (def.one ? '' : '<option value="">พนักงานทั้งหมด</option>') + people.map((e) => `<option value="${esc(e.id)}" ${e.id === st.e ? 'selected' : ''}>${esc(e.code)} · ${esc(e.name)}</option>`).join(''), 'พนักงาน')}
                ${def.one ? `<button class="btn sm" data-step="-1" ${at > 0 ? '' : 'disabled'} title="คนก่อนหน้า">${UI.icon('chevronLeft', 16)}</button><button class="btn sm" data-step="1" ${at >= 0 && at < people.length - 1 ? '' : 'disabled'} title="คนถัดไป">${UI.icon('chevronRight', 16)}</button>` : ''}
                <input class="input sm" type="date" data-k="from" aria-label="ตั้งแต่วันที่" value="${st.from}" min="${R.start}" max="${R.end}"> – <input class="input sm" type="date" data-k="to" aria-label="ถึงวันที่" value="${st.to}" min="${R.start}" max="${R.end}">
                ${def.tags ? sel('tag', `<option value="ALL">ทุกรายการ</option>${Object.entries(def.tags).map(([k, v]) => `<option value="${k}" ${D.tag === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}`, 'กรองรายการ') : ''}
              </div>
              <div class="mini-stats">${D.kpi.map(([label, v, unit]) => `<div class="mini"><div class="m-label">${esc(label)}</div><div class="m-val">${n1(v)}</div><div class="m-sub">${esc(unit)}</div></div>`).join('')}</div>
              <div data-tbl></div>
              ${D.note || D.to > today ? `<p class="muted ar-note">${[D.to > today ? `งวดนี้ยังไม่จบ นับถึงวันที่ ${U.fmtDate(shownTo)}` : '', D.note].filter(Boolean).map(esc).join('<br>')}</p>` : ''}
            </div>
          </div>
        </div>${UI.stepNav('report')}`;

      const seen = def.one && emp ? D.cols.filter((c) => !['code', 'name', 'dept'].includes(c.k)) : D.cols; // ดูทีละคน: ชื่ออยู่ในช่องเลือกแล้ว
      const t = new UI.DataTable({ pageSize: 50, compact: true, columns: screenCols(seen), footer: footer(seen), empty: 'ไม่มีรายการในช่วงที่เลือก', onRow: (r) => UI.timecard(r.e) });
      t.setRows(D.rows);
      el.querySelector('[data-tbl]').appendChild(t.el);

      const re = () => PL.App.rerender();
      el.querySelector('.ar-side').addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-r]');
        if (b) {
          if (def.one && b.dataset.r !== def.key) st.e = ''; // ออกจากรายงานรายบุคคล = กลับไปดูทุกคน
          Object.assign(st, { key: b.dataset.r, tag: '', mode: 'detail' });
          return re();
        }
        if (!ev.target.closest('[data-all]')) return;
        const all = Object.assign({}, opt, { e: '', mode: 'detail' });
        UI.report('xlsx', {
          title: 'รายงานเวลาทำงาน 10 รายงาน', file: `attendance-reports_${pk}.csv`, sub: range(),
          sections: AR.DEFS.map((d) => { const x = AR.build(s, pk, Object.assign({}, all, { key: d.key })); return { title: `${d.no} ${d.th}`, sheet: `${d.no} ${d.th}`.slice(0, 31), cols: outCols(x.cols), rows: x.rows }; }),
        });
      });
      const range = () => `${U.fmtDate(D.from)} – ${U.fmtDate(shownTo)}${st.dept ? ` · แผนก ${st.dept}` : ''}`;
      const seg = el.querySelector('[data-seg="mode"]');
      if (seg) seg.addEventListener('click', (ev) => { const b = ev.target.closest('[data-v]'); if (b) { st.mode = b.dataset.v; re(); } });
      el.querySelectorAll('[data-k]').forEach((x) => x.addEventListener('change', () => {
        st[x.dataset.k] = x.value;
        if (st.from && st.to && st.from > st.to) st[x.dataset.k === 'from' ? 'to' : 'from'] = x.value;
        re();
      }));
      el.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { st.e = people[at + +b.dataset.step].id; re(); }));

      UI.bindReport(el, () => {
        const personal = def.one && emp, cols = outCols(D.cols);
        return {
          title, file: `attendance-${def.no}-${def.key}_${pk}${personal ? '_' + emp.code : ''}.csv`, rows: t._rows, cols,
          // รายงานรายบุคคลบนกระดาษ: ชื่ออยู่หัวรายงานแล้ว ไม่ต้องซ้ำทุกแถว
          paperCols: personal ? cols.slice(0, 1).concat(cols.slice(4)) : null,
          sub: range(), note: D.note, sign: !!personal,
          kv: (personal ? [['พนักงาน', `${emp.code} ${emp.name}`], ['แผนก', emp.dept || '-']] : emp ? [['พนักงาน', `${emp.code} ${emp.name}`]] : [])
            .concat(def.tags && D.tag ? [['แสดงเฉพาะ', def.tags[D.tag]]] : [], D.kpi.map(([label, v, unit]) => [label, `${n1(v)} ${unit}`])),
        };
      });
    },
  };
})(window);
