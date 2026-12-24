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
    pass: { title: 'หนังสือรับรองการผ่านงาน', purpose: 'เพื่อรับรองการผ่านงาน' }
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
    {
      var b = money(r.baseSalary), t = money(r.travel);
      if (b) L.push(['ฐานเงินเดือน', b + ' บาท']);
      if (t) L.push(['ค่าเดินทาง', t + ' บาท']);
      (r.extras || []).forEach(function (x) { var v = money(x.amount); if (x.label && v) L.push([x.label, v + ' บาท']); });
    }
    return L.filter(function (x) { return x[1]; });
  }

  /** ใส่คำนำหน้า "คุณ" หน้าชื่อ (ถ้าชื่อยังไม่ขึ้นต้นด้วยคำนำหน้า) */
  function nameTh(n) {
    n = String(n == null ? '' : n).trim();
    if (!n) return 'คุณ..........';
    return /^(คุณ|นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|ดร\.|Mr\.?|Mrs\.?|Ms\.?|Miss)/i.test(n) ? n : 'คุณ' + n;
  }

  function body(r, co) {
    var c = CO[r.company] || CO.CIL, k = KINDS[r.kind] || KINDS.salary, sg = r.signer || {};
    var rows = lines(r).map(function (x) { return '<tr><td class="k">' + E(x[0]) + '</td><td class="s">:</td><td>' + E(x[1]) + '</td></tr>'; }).join('');
    var mark = r.voided ? 'ยกเลิก' : r.draft ? 'ร่าง — ยังไม่อนุมัติ' : '';
    return (mark ? '<div class="wm">' + mark + '</div>' : '') + '<div class="lh"><img src="' + E(co.lh) + '" alt=""></div>'
      + (r.no ? '<div class="ref">เลขที่ ' + E(r.no) + '</div>' : '')
      + '<h1>' + E(k.title) + '</h1>'
      + '<p class="i">หนังสือรับรองฉบับนี้ออกให้เพื่อแสดงว่า <b>' + E(nameTh(r.empName)) + '</b> ได้ปฏิบัติงานกับ <span style="white-space:nowrap">' + E(c.name) + '</span> และมีรายละเอียด ดังนี้</p>'
      + '<table class="kv">' + rows + '</table>'
      + (r.note ? '<p class="i">' + E(r.note) + '</p>' : '')
      + '<p class="i">หนังสือรับรองฉบับนี้ออกให้' + E(r.purpose || k.purpose) + '</p>'
      + '<div class="fin"><div class="stamp">' + (r.useStamp && r.stampImg ? '<img src="' + E(r.stampImg) + '" alt="">' : '') + '</div>'
      + '<div class="sg"><div>ให้ไว้ ณ วันที่ ' + E(thaiDate(r.docDate) || '..................') + '</div><div class="ln">' + (r.useSign && r.signImg ? '<img src="' + E(r.signImg) + '" alt="">' : '') + '</div>'
      + '<div>( ' + E(sg.name || '..............................') + ' )</div><div>( ' + E(sg.title || 'ผู้จัดการฝ่ายทรัพยากรบุคคล') + ' )</div></div></div>'
      + '<div class="ft"></div>';
  }

  var CSS = '@page{size:A4;margin:12mm 0 12mm}html,body{margin:0;padding:0;background:#fff}'
    + 'body{font-family:"Sarabun","Tahoma",sans-serif;font-size:12pt;line-height:1.55;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '.doc{position:relative;height:255mm;overflow:hidden;padding:14mm 20mm 0;background:#fff}.lh{background:#fff}.lh img{display:block;width:calc(100% - 12mm);height:auto;margin:0 6mm 6mm;background:#fff}'
    + 'h1{font-size:16pt;text-align:center;text-decoration:underline;margin:10mm 0 8mm}.ref{text-align:right;font-size:11pt;color:#555}'
    + 'p.i{text-indent:16mm;text-align:left;margin:0 0 5mm}.kv{margin:0 0 6mm 16mm;border-collapse:collapse}.kv td{padding:.6mm 0;vertical-align:top}'
    + '.kv .k{width:52mm}.kv .s{width:8mm;text-align:center}'
    + '.fin{display:flex;justify-content:space-between;align-items:flex-end;margin-top:8mm;break-inside:avoid}.stamp{width:64mm;height:60mm;margin-left:12mm;display:flex;align-items:center;justify-content:center}.stamp img{max-width:100%;max-height:100%;mix-blend-mode:multiply;opacity:.9}'
    + '.sg{width:86mm;text-align:center;font-size:12pt}.sg .ln{position:relative;height:20mm;margin:0 8mm 1mm;border-bottom:1.2pt dotted #333}.sg .ln img{position:absolute;left:50%;bottom:0;transform:translateX(-50%);height:22mm;width:auto;mix-blend-mode:multiply}'
    + '.wm{position:absolute;top:45%;left:0;right:0;text-align:center;font-size:40pt;font-weight:700;color:rgba(200,0,0,.22);transform:rotate(-24deg);pointer-events:none;z-index:2}'
    + '*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}'
    + '.ft{position:absolute;left:20mm;right:20mm;bottom:0;border-top:1.2pt solid #1b3a7a;height:0}';

  /** r = {kind, company, empName, empCode, position, startDate, endDate, baseSalary, travel, extras[{label,amount}], docDate, note, purpose, no, signer{name,title}} — ตราบริษัท/ลายเซ็นเป็นภาพ (stampImg/signImg เป็น data URL + useStamp/useSign) ไม่มีภาพ = เว้นว่างให้ประทับ/เซ็นจริง */
  function page(r, base) {
    var co = { lh: (base || '') + '/doc-assets/letterhead-' + (CO[r.company] ? r.company : 'CIL') + '.png'};
    return '<!doctype html><html lang="th"><head><meta charset="utf-8"><title>' + E([(KINDS[r.kind] || KINDS.salary).title, r.no, r.empCode, r.empName, r.docDate].filter(Boolean).join('_').replace(/\//g, '-')) + '</title>'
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

  g.HRCertDoc = { nameTh: nameTh, CO: CO, KINDS: KINDS, thaiDate: thaiDate, money: money, lines: lines, page: page, print: print };
  if (typeof module !== 'undefined') module.exports = g.HRCertDoc;
})(typeof window !== 'undefined' ? window : globalThis);
