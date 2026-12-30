/* Dashboard เงินเดือน: ต้นทุนแรงงาน แนวโน้ม แผนก OT ฐานเงินเดือน — ตัวเลขจาก PL.Insight */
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
  const card = (span, icon, title, body, note = '') => `<div class="card span-${span}"><div class="card-head"><h3>${UI.icon(icon, 18)} ${title}</h3>${note ? `<span class="spacer"></span><span class="muted" style="font-size:12px">${note}</span>` : ''}</div>${body}</div>`;
  const who = (r) => `<div class="emp-name nowrap">${esc(r.name)}</div><div class="emp-code">${esc(r.code)} · ${esc(r.dept)}</div>`;

  PL.Views.paydash = {
    render(el) {
      const s = Store.s, pk = Store.pk, ps = PL.Payroll.status(s, pk);
      const D = PL.Insight.data(s, pk);
      const head = `${UI.stepHeader('paydash', D ? UI.reportBtns() : '')}${PL.payBanner(s, pk, ps)}`;
      if (!D) {
        el.innerHTML = `${head}<div class="card">${UI.empty('ยังไม่มีเงินเดือนงวดนี้ — Dashboard ใช้ตัวเลขจากทะเบียนเงินเดือน', '<a class="btn primary" href="#/payroll">ไปคำนวณเงินเดือน</a>')}</div>`;
        return;
      }
      const { now, prev } = D, p = (k) => (prev ? prev[k] : null);
      const trendChart = (key, color) => UI.line(D.trend.map((t) => ({ label: U.fmtPeriodShort(t.pk), value: U.r2(t[key]), title: U.fmtPeriod(t.pk) + (t.status === 'APPROVED' ? '' : ' (ฉบับร่าง)') })), { min: 0, max: niceMax(Math.max(...D.trend.map((t) => t[key]))), fmt: short, color, w: 600, h: 220 });
      const trend = D.trend.length > 1
        ? card(6, 'chart', 'ต้นทุนแรงงานรายงวด', trendChart('cost', 'var(--brand-600)'), `${D.trend.length} งวดล่าสุด`) + card(6, 'timer', 'ค่าล่วงเวลารายงวด', trendChart('ot', 'var(--purple)'))
        : `<div class="span-12">${UI.banner('info', 'กราฟแนวโน้มจะขึ้นเมื่อมีเงินเดือนตั้งแต่ 2 งวด — ตอนนี้มีงวดเดียว')}</div>`;

      const flags = [
        D.otOver.length ? ['bad', `OT เกิน 36 ชม./สัปดาห์ <b>${D.otOver.length} คน</b> (เกินเพดานกฎหมาย)`] : ['ok', 'ไม่มีใคร OT เกิน 36 ชม./สัปดาห์'],
        D.negative.length ? ['bad', `เงินสุทธิติดลบ <b>${D.negative.length} คน</b>: ${D.negative.map((r) => esc(r.code)).join(', ')}`] : ['ok', 'ไม่มีเงินสุทธิติดลบ'],
      ];

      el.innerHTML = `${head}
        <div class="mini-stats">
          ${tile('ต้นทุนแรงงานรวม', baht(now.cost), delta(now.cost, p('cost')))}
          ${tile('จ่ายสุทธิ', baht(now.net), delta(now.net, p('net')))}
          ${tile('พนักงานในงวด', U.num(now.n), `รายเดือน ${U.num(now.n - D.daily)} · รายวัน ${U.num(D.daily)} · เข้าใหม่ ${D.joined.length} · ออก ${D.left.length}`)}
          ${tile('ต้นทุนเฉลี่ยต่อคน', baht(now.perHead), delta(now.perHead, p('perHead')))}
          ${tile('ค่าล่วงเวลา', baht(now.ot), `${pct(now.otPct)} ของเงินได้ · ${U.num(now.otHours)} ชม.`, 'm-purple')}
          ${tile('หักขาด / ลา / สาย', baht(now.timeDed), delta(now.timeDed, p('timeDed')), 'm-orange')}
        </div>
        <div class="grid">
          ${trend}
          ${card(6, 'banknote', 'ต้นทุนมาจากอะไร', UI.hbars(D.parts.filter((x) => x.value).map((x) => ({ ...x, sub: pct((x.value / (now.gross + D.parts[4].value)) * 100) })), { fmt: baht }), now.timeDed ? `ก่อนหักขาด/ลา/สาย ${baht(now.timeDed)}` : '')}
          ${card(6, 'users', 'ฐานเงินเดือน (รายเดือน)', UI.hbars(D.bands, { fmt: (v) => `${U.num(v)} คน` }), `ค่ากลาง ${baht(D.median)} บาท · ${U.num(D.monthlyN)} คน`)}
          ${card(12, 'bars', 'ต้นทุนตามแผนก', '<div data-dept></div>')}
          ${card(7, 'timer', 'OT สูงสุด 10 คน', D.topOt.length ? `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>พนักงาน</th><th class="r">ชม.</th><th class="r">ค่าล่วงเวลา</th><th class="r">% ของเงินได้</th></tr></thead><tbody>${D.topOt.map((r) => `<tr><td>${who(r)}</td><td class="r">${U.num(((r.time && r.time.ot) || 0) / 60, 1)}</td><td class="r">${baht(r.otPay)}</td><td class="r">${pct((r.otPay / r.gross) * 100)}</td></tr>`).join('')}</tbody></table></div>` : UI.empty('งวดนี้ไม่มีค่าล่วงเวลา'))}
          ${card(5, 'alert', 'ประเด็นที่ต้องดู', `${flags.map(([t, h]) => UI.banner(t, h)).join('')}${D.otOver.length ? `<div class="tbl-wrap" style="max-height:320px"><table class="tbl compact"><thead><tr><th>พนักงาน</th><th class="r">สัปดาห์ที่เกิน</th><th class="r">สูงสุด (ชม.)</th></tr></thead><tbody>${D.otOver.map((x) => `<tr><td>${who(x.row)}</td><td class="r">${x.weeks}</td><td class="r">${U.num(x.max / 60, 1)}</td></tr>`).join('')}</tbody></table></div>` : ''}<p class="muted" style="font-size:12px;margin:8px 0 0">นับ OT + ทำงานวันหยุด รายสัปดาห์ จ.–อา. เฉพาะวันที่อยู่ในรอบ</p>`)}
        </div>`;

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
