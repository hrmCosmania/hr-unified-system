/* ขั้นตอนที่ 3: โอนบันทึกเวลาเทียบกะ (Time Mapping) */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, UI = PL.UI, Store = PL.Store;
  PL.Views = PL.Views || {};
  const esc = U.esc;
  const st = { f: 'ISSUE', dept: '', q: '' };

  // นำคำขอที่อนุมัติแล้ว (แก้ไขเวลา / ลา) มาทับผลโอนทันทีตอนแสดงผล โดยไม่ต้องโอนใหม่
  // (การคำนวณจริงยังใช้ผลโอนเดิม + คำขอ ตอนกดคำนวณ)
  function overlay(s, rows) {
    const S = s.settings, RI = E.reqIndex(s);
    return rows.map((m) => {
      const k = m.e + '|' + m.d;
      const v = Object.assign({}, m, { raw: m, adjs: [], leaves: [], fix: false });
      if (m.type !== 'WORK') return v;
      const rr = { in: m.in, out: m.out, notes: [] }, set = {};
      for (const a of RI.ADJ[k] || []) {
        if (a.adjIn) { rr.in = U.tmin(a.adjIn); set.in = true; }
        if (a.adjOut) { rr.out = U.tmin(a.adjOut); set.out = true; }
        if (a.adjIn || a.adjOut) v.adjs.push(a);
      }
      if (v.adjs.length) {
        E.fixOvernight(S, m, rr, set);
        v.in = rr.in;
        v.out = rr.out;
        v.fix = true;
        v.st = v.in != null && v.out != null ? 'OK' : v.in != null ? 'MISS_OUT' : v.out != null ? 'MISS_IN' : 'NO_PUNCH';
      }
      v.leaves = RI.LEAVE[k] || [];
      if (v.leaves.some((x) => (x.dateTo && x.dateTo !== x.date) || !x.part || x.part === 'FULL')) v.st = 'LEAVE';
      return v;
    });
  }

  const reqPills = (r, ix) =>
    r.adjs.map((a) => `<span class="nowrap">${UI.pill('แก้เวลา', 'ok')} <span class="mono muted">${esc(a.id)}</span></span>`)
      .concat(r.leaves.map((l) => `<span class="nowrap">${UI.pill(`ลา ${esc((ix.leaveTypes[l.leaveType] || {}).name || l.leaveType)}${l.part && l.part !== 'FULL' ? ' ' + esc(E.LEAVE_PART[l.part]) : ''}`, 'info')} <span class="mono muted">${esc(l.id)}</span></span>`))
      .join('<br>');

  PL.Views.mapping = {
    render(el) {
      const s = Store.s, pk = Store.pk, S = s.settings, ix = Store.ix();
      const P = Store.P(), p = E.pipeline(s, pk);
      const locked = Store.isLocked();
      const rows = overlay(s, P.mapping || []);
      const c = {};
      rows.forEach((r) => (c[r.st] = (c[r.st] || 0) + 1));
      const nReq = rows.filter((r) => r.adjs.length || r.leaves.length).length;
      const banner = locked
        ? UI.banner('info', 'รอบนี้ถูกล็อกแล้ว — แสดงผลการโอนครั้งสุดท้าย')
        : !P.mappedSeq
          ? UI.banner('info', 'ยังไม่ได้โอนบันทึกเวลาสำหรับรอบนี้ — กด <b>โอนบันทึกเวลาเทียบกะ</b> เพื่อเริ่ม')
          : p.mapStale
            ? UI.banner('warn', `มีการเปลี่ยนแปลงบันทึกเวลา ตารางกะ หรือการตั้งค่า หลังการโอนครั้งล่าสุด (${U.fmtStamp(P.mappedAt)}) — กรุณาโอนใหม่`, `<button class="btn sm primary" data-act="run">${UI.icon('refresh', 15)} โอนใหม่</button>`)
            : UI.banner('ok', `โอนบันทึกเวลาเทียบกะล่าสุดเมื่อ ${U.fmtStamp(P.mappedAt)} — ข้อมูลเป็นปัจจุบัน`);

      const issue = (c.MISS_IN || 0) + (c.MISS_OUT || 0) + (c.NO_PUNCH || 0) + (c.NO_SHIFT || 0) + (c.OFF_PARTIAL || 0);
      const chip = (key, label, n, cls) => `<div class="mini clickable ${cls} ${st.f === key ? 'active' : ''}" data-f="${key}"><div class="m-label">${label}</div><div class="m-val">${U.num(n || 0)}</div></div>`;
      const ms = P.mapStats || {};

      el.innerHTML = `${UI.stepHeader('mapping', `<button class="btn" data-act="runcalc" ${locked ? 'disabled' : ''} title="โอนบันทึกเวลาเทียบกะ แล้วคำนวณบันทึกเวลาต่อให้ทันที พร้อมสรุปผลต่างจากเดิม">${UI.icon('calculator', 16)} โอน + คำนวณ</button><button class="btn primary" data-act="run" ${locked ? 'disabled' : ''}>${UI.icon('play', 16)} โอนบันทึกเวลาเทียบกะ</button>`)}
        ${banner}
        <div class="card" style="padding:14px 18px;margin-bottom:18px">
          <div class="row" style="font-size:13px;color:var(--text-2)">${UI.icon('info', 16)} กติกาการจับคู่:
            ${UI.pill(`รับเวลาก่อนเข้ากะ ${S.mapBefore / 60} ชม.`, 'brand')} ${UI.pill(`หลังเลิกกะ ${S.mapAfter / 60} ชม.`, 'brand')}
            ${UI.pill(`สแกนซ้ำภายใน ${S.dupMinutes} นาทีนับครั้งเดียว`, 'brand')} ${UI.pill(`เข้า-ออกห่างกัน ≥ ${S.minPairGap} นาที`, 'brand')}
            <span class="muted">· สแกนแรก = เข้า, สแกนสุดท้าย = ออก</span> <a href="#/settings?tab=rules">แก้ไขกติกา</a></div>
        </div>
        ${
          rows.length
            ? `<div class="mini-stats">
          ${chip('ISSUE', 'ต้องตรวจสอบ', issue, 'm-orange')}
          ${chip('OK', 'ครบเข้า-ออก', c.OK, 'm-ok')}
          ${chip('MISS_IN', 'ไม่มีขาเข้า', c.MISS_IN, 'm-orange')}
          ${chip('MISS_OUT', 'ไม่มีขาออก', c.MISS_OUT, 'm-orange')}
          ${chip('NO_PUNCH', 'ไม่มีบันทึก (วันทำงาน)', c.NO_PUNCH, 'm-bad')}
          ${chip('OFF_WORK', 'มาทำงานวันหยุด', (c.OFF_WORK || 0) + (c.OFF_PARTIAL || 0), 'm-purple')}
          ${chip('LEAVE', 'ลา (อนุมัติแล้ว)', c.LEAVE, 'm-info')}
          ${chip('REQ', 'มีคำขอที่อนุมัติแล้ว', nReq, 'm-ok')}
          ${chip('ALL', 'ทั้งหมด', rows.length, '')}
        </div>
        ${nReq ? UI.banner('ok', `แสดงผลคำขอแก้ไขเวลาและคำขอลาที่อนุมัติแล้ว <b>${U.num(nReq)}</b> วัน-คน ทันที (ไม่ต้องโอนใหม่) — เวลาที่ถูกแก้มีเครื่องหมาย ✎ · ตัวเลขทางการเงินจะอัปเดตเมื่อกด <a href="#/calc">คำนวณ</a>`) : ''}
        ${ms.orphanCount ? UI.banner('warn', `มีเวลาสแกน <b>${U.num(ms.orphanCount)}</b> ครั้งที่อยู่นอกช่วงเวลาของกะใดๆ จึงไม่ถูกนำไปใช้ (เช่น ${ms.orphans.slice(0, 3).map((o) => `${esc((ix.emps[o.e] || {}).code || o.e)} ${U.fmtDT(o.t)}`).join(', ')})`) : ''}
        ${ms.unknownCount ? UI.banner('bad', `พบรหัสที่ไม่มีในทะเบียนพนักงาน ${ms.unknownCount} รหัส: ${esc(Object.keys(ms.unknown).join(', '))} — เพิ่มพนักงาน/เลขบัตรที่หน้าตั้งค่า แล้วโอนใหม่`) : ''}
        <div class="card">
          <div class="toolbar">
            <select class="input" data-dept>${UI.deptOptions(st.dept)}</select>
            <input class="input search-in" data-q placeholder="ค้นหาพนักงาน" value="${esc(st.q)}">
          </div>
          <div data-tbl></div>
        </div>`
            : UI.empty('ยังไม่มีผลการโอน', locked ? '' : `<button class="btn primary" data-act="run">${UI.icon('play', 16)} โอนบันทึกเวลาเทียบกะ</button>`)
        }
        ${UI.stepNav('mapping')}`;

      if (rows.length) {
        const t = new UI.DataTable({
          pageSize: 50,
          compact: true,
          onRow: (r) => this.detail(r),
          columns: [
            { key: 'd', label: 'วันที่', render: (r) => `<span class="nowrap">${U.fmtDay(r.d)}</span>` },
            { key: 'e', label: 'พนักงาน', sv: (r) => (ix.emps[r.e] || {}).code, render: (r) => UI.empCell(ix.emps[r.e]) },
            { key: 'dept', label: 'แผนก', sv: (r) => (ix.emps[r.e] || {}).dept, render: (r) => esc((ix.emps[r.e] || {}).dept) },
            { key: 'code', label: 'กะ', render: (r) => UI.shiftChip(r.code, ix) },
            { key: 'ps', label: 'เวลากะ', render: (r) => (r.type === 'WORK' ? `<span class="mono">${U.clock(r.ps)}–${U.clock(r.pe)}</span>` : `<span class="muted">${esc(E.DAY_TYPE[r.type])}</span>`) },
            { key: 'in', label: 'เข้า', render: (r) => (r.in != null ? `<b class="mono">${U.clock(r.in)}</b>${r.fix && r.in !== r.raw.in ? ' <span title="แก้ไขตามคำขอที่อนุมัติแล้ว" style="color:var(--brand)">✎</span>' : ''}` : r.type === 'WORK' && r.out != null ? '<span class="miss">--:--</span>' : '') },
            { key: 'out', label: 'ออก', render: (r) => (r.out != null ? `<b class="mono">${U.clock(r.out)}</b>${r.out >= (U.dnum(r.d) + 1) * 1440 ? ' <small class="muted">+1</small>' : ''}${r.fix && r.out !== r.raw.out ? ' <span title="แก้ไขตามคำขอที่อนุมัติแล้ว" style="color:var(--brand)">✎</span>' : ''}` : r.type === 'WORK' && r.in != null ? '<span class="miss">--:--</span>' : '') },
            { key: 'n', label: 'สแกน', align: 'r', render: (r) => (r.n ? `${r.n}` : '') },
            { key: 'st', label: 'สถานะ', render: (r) => UI.mapStatus(r.st) },
            { key: 'req', label: 'คำขอที่อนุมัติ', sort: false, render: (r) => reqPills(r, ix) },
          ],
        });
        el.querySelector('[data-tbl]').appendChild(t.el);
        const apply = () => {
          const q = st.q.toLowerCase();
          const F = {
            ISSUE: (r) => ['MISS_IN', 'MISS_OUT', 'NO_PUNCH', 'NO_SHIFT', 'OFF_PARTIAL'].includes(r.st),
            OFF_WORK: (r) => r.st === 'OFF_WORK' || r.st === 'OFF_PARTIAL',
            REQ: (r) => r.adjs.length || r.leaves.length,
            ALL: () => true,
          }[st.f] || ((r) => r.st === st.f);
          t.setRows(
            rows.filter((r) => {
              const e = ix.emps[r.e];
              if (!e || !F(r)) return false;
              if (st.dept && e.dept !== st.dept) return false;
              if (q && !`${e.code} ${e.name} ${U.nick(e.code)}`.toLowerCase().includes(q)) return false;
              return true;
            })
          );
        };
        apply();
        el.querySelectorAll('[data-f]').forEach((x) =>
          x.addEventListener('click', () => {
            st.f = x.dataset.f;
            el.querySelectorAll('[data-f]').forEach((y) => y.classList.toggle('active', y === x));
            apply();
          })
        );
        el.querySelector('[data-dept]').addEventListener('change', (e) => ((st.dept = e.target.value), apply()));
        el.querySelector('[data-q]').addEventListener('input', U.debounce((e) => ((st.q = e.target.value.trim()), apply()), 150));
      }
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-act="runcalc"]')) PL.Views.calc.run();
        else if (e.target.closest('[data-act="run"]')) this.run();
      });
    },
    run() {
      const s = Store.s, pk = Store.pk;
      if (!Store.guard([Store.range().start])) return;
      const p = E.pipeline(s, pk);
      if (!p.punches) return UI.toast('ยังไม่มีบันทึกเวลาในรอบนี้', 'warn');
      const res = E.mapPeriod(s, pk);
      const c = res.stats.counts;
      Store.commit('โอนบันทึกเวลาเทียบกะ', `รอบ ${U.fmtPeriodShort(pk)}: ${res.rows.length} รายการ`);
      const bad = (c.MISS_IN || 0) + (c.MISS_OUT || 0);
      UI.toast(`โอนแล้ว ${U.num(res.rows.length)} วัน-คน · ครบ ${U.num(c.OK || 0)} · ไม่ครบ ${U.num(bad)} · ไม่มีบันทึก ${U.num(c.NO_PUNCH || 0)}`, bad ? 'info' : 'ok', 5000);
      PL.App.rerender();
    },
    detail(r) {
      const ix = Store.ix(), emp = ix.emps[r.e];
      const sh = ix.shifts[r.code];
      const m = UI.modal({
        title: `${esc(emp.name)} · ${U.fmtDate(r.d, true)}`,
        sub: `${esc(emp.code)} · กะ ${esc(r.code || '-')} ${sh && sh.start ? `(${UI.shiftTime(sh)})` : ''}`,
        body: `<div class="kv">
          <span>ประเภทวัน</span><span>${esc(E.DAY_TYPE[r.type])}</span>
          <span>เวลาตามกะ</span><span>${r.ps != null ? `${U.fmtDT(U.tstr(r.ps))} – ${U.fmtDT(U.tstr(r.pe))}` : '-'}</span>
          <span>เวลาเข้า (ใช้คำนวณ)</span><span>${r.in != null ? U.fmtDT(U.tstr(r.in)) : '-'}${r.fix && r.in !== r.raw.in ? ' <small class="muted">(สแกนจริง ' + (r.raw.in != null ? U.fmtDT(U.tstr(r.raw.in)) : 'ไม่มี') + ')</small>' : ''}</span>
          <span>เวลาออก (ใช้คำนวณ)</span><span>${r.out != null ? U.fmtDT(U.tstr(r.out)) : '-'}${r.fix && r.out !== r.raw.out ? ' <small class="muted">(สแกนจริง ' + (r.raw.out != null ? U.fmtDT(U.tstr(r.raw.out)) : 'ไม่มี') + ')</small>' : ''}</span>
          <span>สถานะ</span><span>${UI.mapStatus(r.st)}</span>
          ${r.adjs.length || r.leaves.length ? `<span>คำขอที่อนุมัติแล้ว</span><span>${reqPills(r, ix)}</span>` : ''}</div>
          <h4 style="margin:16px 0 8px;font-size:13.5px">เวลาสแกนทั้งหมดในช่วงของวันนี้ (${r.p.length})</h4>
          ${r.p.length ? `<div class="row">${r.p.map((m) => UI.pill(U.fmtDT(U.tstr(m)), m === r.in || m === r.out ? 'brand' : 'off')).join('')}</div>` : '<div class="muted">ไม่มี</div>'}
          ${!Store.isLocked() ? `<div style="margin-top:16px;padding:12px;border:1px solid var(--line,#e5e7eb);border-radius:10px"><div style="font-size:13px;margin-bottom:8px"><b>แก้กะของวันนี้</b> <span class="muted">· เวลาไม่ตรงกับกะ? เลือกกะที่ถูกต้องแล้วระบบจับคู่เวลาใหม่ให้ทันที</span></div>
            <div class="row"><select class="input" data-shift>${r.code ? '' : '<option value="">— ไม่มีกะ —</option>'}${Store.s.shifts.map((c) => `<option value="${esc(c.code)}" ${r.code === c.code ? 'selected' : ''}>${esc(c.code)} · ${esc(c.name)}${c.start ? ` (${esc(c.start)}–${esc(c.end)})` : ''}</option>`).join('')}</select>
            <button class="btn primary sm" data-saveshift>${UI.icon('check', 15)} บันทึกกะ</button></div></div>` : ''}
          ${(r.type === 'WORK' || r.in != null || r.out != null) && !Store.isLocked()
            ? r.type === 'WORK' && r.in == null && r.out == null && !r.leaves.length
              ? `<div style="margin-top:16px"><div class="muted" style="font-size:12.5px;margin-bottom:8px">วันนี้ไม่มีเวลาเข้า-ออกเลย เลือกว่าจะทำอะไร (ถ้าเป็นการขาดงานจริงไม่ต้องทำอะไร)</div>
                <div class="row"><button class="btn primary sm" data-leave>${UI.icon('calendar', 15)} บันทึกการลา</button> <button class="btn sm" data-fix>${UI.icon('edit', 15)} มาทำงานแต่ไม่ได้สแกน — แก้ไขเวลาเข้า-ออก</button></div></div>`
              : `<div style="margin-top:16px"><button class="btn primary sm" data-fix>${UI.icon('edit', 15)} ${['MISS_IN', 'MISS_OUT'].includes(r.st) ? 'สร้างคำขอแก้ไขเวลา' : 'แก้ไขเวลาเข้า-ออก'}</button> <span class="muted" style="font-size:12.5px">HR แก้ไขและอนุมัติเองได้ในฟอร์มถัดไป</span></div>`
            : ''}`,
        footer: `<button class="btn" data-close>ปิด</button><button class="btn" data-tc>${UI.icon('calendar', 15)} บัตรลงเวลาทั้งเดือน</button>`,
      });
      m.el.addEventListener('click', (e) => {
        if (e.target.closest('[data-saveshift]')) {
          const code = m.el.querySelector('[data-shift]').value;
          if (!code || code === r.code) return UI.toast('เลือกกะที่ต้องการเปลี่ยน', 'warn');
          if (!Store.guard([r.d])) return;
          const s = Store.s, pk = Store.pk, P = Store.P();
          const clean = P.publishedSeq > 0 && !E.pipeline(s, pk).rosterDirty;
          s.roster[r.e + '|' + r.d] = code;
          Store.touch('roster', [r.d]);
          if (clean && P.stamps && P.stamps.roster) P.publishedSeq = P.stamps.roster;
          Store.commit('แก้กะรายวัน', `${emp.code} ${r.d} ${r.code || '-'} → ${code}`);
          m.close();
          this.run();
          return;
        }
        if (e.target.closest('[data-fix]')) {
          m.close();
          PL.Forms.request('ADJ', { e: r.e, date: r.d, inT: r.in != null ? U.clock(r.in) : '', outT: r.out != null ? U.clock(r.out) : '', approveNow: true });
        }
        if (e.target.closest('[data-leave]')) {
          m.close();
          PL.Forms.request('LEAVE', { e: r.e, date: r.d, dateTo: r.d, approveNow: true });
        }
        if (e.target.closest('[data-tc]')) {
          m.close();
          UI.timecard(r.e);
        }
      });
    },
  };
})(window);
