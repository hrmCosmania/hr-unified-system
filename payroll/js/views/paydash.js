/* Dashboard เงินเดือน — ตัวเลขทั้งหมดจาก PL.Insight (ทะเบียนเงินเดือนที่คำนวณแล้ว)
 * ส่วนบน: การ์ดสรุป แนวโน้ม แผนก การกระจายเงินเดือน รายการหัก Top 5 และสถานะงวด · ส่วนล่าง (พับไว้): OT ส่วนประกอบต้นทุน ตารางแผนก ประเด็นที่ต้องดู */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, UI = PL.UI, Store = PL.Store;
  PL.Views = PL.Views || {};
  const esc = U.esc;
  const baht = (v) => U.num(v);
  const short = (v) => (Math.abs(v) >= 1e6 ? U.num(v / 1e6, 2) + ' ลบ.' : Math.abs(v) >= 1e4 ? U.num(v / 1e3) + 'k' : U.num(v));
  const pct = (v) => U.num(v, 1) + '%';

  // เพดานแกนที่หาร 5 ช่องได้เลขกลม และเหลือที่ให้ป้ายค่าล่าสุด
  const niceMax = (v) => {
    const step = 10 ** Math.floor(Math.log10(v / 5 || 1));
    return Math.ceil((v * 1.15) / 5 / step) * step * 5 || 5;
  };
  // ส่วนต่างจากงวดก่อน (ต้นทุน/OT ขึ้น = ควรดู จึงใช้สีเตือนเฉพาะตัวเลขต้นทุน)
  const delta = (now, prev) => {
    if (prev == null) return '';
    const d = now - prev;
    if (Math.abs(d) < 0.5) return 'เท่างวดก่อน';
    return `${d > 0 ? '▲' : '▼'} ${short(Math.abs(d))}${prev ? ` (${pct((Math.abs(d) / prev) * 100)})` : ''} จากงวดก่อน`;
  };
  const tile = (label, val, sub, cls = '') => `<div class="mini ${cls}"><div class="m-label">${label}</div><div class="m-val">${val}</div>${sub ? `<div class="m-sub">${sub}</div>` : ''}</div>`;

  /* ---------- ส่วนบนตามแบบ ---------- */
  const st = { all: false, dept: '', months: 3, more: false };
  const COLORS = ['#00789c', '#12b3c4', '#3b66d9', '#b283f2'], OTHER = '#b6c3d0'; // ผ่านการตรวจตาบอดสีแล้ว (4 แผนกแรก + อื่น ๆ)
  const mil = (v) => (Math.abs(v) >= 1e6 ? `฿ ${U.num(v / 1e6, 2)}M` : Math.abs(v) >= 1e3 ? `฿ ${U.num(v / 1e3, 1)}K` : `฿ ${U.num(v)}`);
  const note = (a) => { const x = a.filter(Boolean).join(' · '); return x ? `<div class="pdx-note">${x}</div>` : ''; };
  const co = () => (PL.Co ? PL.Co.code() : '');
  // ▲▼ เทียบงวดก่อน
  const change = (now, prev) => {
    if (prev == null || now == null || !prev) return '<span class="pdx-ch flat">—</span>';
    const d = ((now - prev) / Math.abs(prev)) * 100;
    if (Math.abs(d) < 0.05) return '<span class="pdx-ch flat">—</span>';
    return `<span class="pdx-ch ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲ +' : '▼ −'}${pct(Math.abs(d))}</span>`;
  };
  const kpi = (tone, icon, label, val, side, sub) => `<div class="pdx-kpi ${tone}"><span class="k-ic">${UI.icon(icon, 34)}</span><div class="k-body"><div class="k-label">${label}</div><div class="k-row"><span class="k-val">${val}</span>${side}</div><div class="k-sub">${sub}</div></div></div>`;
  const panel = (cls, icon, title, body, right = '') => `<section class="card pdx-card ${cls}"><div class="card-head"><h3>${UI.icon(icon, 22)} ${title}</h3><span class="spacer"></span>${right}</div>${body}</section>`;

  // แท่ง = เงินเดือนสุทธิ (มีแกน) · เส้นจำนวนคนอยู่แถบบนแยกจากแกนเงิน และมีตัวเลขกำกับทุกจุด
  const trendSVG = (T) => {
    const w = 660, h = 300, pl = 58, pr = 12, top = 92, base = h - 30, n = T.length, slot = (w - pl - pr) / n;
    const hi = niceMax(Math.max(...T.map((t) => t.net))), Y = (v) => base - (Math.max(0, v) / hi) * (base - top), X = (i) => pl + slot * (i + 0.5);
    const ns = T.map((t) => t.n), lo = Math.min(...ns), span = Math.max(...ns) - lo, HY = (v) => (span ? 56 - ((v - lo) / span) * 22 : 45);
    const bw = Math.min(110, slot * 0.56), fs = n > 8 ? 11 : 13.5;
    let grid = '';
    for (let i = 0; i <= 5; i++) { const v = (hi * i) / 5; grid += `<line x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${pl - 9}" y="${Y(v) + 4}" text-anchor="end" class="ax">${axis(v)}</text>`; }
    const bars = T.map((t, i) => {
      const y = Y(t.net), rr = Math.min(4, base - y), x = X(i) - bw / 2;
      const tip = `${U.fmtPeriod(t.pk)}${t.status === 'APPROVED' ? '' : ' (ฉบับร่าง)'}: สุทธิ ${baht(t.net)} บาท · ${U.num(t.n)} คน`;
      return `<g><title>${tip}</title><rect x="${pl + slot * i}" y="20" width="${slot}" height="${base - 20}" fill="transparent"/><path d="M${x},${base}V${y + rr}q0,${-rr} ${rr},${-rr}H${x + bw - rr}q${rr},0 ${rr},${rr}V${base}Z" class="b ${t.status === 'APPROVED' ? '' : 'draft'}"/>
        <text x="${X(i)}" y="${y - 7}" text-anchor="middle" class="v" style="font-size:${fs}px">${n > 8 ? U.num(t.net / 1e6, 2) + 'M' : mil(t.net)}</text><text x="${X(i)}" y="${h - 9}" text-anchor="middle" class="ax">${n > 8 ? U.fmtPeriodShort(t.pk).split(' ')[0] : U.fmtPeriodShort(t.pk)}</text></g>`;
    }).join('');
    const line = n > 1 ? `<path class="l" d="${T.map((t, i) => `${i ? 'L' : 'M'}${X(i)},${HY(t.n)}`).join(' ')}"/>` : '';
    const dots = T.map((t, i) => `<circle cx="${X(i)}" cy="${HY(t.n)}" r="5" class="d"/><text x="${X(i)}" y="${HY(t.n) - 12}" text-anchor="middle" class="v" style="font-size:${fs}px">${U.num(t.n)}</text>`).join('');
    return `<div class="pdx-legend"><span><i style="background:${COLORS[0]}"></i>เงินเดือนสุทธิ (Net Pay)</span><span><i style="background:${COLORS[1]}"></i>จำนวนคน (Headcount)</span></div><svg class="pdx-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="เงินเดือนสุทธิและจำนวนคนรายงวด">${grid}${bars}${line}${dots}</svg>`;
  };
  const axis = (v) => (v >= 1e6 ? `฿ ${U.num(v / 1e6, v % 1e6 ? 1 : 0)}M` : v >= 1e3 ? `฿ ${U.num(v / 1e3)}K` : `฿ ${U.num(v)}`);

  // 4 แผนกที่ยอดสุทธิสูงสุด + อื่น ๆ · เลือกแผนกแล้วสีเดิมไม่เปลี่ยน แผนกอื่นจางลง
  const donut = (D) => {
    const total = U.sum(D.deptAll, (d) => Math.max(0, d.net)) || 1, head = D.deptAll.slice(0, 4), rest = D.deptAll.slice(4);
    const segs = head.map((d, i) => ({ label: d.dept, value: d.net, color: COLORS[i], on: !st.dept || st.dept === d.dept }));
    if (rest.length) segs.push({ label: `อื่น ๆ (${rest.length} แผนก)`, value: U.sum(rest, (d) => d.net), color: OTHER, on: !st.dept || rest.some((d) => d.dept === st.dept) });
    const R = 78, C = 2 * Math.PI * R, gap = segs.length > 1 ? 2.5 : 0;
    let off = 0;
    const arcs = segs.map((x) => {
      const len = (Math.max(0, x.value) / total) * C, a = `<circle cx="100" cy="100" r="${R}" fill="none" stroke="${x.color}" stroke-width="30" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}" opacity="${x.on ? 1 : 0.22}"><title>${esc(x.label)}: ${baht(x.value)} บาท (${pct((x.value / total) * 100)})</title></circle>`;
      off += len;
      return a;
    }).join('');
    return `<div class="pdx-donut"><svg viewBox="0 0 200 200" role="img" aria-label="สัดส่วนเงินเดือนสุทธิตามแผนก"><g transform="rotate(-90 100 100)">${arcs}</g><text x="100" y="102" text-anchor="middle" class="dv">${mil(D.now.net)}</text><text x="100" y="121" text-anchor="middle" class="ds">${st.dept ? pct((D.now.net / total) * 100) + ' ของทั้งหมด' : 'Total Net Pay'}</text></svg>
      <ul>${segs.map((x) => `<li class="${x.on ? '' : 'dim'}" title="${baht(x.value)} บาท"><i style="background:${x.color}"></i><span>${esc(x.label)}</span><b>${pct((x.value / total) * 100)}</b></li>`).join('')}</ul></div>`;
  };

  const BAND = ['< 12K', '12–15K', '15–20K', '20–30K', '30–50K', '≥ 50K'];
  const distSVG = (D) => {
    if (!D.monthlyN) return UI.empty('ไม่มีพนักงานรายเดือนในมุมมองนี้');
    const w = 380, h = 300, pl = 40, pr = 4, top = 26, base = h - 30, P = D.bands.map((b) => (b.value / D.monthlyN) * 100);
    const hi = Math.max(10, Math.ceil((Math.max(...P) * 1.05) / 10) * 10), step = hi > 50 ? 20 : 10, Y = (v) => base - (v / hi) * (base - top), slot = (w - pl - pr) / P.length, bw = slot * 0.66;
    let grid = '';
    for (let v = 0; v <= hi; v += step) grid += `<line x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${pl - 7}" y="${Y(v) + 4}" text-anchor="end" class="ax">${v}%</text>`;
    return `<svg class="pdx-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="การกระจายฐานเงินเดือนพนักงานรายเดือน">${grid}${P.map((v, i) => {
      const y = Y(v), rr = Math.min(4, base - y), cx = pl + slot * (i + 0.5), x = cx - bw / 2;
      return `<g><title>${esc(D.bands[i].label)} บาท: ${U.num(D.bands[i].value)} คน (${pct(v)})</title><rect x="${cx - slot / 2}" y="${top}" width="${slot}" height="${base - top}" fill="transparent"/>${v ? `<path d="M${x},${base}V${y + rr}q0,${-rr} ${rr},${-rr}H${x + bw - rr}q${rr},0 ${rr},${rr}V${base}Z" class="b"/>` : ''}<text x="${cx}" y="${y - 7}" text-anchor="middle" class="v" style="font-size:12.5px">${pct(v)}</text><text x="${cx}" y="${h - 9}" text-anchor="middle" class="ax">${BAND[i]}</text></g>`;
    }).join('')}</svg>`;
  };

  // สถานะงวด: ระบบไม่รู้ว่าธนาคารโอนแล้วหรือยัง จึงบอกแค่ว่าถึงวันจ่ายแล้ว
  const statusHTML = (ps, run) => {
    const due = ps.approved && run.payDate && run.payDate <= U.todayStr();
    const steps = [['ข้อมูลเวลาพร้อม', 'Data Ready', ps.timeReady || ps.approved], ['คำนวณแล้ว', 'Calculation Complete', ps.approved || (!ps.stale && ps.timeReady)], ['อนุมัติแล้ว', 'Review Approved', ps.approved], ['ถึงวันจ่าย', 'Payment Date', due]];
    const pay = `วันที่จ่ายเงิน : ${U.fmtDate(run.payDate) || '-'}`;
    const [cls, icon, title, sub] = ps.approved ? ['ok', 'check', 'ปิดรอบเงินเดือนเรียบร้อยแล้ว', pay]
      : ps.key === 'STALE' ? ['warn', 'alert', 'ข้อมูลเปลี่ยน ต้องคำนวณใหม่', '<a href="#/payroll">ไปหน้าคำนวณเงินเดือน</a>']
      : ps.key === 'NOTIME' ? ['warn', 'alert', 'ยังไม่ได้รับผลบันทึกเวลาล่าสุด', '<a href="#/export">ไปส่งผลบันทึกเวลา</a>']
      : ['warn', 'timer', 'รออนุมัติปิดงวด', `${pay} · <a href="#/payroll">ไปอนุมัติ</a>`];
    return `<ol class="pdx-steps">${steps.map(([th, en, ok], i) => `<li class="${ok ? 'done' : ''}"><span class="s-dot">${ok ? UI.icon('check', 17) : i + 1}</span><b>${th}</b><small>${en}</small></li>`).join('')}</ol>
      <div class="pdx-state ${cls}"><span class="s-ic">${UI.icon(icon, 24)}</span><div><b>${title}</b><div>${sub}</div></div></div>`;
  };

  const periodOptions = (pk) => [...new Set([...Object.keys(Store.s.pay.runs), pk])].sort().reverse().map((k) => `<option value="${k}" ${k === pk ? 'selected' : ''}>${U.fmtPeriodShort(k)}</option>`).join('');
  const header = (pk, D) => {
    const R = Store.range(), c = co(), depts = D ? D.deptAll.map((d) => d.dept) : [];
    if (st.dept && !depts.includes(st.dept)) depts.push(st.dept);
    const list = (g.HRUCompany && c ? g.HRUCompany.list : []).map((x) => x.c);
    return `<header class="pdx-head"><div class="pdx-title"><span class="pdx-logo">${UI.icon('wallet', 58)}</span><div><div class="t-k">PAYROLL ANALYTICS</div><h1>Payroll Dashboard</h1><div class="t-s">Insight. Control. Confidence.</div></div></div>
      <div class="pdx-filters">
        ${list.length ? `<label>${UI.icon('database', 18)}<select data-f="co" aria-label="บริษัท"><option value="">ทุกบริษัท</option>${list.map((x) => `<option value="${x}" ${!st.all && x === c ? 'selected' : ''}>${x}</option>`).join('')}</select></label>` : ''}
        <div class="f-pk"><label>${UI.icon('calendar', 18)}<select data-f="pk" aria-label="งวดเงินเดือน">${periodOptions(pk)}</select></label><small>${U.fmtDate(R.start)} – ${U.fmtDate(R.end)}</small></div>
        <label><select data-f="dept" aria-label="แผนก"><option value="">ทุกแผนก</option>${depts.map((d) => `<option ${d === st.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></label>
      </div></header>`;
  };
  const top = (D, ps) => {
    const { now, prev } = D, active = now.n - D.left.length, ot = D.onTime, T = D.trend.slice(-st.months);
    const vs = (v) => (v == null ? 'ยังไม่มีงวดก่อนให้เทียบ' : `งวดก่อน : ฿ ${baht(v)}`);
    const ded = D.ded.filter((x) => x.key !== 'pvd' || x.value || x.prev), none = (x) => !x.value && !x.prev;
    return `<div class="pdx-kpis">
        ${kpi('blue', 'wallet', 'Total Net Pay', `฿ ${baht(now.net)}`, change(now.net, prev && prev.net), `ยอดสุทธิหลังหัก · ${vs(prev && prev.net)}`)}
        ${kpi('teal', 'users', 'Total Employees', `${U.num(now.n)} <small>คน</small>`, now.n ? `<b class="k-pct">${pct((active / now.n) * 100)}</b>` : '', `ทำงานอยู่ ${U.num(active)} | ลาออกในงวด ${U.num(D.left.length)}`)}
        ${kpi('orange', 'banknote', 'Average Salary', D.avgSalary == null ? '—' : `฿ ${baht(D.avgSalary)}`, change(D.avgSalary, D.prevAvgSalary), D.prevAvgSalary == null ? `ฐานเงินเดือนพนักงานรายเดือน ${U.num(D.monthlyN)} คน` : vs(D.prevAvgSalary))}
        ${kpi('purple', 'calendar', 'On-Time Payment', ot.pct == null ? '—' : pct(ot.pct).replace(/\.0%$/, '%'), '', ot.pct == null ? 'ยังไม่มีงวดที่ปิด' : `ปิดงวดทันวันจ่าย ${ot.ok} จาก ${ot.n} งวด`)}
      </div>
      <div class="pdx-row r1">
        ${panel('', 'chart', 'Payroll Trend', trendSVG(T) + note([D.trend.length < st.months && `ในระบบมีเงินเดือน ${D.trend.length} งวด`, T.some((t) => t.status !== 'APPROVED') && 'แท่งสีจาง = ยังไม่ปิดงวด']), UI.seg('months', [3, 6, 12].map((m) => ({ key: String(m), label: `${m} เดือน` })), String(st.months)))}
        ${panel('', 'users', 'Payroll by Department', donut(D))}
        ${panel('', 'bars', 'Salary Distribution', distSVG(D) + `<div class="pdx-note">พนักงานรายเดือน ${U.num(D.monthlyN)} คน · ค่ากลาง ${baht(D.median)} บาท</div>`)}
      </div>
      <div class="pdx-row r2">
        ${panel('', 'list', 'รายการหักเงินเดือนหลัก', `<div class="tbl-wrap"><table class="pdx-tbl"><thead><tr><th>รายการ</th><th class="r">ยอดรวม (฿)</th><th class="r">สัดส่วน (%)</th><th class="c">เปรียบเทียบเดือนก่อน</th></tr></thead><tbody>${ded.map((x) => `<tr class="${x.key}"><td>${x.label}</td><td class="r">${none(x) ? '–' : baht(x.value)}</td><td class="r">${none(x) ? '–' : pct(x.pct)}</td><td class="c">${change(x.value, x.prev)}</td></tr>`).join('')}</tbody></table></div>`, '<a class="link" href="#/payreports">ดูรายละเอียด →</a>')}
        ${panel('', 'chart', 'Top 5 เงินเดือนสูงสุด', D.topSalary.length ? `<div class="tbl-wrap"><table class="pdx-tbl"><thead><tr><th>ลำดับ</th><th>พนักงาน</th><th class="r">เงินเดือน (฿)</th></tr></thead><tbody>${D.topSalary.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.code)}</td><td class="r">${baht(r.salary)}</td></tr>`).join('')}</tbody></table></div>` : UI.empty('ไม่มีพนักงานรายเดือน'))}
        ${panel('', 'checkCircle', 'Payroll Status', statusHTML(ps, D.run))}
      </div>`;
  };
  if (g.HRUCompany && g.HRUCompany.onChange) g.HRUCompany.onChange(() => Object.assign(st, { all: false, dept: '' }));

  const card = (span, icon, title, body, note = '') => `<div class="card span-${span}"><div class="card-head"><h3>${UI.icon(icon, 18)} ${title}</h3>${note ? `<span class="spacer"></span><span class="muted" style="font-size:12px">${note}</span>` : ''}</div>${body}</div>`;
  const who = (r) => `<div class="emp-name nowrap">${esc(r.name)}</div><div class="emp-code">${esc(r.code)} · ${esc(r.dept)}</div>`;

  PL.Views.paydash = {
    render(el) {
      const s = Store.s, pk = Store.pk, ps = PL.Payroll.status(s, pk);
      const D = PL.Insight.data(s, pk, { all: st.all, dept: st.dept });
      el.classList.add('pdx');
      el.addEventListener('change', (e) => {
        const f = e.target.dataset.f, v = e.target.value;
        if (f === 'dept') st.dept = v;
        else if (f === 'pk') { s.settings.period = v; Store.save(); }
        else if (f === 'co') {
          st.all = !v;
          st.dept = '';
          if (v && v !== co()) return g.HRUCompany.set(v); // เปลี่ยนบริษัททั้งแอป (เหมือนป้ายบริษัทด้านบน) แล้ววาดหน้าใหม่เอง
        } else return;
        PL.App.rerender();
      });
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-seg="months"] [data-v]');
        if (b) { st.months = +b.dataset.v; PL.App.rerender(); }
      });
      if (!D) {
        el.innerHTML = `${header(pk, null)}${PL.payBanner(s, pk, ps)}<div class="card">${UI.empty('ยังไม่มีเงินเดือนงวดนี้ — Dashboard ใช้ตัวเลขจากทะเบียนเงินเดือน', '<a class="btn primary" href="#/payroll">ไปคำนวณเงินเดือน</a>')}</div>`;
        return;
      }
      const { now, prev } = D, p = (k) => (prev ? prev[k] : null);
      const otTrend = D.trend.length > 1 ? UI.line(D.trend.map((t) => ({ label: U.fmtPeriodShort(t.pk), value: U.r2(t.ot), title: U.fmtPeriod(t.pk) + (t.status === 'APPROVED' ? '' : ' (ฉบับร่าง)') })), { min: 0, max: niceMax(Math.max(...D.trend.map((t) => t.ot))), fmt: short, color: 'var(--purple)', w: 600, h: 220 }) : UI.empty('กราฟจะขึ้นเมื่อมีเงินเดือนตั้งแต่ 2 งวด');

      const flags = [
        D.otOver.length ? ['bad', `OT เกิน 36 ชม./สัปดาห์ <b>${D.otOver.length} คน</b> (เกินเพดานกฎหมาย)`] : ['ok', 'ไม่มีใคร OT เกิน 36 ชม./สัปดาห์'],
        D.negative.length ? ['bad', `เงินสุทธิติดลบ <b>${D.negative.length} คน</b>: ${D.negative.map((r) => esc(r.code)).join(', ')}`] : ['ok', 'ไม่มีเงินสุทธิติดลบ'],
      ];

      const issues = D.otOver.length + D.negative.length;
      el.innerHTML = `${header(pk, D)}${top(D, ps)}
        <details class="pdx-more" ${st.more ? 'open' : ''}><summary>${UI.icon('chevronDown', 18)} รายละเอียดเพิ่มเติม — ค่าล่วงเวลา ส่วนประกอบต้นทุน ตารางแผนก ${issues ? UI.pill(`ประเด็นที่ต้องดู ${issues} คน`, 'bad', 'alert') : ''}</summary>
        <div class="pdx-exp">${UI.reportBtns('btn sm')}</div>
        <div class="mini-stats">
          ${tile('ต้นทุนแรงงานรวม', baht(now.cost), delta(now.cost, p('cost')))}
          ${tile('ต้นทุนเฉลี่ยต่อคน', baht(now.perHead), delta(now.perHead, p('perHead')))}
          ${tile('ค่าล่วงเวลา', baht(now.ot), `${pct(now.otPct)} ของเงินได้ · ${U.num(now.otHours)} ชม.`, 'm-purple')}
          ${tile('หักขาด / ลา / สาย', baht(now.timeDed), delta(now.timeDed, p('timeDed')), 'm-orange')}
          ${tile('เข้าใหม่ / ออก', `${D.joined.length} / ${D.left.length}`, `รายเดือน ${U.num(now.n - D.daily)} · รายวัน ${U.num(D.daily)}`)}
        </div>
        <div class="grid">
          ${card(6, 'timer', 'ค่าล่วงเวลารายงวด', otTrend)}
          ${card(6, 'banknote', 'ต้นทุนมาจากอะไร', UI.hbars(D.parts.filter((x) => x.value).map((x) => ({ ...x, sub: pct((x.value / (now.gross + D.parts[4].value)) * 100) })), { fmt: baht }), now.timeDed ? `ก่อนหักขาด/ลา/สาย ${baht(now.timeDed)}` : '')}
          ${card(12, 'bars', 'ต้นทุนตามแผนก', '<div data-dept></div>')}
          ${card(7, 'timer', 'OT สูงสุด 10 คน', D.topOt.length ? `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>พนักงาน</th><th class="r">ชม.</th><th class="r">ค่าล่วงเวลา</th><th class="r">% ของเงินได้</th></tr></thead><tbody>${D.topOt.map((r) => `<tr><td>${who(r)}</td><td class="r">${U.num(((r.time && r.time.ot) || 0) / 60, 1)}</td><td class="r">${baht(r.otPay)}</td><td class="r">${pct((r.otPay / r.gross) * 100)}</td></tr>`).join('')}</tbody></table></div>` : UI.empty('งวดนี้ไม่มีค่าล่วงเวลา'))}
          ${card(5, 'alert', 'ประเด็นที่ต้องดู', `${flags.map(([t, h]) => UI.banner(t, h)).join('')}${D.otOver.length ? `<div class="tbl-wrap" style="max-height:320px"><table class="tbl compact"><thead><tr><th>พนักงาน</th><th class="r">สัปดาห์ที่เกิน</th><th class="r">สูงสุด (ชม.)</th></tr></thead><tbody>${D.otOver.map((x) => `<tr><td>${who(x.row)}</td><td class="r">${x.weeks}</td><td class="r">${U.num(x.max / 60, 1)}</td></tr>`).join('')}</tbody></table></div>` : ''}<p class="muted" style="font-size:12px;margin:8px 0 0">นับ OT + ทำงานวันหยุด รายสัปดาห์ จ.–อา. เฉพาะวันที่อยู่ในรอบ</p>`)}
        </div></details>`;
      el.querySelector('.pdx-more').addEventListener('toggle', (e) => (st.more = e.target.open));

      const n = (key, label, f = baht) => ({ key, label, align: 'r', sv: (r) => r[key], render: (r) => f(r[key]) });
      const maxCost = Math.max(...D.byDept.map((d) => d.cost), 1);
      const cols = [
        { key: 'dept', label: 'แผนก', render: (r) => esc(r.dept) },
        n('n', 'คน', U.num),
        n('cost', 'ต้นทุนรวม'),
        { key: 'share', label: 'สัดส่วน', sv: (r) => r.share, render: (r) => `<div class="pd-share"><i><b style="width:${Math.max(0, r.cost / maxCost) * 100}%"></b></i><span>${pct(r.share)}</span></div>` },
        n('perHead', 'เฉลี่ย/คน'),
        n('ot', 'ค่าล่วงเวลา'),
        n('otPct', 'OT %', pct),
        ...(prev ? [{ key: 'diff', label: 'ต่างจากงวดก่อน', align: 'r', sv: (r) => r.cost - r.prevCost, render: (r) => { const d = r.cost - r.prevCost; return `${d > 0 ? '+' : ''}${baht(d)}`; } }] : []),
      ];
      const table = new UI.DataTable({ pageSize: 50, compact: true, columns: cols, sortKey: 'cost', sortDir: -1 });
      table.setRows(D.byDept);
      el.querySelector('[data-dept]').appendChild(table.el);

      UI.bindReport(el, () => ({
        title: 'ต้นทุนแรงงานตามแผนก',
        org: st.all ? 'ทุกบริษัท' : '',
        file: `payroll-insight_${pk}.csv`,
        kv: [['ต้นทุนแรงงานรวม', baht(now.cost)], ['จ่ายสุทธิ', baht(now.net)], ['พนักงาน', U.num(now.n)], ['ค่าล่วงเวลา', `${baht(now.ot)} (${pct(now.otPct)})`]],
        note: ps.approved ? '' : 'ฉบับร่าง — งวดยังไม่ปิด',
        cols: [
          { label: 'แผนก', get: (r) => r.dept }, { label: 'จำนวนคน', get: (r) => r.n }, { label: 'ต้นทุนรวม', get: (r) => r.cost },
          { label: 'สัดส่วน %', get: (r) => U.r2(r.share) }, { label: 'อัตราเฉลี่ยต่อคน', get: (r) => r.perHead }, { label: 'ค่าล่วงเวลา', get: (r) => r.ot }, { label: 'OT %', get: (r) => U.r2(r.otPct) },
        ],
        rows: table._rows,
      }));
    },
  };
})(window);
