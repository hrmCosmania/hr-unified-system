/* หนังสือรับรอง (เงินเดือน / การทำงาน) — หัวกระดาษและท้ายกระดาษเปลี่ยนตามบริษัท (doc-assets/letterhead-CMN|CIL.png)
   รูปแบบตามตัวอย่างของ HR: ชื่อเรื่องกลาง ขีดเส้นใต้ · ประโยครับรอง · รายการจัดคอลัมน์ด้วย ":" · วันที่ให้ไว้ · ลายเซ็น + ตราบริษัท
   ใช้ทั้งในระบบ HR (index.html) และทดสอบด้วย node (check.js) — ไม่แตะ DOM ยกเว้นฟังก์ชัน print
   ตัวเลขเงินเดือน/ค่าเดินทางพิมพ์จากค่าที่กรอกตอนออกเอกสาร ไม่เก็บในระบบ HR */
(function (g) {
  'use strict';
  var CO = {
    CMN: { name: 'บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด', en: 'Cosmania Laboratories Company Limited',
      addr: '143/3 ม.8 ต.บ้านยาง อ.เมือง จ.นครปฐม 73000', addrEn: '143/3, Moo 8, Ban Yang Sub-district, Mueang District, Nakhon Pathom 73000, Thailand', tax: '0655556000853' },
    CIL: { name: 'บริษัท คอสซูติค อินโนเวชั่น แลบอราทอรี่ส์ จำกัด', en: 'Cosceutic Innovation Laboratories Co., Ltd.',
      addr: '47 ซ.สุขุมวิท 60/1 แขวงพระโขนงใต้ เขตพระโขนง กรุงเทพมหานคร 10260', addrEn: '47 Soi Sukhumvit 60/1, Phra Khanong Tai Sub-district, Phra Khanong District, Bangkok 10260, Thailand', tax: '0105559047642' }
  };
  var KINDS = {
    salary: { title: 'หนังสือรับรองเงินเดือน', purpose: 'เพื่อเป็นหลักฐานรับรองเงินเดือน' },
    work: { title: 'หนังสือรับรองการทำงาน', purpose: 'เพื่อเป็นหลักฐานรับรองการทำงาน' },
    pass: { title: 'หนังสือรับรองการผ่านงาน', purpose: 'เพื่อเป็นหลักฐานรับรองการผ่านงาน' }
  };
  var MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function thaiDate(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + (+m[1] + 543) : '';
  }
  /** จำนวนเงินมีคอมมา (ว่าง/ไม่ใช่ตัวเลข → '') */
  function money(v) {
    var n = Number(String(v == null ? '' : v).replace(/,/g, ''));
    if (!String(v == null ? '' : v).trim() || !isFinite(n)) return '';
    return n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  /** คำนำหน้า + ชื่อ ตามที่พิมพ์ในระบบ (ไม่เดาเพศ) */
  function lines(r) {
    var L = [], past = !!r.endDate, k = r.kind || 'salary';
    L.push(['ตำแหน่งงาน' + (past ? 'สุดท้าย' : ''), r.position]);
    L.push(['วันที่เริ่มงาน', thaiDate(r.startDate)]);
    L.push([past ? 'ปฏิบัติงานจนถึง' : 'สถานะปัจจุบัน', past ? thaiDate(r.endDate) : 'ยังคงปฏิบัติงานอยู่']);
    if (k === 'salary') {
      var b = money(r.baseSalary), t = money(r.travel);
      if (b) L.push(['ฐานเงินเดือน', b + ' บาท']);
      if (t) L.push(['ค่าเดินทาง', t + ' บาท']);
      (r.extras || []).forEach(function (x) { var v = money(x.amount); if (x.label && v) L.push([x.label, v + ' บาท']); });
    }
    return L.filter(function (x) { return x[1]; });
  }

  function body(r, co) {
    var c = CO[r.company] || CO.CIL, k = KINDS[r.kind] || KINDS.salary, sg = r.signer || {};
    var rows = lines(r).map(function (x) { return '<tr><td class="k">' + E(x[0]) + '</td><td class="s">:</td><td>' + E(x[1]) + '</td></tr>'; }).join('');
    return '<div class="lh"><img src="' + E(co.lh) + '" alt=""></div>'
      + (r.no ? '<div class="ref">เลขที่ ' + E(r.no) + '</div>' : '')
      + '<h1>' + E(k.title) + '</h1>'
      + '<p class="i">หนังสือรับรองฉบับนี้ออกให้เพื่อแสดงว่า <b>' + E(r.empName || '..........') + '</b> ได้ปฏิบัติงานกับ ' + E(c.name) + ' และมีรายละเอียด ดังนี้</p>'
      + '<table class="kv">' + rows + '</table>'
      + (r.note ? '<p class="i">' + E(r.note) + '</p>' : '')
      + '<p class="i">หนังสือรับรองฉบับนี้ออกให้' + E(r.purpose || k.purpose) + '</p>'
      + '<div class="fin"><div class="stamp">' + (r.useStamp && r.stampImg ? '<img src="' + E(r.stampImg) + '" alt="">' : '') + '</div>'
      + '<div class="sg"><div>ให้ไว้ ณ วันที่ ' + E(thaiDate(r.docDate) || '..................') + '</div><div class="ln">' + (r.useSign && r.signImg ? '<img src="' + E(r.signImg) + '" alt="">' : '') + '</div>'
      + '<div>( ' + E(sg.name || '..............................') + ' )</div><div>( ' + E(sg.title || 'ผู้จัดการฝ่ายทรัพยากรบุคคล') + ' )</div></div></div>'
      + '<div class="ft"><div class="c"><b>' + E(c.name) + '</b><span>' + E(c.addr) + '</span><span>เลขประจำตัวผู้เสียภาษี ' + E(c.tax) + '</span></div>'
      + '<div class="c"><b>' + E(c.en) + '</b><span>' + E(c.addrEn) + '</span><span>Tax Identification Number: ' + E(c.tax) + '</span></div></div>';
  }

  var CSS = '@page{size:A4;margin:12mm 0 12mm}html,body{margin:0;padding:0;background:#fff}'
    + 'body{font-family:"Sarabun","Tahoma",sans-serif;font-size:14pt;line-height:1.7;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '.doc{position:relative;min-height:268mm;padding:0 20mm;background:#fff}.lh{background:#fff}.lh img{display:block;width:100%;height:auto;margin:0 0 6mm;background:#fff}'
    + 'h1{font-size:18pt;text-align:center;text-decoration:underline;margin:14mm 0 10mm}.ref{text-align:right;font-size:11pt;color:#555}'
    + 'p.i{text-indent:16mm;text-align:justify;margin:0 0 6mm}.kv{margin:0 0 8mm 16mm;border-collapse:collapse}.kv td{padding:.6mm 0;vertical-align:top}'
    + '.kv .k{width:52mm}.kv .s{width:8mm;text-align:center}'
    + '.fin{display:flex;justify-content:space-between;align-items:flex-end;margin-top:12mm;break-inside:avoid}.stamp{width:48mm;height:44mm;display:flex;align-items:center}.stamp img{max-width:100%;max-height:100%;mix-blend-mode:multiply;opacity:.9}'
    + '.sg{width:86mm;text-align:center;font-size:13pt}.sg .ln{position:relative;height:20mm;margin:0 8mm 1mm;border-bottom:1.2pt dotted #333}.sg .ln img{position:absolute;left:50%;bottom:0;transform:translateX(-50%);height:22mm;width:auto;mix-blend-mode:multiply}'
    + '.ft{position:absolute;left:20mm;right:20mm;bottom:0;display:flex;align-items:stretch;border-top:1.2pt solid #1b3a7a;padding-top:2.5mm;font-size:8.5pt;line-height:1.5;color:#444}'
    + '.ft .c{flex:1;display:flex;flex-direction:column;padding:0 4mm}.ft .c+.c{border-left:.8pt solid #9fb0cf}.ft .c:first-child{padding-left:0}.ft .c:last-child{padding-right:0}'
    + '.ft b{color:#1b3a7a;font-size:9pt}.ft span{display:block}';

  /** r = {kind, company, empName, empCode, position, startDate, endDate, baseSalary, travel, extras[{label,amount}], docDate, note, purpose, no, signer{name,title}} — ตราบริษัท/ลายเซ็นเป็นภาพ (stampImg/signImg เป็น data URL + useStamp/useSign) ไม่มีภาพ = เว้นว่างให้ประทับ/เซ็นจริง */
  function page(r, base) {
    var co = { lh: (base || '') + '/doc-assets/letterhead-' + (CO[r.company] ? r.company : 'CIL') + '.png'};
    return '<!doctype html><html lang="th"><head><meta charset="utf-8"><title>' + E((KINDS[r.kind] || KINDS.salary).title + ' ' + (r.empCode || '')) + '</title>'
      + '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet"><style>' + CSS + '</style></head><body><div class="doc">' + body(r, co) + '</div></body></html>';
  }
  function print(r) {
    var w = g.open('', '_blank');
    if (!w) { g.alert('เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาต pop-up แล้วกดอีกครั้ง'); return false; }
    w.document.write(page(r, g.location.origin)); w.document.close();
    var t0 = Date.now();
    (function go() {
      var waiting = Array.prototype.some.call(w.document.images, function (i) { return !i.complete; }) || (w.document.fonts && w.document.fonts.status !== 'loaded');
      if (waiting && Date.now() - t0 < 5000) return setTimeout(go, 150);
      setTimeout(function () { try { w.focus(); w.print(); } catch (e) { /* ignore */ } }, 400);
    })();
    return true;
  }

  g.HRCertDoc = { CO: CO, KINDS: KINDS, thaiDate: thaiDate, money: money, lines: lines, page: page, print: print };
  if (typeof module !== 'undefined') module.exports = g.HRCertDoc;
})(typeof window !== 'undefined' ? window : globalThis);
