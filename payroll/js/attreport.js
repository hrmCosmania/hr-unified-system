/* รายงานเวลาทำงานมาตรฐาน 10 แบบ: สร้างแถวและคอลัมน์จากผลคำนวณบันทึกเวลา (P.calc) และคำขอ
   AR.build(s, pk, { key, mode, dept, e, tag, from, to, today, money, ok }) → { def, mode, cols, rows, kpi, note, tags }
   ชุดคอลัมน์เดียวใช้ทั้งบนจอ กระดาษ และ Excel/CSV ตัวเลขจึงตรงกันทุกที่ · ชั่วโมงเป็นเลขทศนิยม (8.5 = 8 ชม. 30 นาที) เพื่อให้รวมยอดได้
   ไม่นับวันที่ยังมาไม่ถึง (today) — งวดที่ยังไม่จบจึงไม่ขึ้นขาดงานล่วงหน้า */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine;
  const AR = (PL.AttReport = {});
  const OT = [['ot1', 1], ['ot15', 1.5], ['ot2', 2], ['ot3', 3]];
  // เก็บ 4 ตำแหน่ง (จอ/กระดาษแสดง 2) เพื่อให้ผลรวมของทุกรายงานตรงกัน ไม่คลาดเพราะเศษปัดรายวัน
  const h = (m) => Math.round(((m || 0) / 60) * 1e4) / 1e4;
  const otMin = (r) => r.ot1 + r.ot15 + r.ot2 + r.ot3;
  const ck = (m) => (m == null ? '' : U.clock(m));
  const hm = (t) => (t ? String(t).slice(11, 16) : '');
  const uniq = (a) => [...new Set(a.filter(Boolean))].join(', ');
  const add = (rows, k) => Math.round(U.sum(rows, (r) => r[k]) * 1e4) / 1e4;

  // คอลัมน์: k = ชื่อช่องในแถว · t = d วันที่ / n ตัวเลข / p ป้ายสถานะ (สีจาก r[k + 'Cls']) · sum = รวมยอดท้ายตาราง
  const C = (k, label, o) => Object.assign({ k, label }, o);
  const N = (k, label, o) => C(k, label, Object.assign({ t: 'n', sum: true }, o));
  const EMP = [C('code', 'รหัสพนักงาน'), C('name', 'ชื่อ-สกุล'), C('dept', 'แผนก')];
  const DAY = C('d', 'วันที่', { t: 'd' });
  const otCols = OT.map(([k, x]) => N(k, `OT ${x} เท่า (ชม.)`));
  const setOt = (o, r) => { OT.forEach(([k]) => (o[k] = h(r[k]))); o.ot = h(otMin(r)); return o; };

  /* ---------- ข้อมูลร่วม ---------- */
  const context = (s, pk, o) => {
    const ix = E.idx(s), P = E.P(s, pk), R = E.range(s, pk);
    const from = o.from && o.from > R.start ? o.from : R.start, to = o.to && o.to < R.end ? o.to : R.end;
    const today = o.today || U.todayStr();
    const okEmp = (id) => { const e = ix.emps[id]; return !!e && (!o.ok || o.ok(e)) && (!o.dept || e.dept === o.dept) && (!o.e || e.id === o.e); };
    const inDays = (d) => d >= from && d <= to;
    const rows = (P.calc || []).filter((r) => inDays(r.d) && r.d <= today && !(r.d === today && (r.st === 'ABSENT' || r.st === 'INCOMPLETE')) && okEmp(r.e));
    const reqs = {};
    for (const r of s.requests) if (okEmp(r.e)) for (const d of E.reqDates(r)) (reqs[r.e + '|' + d] || (reqs[r.e + '|' + d] = [])).push(r);
    const raw = new Map((P.mapping || []).map((m) => [m.e + '|' + m.d, m]));
    let rate = null; // อัตราค่าแรงต่อชั่วโมงของ OT ชุดเดียวกับที่ใช้คิดเงินเดือน
    const hourly = (id) => {
      if (!rate) rate = new Map(E.payroll(s, pk).map((x) => [x.emp.id, x.hourlyOt]));
      return rate.get(id) || 0;
    };
    const c = {
      s, pk, ix, from, to, today, okEmp, inDays, rows, raw, money: !!o.money,
      on: (r, kind) => (reqs[r.e + '|' + r.d] || []).filter((q) => !kind || q.kind === kind),
      base: (id) => { const e = ix.emps[id]; return { e: id, emp: e, code: e.code, name: e.name, dept: e.dept || '' }; },
      pay: (r) => U.r2(U.sum(OT, ([k, x]) => U.r2(((r[k] || 0) / 60) * x * hourly(r.e)))),
    };
    c.day = (r, x) => Object.assign(c.base(r.e), { d: r.d, shift: r.code || '', in: ck(r.in), out: ck(r.out), tags: [] }, x);
    return c;
  };
  const byEmp = (rows, c, f) => {
    const m = new Map();
    rows.forEach((r) => (m.get(r.e) || m.set(r.e, []).get(r.e)).push(r));
    return [...m].map(([id, list]) => Object.assign(c.base(id), f(list, id)));
  };
  const plan = (r) => (r.type === 'WORK' && r.ps != null ? `${U.clock(r.ps)}–${U.clock(r.pe)}` : '');
  const status = (r) => { const m = E.STATUS[r.st] || { label: r.st, cls: 'off' }; return { st: m.label, stCls: m.cls }; };
  const leaveText = (r, c) => E.leaveParts(r).map(([t, , p]) => ((c.ix.leaveTypes[t] || {}).name || t) + (p && p !== 'FULL' ? ' ' + E.LEAVE_PART[p] : '')).join(' + ');
  const reqWord = (q) => `${E.KIND[q.kind].replace('คำขอ', '')} ${q.id} ${(E.REQ_STATUS[q.status] || { label: q.status }).label}`;
  const summary = (rows, id) => { const x = E.zeroSummary(id); rows.forEach((r) => E.addRow(x, r)); return x; };

  /* ---------- 10 รายงาน ---------- */
  const DEF = (AR.DEFS = [
    {
      key: 'person', no: '01', th: 'สรุปเวลาทำงานรายบุคคล', desc: 'เวลาเข้า-ออก ชั่วโมงทำงาน และสถานะของแต่ละวัน', one: true,
      cols: [DAY, ...EMP, C('shift', 'กะ'), C('plan', 'เวลากะ'), C('in', 'เข้า'), C('out', 'ออก'), C('st', 'สถานะ', { t: 'p' }), N('work', 'ชม.ทำงาน'), N('late', 'สาย (นาที)'), N('early', 'กลับก่อน (นาที)'), N('ot', 'OT (ชม.)'), N('absent', 'ขาด (วัน)'), C('leave', 'การลา')],
      detail: (c) => c.rows.map((r) => c.day(r, { plan: plan(r), work: h(r.work), late: r.late, early: r.early, ot: h(otMin(r)), absent: r.absent, leave: leaveText(r, c), src: r, ...status(r) })),
      kpi: (rows, c) => { const x = summary(c.rows); return [['วันมาทำงาน', x.present, 'วัน'], ['ชั่วโมงทำงาน', h(x.work), 'ชม.'], ['มาสาย', x.lateCnt, `ครั้ง · ${U.num(x.lateMin)} นาที`], ['ขาดงาน', x.absent, 'วัน'], ['ลา', U.r2(x.leaveDays), 'วัน'], ['OT', h(x.ot), 'ชม.']]; },
    },
    {
      key: 'month', no: '02', th: 'เวลาทำงานรายเดือน', desc: 'วันทำงานและชั่วโมงทำงานทั้งหมดของพนักงานแต่ละคน',
      cols: [...EMP, N('sched', 'วันตามกะ'), N('present', 'วันมาทำงาน'), N('work', 'ชม.ทำงาน'), N('avg', 'เฉลี่ยต่อวัน (ชม.)', { sum: false }), N('lateCnt', 'สาย (ครั้ง)'), N('lateMin', 'สาย (นาที)'), N('earlyCnt', 'กลับก่อน (ครั้ง)'), N('absent', 'ขาด (วัน)'), N('leaveDays', 'ลา (วัน)'), N('inc', 'ลืมลงเวลา (ครั้ง)'), N('holWork', 'ทำงานวันหยุด (วัน)'), N('ot', 'OT (ชม.)')],
      detail: (c) => byEmp(c.rows, c, (list, id) => {
        const x = summary(list, id), full = list.filter((r) => r.work > 0).length;
        return { sched: x.sched, present: U.r2(x.present), work: h(x.work), avg: full ? U.r2(x.work / full / 60) : 0, lateCnt: x.lateCnt, lateMin: x.lateMin, earlyCnt: x.earlyCnt, absent: U.r2(x.absent), leaveDays: U.r2(x.leaveDays), inc: x.inc, holWork: x.holWork, ot: h(x.ot) };
      }),
      kpi: (rows) => [['พนักงาน', rows.length, 'คน'], ['วันมาทำงาน', add(rows, 'present'), 'วัน'], ['ชั่วโมงทำงาน', add(rows, 'work'), 'ชม.'], ['ขาดงาน', add(rows, 'absent'), 'วัน'], ['ลา', add(rows, 'leaveDays'), 'วัน'], ['OT', add(rows, 'ot'), 'ชม.']],
    },
    {
      key: 'late', no: '03', th: 'การมาสาย', desc: 'จำนวนครั้ง นาทีที่สาย และเวลาสายสะสม',
      cols: [...EMP, DAY, C('shift', 'กะ'), C('start', 'เวลาเข้ากะ'), C('in', 'เวลาเข้าจริง'), N('late', 'สาย (นาที)'), N('no', 'ครั้งที่', { sum: false }), N('acc', 'สายสะสม (นาที)', { sum: false })],
      detail: (c) => {
        const acc = {};
        return c.rows.filter((r) => r.late).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)).map((r) => {
          const a = acc[r.e] || (acc[r.e] = { n: 0, m: 0 });
          a.n++; a.m += r.late;
          return c.day(r, { start: ck(r.ps), late: r.late, no: a.n, acc: a.m });
        });
      },
      sumCols: [...EMP, N('n', 'สาย (ครั้ง)'), N('late', 'สายสะสม (นาที)'), N('hours', 'สายสะสม (ชม.)'), N('avg', 'เฉลี่ยต่อครั้ง (นาที)', { sum: false }), N('max', 'สายมากที่สุด (นาที)', { sum: false })],
      sum: (rows, c) => byEmp(rows, c, (l) => ({ n: l.length, late: add(l, 'late'), hours: h(add(l, 'late')), avg: U.r2(add(l, 'late') / l.length), max: Math.max(...l.map((r) => r.late)) })),
      kpi: (rows) => [['มาสาย', rows.length, 'ครั้ง'], ['พนักงานที่สาย', new Set(rows.map((r) => r.e)).size, 'คน'], ['สายสะสม', add(rows, 'late'), 'นาที'], ['เฉลี่ยต่อครั้ง', rows.length ? U.r2(add(rows, 'late') / rows.length) : 0, 'นาที']],
    },
    {
      key: 'absent', no: '04', th: 'การขาดงาน', desc: 'วันที่ขาด จำนวนวัน และสถานะการอนุมัติของคำขอที่เกี่ยวข้อง',
      tags: { NONE: 'ไม่มีคำขอ', PENDING: 'มีคำขอรออนุมัติ', REJECTED: 'คำขอไม่ได้รับอนุมัติ' },
      cols: [...EMP, DAY, C('shift', 'กะ'), N('absent', 'ขาด (วัน)'), C('why', 'ลักษณะ'), C('ap', 'สถานะการอนุมัติ', { t: 'p' }), C('req', 'คำขอที่เกี่ยวข้อง'), C('by', 'ผู้พิจารณา')],
      detail: (c) => c.rows.filter((r) => r.absent).map((r) => {
        const q = c.on(r).filter((x) => (x.kind === 'LEAVE' || x.kind === 'ADJ') && x.status !== 'CANCELLED');
        const tag = q.some((x) => x.status === 'PENDING') ? 'PENDING' : q.some((x) => x.status === 'REJECTED') ? 'REJECTED' : q.length ? 'APPROVED' : 'NONE';
        return c.day(r, {
          absent: r.absent, why: r.inc ? `ลืมลงเวลา${r.inc === 'IN' ? 'เข้า' : 'ออก'}` : r.absent < 1 ? 'ขาดบางส่วนของวัน' : 'ขาดทั้งวัน',
          ap: { NONE: 'ไม่มีคำขอ', PENDING: 'รออนุมัติ', REJECTED: 'ไม่อนุมัติ', APPROVED: 'อนุมัติบางส่วน' }[tag], apCls: { NONE: 'bad', PENDING: 'warn', REJECTED: 'bad', APPROVED: 'info' }[tag],
          req: q.map(reqWord).join(', '), by: uniq(q.map((x) => x.status !== 'PENDING' && x.decidedBy)), tags: [tag],
        });
      }),
      sumCols: [...EMP, N('absent', 'ขาดรวม (วัน)'), N('n', 'จำนวนครั้ง'), N('none', 'ไม่มีคำขอ (ครั้ง)'), N('pend', 'รออนุมัติ (ครั้ง)'), C('days', 'วันที่ขาด')],
      sum: (rows, c) => byEmp(rows, c, (l) => ({ absent: add(l, 'absent'), n: l.length, none: l.filter((r) => r.tags[0] === 'NONE').length, pend: l.filter((r) => r.tags[0] === 'PENDING').length, days: l.map((r) => r.d).sort().map((d) => `${+d.slice(8)}/${+d.slice(5, 7)}`).join(', ') })),
      kpi: (rows) => [['ขาดงาน', add(rows, 'absent'), 'วัน'], ['พนักงานที่ขาด', new Set(rows.map((r) => r.e)).size, 'คน'], ['ไม่มีคำขอ', rows.filter((r) => r.tags[0] === 'NONE').length, 'รายการ'], ['รออนุมัติ', rows.filter((r) => r.tags[0] === 'PENDING').length, 'รายการ']],
    },
    {
      key: 'missed', no: '05', th: 'การลืมบันทึกเวลา', desc: 'ไม่ลงเวลาเข้า ไม่ลงเวลาออก หรือบันทึกไม่ครบคู่ พร้อมสถานะการแก้ไข',
      tags: { IN: 'ไม่ลงเวลาเข้า', OUT: 'ไม่ลงเวลาออก', BOTH: 'ไม่ลงทั้งเข้าและออก', ONE: 'วันหยุดสแกนครั้งเดียว', OPEN: 'ยังไม่แก้ไข', PEND: 'รออนุมัติแก้เวลา', DONE: 'แก้ไขแล้ว' },
      cols: [...EMP, DAY, C('shift', 'กะ'), C('plan', 'เวลากะ'), C('kind', 'ลักษณะ', { t: 'p' }), C('scan', 'เวลาที่สแกนไว้'), C('in', 'เวลาเข้าหลังแก้'), C('out', 'เวลาออกหลังแก้'), C('fix', 'การแก้ไข', { t: 'p' }), C('req', 'เลขที่คำขอ'), N('absent', 'หักขาด (วัน)')],
      detail: (c) => c.rows.map((r) => {
        const m = c.raw.get(r.e + '|' + r.d), adj = c.on(r, 'ADJ').filter((q) => q.status === 'APPROVED' || q.status === 'PENDING');
        if (r.nt || r.st === 'LEAVE') return null;
        const kind = m && m.st === 'MISS_IN' ? 'IN' : m && m.st === 'MISS_OUT' ? 'OUT' : m && m.st === 'NO_PUNCH' && r.adj ? 'BOTH' : r.inc || (r.type !== 'WORK' && (r.in == null) !== (r.out == null) ? 'ONE' : m && m.st === 'OFF_PARTIAL' ? 'ONE' : '');
        if (!kind) return null;
        const open = r.inc || (r.in == null) !== (r.out == null);
        const fix = !open ? 'DONE' : adj.some((q) => q.status === 'PENDING') ? 'PEND' : 'OPEN';
        return c.day(r, {
          plan: plan(r), kind: DEF[4].tags[kind], kindCls: kind === 'ONE' ? 'off' : 'orange', scan: m ? [m.in, m.out].filter((x) => x != null).map(ck).join(' / ') : '',
          fix: DEF[4].tags[fix], fixCls: { DONE: 'ok', PEND: 'warn', OPEN: 'bad' }[fix], req: adj.map((q) => q.id).join(', '), absent: r.absent, tags: [kind, fix],
        });
      }).filter(Boolean),
      sumCols: [...EMP, N('n', 'ลืมรวม (ครั้ง)'), N('nin', 'ไม่ลงเข้า (ครั้ง)'), N('nout', 'ไม่ลงออก (ครั้ง)'), N('nboth', 'ไม่ลงทั้งคู่ (ครั้ง)'), N('none', 'วันหยุดสแกนครั้งเดียว'), N('done', 'แก้ไขแล้ว (ครั้ง)'), N('open', 'ยังไม่แก้ / รออนุมัติ (ครั้ง)'), N('absent', 'หักขาด (วัน)')],
      sum: (rows, c) => byEmp(rows, c, (l) => { const n = (t) => l.filter((r) => r.tags.includes(t)).length; return { n: l.length, nin: n('IN'), nout: n('OUT'), nboth: n('BOTH'), none: n('ONE'), done: n('DONE'), open: n('OPEN') + n('PEND'), absent: add(l, 'absent') }; }),
      kpi: (rows) => { const n = (t) => rows.filter((r) => r.tags.includes(t)).length; return [['ลืมบันทึกเวลา', rows.length, 'ครั้ง'], ['ไม่ลงเวลาเข้า', n('IN'), 'ครั้ง'], ['ไม่ลงเวลาออก', n('OUT'), 'ครั้ง'], ['แก้ไขแล้ว', n('DONE'), 'ครั้ง'], ['ยังไม่แก้ / รออนุมัติ', n('OPEN') + n('PEND'), 'ครั้ง']]; },
    },
    {
      key: 'ot', no: '06', th: 'การทำงานล่วงเวลา (OT)', desc: 'ชั่วโมง OT แยกตามอัตรา จำนวนเงิน และผู้อนุมัติ', pay: true,
      tags: { WORK: 'OT วันทำงาน', OFF: 'วันหยุดประจำสัปดาห์', HOLIDAY: 'วันหยุดนักขัตฤกษ์' },
      cols: [...EMP, DAY, C('type', 'ประเภทวัน'), C('time', 'เวลาที่ขอ'), C('in', 'เข้าจริง'), C('out', 'ออกจริง'), ...otCols, N('ot', 'รวม (ชม.)'), N('baht', 'จำนวนเงิน (บาท)', { pay: true }), C('by', 'ผู้อนุมัติ'), C('req', 'เลขที่คำขอ')],
      detail: (c) => c.rows.filter(otMin).map((r) => {
        const q = c.on(r, 'OT').filter((x) => x.status === 'APPROVED');
        return c.day(r, setOt({ type: E.DAY_TYPE[r.type], time: q.map((x) => `${hm(x.otStart)}–${hm(x.otEnd)}`).join(', '), baht: c.money ? c.pay(r) : 0, by: uniq(q.map((x) => x.decidedBy)), req: q.map((x) => x.id).join(', '), tags: [r.type] }, r));
      }),
      sumCols: [...EMP, N('n', 'จำนวนวัน'), ...otCols, N('ot', 'รวม (ชม.)'), N('baht', 'จำนวนเงิน (บาท)', { pay: true })],
      sum: (rows, c) => byEmp(rows, c, (l) => ({ n: l.length, ...Object.fromEntries([...OT.map(([k]) => k), 'ot', 'baht'].map((k) => [k, add(l, k)])) })),
      kpi: (rows, c) => [['OT รวม', add(rows, 'ot'), 'ชม.'], ['พนักงานที่ทำ OT', new Set(rows.map((r) => r.e)).size, 'คน'], ...(c.money ? [['จำนวนเงิน', add(rows, 'baht'), 'บาท']] : [])],
      note: 'จำนวนเงินคิดจากอัตราต่อชั่วโมงชุดเดียวกับหน้าคำนวณเงินเดือน ปัดเศษทีละวัน ยอดรวมจึงอาจต่างจากสลิปเล็กน้อย',
    },
    {
      key: 'holiday', no: '07', th: 'การทำงานในวันหยุด', desc: 'วันหยุดประจำสัปดาห์และนักขัตฤกษ์ที่มีการมาทำงานจริง', pay: true,
      tags: { OFF: 'วันหยุดประจำสัปดาห์', HOLIDAY: 'วันหยุดนักขัตฤกษ์', NOREQ: 'ยังไม่ได้นับชั่วโมง' },
      cols: [...EMP, DAY, C('type', 'ประเภทวันหยุด'), C('hol', 'ชื่อวันหยุด'), C('in', 'เข้าจริง'), C('out', 'ออกจริง'), N('stay', 'อยู่จริง (ชม.)'), ...otCols, N('ot', 'ชม.ที่คิดให้'), N('baht', 'จำนวนเงิน (บาท)', { pay: true }), C('by', 'ผู้อนุมัติ'), C('res', 'ผล', { t: 'p' })],
      detail: (c) => c.rows.filter((r) => (r.type === 'OFF' || r.type === 'HOLIDAY') && (r.in != null || r.out != null)).map((r) => {
        const q = c.on(r, 'OT'), ok = q.filter((x) => x.status === 'APPROVED'), both = r.in != null && r.out != null, n = otMin(r);
        const res = n ? 'คิดชั่วโมงแล้ว' : !both ? 'สแกนครั้งเดียว' : ok.length ? 'เวลาไม่ถึงเกณฑ์' : q.some((x) => x.status === 'PENDING') ? 'คำขอ OT รออนุมัติ' : 'ไม่มีคำขอ OT ที่อนุมัติ';
        return c.day(r, setOt({ type: E.DAY_TYPE[r.type], hol: r.type === 'HOLIDAY' ? E.holName(c.ix, c.ix.emps[r.e], r.d) : '', stay: both ? h(r.out - r.in) : 0, baht: c.money ? c.pay(r) : 0, by: uniq(ok.map((x) => x.decidedBy)), res, resCls: n ? 'ok' : 'warn', tags: [r.type].concat(n ? [] : 'NOREQ') }, r));
      }),
      sumCols: [...EMP, N('nOff', 'วันหยุดประจำสัปดาห์ (วัน)'), N('nHol', 'นักขัตฤกษ์ (วัน)'), N('stay', 'อยู่จริง (ชม.)'), N('ot', 'ชม.ที่คิดให้'), N('baht', 'จำนวนเงิน (บาท)', { pay: true })],
      sum: (rows, c) => byEmp(rows, c, (l) => ({ nOff: l.filter((r) => r.tags[0] === 'OFF').length, nHol: l.filter((r) => r.tags[0] === 'HOLIDAY').length, stay: add(l, 'stay'), ot: add(l, 'ot'), baht: add(l, 'baht') })),
      kpi: (rows) => [['มาทำงานวันหยุด', rows.length, 'ครั้ง'], ['พนักงาน', new Set(rows.map((r) => r.e)).size, 'คน'], ['อยู่จริง', add(rows, 'stay'), 'ชม.'], ['ชั่วโมงที่คิดให้', add(rows, 'ot'), 'ชม.'], ['ยังไม่ได้นับชั่วโมง', rows.filter((r) => r.tags.includes('NOREQ')).length, 'ครั้ง']],
      note: 'อยู่จริง = เวลาออกลบเวลาเข้า ยังไม่หักพัก · ชม.ที่คิดให้ = ชั่วโมงตามคำขอ OT ที่อนุมัติหลังหักพักและปัดเศษ',
    },
    {
      key: 'leave', no: '08', th: 'การลา', desc: 'ลาป่วย ลากิจ พักร้อน ลาคลอด และการลาอื่น แยกตามประเภท',
      tags: { APPROVED: 'อนุมัติ', PENDING: 'รออนุมัติ', REJECTED: 'ไม่อนุมัติ', CANCELLED: 'ยกเลิก' }, tag0: 'APPROVED',
      cols: [...EMP, C('type', 'ประเภทการลา'), C('d', 'ตั้งแต่วันที่', { t: 'd' }), C('to', 'ถึงวันที่', { t: 'd' }), C('part', 'ช่วง'), N('days', 'ตามใบลา (วัน)'), N('inDays', 'ในช่วงรายงาน (วัน)'), C('st', 'สถานะ', { t: 'p' }), C('by', 'ผู้พิจารณา'), C('reason', 'เหตุผล'), C('id', 'เลขที่คำขอ')],
      detail: (c) => c.s.requests.filter((r) => r.kind === 'LEAVE' && c.okEmp(r.e) && E.reqDates(r).some(c.inDays)).map((r) => {
        const ds = E.reqDates(r), many = ds.length > 1, m = E.REQ_STATUS[r.status] || { label: r.status, cls: 'off' };
        const a = r.date > c.from ? r.date : c.from, end = ds[ds.length - 1], b = end < c.to ? end : c.to;
        const cut = a === r.date && b === end ? r : Object.assign({}, r, { date: a, dateTo: b, part: 'FULL' });
        return Object.assign(c.base(r.e), {
          type: (c.ix.leaveTypes[r.leaveType] || {}).name || r.leaveType, lt: r.leaveType, d: r.date, to: end,
          part: many ? 'เต็มวัน' : r.part === 'HOUR' ? `${r.lvStart}–${r.lvEnd}` : E.LEAVE_PART[r.part || 'FULL'], days: U.r2(E.leaveDays(c.s, r, c.ix)), inDays: U.r2(E.leaveDays(c.s, cut, c.ix)),
          st: m.label, stCls: m.cls, by: r.status === 'PENDING' ? '' : r.decidedBy || '', reason: r.reason || '', id: r.id, tags: [r.status],
        });
      }),
      sumCols: (c) => [...EMP, ...c.s.leaveTypes.map((l) => N('t_' + l.code, `${l.name} (วัน)`)), N('total', 'รวมลา (วัน)')],
      sum: (rows, c) => byEmp(rows, c, (l) => { const o = { total: add(l, 'inDays') }; c.s.leaveTypes.forEach((t) => (o['t_' + t.code] = add(l.filter((r) => r.lt === t.code), 'inDays'))); return o; }),
      kpi: (rows, c) => [['ใบลา', rows.length, 'ใบ'], ['พนักงาน', new Set(rows.map((r) => r.e)).size, 'คน'], ...c.s.leaveTypes.map((t) => [t.name, add(rows.filter((r) => r.lt === t.code), 'inDays'), 'วัน']).filter((k) => k[1])],
      note: 'ลาประเภทที่นับตามปฏิทิน เช่น ลาคลอด นับรวมวันหยุดด้วย จำนวนวันจึงมากกว่าวันลาที่หักจากวันทำงานในรายงาน 02',
    },
    {
      key: 'adjust', no: '09', th: 'การแก้ไขเวลา', desc: 'รายการแก้เวลา ผู้ขอ ผู้อนุมัติ และประวัติการเปลี่ยนแปลง',
      tags: { APPROVED: 'อนุมัติ', PENDING: 'รออนุมัติ', REJECTED: 'ไม่อนุมัติ', CANCELLED: 'ยกเลิก' },
      cols: [C('id', 'เลขที่คำขอ'), ...EMP, DAY, C('old', 'เวลาเดิม (สแกน)'), C('new', 'เวลาที่ขอแก้'), C('reason', 'เหตุผล'), C('who', 'ผู้ร้องขอ'), C('at', 'ขอเมื่อ'), C('st', 'สถานะ', { t: 'p' }), C('by', 'ผู้พิจารณา'), C('when', 'พิจารณาเมื่อ'), C('hist', 'ประวัติการเปลี่ยนแปลง')],
      detail: (c) => c.s.requests.filter((r) => r.kind === 'ADJ' && c.inDays(r.date) && c.okEmp(r.e)).map((r) => {
        const m = c.raw.get(r.e + '|' + r.date), st = E.REQ_STATUS[r.status] || { label: r.status, cls: 'off' }, am = r.amend || r.amendApproved;
        const pair = (a, b) => `${a || '--:--'} – ${b || '--:--'}`;
        const hist = [
          r.amendOf && `แก้จาก ${r.amendOf}${r.amendReason ? ` (${r.amendReason})` : ''}`, r.replacedBy && `ถูกแทนด้วย ${r.replacedBy}`,
          am && `ขอ${am.type === 'CANCEL' ? 'ยกเลิก' : 'แก้ไข'}ภายหลัง: ${(E.REQ_STATUS[am.status] || { label: am.status || '' }).label}`, r.decideNote && `หมายเหตุ: ${r.decideNote}`,
        ].filter(Boolean).join(' · ');
        return Object.assign(c.base(r.e), {
          id: r.id, d: r.date, old: m ? pair(ck(m.in), ck(m.out)) : '', new: pair(hm(r.adjIn), hm(r.adjOut)), reason: r.reason || '', who: r.src === 'app' ? 'พนักงาน (แอพ)' : r.createdBy || '', at: U.fmtStamp(r.createdAt),
          st: st.label, stCls: st.cls, by: r.status === 'PENDING' ? '' : r.decidedBy || '', when: r.status === 'PENDING' ? '' : U.fmtStamp(r.decidedAt), hist, tags: [r.status],
        });
      }),
      sumCols: [...EMP, N('n', 'ขอแก้ (ครั้ง)'), N('ok', 'อนุมัติ'), N('pend', 'รออนุมัติ'), N('no', 'ไม่อนุมัติ'), N('off', 'ยกเลิก')],
      sum: (rows, c) => byEmp(rows, c, (l) => { const n = (t) => l.filter((r) => r.tags[0] === t).length; return { n: l.length, ok: n('APPROVED'), pend: n('PENDING'), no: n('REJECTED'), off: n('CANCELLED') }; }),
      kpi: (rows) => { const n = (t) => rows.filter((r) => r.tags[0] === t).length; return [['ขอแก้เวลา', rows.length, 'รายการ'], ['พนักงาน', new Set(rows.map((r) => r.e)).size, 'คน'], ['อนุมัติ', n('APPROVED'), 'รายการ'], ['รออนุมัติ', n('PENDING'), 'รายการ']]; },
      note: 'เวลาเดิมคือเวลาที่สแกนไว้จริง ระบบไม่ลบเวลาสแกนเมื่อมีการแก้ไข',
    },
    {
      key: 'shift', no: '10', th: 'เปรียบเทียบกะการทำงาน', desc: 'เวลาตามกะเทียบกับเวลาทำงานจริง และการเปลี่ยนกะ',
      tags: { DIFF: 'เฉพาะวันที่ไม่ตรงกะ', CHANGE: 'เฉพาะวันที่เปลี่ยนกะ' },
      cols: [...EMP, DAY, C('shift', 'กะ'), C('plan', 'เวลากะ'), C('in', 'เข้าจริง'), C('out', 'ออกจริง'), N('dIn', 'เข้าก่อน(-) / หลัง(+) นาที', { sum: false }), N('dOut', 'ออกก่อน(-) / หลัง(+) นาที', { sum: false }), N('planH', 'ชม.ตามกะ'), N('work', 'ชม.ทำงานจริง'), N('diff', 'ต่าง (ชม.)'), C('st', 'สถานะ', { t: 'p' }), C('chg', 'การเปลี่ยนกะ')],
      detail: (c) => c.rows.map((r) => {
        const q = c.on(r, 'SHIFT').filter((x) => x.status === 'APPROVED' || x.status === 'PENDING');
        if (r.type !== 'WORK' && !q.length) return null;
        const p = r.type === 'WORK' ? E.plan(c.ix.shifts[r.code], r.d) : null;
        const planH = p ? h(p.pe - p.ps - (p.bs != null ? p.be - p.bs : 0)) : 0, work = h(r.work);
        const chg = q.map((x) => { const old = (x.prev && x.prev[r.d]) || ''; return `${old ? old + ' → ' : 'เป็น '}${r.d === x.date ? x.shift : x.shift2} (${x.id} ${E.REQ_STATUS[x.status].label})`; }).join(', ');
        const off = r.late || r.early || r.absent || r.inc || r.leave;
        return c.day(r, { plan: plan(r), dIn: p && r.in != null ? r.in - r.ps : '', dOut: p && r.out != null ? r.out - r.pe : '', planH, work, diff: r.nt ? 0 : Math.round((work - planH) * 1e4) / 1e4, chg, tags: [off && 'DIFF', q.length && 'CHANGE'].filter(Boolean), ...status(r) });
      }).filter(Boolean),
      sumCols: [...EMP, N('n', 'วันตามกะ'), N('planH', 'ชม.ตามกะ'), N('work', 'ชม.ทำงานจริง'), N('diff', 'ต่าง (ชม.)'), N('off', 'วันที่ไม่ตรงกะ'), N('chg', 'เปลี่ยนกะ (วัน)')],
      sum: (rows, c) => byEmp(rows, c, (l) => ({ n: l.filter((r) => r.planH).length, planH: add(l, 'planH'), work: add(l, 'work'), diff: add(l, 'diff'), off: l.filter((r) => r.tags.includes('DIFF')).length, chg: l.filter((r) => r.tags.includes('CHANGE')).length })),
      kpi: (rows) => [['ชั่วโมงตามกะ', add(rows, 'planH'), 'ชม.'], ['ชั่วโมงทำงานจริง', add(rows, 'work'), 'ชม.'], ['วันที่ไม่ตรงกะ', rows.filter((r) => r.tags.includes('DIFF')).length, 'รายการ'], ['เปลี่ยนกะ', rows.filter((r) => r.tags.includes('CHANGE')).length, 'รายการ']],
      note: 'ชม.ทำงานจริงนับเฉพาะเวลาที่อยู่ในกะ ไม่รวม OT · วันลาและวันขาดนับเป็นชั่วโมงที่ต่างจากกะด้วย',
    },
  ]);
  AR.def = (key) => DEF.find((x) => x.key === key) || DEF[0];

  AR.build = (s, pk, o) => {
    const def = AR.def(o.key), c = context(s, pk, o), mode = o.mode === 'sum' && def.sum ? 'sum' : 'detail';
    let rows = def.detail(c);
    const tag = def.tags && o.tag !== 'ALL' ? o.tag || def.tag0 || '' : '';
    if (tag) rows = rows.filter((r) => r.tags.includes(tag));
    const kpi = def.kpi(rows, c);
    let cols = def.cols;
    if (mode === 'sum') {
      rows = def.sum(rows, c);
      cols = typeof def.sumCols === 'function' ? def.sumCols(c) : def.sumCols;
    }
    const cmp = (a, b) => String(a.code).localeCompare(String(b.code)) || String(a.d || '').localeCompare(String(b.d || ''));
    return { def, mode, tag, cols: cols.filter((x) => !x.pay || c.money), rows: rows.sort(cmp), kpi, note: def.note || '', from: c.from, to: c.to };
  };
})(typeof window !== 'undefined' ? window : globalThis);
