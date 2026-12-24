/* เอกสารโอนย้ายพนักงานข้ามบริษัทในเครือ (CMN ⇄ CIL) — หัวกระดาษ doc-assets/letterhead-CMN|CIL.png
   สามฉบับ: notice = หนังสือแจ้งการโอนย้าย · consent = หนังสือยินยอมโอนย้ายนายจ้าง (3 ฝ่าย) · continuity = หนังสือรับรองการนับอายุงานต่อเนื่องและสิทธิวันลา
   ใช้ทั้งในระบบ HR (index.html) และทดสอบด้วย node (check.js) — ไม่แตะ DOM ยกเว้นฟังก์ชัน print
   ฉบับร่างข้อความ: ให้ HR/ฝ่ายกฎหมายตรวจก่อนใช้จริง */
(function (g) {
  'use strict';
  var CO = { CMN: 'บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด', CIL: 'บริษัท คอสซูติค อินโนเวชั่น แลบอราทอรี่ส์ จำกัด' };
  var MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var dots = function (s, n) { s = String(s == null ? '' : s).trim(); return s ? E(s) : new Array(n || 30).join('.'); };

  /** วันที่แบบไทยเต็ม พ.ศ. จาก YYYY-MM-DD (ไม่ใช้ Intl เพื่อให้ผลเหมือนกันทุกเครื่อง) */
  function thaiDate(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    if (!m) return '';
    return (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + (+m[1] + 543);
  }
  /** อายุงานระหว่าง start ถึง at (YYYY-MM-DD) → {y, m, d, text} */
  function tenure(start, at) {
    var a = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(start || '')), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(at || ''));
    if (!a || !b) return { y: 0, m: 0, d: 0, text: '' };
    var y = +b[1] - +a[1], m = +b[2] - +a[2], d = +b[3] - +a[3];
    if (d < 0) { m--; d += new Date(+b[1], +b[2] - 1, 0).getDate(); }
    if (m < 0) { y--; m += 12; }
    if (y < 0) return { y: 0, m: 0, d: 0, text: '' };
    var parts = [];
    if (y) parts.push(y + ' ปี'); if (m) parts.push(m + ' เดือน'); if (d || !parts.length) parts.push(d + ' วัน');
    return { y: y, m: m, d: d, text: parts.join(' ') };
  }
  /** วันที่มีผลควรตรงวันเริ่มงวดเงินเดือน (วันถัดจากวันตัดรอบ) — คืน null ถ้าตรงแล้ว หรือข้อความเตือน */
  function periodWarning(effective, cutoffDay) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(effective || '')); if (!m) return null;
    var cut = +cutoffDay || 25, first = cut >= 28 ? 1 : cut + 1;
    if (+m[3] === first) return null;
    return 'วันที่มีผลไม่ตรงวันเริ่มงวดเงินเดือน (วันที่ ' + first + ') — งวดที่คร่อมวันโอนจะถูกนับเป็นของบริษัทใหม่ทั้งงวด (ตามวันสิ้นงวด) แนะนำให้กำหนดวันที่มีผลเป็นวันที่ ' + first + ' ของเดือน';
  }

  function head(co) { return '<div class="lh"><img src="' + E(co.lh) + '" alt=""></div>'; }
  function sig(label, name, title) {
    return '<td><div class="line"></div><div>(' + dots(name, 28) + ')</div><div>' + E(label) + '</div>' + (title ? '<div>' + E(title) + '</div>' : '') + '<div>วันที่ ........../........../..........</div></td>';
  }
  function posRow(label, o, n) { return '<tr><td>' + E(label) + '</td><td>' + (E(o) || '-') + '</td><td>' + (E(n) || '-') + '</td></tr>'; }
  function changeTable(r) {
    var rows = r.rows || {};
    var g = function (k) { return rows[k] || { o: '', n: '' }; };
    return '<table class="t"><thead><tr><th style="width:26%">รายการ</th><th>เดิม (' + E(r.fromCo) + ')</th><th>ใหม่ (' + E(r.toCo) + ')</th></tr></thead><tbody>'
      + '<tr><td>บริษัท</td><td>' + E(CO[r.fromCo] || r.fromCo) + '</td><td>' + E(CO[r.toCo] || r.toCo) + '</td></tr>'
      + posRow('ตำแหน่ง', g('position').o, g('position').n) + posRow('ระดับ', g('level').o, g('level').n)
      + posRow('แผนก', g('department').o, g('department').n) + posRow('ฝ่าย', g('division').o, g('division').n)
      + posRow('ผู้บังคับบัญชา', (r.supOld || {}).name, (r.supNew || {}).name)
      + (r.newWage ? '<tr><td>ค่าจ้าง</td><td>' + (E(r.oldWage) || 'ตามที่ได้รับอยู่เดิม') + '</td><td><b>' + E(r.newWage) + '</b> บาท/เดือน</td></tr>' : '<tr><td>ค่าจ้าง</td><td colspan="2">ตามที่บริษัทใหม่แจ้งในสัญญาจ้าง</td></tr>')
      + '</tbody></table>';
  }
  function leaveTable(r) {
    var L = r.leave || [];
    if (!L.length) return '<p class="note">ยอดวันลาของปี ' + E(r.leaveYear || '') + ' ยกไปทั้งหมด ไม่รีเซ็ตเมื่อโอนย้าย</p>';
    return '<table class="t"><thead><tr><th>ประเภทการลา</th><th style="width:16%">สิทธิ์ (วัน)</th><th style="width:16%">ใช้ไปแล้ว</th><th style="width:16%">คงเหลือ</th></tr></thead><tbody>'
      + L.map(function (x) { return '<tr><td>' + E(x.type) + '</td><td class="c">' + E(x.quota) + '</td><td class="c">' + E(x.used) + '</td><td class="c">' + E(x.left) + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  function ten(r) { var t = tenure(r.startDate, r.effective); return t.text || '-'; }

  function body(r, kind, co) {
    var fromN = CO[r.fromCo] || r.fromCo, toN = CO[r.toCo] || r.toCo, eff = thaiDate(r.effective) || '..................', start = thaiDate(r.startDate) || '..................';
    var emp = E(r.empName || ''), code = E(r.empCode || '');
    var h = '', no = r.no ? '<div class="ref">เลขที่ ' + E(r.no) + '</div>' : '';
    if (kind === 'notice') {
      h = head(co) + no + '<h1>หนังสือแจ้งการโอนย้ายพนักงานข้ามบริษัท</h1><div class="en">Notice of Inter-company Transfer</div>'
        + '<p class="r">วันที่ ' + E(thaiDate(r.docDate) || '..................') + '</p>'
        + '<p>เรื่อง แจ้งการโอนย้ายพนักงาน &nbsp;&nbsp; เรียน คุณ' + emp + ' (รหัสพนักงาน ' + code + ')</p>'
        + (r.fm15No ? '<p class="note">อ้างอิงแบบฟอร์มแจ้งเปลี่ยนแปลงสถานะพนักงาน (FM-HR 015) เลขที่ ' + E(r.fm15No) + '</p>' : '')
        + '<p class="i">ตามที่ ' + E(fromN) + ' และ ' + E(toN) + ' ได้ตกลงให้โอนย้ายการเป็นนายจ้างของท่านจาก ' + E(fromN) + ' ไปยัง ' + E(toN) + ' โดยมีผลตั้งแต่วันที่ <b>' + eff + '</b> เป็นต้นไป โดยท่านได้ให้ความยินยอมเป็นลายลักษณ์อักษรแล้ว ดังรายละเอียดต่อไปนี้</p>'
        + changeTable(r)
        + '<h2>การนับต่อเนื่อง</h2><ul><li>นับอายุงานต่อเนื่องจากวันที่เริ่มงาน ' + start + ' (อายุงาน ณ วันโอนย้าย ' + E(ten(r)) + ')</li>'
        + '<li>สิทธิวันลา ยอดวันลาที่ใช้ไปแล้วและคงเหลือในปีปัจจุบัน ยกไปทั้งหมด</li>'
        + '<li>กองทุนสำรองเลี้ยงชีพ (หากเป็นสมาชิก) เป็นสมาชิกต่อเนื่อง</li>'
        + '<li>สวัสดิการและเงื่อนไขการจ้างอื่น ให้เป็นไปตามระเบียบของ ' + E(toN) + '</li></ul>'
        + (r.note ? '<p class="note">หมายเหตุ: ' + E(r.note) + '</p>' : '')
        + '<p>จึงเรียนมาเพื่อทราบ</p>'
        + '<table class="sig"><tr>' + sig('ผู้มีอำนาจลงนาม ' + fromN, (r.signFrom || {}).name, (r.signFrom || {}).title) + sig('ผู้มีอำนาจลงนาม ' + toN, (r.signTo || {}).name, (r.signTo || {}).title) + '</tr></table>';
    } else if (kind === 'consent') {
      h = head(co) + no + '<h1>หนังสือยินยอมโอนย้ายนายจ้าง</h1><div class="en">Consent to Transfer of Employer</div>'
        + '<p class="r">วันที่ ' + E(thaiDate(r.docDate) || '..................') + '</p>'
        + '<p class="i">ข้าพเจ้า ' + emp + ' รหัสพนักงาน ' + code + ' ตำแหน่ง ' + (E(((r.rows || {}).position || {}).o) || '..............') + ' สังกัด ' + E(fromN) + ' ได้รับทราบการที่ ' + E(fromN) + ' ("นายจ้างเดิม") และ ' + E(toN) + ' ("นายจ้างใหม่") ประสงค์ให้โอนย้ายการเป็นนายจ้างของข้าพเจ้าจากนายจ้างเดิมไปยังนายจ้างใหม่ โดยมีผลตั้งแต่วันที่ <b>' + eff + '</b> ข้าพเจ้าจึงให้ความยินยอมตามเงื่อนไขดังนี้</p>'
        + '<ol><li>ข้าพเจ้ายินยอมโอนย้ายไปเป็นลูกจ้างของนายจ้างใหม่ตามรายละเอียดตำแหน่ง/ค่าจ้างที่ระบุในหนังสือแจ้งการโอนย้าย เลขที่ ' + (E(r.no) || '..............') + '</li>'
        + '<li>นายจ้างเดิมและนายจ้างใหม่ตกลงนับระยะเวลาการทำงานของข้าพเจ้า เริ่มตั้งแต่วันที่ ' + start + ' ต่อเนื่องไม่ขาดตอน เสมือนทำงานกับนายจ้างรายเดียวกัน (อายุงาน ณ วันโอนย้าย ' + E(ten(r)) + ') รวมถึงการนับเพื่อสิทธิตามกฎหมายคุ้มครองแรงงานและสิทธิประโยชน์ที่ผูกกับอายุงาน</li>'
        + '<li>สิทธิวันลาและยอดวันลาที่ใช้ไปแล้วในปีปัจจุบัน ยกไปต่อเนื่องทั้งหมด การโอนย้ายไม่ถือเป็นการเลิกจ้าง นายจ้างเดิมจึงไม่มีค่าชดเชยหรือสินจ้างแทนการบอกกล่าวล่วงหน้าจากการโอนย้ายครั้งนี้ โดยสิทธิที่ข้าพเจ้ามีอยู่ตามกฎหมายคุ้มครองแรงงานทั้งหมดยังคงอยู่ และนายจ้างใหม่รับผิดชอบต่อไปตามอายุงานที่นับต่อเนื่อง</li>'
        + '<li>เงินสะสม/กองทุนสำรองเลี้ยงชีพ (หากข้าพเจ้าเป็นสมาชิก) ยกไปต่อเนื่อง ไม่สิ้นสุดการเป็นสมาชิก</li>'
        + '<li>ข้าพเจ้ารับทราบว่านายจ้างทั้งสองรายจะดำเนินการเรื่องประกันสังคม ภาษีเงินได้หัก ณ ที่จ่าย และเอกสารที่เกี่ยวข้องตามกฎหมายต่อไป</li></ol>'
        + (r.note ? '<p class="note">หมายเหตุ: ' + E(r.note) + '</p>' : '')
        + '<table class="sig"><tr>' + sig('พนักงาน (ผู้ให้ความยินยอม)', r.empName, '') + sig('นายจ้างเดิม ' + (r.fromCo || ''), (r.signFrom || {}).name, (r.signFrom || {}).title) + sig('นายจ้างใหม่ ' + (r.toCo || ''), (r.signTo || {}).name, (r.signTo || {}).title) + '</tr></table>';
    } else {
      h = head(co) + no + '<h1>หนังสือรับรองการนับอายุงานต่อเนื่องและสิทธิวันลา</h1><div class="en">Certificate of Continuous Service and Leave Entitlement</div>'
        + '<p class="r">วันที่ ' + E(thaiDate(r.docDate) || '..................') + '</p>'
        + '<p class="i">' + E(toN) + ' ขอรับรองว่า <b>' + emp + '</b> รหัสพนักงาน ' + code + ' ได้โอนย้ายจาก ' + E(fromN) + ' มาเป็นพนักงานของ ' + E(toN) + ' ตำแหน่ง ' + (E(((r.rows || {}).position || {}).n) || '..............') + ' ตั้งแต่วันที่ <b>' + eff + '</b> โดยบริษัทนับอายุงานต่อเนื่องตั้งแต่วันที่เริ่มงาน <b>' + start + '</b></p>'
        + '<table class="t info"><tr><th>วันที่เริ่มงาน (นับต่อเนื่อง)</th><td>' + start + '</td></tr><tr><th>วันที่โอนย้าย</th><td>' + eff + '</td></tr><tr><th>อายุงาน ณ วันโอนย้าย</th><td>' + E(ten(r)) + '</td></tr></table>'
        + '<h2>สิทธิวันลาที่ยกไป (ปี ' + E(r.leaveYear ? +r.leaveYear + 543 : '') + ')</h2>' + leaveTable(r)
        + '<p class="note">ออกให้เพื่อเป็นหลักฐานการนับอายุงานต่อเนื่องและสิทธิวันลาภายหลังการโอนย้ายข้ามบริษัทในเครือ</p>'
        + '<table class="sig"><tr><td style="width:50%"></td>' + sig('ผู้มีอำนาจลงนาม ' + toN, (r.signTo || {}).name, (r.signTo || {}).title) + '</tr></table>';
    }
    return h;
  }

  var CSS = '@page{size:A4;margin:8mm 0 12mm}html,body{margin:0;padding:0;background:#fff}'
    + 'body{font-family:"Sarabun","Tahoma",sans-serif;font-size:11pt;line-height:1.5;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '.doc{padding:0 16mm}.lh img{display:block;width:92%;height:auto;margin:0 auto 3mm}'
    + 'h1{font-size:15pt;text-align:center;margin:2mm 0 0;color:#0b1f4d}.en{text-align:center;font-size:9pt;color:#444;margin-bottom:3mm}'
    + 'h2{font-size:11.5pt;color:#0b1f4d;border-bottom:1.2pt solid #0b1f4d;padding-bottom:1mm;margin:4mm 0 2mm}'
    + 'p{margin:2mm 0}p.i{text-indent:12mm;text-align:justify}p.r{text-align:right}.ref{text-align:right;font-size:9pt;color:#555}.note{font-size:9.5pt;color:#444}'
    + 'ol,ul{margin:2mm 0 2mm 6mm;padding-left:6mm;text-align:justify}li{margin-bottom:1.5mm}'
    + '.t{width:100%;border-collapse:collapse;margin:2mm 0}.t th,.t td{border:.6pt solid #666;padding:1.2mm 2mm;vertical-align:top;text-align:left}.t th{background:#eef1f7}.t td.c{text-align:center}.info th{width:38%}'
    + '.sig{width:100%;table-layout:fixed;border-collapse:collapse;text-align:center;font-size:10pt;margin-top:8mm;break-inside:avoid}.sig td{padding:2mm 1mm;vertical-align:top}.sig .line{margin-top:12mm}';

  var TITLES = { notice: 'หนังสือแจ้งการโอนย้าย', consent: 'หนังสือยินยอมโอนย้ายนายจ้าง', continuity: 'หนังสือรับรองการนับอายุงานต่อเนื่อง' };
  /** kinds = 'notice' | ['notice','consent','continuity'] → หน้า HTML เต็ม (หนึ่งฉบับต่อหนึ่งหน้า) */
  function page(r, kinds, base) {
    kinds = [].concat(kinds);
    var bodies = kinds.map(function (k, i) {
      var co = { lh: (base || '') + '/doc-assets/letterhead-' + (k === 'continuity' ? r.toCo : r.fromCo) + '.png' };
      return '<div class="doc"' + (i ? ' style="break-before:page"' : '') + '>' + body(r, k, co) + '</div>';
    }).join('');
    return '<!doctype html><html lang="th"><head><meta charset="utf-8"><title>' + E((kinds.length > 1 ? 'เอกสารโอนย้าย' : TITLES[kinds[0]] || 'เอกสารโอนย้าย') + '_' + [r.empCode, r.empName].filter(Boolean).join('_')) + '</title>'
      + '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet"><style>' + CSS + '</style></head><body>' + bodies + '</body></html>';
  }
  function print(r, kinds) {
    var w = g.open('', '_blank');
    if (!w) { g.alert('เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาต pop-up แล้วกดอีกครั้ง'); return false; }
    w.document.write(page(r, kinds, g.location.origin)); w.document.close();
    var t0 = Date.now();
    (function go() {
      var waiting = Array.prototype.some.call(w.document.images, function (i) { return !i.complete; }) || (w.document.fonts && w.document.fonts.status !== 'loaded');
      if (waiting && Date.now() - t0 < 5000) return setTimeout(go, 150);
      setTimeout(function () { try { w.focus(); w.print(); } catch (e) { /* ignore */ } }, 400);
    })();
    return true;
  }

  g.HRTransferDoc = { CO: CO, TITLES: TITLES, thaiDate: thaiDate, tenure: tenure, periodWarning: periodWarning, page: page, print: print };
  if (typeof module !== 'undefined') module.exports = g.HRTransferDoc;
})(typeof window !== 'undefined' ? window : globalThis);
