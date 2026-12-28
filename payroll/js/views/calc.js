/* ขั้นตอนที่ 5: คำนวณบันทึกเวลา (Time Calculation) */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, UI = PL.UI, Store = PL.Store;
  PL.Views = PL.Views || {};
  const esc = U.esc;
  const st = { dept: '', q: '', only: '' };

  const COS = ['CMN', 'CIL'];
  /* สวิตช์เปิด/ปิดหักมาสาย–กลับก่อน: มีผลตอนคำนวณเงินเดือน (ไม่ต้องโอนบันทึกเวลาใหม่) */
  function deductCard(S, locked) {
    const row = (kind, label) => {
      const on = !!S['deduct' + kind], co = S['deduct' + kind + 'Co'] || {};
      return `<div class="row" style="gap:14px;flex-wrap:wrap"><label class="check" style="min-width:150px"><input type="checkbox" data-dd="${kind}" ${on ? 'checked' : ''} ${locked ? 'disabled' : ''}> <b>${label}</b></label>
        ${COS.map((c) => `<label class="check ${on ? '' : 'muted'}"><input type="checkbox" data-dd="${kind}" data-co="${c}" ${on && co[c] !== false ? 'checked' : ''} ${locked || !on ? 'disabled' : ''}> ${c}</label>`).join('')}
        ${UI.pill(on ? (COS.every((c) => co[c] !== false) ? 'หักทุกบริษัท' : 'หักบางบริษัท') : 'ไม่หัก (บันทึกเวลายังแสดงตามจริง)', on ? 'ok' : 'off')}</div>`;
    };
    return `<div class="card" style="padding:14px 18px;margin-bottom:18px" data-ddcard><div class="row" style="font-size:13px;margin-bottom:8px">${UI.icon('info', 16)} <b>เปิด/ปิดการหักเงิน</b> <span class="muted">· ปิดแล้วระบบยังนับสาย/กลับก่อนไว้ในรายงาน แต่ไม่หักค่าจ้าง</span></div>${row('Late', 'หักมาสาย')}<div style="height:6px"></div>${row('Early', 'หักกลับก่อน')}</div>`;
  }

  PL.Views.calc = {
    render(el) {
      const s = Store.s, pk = Store.pk, S = s.settings, ix = Store.ix();
      const P = Store.P(), p = E.pipeline(s, pk);
      const sm = E.summary(s, pk);
      const locked = Store.isLocked();
      const banner = locked
        ? UI.banner('info', 'รอบนี้ถูกล็อกแล้ว — แสดงผลคำนวณที่ส่งให้ฝ่ายเงินเดือน')
        : !P.calcSeq
          ? UI.banner('info', 'ยังไม่ได้คำนวณรอบนี้ — กด <b>คำนวณบันทึกเวลา</b> (ระบบจะโอนเทียบกะให้อัตโนมัติถ้ายังไม่เป็นปัจจุบัน)')
          : p.calcStale
            ? UI.banner('warn', `มีการเปลี่ยนแปลงหลังคำนวณครั้งล่าสุด (${U.fmtStamp(P.calcAt)})${p.mapStale ? ' — รวมถึงบันทึกเวลา/ตารางกะ' : ' — เช่น อนุมัติคำขอเพิ่ม'} กรุณาคำนวณใหม่`, `<button class="btn sm primary" data-act="run">${UI.icon('calculator', 15)} คำนวณใหม่</button>`)
            : UI.banner('ok', `คำนวณล่าสุดเมื่อ ${U.fmtStamp(P.calcAt)} — ผลเป็นปัจจุบัน`);
      const partNote = P.calcPart && !locked ? UI.banner('info', `คำนวณรายพนักงานแล้ว ${U.num(P.calcPartN || 0)} คน (ล่าสุด ${U.fmtStamp(P.calcPartAt)}) — ตัวเลขของคนเหล่านั้นเป็นปัจจุบันแล้ว แต่ก่อนส่งเงินเดือนยังต้องกด <b>คำนวณบันทึกเวลา</b> ทั้งรอบอีกครั้ง`) : '';
      const graces = s.shifts.filter((x) => (x.type || 'WORK') === 'WORK').map((x) => `${x.code} ${x.grace || 0} นาที`).join(', ');
      const T = sm && sm.T;
      const mini = (label, val, sub, cls = '') => `<div class="mini ${cls}"><div class="m-label">${label}</div><div class="m-val">${val}</div>${sub ? `<div class="m-sub">${sub}</div>` : ''}</div>`;

      el.innerHTML = `${UI.stepHeader('calc', `<button class="btn primary" data-act="run" ${locked ? 'disabled' : ''}>${UI.icon('calculator', 16)} คำนวณบันทึกเวลา</button>`)}
        ${banner}${partNote}
        <div class="card" style="padding:14px 18px;margin-bottom:18px"><div class="row" style="font-size:13px;color:var(--text-2)">${UI.icon('info', 16)} กฎการคำนวณ:
          ${UI.pill(`ผ่อนผันสาย: ${graces}`, 'brand')}
          ${UI.pill(S.otRequireApproval ? 'OT นับเฉพาะที่มีคำขออนุมัติ' : 'OT นับอัตโนมัติหลังเลิกกะ', 'brand')}
          ${UI.pill(`OT ปัดลง ${S.otRoundBlock} นาที ขั้นต่ำ ${S.otMinMinutes} นาที`, 'brand')}
          ${UI.pill('วันทำงาน 1.5× · วันหยุด 1× (รายเดือน) / 2× (รายวัน) · OT วันหยุด 3×', 'brand')}
          <a href="#/settings?tab=rules">แก้ไขกฎ</a></div></div>
        ${deductCard(S, locked)}
        ${
          T
            ? `<div class="mini-stats">
          ${mini('วันทำงานตามกะ', U.num(T.sched), `${T.empCount} คน`)}
          ${mini('มาทำงาน', U.num(T.present, 1), `อัตรามาทำงาน ${U.num(T.attendRate, 1)}%`, 'm-ok')}
          ${mini('ขาดงาน (วัน)', U.num(T.absent, 1), `${T.absentEmp} คน`, 'm-bad')}
          ${mini('มาสาย', `${U.num(T.lateCnt)} ครั้ง`, `${U.num(T.lateMin)} นาที · ${T.lateEmp} คน`, 'm-warn')}
          ${mini('กลับก่อน', `${U.num(T.earlyCnt)} ครั้ง`, `${U.num(T.earlyMin)} นาที`, 'm-warn')}
          ${mini('ลา (วัน)', U.num(T.leaveDays, 1), Object.entries(T.leave).map(([k, v]) => `${(ix.leaveTypes[k] || {}).name || k} ${U.num(v, 1)}`).join(' · '))}
          ${mini('OT รวม (ชม.)', U.hrs(T.ot, 1), `1×${U.hrs(T.ot1, 1)} · 1.5×${U.hrs(T.ot15, 1)} · 2×${U.hrs(T.ot2, 1)} · 3×${U.hrs(T.ot3, 1)}`, 'm-purple')}
          ${mini('ไม่สมบูรณ์', U.num(T.inc), T.inc ? '<a href="#/incomplete">ไปแก้ไข →</a>' : 'ครบถ้วน', T.inc ? 'm-orange' : 'm-ok')}
        </div>
        <div class="card"><div class="card-head"><h3>${UI.icon('users', 18)} ผลคำนวณรายพนักงาน</h3><span class="spacer"></span><span class="muted" style="font-size:12.5px">คลิกแถวเพื่อดูบัตรลงเวลารายวัน</span></div>
          <div class="toolbar">
            <select class="input sm" data-dept>${UI.deptOptions(st.dept)}</select>
            <input class="input sm search-in" data-q placeholder="ค้นหาพนักงาน" value="${esc(st.q)}">
            ${UI.seg('only', [{ key: '', label: 'ทั้งหมด' }, { key: 'issue', label: 'มีขาด/สาย/ไม่สมบูรณ์' }, { key: 'ot', label: 'มี OT' }], st.only)}
            <span class="spacer"></span>
            ${locked ? '' : `<button class="btn sm primary" data-act="runsel" disabled title="ติ๊กเลือกพนักงานในตาราง แล้วคำนวณเฉพาะคนเหล่านั้น">${UI.icon('calculator', 15)} คำนวณเฉพาะที่เลือก</button>`}
            <a class="btn sm" href="#/report">${UI.icon('chart', 15)} ดูรายงานรายวัน</a>
          </div><div data-tbl></div></div>`
            : UI.empty('ยังไม่มีผลคำนวณ', locked ? '' : `<button class="btn primary" data-act="run">${UI.icon('calculator', 16)} คำนวณบันทึกเวลา</button>`)
        }
        ${UI.stepNav('calc')}`;

      if (T) {
        const rows = s.employees.filter((e) => sm.emps[e.id]).map((e) => ({ emp: e, x: sm.emps[e.id] }));
        const n1 = (v) => (v ? U.num(v, v % 1 ? 1 : 0) : '<span class="muted">0</span>');
        const h = (v) => (v ? U.hrs(v) : '<span class="muted">–</span>');
        const t = new UI.DataTable({
          pageSize: 50,
          compact: true,
          selectable: !locked,
          rowKey: (r) => r.emp.id,
          onSelect: (sel) => {
            const b = el.querySelector('[data-act="runsel"]');
            if (b) {
              b.disabled = !sel.length;
              b.innerHTML = `${UI.icon('calculator', 15)} คำนวณเฉพาะที่เลือก${sel.length ? ` (${sel.length})` : ''}`;
            }
          },
          onAction: (a, r) => {
            if (a === 'one') this.runEmployees([r.emp.id]);
          },
          onRow: (r) => UI.timecard(r.emp.id),
          columns: [
            { key: 'code', label: 'พนักงาน', sv: (r) => r.emp.code, render: (r) => UI.empCell(r.emp) },
            { key: 'dept', label: 'แผนก', sv: (r) => r.emp.dept, render: (r) => esc(r.emp.dept) },
            { key: 'pay', label: 'จ้าง', sv: (r) => r.emp.payType, render: (r) => UI.pill(r.emp.payType === 'D' ? 'รายวัน' : 'รายเดือน', r.emp.payType === 'D' ? 'info' : 'off') },
            { key: 'sched', label: 'ตามกะ', align: 'r', sv: (r) => r.x.sched, render: (r) => r.x.sched },
            { key: 'present', label: 'มาทำงาน', align: 'r', sv: (r) => r.x.present, render: (r) => U.num(r.x.present, r.x.present % 1 ? 1 : 0) },
            { key: 'absent', label: 'ขาด', align: 'r', sv: (r) => r.x.absent, render: (r) => (r.x.absent ? `<b style="color:var(--bad)">${U.num(r.x.absent, r.x.absent % 1 ? 1 : 0)}</b>` : n1(0)) },
            { key: 'late', label: 'สาย ครั้ง/นาที', align: 'r', sv: (r) => r.x.lateMin, render: (r) => (r.x.lateCnt ? `${r.x.lateCnt} / ${r.x.lateMin}` : n1(0)) },
            { key: 'early', label: 'กลับก่อน', align: 'r', sv: (r) => r.x.earlyMin, render: (r) => (r.x.earlyCnt ? `${r.x.earlyCnt} / ${r.x.earlyMin}` : n1(0)) },
            { key: 'leave', label: 'ลา', align: 'r', sv: (r) => r.x.leaveDays, render: (r) => n1(r.x.leaveDays) },
            { key: 'ot1', label: 'OT 1×', align: 'r', sv: (r) => r.x.ot1, render: (r) => h(r.x.ot1) },
            { key: 'ot15', label: 'OT 1.5×', align: 'r', sv: (r) => r.x.ot15, render: (r) => h(r.x.ot15) },
            { key: 'ot2', label: 'OT 2×', align: 'r', sv: (r) => r.x.ot2, render: (r) => h(r.x.ot2) },
            { key: 'ot3', label: 'OT 3×', align: 'r', sv: (r) => r.x.ot3, render: (r) => h(r.x.ot3) },
            { key: 'inc', label: 'ไม่สมบูรณ์', align: 'r', sv: (r) => r.x.inc, render: (r) => (r.x.inc ? UI.pill(String(r.x.inc), 'orange') : n1(0)) },
            ...(locked ? [] : [{ key: '_', label: '', sort: false, align: 'r', render: () => `<button class="btn xs" data-act="one" title="คำนวณเฉพาะคนนี้">${UI.icon('calculator', 13)} คำนวณ</button>` }]),
          ],
          footer: (rows) =>
            `<tr><td colspan="3">รวม ${rows.length} คน</td><td class="r">${U.num(U.sum(rows, (r) => r.x.sched))}</td><td class="r">${U.num(U.sum(rows, (r) => r.x.present), 1)}</td><td class="r">${U.num(U.sum(rows, (r) => r.x.absent), 1)}</td>
            <td class="r">${U.num(U.sum(rows, (r) => r.x.lateCnt))} / ${U.num(U.sum(rows, (r) => r.x.lateMin))}</td><td class="r">${U.num(U.sum(rows, (r) => r.x.earlyCnt))} / ${U.num(U.sum(rows, (r) => r.x.earlyMin))}</td>
            <td class="r">${U.num(U.sum(rows, (r) => r.x.leaveDays), 1)}</td>${['ot1', 'ot15', 'ot2', 'ot3'].map((k) => `<td class="r">${U.hrs(U.sum(rows, (r) => r.x[k]))}</td>`).join('')}<td class="r">${U.num(U.sum(rows, (r) => r.x.inc))}</td>${locked ? '' : '<td></td>'}</tr>`,
        });
        this._table = t;
        el.querySelector('[data-tbl]').appendChild(t.el);
        const apply = () => {
          const q = st.q.toLowerCase();
          t.setRows(
            rows.filter((r) => {
              if (st.dept && r.emp.dept !== st.dept) return false;
              if (q && !`${r.emp.code} ${r.emp.name} ${U.nick(r.emp.code)}`.toLowerCase().includes(q)) return false;
              if (st.only === 'issue' && !(r.x.absent || r.x.lateCnt || r.x.inc)) return false;
              if (st.only === 'ot' && !r.x.ot) return false;
              return true;
            })
          );
        };
        apply();
        el.querySelector('[data-dept]').addEventListener('change', (e) => ((st.dept = e.target.value), apply()));
        el.querySelector('[data-q]').addEventListener('input', U.debounce((e) => ((st.q = e.target.value.trim()), apply()), 150));
        el.querySelector('[data-seg="only"]').addEventListener('click', (e) => {
          const b = e.target.closest('[data-v]');
          if (!b) return;
          st.only = b.dataset.v;
          el.querySelectorAll('[data-seg="only"] button').forEach((x) => x.classList.toggle('active', x === b));
          apply();
        });
      }
      el.addEventListener('change', (e) => {
        const c = e.target.closest('[data-dd]');
        if (!c || !Store.guard([Store.range().start])) return;
        const k = c.dataset.dd, key = 'deduct' + k, ck = key + 'Co';
        if (c.dataset.co) {
          S[ck] = Object.assign({}, S[ck]);
          if (c.checked) delete S[ck][c.dataset.co];
          else S[ck][c.dataset.co] = false;
        } else {
          S[key] = c.checked;
          if (c.checked) delete S[ck];
        }
        PL.Payroll.touch(s);
        Store.commit('เปิด/ปิดการหัก' + (k === 'Late' ? 'มาสาย' : 'กลับก่อน'), `${key}=${S[key]}${S[ck] ? ' ' + JSON.stringify(S[ck]) : ''}`);
        UI.toast('บันทึกแล้ว — มีผลเมื่อคำนวณเงินเดือนใหม่', 'ok', 3500);
        PL.App.rerender();
      });
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-act="run"]')) this.run();
        if (e.target.closest('[data-act="runsel"]') && this._table) this.runEmployees(this._table.selected().map((r) => r.emp.id));
      });
    },
    runEmployees(ids) {
      const s = Store.s, pk = Store.pk;
      if (!ids.length) return;
      if (!Store.guard([Store.range().start])) return;
      const res = E.calcEmployees(s, pk, ids);
      if (!res.ok) return UI.toast(res.why === 'nocalc' ? 'ยังไม่เคยคำนวณทั้งรอบ — กด "คำนวณบันทึกเวลา" ทั้งรอบก่อน' : 'บันทึกเวลา/ตารางกะมีการเปลี่ยนแปลง — กด "คำนวณบันทึกเวลา" ทั้งรอบ (ระบบจะโอนเทียบกะใหม่ให้)', 'warn', 6000);
      Store.commit('คำนวณบันทึกเวลารายพนักงาน', `รอบ ${U.fmtPeriodShort(pk)}: ${ids.length} คน`);
      const ix = Store.ix(), x = E.summary(s, pk).emps;
      const one = ids.length === 1 ? ((ix.emps[ids[0]] || {}).name || '') + ' · ' : '';
      const T = ids.reduce((a, id) => { const v = x[id]; if (v) { a.late += v.lateCnt; a.abs += v.absent; a.ot += v.ot; } return a; }, { late: 0, abs: 0, ot: 0 });
      UI.toast(`คำนวณ ${one}${ids.length} คนเสร็จ · สาย ${U.num(T.late)} ครั้ง · ขาด ${U.num(T.abs, 1)} วัน · OT ${U.hrs(T.ot, 1)} ชม.`, 'ok', 5000);
      PL.App.rerender();
    },
    run() {
      const s = Store.s, pk = Store.pk;
      if (!Store.guard([Store.range().start])) return;
      if (!E.pipeline(s, pk).punches) return UI.toast('ยังไม่มีบันทึกเวลาในรอบนี้', 'warn');
      const T0 = s.periods[pk] && s.periods[pk].calc ? Object.assign({}, (E.summary(s, pk) || {}).T) : null; // ก่อนคำนวณใหม่ (ไว้เทียบผลต่าง)
      const res = E.calcPeriod(s, pk);
      const T = E.summary(s, pk).T;
      const dl = (a, b, f) => { const d = (b || 0) - (a || 0); return d ? ` ${d > 0 ? '+' : ''}${f ? f(d) : U.num(d, 1)}` : ' ±0'; };
      const diff = T0 && T0.sched != null ? ` · เทียบก่อนหน้า: สาย${dl(T0.lateCnt, T.lateCnt)} ขาด${dl(T0.absent, T.absent)} OT${dl(T0.ot, T.ot, (d) => U.hrs(d, 1))} ชม.` : '';
      Store.commit('คำนวณบันทึกเวลา', `รอบ ${U.fmtPeriodShort(pk)}`);
      UI.toast(`${res.remapped ? 'โอนเทียบกะใหม่และ' : ''}คำนวณเสร็จ · สาย ${U.num(T.lateCnt)} ครั้ง · ขาด ${U.num(T.absent, 1)} วัน · OT ${U.hrs(T.ot, 1)} ชม.${T.inc ? ` · ไม่สมบูรณ์ ${T.inc} รายการ` : ''}${diff}`, T.inc ? 'info' : 'ok', 7000);
      PL.App.rerender();
    },
  };
})(window);
