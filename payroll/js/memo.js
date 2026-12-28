/* รายงานสรุปการจ่ายเงินเดือนเสนออนุมัติ (เอกสารทางการ A4 ต่อบริษัท)
 * data() = ตัวเลขทั้งหมดจากทะเบียนเงินเดือน · html() = หน้าเอกสาร (ไม่มีชื่อ/เลขบัญชีรายคน) */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, Pay = PL.Payroll;
  const esc = U.esc, m2 = (n) => U.money(n);

  const Memo = (PL.Memo = {});
  Memo.data = (s, run, co, prev) => {
    const A = Pay.accountingSummary(s, run), T = A.totals;
    const by = {};
    run.rows.forEach((r) => {
      const d = (by[r.dept] = by[r.dept] || { dept: r.dept || '-', n: 0, paid: 0, gross: 0, ded: 0, net: 0 });
      d.n++;
      if (r.net > 0) d.paid++;
      d.gross = U.r2(d.gross + r.gross);
      d.ded = U.r2(d.ded + r.totalDed);
      d.net = U.r2(d.net + r.net);
    });
    const nz = (list) => list.filter((x) => x.amount);
    const paid = run.rows.filter((r) => r.net > 0).length;
    return {
      co, company: s.company.name, pk: run.pk, payDate: run.payDate, draft: run.status !== 'APPROVED', issued: U.nowISO().slice(0, 10),
      range: PL.Engine.range(s, run.pk),
      n: T.n, paid, negative: run.rows.filter((r) => r.net < 0).length,
      gross: T.gross, totalDed: T.totalDed, net: T.net, cost: T.cost, employer: U.r2(T.ssoEr + T.pvdEr),
      earn: nz(A.earn).map((e) => ({ name: e.name, amount: e.amount })),
      ded: nz([
        ...A.time,
        { name: 'ประกันสังคม', amount: T.sso },
        { name: 'กองทุนสำรองเลี้ยงชีพ', amount: T.pvd },
        { name: 'ภาษีหัก ณ ที่จ่าย', amount: T.tax },
        ...A.ded,
      ]).map((d) => ({ name: d.name, amount: d.amount })),
      depts: Object.values(by).sort((a, b) => a.dept.localeCompare(b.dept, 'th')),
      banks: Object.entries(A.banks).map(([name, b]) => ({ name, n: b.n, amount: b.amount })),
      cash: A.cash,
      remit: A.remit,
      prev: prev && prev.rows.length ? { pk: prev.pk, paid: prev.rows.filter((r) => r.net > 0).length, net: prev.totals.net } : null,
    };
  };

  // หัวกระดาษ: โลโก้ชิดซ้าย · ชั้นความลับ เลขที่ และวันที่ อยู่ชิดขวา
  const head = (d, kind) => `<header class="memo-top">
        ${d.co ? `<img class="memo-head" src="/doc-assets/logo-${esc(d.co)}.png" alt="${esc(d.company)}">` : `<div class="memo-co">${esc(d.company)}</div>`}
        <div class="memo-meta"><span class="memo-secret">ลับ</span><span>เลขที่ ${docNo(kind, d)}</span><span>วันที่ ${U.fmtDate(d.issued)}</span></div>
      </header>`;
  const signs = () => `<div class="memo-sign">${['ผู้จัดทำ', 'ผู้ตรวจสอบ', 'ผู้อนุมัติ'].map((role) => `<div><div class="memo-line"></div>(.................................................)<br>ตำแหน่ง ..........................................<br><b>${role}</b><br>วันที่ ........ / ........ / ........</div>`).join('')}</div>`;
  const monthName = (pk) => U.fmtPeriod(pk).replace(/ (\d+)$/, ' พ.ศ. $1');
  const docNo = (kind, d) => `${kind}-${d.co || 'ALL'}-${+d.pk.slice(0, 4) + 543}${d.pk.slice(5, 7)}`;

  /* รายงานรายละเอียดเงินเดือนรายคน (A4 แนวนอน) — เฉพาะคอลัมน์ที่มียอด, rows = รายการที่จอกรองแล้ว */
  Memo.detail = (s, run, co, rows, group) => {
    const list = (rows || run.rows).slice().sort((a, b) => (group ? a.dept.localeCompare(b.dept, 'th') : 0) || a.code.localeCompare(b.code));
    const C = Pay.detailColumns(s, Object.assign({}, run, { rows: list }));
    const m = new Map(list.map((r) => [r, Pay.byCode(r)]));
    const item = (grp, pre) => (c) => ({ name: c.name, grp, val: (r) => m.get(r)[pre + c.code] || 0 });
    const field = (name, grp, k) => ({ name, grp, val: (r) => r[k] || 0 });
    const sum = (rs, c) => U.r2(U.sum(rs, c.val));
    const used = (cols) => cols.filter((c) => list.some((r) => c.val(r)));
    const cols = [
      ...used(C.earn.map(item('earn', 'E:'))),
      field('รวมเงินได้', 'sum', 'gross'),
      ...used([...C.time, ...C.stat, ...C.ded].map(item('ded', 'D:'))),
      field('รวมรายการหัก', 'sum', 'totalDed'),
      field('เงินได้สุทธิ', 'net', 'net'),
    ];
    const depts = group ? [...new Set(list.map((r) => r.dept))] : [null];
    return {
      co, company: s.company.name, pk: run.pk, payDate: run.payDate, draft: run.status !== 'APPROVED', issued: U.nowISO().slice(0, 10),
      range: PL.Engine.range(s, run.pk), n: list.length,
      cols: cols.map((c) => ({ name: c.name, grp: c.grp })),
      groups: depts.map((dept) => {
        const rs = dept === null ? list : list.filter((r) => r.dept === dept);
        return { dept, rows: rs.map((r) => ({ code: r.code, name: r.name, v: cols.map((c) => c.val(r)) })), sub: cols.map((c) => sum(rs, c)) };
      }),
      total: cols.map((c) => sum(list, c)),
    };
  };

  Memo.detailHtml = (d) => {
    const cell = (v, i) => `<td class="r${d.cols[i].grp === 'sum' || d.cols[i].grp === 'net' ? ' b' : ''}">${v ? m2(v) : '–'}</td>`;
    const count = (grp) => d.cols.filter((c) => c.grp === grp).length;
    const span = (grp, label) => (count(grp) ? `<th colspan="${count(grp)}">${label}</th>` : '');
    const tall = (c) => `<th rowspan="2">${esc(c.name)}</th>`;
    const [gross, ded, net] = [d.cols.findIndex((c) => c.name === 'รวมเงินได้'), d.cols.findIndex((c) => c.name === 'รวมรายการหัก'), d.cols.length - 1];
    let n = 0;
    const body = d.groups.map((g) => (g.dept === null ? '' : `<tr class="memo-grp"><td colspan="${d.cols.length + 3}">${esc(g.dept)}</td></tr>`)
      + g.rows.map((r) => `<tr><td class="r">${++n}</td><td>${esc(r.code)}</td><td class="memo-name">${esc(r.name)}</td>${r.v.map(cell).join('')}</tr>`).join('')
      + (g.dept !== null && d.groups.length > 1 ? `<tr class="memo-subrow"><td colspan="3">รวม ${esc(g.dept)} (${g.rows.length} คน)</td>${g.sub.map(cell).join('')}</tr>` : '')).join('');
    return `<article class="memo memo-wide">
      ${d.draft ? '<div class="memo-mark">ฉบับร่าง</div>' : ''}
      ${head(d, 'PAYD')}
      <h1>รายงานรายละเอียดเงินเดือนและค่าจ้าง</h1>
      <div class="memo-sub">ประจำเดือน ${monthName(d.pk)} · รอบบันทึกเวลา ${U.fmtDate(d.range.start)} – ${U.fmtDate(d.range.end)} · วันที่จ่าย ${U.fmtDate(d.payDate)} · หน่วย: บาท</div>
      <table class="memo-detail"><thead>
        <tr><th rowspan="2">ลำดับ</th><th rowspan="2">รหัส</th><th rowspan="2">ชื่อ-สกุล</th>${span('earn', 'เงินได้')}${tall(d.cols[gross])}${span('ded', 'รายการหัก')}${tall(d.cols[ded])}${tall(d.cols[net])}</tr>
        <tr>${d.cols.filter((c) => c.grp === 'earn' || c.grp === 'ded').map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr>
      </thead><tbody>${body}
        <tr class="memo-net"><td colspan="3">รวมทั้งสิ้น (${d.n} คน)</td>${d.total.map(cell).join('')}</tr></tbody></table>
      <div class="memo-end"><p>เงินได้สุทธิรวม <b>${m2(d.total[net])} บาท</b> (${Pay.bahtText(d.total[net])})</p>${signs()}</div>
    </article>`;
  };

  // ข้อสังเกตที่ผู้อนุมัติควรรู้ก่อนลงนาม
  Memo.notes = (d) => {
    const out = [];
    if (d.prev) {
      const diff = U.r2(d.net - d.prev.net), ppl = d.paid - d.prev.paid;
      out.push(`เทียบงวด ${U.fmtPeriod(d.prev.pk)}: จ่ายสุทธิ${diff >= 0 ? 'เพิ่มขึ้น' : 'ลดลง'} ${m2(Math.abs(diff))} บาท (${d.prev.net ? U.num(Math.abs(diff / d.prev.net) * 100, 1) : '–'}%) · ผู้รับเงิน${ppl ? `${ppl > 0 ? 'เพิ่ม' : 'ลด'} ${Math.abs(ppl)} คน` : 'เท่าเดิม'}`);
    }
    if (d.n > d.paid) out.push(`พนักงานในทะเบียน ${d.n - d.paid} คน ไม่มียอดจ่ายสุทธิในงวดนี้`);
    if (d.negative) out.push(`มี ${d.negative} คนยอดสุทธิติดลบ — ต้องแก้ไขก่อนอนุมัติ`);
    if (d.cash.n) out.push(`จ่ายนอกระบบธนาคาร (ไม่มีเลขบัญชี) ${d.cash.n} คน ${m2(d.cash.amount)} บาท`);
    if (d.draft) out.push('ตัวเลขเป็นฉบับร่าง งวดยังไม่ปิด');
    return out;
  };

  Memo.html = (d) => {
    const month = monthName(d.pk);
    const len = Math.max(d.earn.length, d.ded.length);
    const pair = (x) => (x ? `<td>${esc(x.name)}</td><td class="r">${m2(x.amount)}</td>` : '<td></td><td></td>');
    const sum = (k) => d.depts.reduce((a, x) => U.r2(a + x[k]), 0);
    const notes = Memo.notes(d);
    return `<article class="memo">
      ${d.draft ? '<div class="memo-mark">ฉบับร่าง</div>' : ''}
      ${head(d, 'PAY')}
      <h1>รายงานสรุปการจ่ายเงินเดือนและค่าจ้าง</h1>
      <div class="memo-sub">ประจำเดือน ${month} · รอบบันทึกเวลา ${U.fmtDate(d.range.start)} – ${U.fmtDate(d.range.end)}</div>
      <p class="memo-to"><b>เรื่อง</b> ขออนุมัติจ่ายเงินเดือนและค่าจ้าง ประจำเดือน ${month}<br><b>เรียน</b> กรรมการผู้จัดการ</p>
      <p class="memo-body">ฝ่ายทรัพยากรบุคคลขอเสนอจ่ายเงินเดือนและค่าจ้างให้พนักงาน <b>${d.paid} คน</b> เป็นเงินสุทธิ <b>${m2(d.net)} บาท</b> (${Pay.bahtText(d.net)}) กำหนดจ่ายวันที่ <b>${U.fmtDate(d.payDate)}</b> โดยมีรายละเอียดดังนี้</p>

      <h2>1. สรุปเงินได้และรายการหัก <small>(หน่วย: บาท)</small></h2>
      <table><thead><tr><th>เงินได้</th><th class="r">จำนวนเงิน</th><th>รายการหัก</th><th class="r">จำนวนเงิน</th></tr></thead>
        <tbody>${Array.from({ length: len }, (_, i) => `<tr>${pair(d.earn[i])}${pair(d.ded[i])}</tr>`).join('')}</tbody>
        <tfoot><tr><td>รวมเงินได้</td><td class="r">${m2(d.gross)}</td><td>รวมรายการหัก</td><td class="r">${m2(d.totalDed)}</td></tr>
          <tr class="memo-net"><td colspan="3">เงินได้สุทธิ</td><td class="r">${m2(d.net)}</td></tr></tfoot></table>

      <h2>2. สรุปตามแผนก</h2>
      <table><thead><tr><th>แผนก</th><th class="r">ทะเบียน (คน)</th><th class="r">รับเงิน (คน)</th><th class="r">รวมเงินได้</th><th class="r">รายการหัก</th><th class="r">สุทธิ</th></tr></thead>
        <tbody>${d.depts.map((x) => `<tr><td>${esc(x.dept)}</td><td class="r">${x.n}</td><td class="r">${x.paid}</td><td class="r">${m2(x.gross)}</td><td class="r">${m2(x.ded)}</td><td class="r">${m2(x.net)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>รวมทั้งสิ้น</td><td class="r">${d.n}</td><td class="r">${d.paid}</td><td class="r">${m2(sum('gross'))}</td><td class="r">${m2(sum('ded'))}</td><td class="r">${m2(sum('net'))}</td></tr></tfoot></table>

      <h2>3. การจ่ายและการนำส่ง</h2>
      <table><thead><tr><th>รายการ</th><th class="r">จำนวนเงิน</th><th>กำหนด</th></tr></thead><tbody>
        ${d.banks.map((b) => `<tr><td>โอนเข้าบัญชี ${esc(b.name === '-' ? '(ไม่ระบุธนาคาร)' : b.name)} · ${b.n} คน</td><td class="r">${m2(b.amount)}</td><td>${U.fmtDate(d.payDate)}</td></tr>`).join('')}
        ${d.cash.n ? `<tr><td>จ่ายเงินสด/เช็ค · ${d.cash.n} คน</td><td class="r">${m2(d.cash.amount)}</td><td>${U.fmtDate(d.payDate)}</td></tr>` : ''}
        ${d.remit.map((r) => `<tr><td>${esc(r.what)}</td><td class="r">${m2(r.amount)}</td><td>${r.due ? U.fmtDate(r.due) : esc(r.note || '')}</td></tr>`).join('')}
      </tbody></table>
      <div class="memo-cost">ต้นทุนการจ้างงานรวมของบริษัท <b>${m2(d.cost)} บาท</b> (รวมเงินสมทบส่วนนายจ้าง ${m2(d.employer)} บาท)</div>

      ${notes.length ? `<h2>4. ข้อสังเกต</h2><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      <div class="memo-end"><p>จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ</p>
        ${signs()}</div>
    </article>`;
  };
})(typeof window !== 'undefined' ? window : globalThis);
