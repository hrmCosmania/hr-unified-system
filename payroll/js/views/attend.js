/* ตรวจเวลารายคน: ดูรายวันทีละคน แล้วแก้เวลา / คีย์ OT / คีย์ลา / เปลี่ยนกะ แทนพนักงาน
   ทุกการแก้ไข = คำขอ (อนุมัติโดย HR) — สแกนดิบไม่ถูกแตะ ตรวจย้อนหลังได้ · ตัวเลขบนหน้าคิดสดจาก E.liveCalc */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, UI = PL.UI, Store = PL.Store;
  PL.Views = PL.Views || {};
  const esc = U.esc;
  const st = { e: '', q: '', only: false, days: '', open: new Set(), top: 0, shown: '' };
  const NO_DEPT = 'ไม่ระบุแผนก';
  const SIDE_KEY = 'pl_att_side'; // '0' = ซ่อนรายชื่อไว้ (จำในเครื่องนี้)
  const sideShown = () => { try { return localStorage.getItem(SIDE_KEY) !== '0'; } catch (e) { return true; } };

  const OT_HINT = /ไม่มีคำขอ OT/;
  // วันที่ยังมาไม่ถึง (รวมวันนี้ที่ยังไม่เลิกงาน) ยังไม่ถือว่าขาดหรือลืมสแกน
  const upcoming = (r, today) => r.d >= today && (r.st === 'ABSENT' || r.st === 'INCOMPLETE');
  const problem = (r, today) => !upcoming(r, today) && !!(r.absent || r.inc || r.late || r.early || r.pend || r.st === 'NO_SHIFT');
  const needsLook = (r, today) => problem(r, today) || r.notes.some((n) => OT_HINT.test(n));

  const chipText = (r, ix) => {
    if (r.kind === 'LEAVE') return `${(ix.leaveTypes[r.leaveType] || {}).name || r.leaveType}${r.part === 'HOUR' ? ` ${r.lvStart}–${r.lvEnd}` : r.part && r.part !== 'FULL' ? ' ' + E.LEAVE_PART[r.part] : ''}`;
    if (r.kind === 'OT') return `OT ${r.otStart.slice(11)}–${r.otEnd.slice(11)}`;
    if (r.kind === 'ADJ') return `แก้เวลา ${r.adjIn ? r.adjIn.slice(11) : '··'}–${r.adjOut ? r.adjOut.slice(11) : '··'}`;
    return 'เปลี่ยนกะ';
  };
  const CHIP = { APPROVED: 'ok', PENDING: 'warn' };

  PL.Views.attend = {
    render(el, params) {
      const s = Store.s, pk = Store.pk, ix = Store.ix(), R = Store.range(), locked = Store.isLocked();
      const today = U.todayStr();
      const byEmp = {};
      E.liveCalc(s, pk).forEach((r) => (byEmp[r.e] || (byEmp[r.e] = [])).push(r));
      const issues = (id) => (byEmp[id] || []).filter((r) => problem(r, today)).length;

      const everyone = s.employees.filter((e) => byEmp[e.id] && (!PL.Co || PL.Co.empOk(e))).sort((a, b) => String(a.code).localeCompare(String(b.code)));
      if (params.e) {
        Object.assign(st, { e: params.e, q: '', only: false, shown: '' });
        history.replaceState(null, '', '#/attend');
      }
      // ลำดับเดียวกับต้นไม้: แผนก แล้วรหัส — ปุ่มคนถัดไปจึงเดินลงตามรายชื่อด้านซ้าย
      const deptOf = (e) => e.dept || NO_DEPT;
      const list = everyone.filter((e) => !st.only || issues(e.id)).sort((a, b) => deptOf(a).localeCompare(deptOf(b), 'th'));
      if (!list.some((e) => e.id === st.e)) st.e = list.length ? list[0].id : '';
      const i = list.findIndex((e) => e.id === st.e);
      const emp = list[i];
      const rows = emp ? byEmp[emp.id] : [];
      if (emp && st.shown !== emp.id) st.open.add(deptOf(emp)); // เปิดแผนกของคนที่เพิ่งเลือก (หุบเองได้)

      const x = E.zeroSummary(st.e);
      rows.filter((r) => !upcoming(r, today)).forEach((r) => E.addRow(x, r));

      // คำขอของคนนี้ แยกตามวัน (ไม่เอาที่ไม่อนุมัติ/ยกเลิก)
      const reqs = {};
      if (emp) s.requests.forEach((r) => {
        if (r.e === emp.id && CHIP[r.status]) E.reqDates(r).forEach((d) => (reqs[d] || (reqs[d] = [])).push(r));
      });

      const P = s.periods[pk] || {};
      const banner = locked
        ? UI.banner('info', 'รอบนี้ถูกล็อกแล้ว — ดูได้อย่างเดียว', `<a class="btn sm" href="#/export">ปลดล็อกที่ขั้นตอนที่ 8</a>`)
        : !P.calcSeq
          ? UI.banner('info', 'ตัวเลขหน้านี้คิดสดจากข้อมูลล่าสุด — ก่อนส่งเข้าเงินเดือนให้กดคำนวณทั้งรอบที่ขั้นตอนที่ 5', '<a class="btn sm" href="#/calc">ไปขั้นตอนที่ 5</a>')
          : E.calcStale(s, pk)
            ? UI.banner('warn', 'มีการเปลี่ยนแปลงที่ยังไม่ได้คำนวณเข้ารอบ — หน้านี้แสดงค่าล่าสุดแล้ว', `<button class="btn sm primary" data-act="sync">${UI.icon('calculator', 15)} คำนวณทั้งรอบ</button>`)
            : UI.banner('ok', 'บันทึกแล้วระบบคำนวณเข้ารอบให้ทันที — ตรวจครบแล้วส่งเข้าเงินเดือนที่ขั้นตอนที่ 8', '<a class="btn sm" href="#/export">ไปขั้นตอนที่ 8</a>');

      const mini = (label, val, sub, cls = '') => `<div class="mini ${cls}"><div class="m-label">${label}</div><div class="m-val">${val}</div>${sub ? `<div class="m-sub">${sub}</div>` : ''}</div>`;
      const n1 = (v) => U.num(v, v % 1 ? 1 : 0);
      const stats = emp ? `<div class="mini-stats">
          ${mini('มาทำงาน (วัน)', n1(x.present), `ตามกะถึงวันนี้ ${x.sched} วัน`, 'm-ok')}
          ${mini('ขาดงาน (วัน)', n1(x.absent), '', x.absent ? 'm-bad' : '')}
          ${mini('มาสาย', `${x.lateCnt} ครั้ง`, `${x.lateMin} นาที`, x.lateCnt ? 'm-warn' : '')}
          ${mini('กลับก่อน', `${x.earlyCnt} ครั้ง`, `${x.earlyMin} นาที`, x.earlyCnt ? 'm-warn' : '')}
          ${mini('ลา (วัน)', n1(x.leaveDays), Object.entries(x.leave).map(([k, v]) => `${esc((ix.leaveTypes[k] || {}).name || k)} ${n1(v)}`).join(' · '))}
          ${mini('OT (ชม.)', U.hrs(x.ot, 2), `1×${U.hrs(x.ot1, 2)} · 1.5×${U.hrs(x.ot15, 2)} · 3×${U.hrs(x.ot3, 2)}${x.ot2 ? ' · 2×' + U.hrs(x.ot2, 2) : ''}`, 'm-purple')}
          ${mini('สแกนไม่ครบ', x.inc, '', x.inc ? 'm-orange' : '')}
        </div>` : '';

      const btn = (act, d, label, title) => `<button class="btn xs" data-act="${act}" data-d="${d}" title="${title}">${label}</button>`;
      const shown = rows.filter((r) => !st.days || needsLook(r, today));
      const tr = (r) => {
        const soon = upcoming(r, today);
        const ot = r.ot1 + r.ot15 + r.ot2 + r.ot3;
        const chips = (reqs[r.d] || []).map((q) => `<button class="pill p-${CHIP[q.status]} att-chip" data-act="chip" data-id="${esc(q.id)}" title="${esc(q.id)} · ${q.status === 'PENDING' ? 'รออนุมัติ' : 'อนุมัติแล้ว'}">${esc(chipText(q, ix))}${q.status === 'PENDING' ? ' · รออนุมัติ' : ''}</button>`).join('');
        const miss = (v, side) => (v != null ? U.clock(v) : !soon && r.inc === side ? '<span class="miss">--:--</span>' : '');
        const scans = r.p.map((t) => U.clock(t)).join(' · ');
        return `<tr class="${r.type !== 'WORK' ? 'row-off' : ''} ${problem(r, today) ? 'att-bad' : ''}">
          <td class="nowrap">${U.fmtDay(r.d)}</td><td>${UI.shiftChip(r.code, ix)}</td>
          <td class="mono att-scan">${scans || '<span class="muted">–</span>'}</td>
          <td class="mono" title="สแกน: ${scans || '-'}">${miss(r.in, 'IN')}</td><td class="mono" title="สแกน: ${scans || '-'}">${miss(r.out, 'OUT')}</td>
          <td class="r mono">${soon ? '' : r.late || ''}</td><td class="r mono">${soon ? '' : r.early || ''}</td><td class="r mono">${ot ? U.dur(ot) : ''}</td>
          <td>${soon ? '<span class="muted">ยังไม่ถึง</span>' : UI.status(r.st)}</td>
          <td class="att-reqs">${chips}${soon ? '' : r.notes.filter((n) => !/^แก้ไขเวลาตามคำขอ|^มีคำขอรออนุมัติ/.test(n)).map((n) => `<div class="att-note">${esc(n)}</div>`).join('')}</td>
          <td class="r nowrap">${locked ? UI.icon('lock', 14, 'muted') : `<div class="row-actions">${btn('ADJ', r.d, 'เวลา', 'แก้เวลาเข้า-ออก')}${btn('OT', r.d, 'OT', 'คีย์ OT แทน')}${btn('LEAVE', r.d, 'ลา', 'คีย์ลาแทน')}${btn('SHIFT', r.d, 'กะ', 'เปลี่ยนกะวันนี้')}</div>`}</td></tr>`;
      };

      const depts = new Map();
      list.forEach((e) => (depts.get(deptOf(e)) || depts.set(deptOf(e), []).get(deptOf(e))).push(e));
      const found = (e) => !st.q || `${e.code} ${e.name} ${U.nick(e.code)}`.toLowerCase().includes(st.q.toLowerCase());
      const tree = () => [...depts].map(([name, all]) => {
        const hit = all.filter(found);
        if (!hit.length) return '';
        const open = !!st.q || st.open.has(name);
        return `<div class="att-dept"><button class="att-node" data-act="dept" data-dept="${esc(name)}" aria-expanded="${open}">${UI.icon('chevronRight', 14)}<span>${esc(name)}</span><small>${hit.length}</small></button>
          ${open ? hit.map((e) => { const n = issues(e.id); return `<button class="att-person ${e.id === st.e ? 'active' : ''}" data-act="pick" data-id="${esc(e.id)}"><small>${esc(e.code)}</small><span>${esc(e.name)}</span>${n ? `<em title="ต้องตรวจ ${n} วัน">${n}</em>` : ''}</button>`; }).join('') : ''}</div>`;
      }).join('') || '<div class="muted att-none">ไม่พบพนักงาน</div>';

      el.innerHTML = `${UI.stepHeader('attend', emp ? `<a class="btn" href="#/report?r=person&e=${encodeURIComponent(emp.id)}">${UI.icon('chart', 16)} รายงาน</a>` : '')}
        ${banner}
        <div class="att-layout ${sideShown() ? '' : 'no-side'}">
        <aside class="card att-side">
          <button class="att-rail" data-act="side" title="เปิดรายชื่อพนักงาน">${UI.icon('chevronRight', 16)}<span>รายชื่อพนักงาน</span></button>
          <div class="att-side-head"><b>${UI.icon('users', 16)} รายชื่อพนักงาน</b><small>${list.length} คน</small><button class="btn xs icon" data-act="side" title="หุบรายชื่อไปทางซ้าย">${UI.icon('chevronLeft', 14)}</button></div>
          <input class="input sm" data-q placeholder="ค้นหาชื่อ / รหัส / ชื่อเล่น" value="${esc(st.q)}">
          <label class="check"><input type="checkbox" data-f="only" ${st.only ? 'checked' : ''}> เฉพาะคนที่ต้องตรวจ</label>
          <div class="att-tree" data-tree>${tree()}</div>
        </aside>
        <div class="att-main">
        <div class="toolbar">
          <button class="btn sm" data-act="prev" ${i > 0 ? '' : 'disabled'} title="คนก่อนหน้า">${UI.icon('chevronLeft', 16)}</button>
          <button class="btn sm" data-act="next" ${i >= 0 && i < list.length - 1 ? '' : 'disabled'} title="คนถัดไป">${UI.icon('chevronRight', 16)}</button>
          <span class="muted" style="font-size:12.5px">${list.length ? `${i + 1} / ${list.length} คน` : ''}</span>
          <span class="spacer"></span>
          ${UI.seg('days', [{ key: '', label: 'ทุกวัน' }, { key: 'check', label: 'เฉพาะวันที่ต้องตรวจ' }], st.days)}
        </div>
        ${!emp ? UI.empty(st.only ? 'ไม่มีพนักงานที่มีรายการต้องตรวจในรอบนี้' : 'ไม่พบพนักงานในรอบนี้') : `${stats}
        <div class="card"><div class="card-head"><h3>${UI.icon('userClock', 18)} ${esc(emp.name)}</h3><span class="spacer"></span><span class="muted" style="font-size:12.5px">${esc(emp.code)} · ${esc(emp.dept)} · ${emp.payType === 'D' ? 'รายวัน' : 'รายเดือน'}${emp.noTime ? ' · ไม่ต้องลงเวลา' : ''} · ${U.fmtDate(R.start)} – ${U.fmtDate(R.end)}</span></div>
          <div class="tbl-wrap"><table class="tbl compact att">
            <thead><tr><th>วันที่</th><th>กะ</th><th>สแกนนิ้ว</th><th>เข้า</th><th>ออก</th><th class="r">สาย</th><th class="r">กลับก่อน</th><th class="r">OT</th><th>สถานะ</th><th>รายการลา / OT / แก้เวลา</th><th class="r">คีย์แทน</th></tr></thead>
            <tbody>${shown.map(tr).join('') || `<tr><td colspan="11" class="muted" style="text-align:center;padding:24px">ไม่มีวันที่ต้องตรวจ</td></tr>`}</tbody>
          </table></div></div>`}
        </div></div>`;

      // ต้นไม้อยู่ที่เดิมหลังวาดใหม่ · ถ้าเปลี่ยนคน (ปุ่มถัดไป/มาจากบัตรลงเวลา) เลื่อนให้เห็นชื่อที่เลือก
      const box = el.querySelector('[data-tree]');
      const moved = st.shown !== st.e;
      st.shown = st.e;
      requestAnimationFrame(() => {
        box.scrollTop = st.top;
        const on = moved && box.querySelector('.att-person.active');
        if (on) {
          const a = on.getBoundingClientRect(), b = box.getBoundingClientRect();
          if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - b.height / 3;
        }
        box.addEventListener('scroll', () => (st.top = box.scrollTop));
      });
      el.querySelector('[data-q]').addEventListener('input', (ev) => {
        st.q = ev.target.value.trim();
        box.innerHTML = tree();
      });

      el.addEventListener('change', (ev) => {
        const f = ev.target.dataset.f;
        if (!f) return;
        st[f] = ev.target.checked;
        PL.App.rerender();
      });
      el.addEventListener('click', (ev) => {
        const b = ev.target.closest('button');
        if (!b) return;
        if (b.dataset.v != null && b.closest('[data-seg="days"]')) return (st.days = b.dataset.v), PL.App.rerender();
        const act = b.dataset.act, d = b.dataset.d;
        if (act === 'dept') {
          const name = b.dataset.dept;
          if (st.open.has(name)) st.open.delete(name);
          else st.open.add(name);
          return (box.innerHTML = tree());
        }
        if (act === 'side') {
          // สลับคลาสในที่ (ไม่วาดใหม่) แผงจึงเลื่อนหุบ/กางให้เห็น
          const shut = el.querySelector('.att-layout').classList.toggle('no-side');
          try { localStorage.setItem(SIDE_KEY, shut ? '0' : '1'); } catch (e) { /* โหมดส่วนตัว: ไม่จำค่า */ }
          if (!shut) box.scrollTop = st.top;
          return;
        }
        if (act === 'pick') return (st.e = b.dataset.id), PL.App.rerender();
        if (act === 'prev' || act === 'next') return (st.e = list[i + (act === 'next' ? 1 : -1)].id), PL.App.rerender();
        if (act === 'sync') return this.sync();
        if (act === 'chip') return this.open(s.requests.find((r) => r.id === b.dataset.id), locked);
        if (d) this.key(act, emp, rows.find((r) => r.d === d), reqs[d] || []);
      });
    },

    /* เปิดฟอร์มคีย์แทน: เติมค่าจากข้อมูลจริงของวันนั้นให้ และอนุมัติทันที */
    key(kind, emp, row, dayReqs) {
      const same = dayReqs.filter((q) => q.kind === kind);
      // แก้เวลา: วันหนึ่งมีได้ชุดเดียว — มีอยู่แล้วให้แก้ของเดิม ไม่ซ้อนรายการ
      if (kind === 'ADJ' && same.length) return PL.Forms.request('ADJ', { quiet: true }, same[same.length - 1], () => this.sync());
      const pre = { e: emp.id, date: row.d, approveNow: true, quiet: true };
      if (kind === 'OT' && !same.length && row.in != null && row.out != null) {
        if (row.type !== 'WORK') Object.assign(pre, { start: U.clock(row.in), end: U.clock(row.out) });
        else if (row.pe != null && row.out > row.pe) Object.assign(pre, { start: U.clock(row.pe), end: U.clock(row.out) });
      }
      PL.Forms.request(kind, pre, null, () => this.sync());
    },

    /* รายการที่คีย์ไว้/พนักงานส่งมา: ดูที่มา แล้วอนุมัติ แก้ไข หรือลบ */
    open(q, locked) {
      if (!q) return;
      const ix = Store.ix(), pending = q.status === 'PENDING';
      const line = (k, v) => (v ? `<div class="row" style="justify-content:space-between;gap:16px;padding:4px 0"><span class="muted">${k}</span><span>${esc(v)}</span></div>` : '');
      const m = UI.modal({
        title: `${E.KIND[q.kind]} ${esc(q.id)}`,
        size: 'sm',
        body: `${line('รายการ', chipText(q, ix))}${line('วันที่', U.fmtDate(q.date) + (q.dateTo && q.dateTo !== q.date ? ' – ' + U.fmtDate(q.dateTo) : ''))}${line('เหตุผล', q.reason)}
          ${line('คีย์โดย', q.src === 'app' ? 'พนักงาน (แอพพนักงาน)' : q.createdBy)}${line('อนุมัติโดย', q.decidedBy)}
          ${q.files && q.files.length ? `<button class="btn sm" data-x="files">📎 รูปแนบ ${q.files.length}</button>` : ''}`,
        footer: locked ? '<button class="btn primary" data-close>ปิด</button>' : `<button class="btn danger-ghost" data-x="del">ลบ</button>
          ${q.kind === 'SHIFT' ? '' : '<button class="btn" data-x="edit">แก้ไข</button>'}
          ${pending ? '<button class="btn" data-x="reject">ไม่อนุมัติ</button><button class="btn primary" data-x="approve">อนุมัติ</button>' : '<button class="btn" data-x="revert">ยกเลิกการอนุมัติ</button>'}`,
      });
      m.el.addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-x]');
        if (!b) return;
        const x = b.dataset.x, V = PL.Views.requests;
        if (x === 'files') return V.showFiles(q);
        m.close();
        if (x === 'edit') return PL.Forms.request(q.kind, { quiet: true }, q, () => this.sync());
        if (x === 'del') return (await V.remove(q)) && this.sync();
        V.decide([q], x === 'approve' ? 'APPROVED' : x === 'reject' ? 'REJECTED' : 'PENDING');
        this.sync();
      });
    },

    /* หลังแก้ไข: รอบที่เคยคำนวณแล้วให้คำนวณใหม่ทั้งรอบทันที ผลจึงพร้อมส่งเข้าเงินเดือน */
    sync() {
      const s = Store.s, pk = Store.pk, P = s.periods[pk];
      if (P && P.calcSeq && !P.locked && E.calcStale(s, pk)) {
        E.calcPeriod(s, pk);
        Store.commit('คำนวณบันทึกเวลา', `รอบ ${U.fmtPeriodShort(pk)} (หลังแก้ไขรายคน)`);
      }
      PL.App.rerender();
    },
  };
})(window);
