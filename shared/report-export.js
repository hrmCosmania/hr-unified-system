/* ตัวส่งออกรายงานกลาง ใช้ร่วมกันทุกแอพ: พิมพ์ · PDF · Excel · CSV
 * กระดาษ A4 ขอบแคบ (บน/ซ้าย/ขวา 5 มม. · ล่าง 9 มม. เผื่อเลขหน้า) เลือกแนวตั้ง/แนวนอนและย่อตัวอักษรให้พอดีหน้าเอง
 *
 * spec = { title, org, sub, kv:[[ชื่อ, ค่า]], note, file, orient:'portrait'|'landscape'|undefined, sign:true|false,
 *          cols, rows }                                   ← รายงานตารางเดียว
 *   หรือ { ..., sections:[{ title, sheet, cols, rows, csv:false }] }  ← หลายตาราง (Excel แยกชีต)
 * cols = [{ label, get:(row)=>ค่า, sum:true|false, dec:2 }]   ค่าเป็น number = ชิดขวา มีลูกน้ำ
 * sections[].boldLast = แถวสุดท้ายเป็นแถวสรุปที่คำนวณมาแล้ว
 * spec.brand = เอกสารหัวบริษัทแบบสลิปเงินเดือน { logos:[url], company, taxId, titleEn, info:[[ชื่อ,ค่า]], highlight:[ชื่อ,ค่า], footer }
 * HRReport.run('print'|'pdf'|'xlsx'|'csv', spec) */
(function (g) {
  'use strict';
  var MM = 96 / 25.4, SIDE = 5, BOTTOM = 9;
  // เอกสารหัวบริษัทเว้นขอบ 10 มม. ให้ดูเป็นเอกสาร · ตารางของแอพอื่นคงขอบแคบ
  function edges(spec) { return spec.brand ? { side: 10, bottom: 12 } : { side: SIDE, bottom: BOTTOM }; }
  var KINDS = [['print', 'พิมพ์'], ['pdf', 'PDF'], ['xlsx', 'Excel'], ['csv', 'CSV']];
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function p2(n) { return String(n).padStart(2, '0'); }
  function clean(s) { return String(s || 'report').replace(/[\\/:*?"<>|\r\n\t]+/g, '-').replace(/\s+/g, ' ').trim(); }
  function now() { var d = new Date(); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + (d.getFullYear() + 543) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  // แปลง spec เป็นตารางค่าดิบ: หัวคอลัมน์ ชนิด ทศนิยม และยอดรวม
  function build(spec) {
    var list = spec.sections || [{ cols: spec.cols, rows: spec.rows }];
    return list.map(function (s) {
      var rows = (s.rows || []).map(function (r, i) { return s.cols.map(function (c) { var v = c.get(r, i); return v == null || (typeof v === 'number' && !isFinite(v)) ? '' : v; }); });
      var cols = s.cols.map(function (c, i) {
        var vals = rows.map(function (r) { return r[i]; }).filter(function (v) { return v !== ''; });
        var num = vals.length > 0 && vals.every(isNum);
        return { label: String(c.label), num: num, right: num || (vals.length > 0 && vals.every(function (v) { return /^-?\d+:\d\d$/.test(v); })), dec: num && (c.dec || vals.some(function (v) { return v % 1; })) ? 2 : 0, sum: !!c.sum && num };
      });
      var total = s.boldLast && rows.length ? rows.pop() : null;
      if (!total && rows.length > 1 && cols.some(function (c) { return c.sum; })) {
        total = cols.map(function (c, i) { return c.sum ? Math.round(rows.reduce(function (a, r) { return a + (isNum(r[i]) ? r[i] : 0); }, 0) * 100) / 100 : ''; });
        if (!cols[0].sum) total[0] = 'รวม';
      }
      return { title: s.title || '', sheet: s.sheet || s.title || spec.title || 'รายงาน', csv: s.csv !== false, cols: cols, rows: rows, total: total };
    });
  }

  /* ---------- พิมพ์ / PDF ---------- */
  function show(v, c) {
    if (v === '') return '';
    if (c.num && isNum(v)) return v.toLocaleString('en-US', { minimumFractionDigits: c.dec, maximumFractionDigits: c.dec });
    var m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d:\d\d).*)?$/.exec(v);
    return m ? m[3] + '/' + m[2] + '/' + (+m[1] + 543) + (m[4] ? ' ' + m[4] : '') : String(v);
  }
  var CSS = '*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#111;font-family:"Sarabun","Noto Sans Thai",Tahoma,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + 'body{font-size:11px;line-height:1.35}.hd{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;border-bottom:1.5px solid #0b2545;padding-bottom:4px;margin-bottom:5px}'
    + '.org{font-size:12px;font-weight:600}h1{font-size:16px;line-height:1.3;margin:0;color:#0b2545}.sub,.at{font-size:10.5px;color:#444}.at{text-align:right;white-space:nowrap}'
    + '.kv{display:flex;flex-wrap:wrap;gap:1px 18px;margin:0 0 5px}.kv b{font-weight:600}.note{color:#444;margin:0 0 5px;font-size:10px}h2{font-size:12.5px;margin:9px 0 3px;color:#0b2545;break-after:avoid}'
    + 'table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{break-inside:avoid}th,td{border:.6px solid #8d99a8;padding:1.5px 4px;text-align:left;vertical-align:top}'
    + 'th{background:#e6ecf4;font-weight:600;text-align:center;vertical-align:middle}td{white-space:nowrap}td.w{white-space:normal;min-width:24ch}td.r{text-align:right;font-variant-numeric:tabular-nums}'
    + 'tr.t td{font-weight:700;background:#f1f4f8}.none{text-align:center;color:#666}.wrap td{white-space:normal;min-width:0;overflow-wrap:anywhere}.wrap td.r{white-space:nowrap;overflow-wrap:normal}'
    + '.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:26px;margin-top:22px;text-align:center;break-inside:avoid;font-size:11px}.sign i{display:block;height:26px;border-bottom:1px dotted #555;margin-bottom:3px}';
  // หัวบริษัทและตารางแบบสลิปเงินเดือน (ครอบด้วย .br เพื่อไม่กระทบรายงานของแอพอื่น)
  var BRAND_CSS = '.br .bh{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;border-bottom:3px solid #0e9fb3;padding-bottom:8px;margin-bottom:8px}'
    + '.br .bb{display:flex;align-items:center;gap:10px}.br .bb img{height:38px;width:auto}.br .bco{white-space:pre-line;font-size:15px;font-weight:700;color:#0b2540}.br .bsub{font-size:10px;color:#6b7f93}'
    + '.br .bt{white-space:nowrap;text-align:right;font-size:17px;font-weight:700;color:#08707f;line-height:1.2}.br .bt span{display:block;font-size:9.5px;letter-spacing:.2em;color:#6b7f93;font-weight:600}'
    + '.br .bi{display:flex;flex-wrap:wrap;gap:4px 28px;margin-bottom:8px}.br .bi span{display:block;font-size:9.5px;color:#6b7f93}.br .bi b{font-weight:600;font-size:11px}'
    + '.br .bk{display:flex;flex-wrap:wrap;gap:6px;align-items:stretch;margin-bottom:8px}.br .bk>div{background:#f6f9fb;border-radius:8px;padding:5px 12px;min-width:110px}.br .bk span{display:block;font-size:9.5px;color:#6b7f93}.br .bk b{font-size:13px;font-variant-numeric:tabular-nums}'
    + '.br .bk>div.hi{margin-left:auto;background:linear-gradient(135deg,#0b8aa0,#0f3152);color:#fff;text-align:right;min-width:190px}.br .bk>div.hi span{color:#d9f3f6}.br .bk>div.hi b{font-size:19px}'
    + '.br h2{border-left:3px solid #0e9fb3;padding-left:6px}.br th{background:#0f3152;color:#fff;border:0;border-right:.6px solid #2c5075;font-weight:500;padding:4px 5px}'
    + '.br td{border:0;border-bottom:.6px dashed #c9d5df;padding:3px 5px}.br tr.t td{background:#eefafc;border-top:1.2px solid #0f3152;border-bottom:1.2px solid #0f3152}'
    + '.br .sign{margin-top:30px}.br .bf{margin-top:12px;font-size:9.5px;color:#6b7f93;text-align:center;border-top:.6px solid #e1e9ef;padding-top:5px}';
  function brandHead(spec) {
    var b = spec.brand;
    function box(x, cls) { return '<div' + (cls ? ' class="' + cls + '"' : '') + '><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></div>'; }
    var stats = (spec.kv || []).filter(function (x) { return !b.highlight || x[0] !== b.highlight[0]; });
    return '<div class="bh"><div class="bb">' + (b.logos || []).map(function (u) { return '<img src="' + esc(u) + '" alt="">'; }).join('')
      + '<div><div class="bco">' + esc(b.company || spec.org) + '</div>' + (b.taxId ? '<div class="bsub">เลขประจำตัวผู้เสียภาษี ' + esc(b.taxId) + '</div>' : '') + '</div></div>'
      + '<div class="bt">' + esc(spec.title) + (b.titleEn ? '<span>' + esc(b.titleEn) + '</span>' : '') + '</div></div>'
      + '<div class="bi">' + (b.info || []).concat([['พิมพ์เมื่อ', now()]]).map(function (x) { return box(x); }).join('') + '</div>'
      + (stats.length || b.highlight ? '<div class="bk">' + stats.map(function (x) { return box(x); }).join('') + (b.highlight ? box(b.highlight, 'hi') : '') + '</div>' : '');
  }
  function pageCss(land, m) {
    return '@page{size:A4 ' + (land ? 'landscape' : 'portrait') + ';margin:' + m.side + 'mm ' + m.side + 'mm ' + m.bottom + 'mm;@bottom-right{content:"หน้า " counter(page) " / " counter(pages);font:8pt Sarabun,Tahoma,sans-serif;color:#555;vertical-align:top;padding-top:1mm}}';
  }
  // ตารางกว้างมาก: ตัดคอลัมน์ที่ว่างหรือเป็น 0 ทุกแถวออกจากหน้ากระดาษ (Excel/CSV ยังครบ)
  function trim(list, cut) {
    return list.map(function (s) {
      if (s.rows.length < 2) return s;
      var keep = s.cols.map(function (c, i) { var on = s.rows.some(function (r) { return r[i] !== '' && r[i] !== 0 && r[i] !== '0:00'; }); if (!on) cut.push(c.label); return on; });
      function f(a) { return a && a.filter(function (x, i) { return keep[i]; }); }
      return Object.assign({}, s, { cols: f(s.cols), rows: s.rows.map(f), total: f(s.total) });
    });
  }
  function html(spec, compact) {
    var cut = [], list = build(spec); if (compact) list = trim(list, cut);
    var body = list.map(function (s) {
      return (s.title ? '<h2>' + esc(s.title) + '</h2>' : '') + '<table><thead><tr>' + s.cols.map(function (c) { return '<th>' + esc(c.label) + '</th>'; }).join('') + '</tr></thead><tbody>'
        + (s.rows.length ? s.rows.map(function (r) {
          return '<tr>' + r.map(function (v, i) { var t = spec.brand && v === 0 && s.cols[i].dec ? '–' : show(v, s.cols[i]); return '<td' + (s.cols[i].right ? ' class="r"' : t.length > 34 ? ' class="w"' : '') + '>' + esc(t) + '</td>'; }).join('') + '</tr>';
        }).join('') : '<tr><td class="none" colspan="' + s.cols.length + '">ไม่มีข้อมูล</td></tr>')
        + (s.total ? '<tr class="t">' + s.total.map(function (v, i) { return '<td' + (s.cols[i].right ? ' class="r"' : '') + '>' + esc(show(v, s.cols[i])) + '</td>'; }).join('') + '</tr>' : '') + '</tbody></table>';
    }).join('');
    var head = spec.brand ? brandHead(spec)
      : '<div class="hd"><div>' + (spec.org ? '<div class="org">' + esc(spec.org) + '</div>' : '') + '<h1>' + esc(spec.title) + '</h1>' + (spec.sub ? '<div class="sub">' + esc(spec.sub) + '</div>' : '') + '</div><div class="at">พิมพ์เมื่อ ' + now() + '</div></div>'
        + (spec.kv && spec.kv.length ? '<div class="kv">' + spec.kv.map(function (x) { return '<span>' + esc(x[0]) + ': <b>' + esc(x[1]) + '</b></span>'; }).join('') + '</div>' : '');
    var out = head + (spec.note ? '<p class="note">' + esc(spec.note) + '</p>' : '') + body
      + (cut.length ? '<p class="note" style="margin-top:4px">ไม่แสดงคอลัมน์ที่ไม่มีข้อมูล: ' + esc(cut.join(', ')) + '</p>' : '')
      + (spec.sign ? '<div class="sign">' + ['ผู้จัดทำ', 'ผู้ตรวจสอบ', 'ผู้อนุมัติ'].map(function (x) { return '<div><i></i>' + x + '<br>วันที่ ......../......../........</div>'; }).join('') + '</div>' : '')
      + (spec.brand && spec.brand.footer ? '<div class="bf">' + esc(spec.brand.footer) + '</div>' : '');
    return spec.brand ? '<div class="br">' + out + '</div>' : out;
  }
  // หาแนวกระดาษและขนาดตัวอักษรที่ตารางไม่ล้นหน้า
  function fit(doc, orient, side) {
    var b = doc.body, tables = [].slice.call(doc.querySelectorAll('table'));
    function ok(land, px, wrap) {
      b.style.width = Math.floor((land ? 297 : 210) * MM - 2 * side * MM) + 'px';
      b.className = wrap ? 'wrap' : '';
      tables.forEach(function (t) { t.style.fontSize = px + 'px'; });
      return tables.every(function (t) { return t.offsetWidth <= b.clientWidth + 1; });
    }
    var tries = [], sizes = [11, 10, 9, 8, 7];
    if (orient !== 'landscape') sizes.slice(0, orient ? 5 : 2).forEach(function (z) { tries.push([false, z]); });
    if (orient !== 'portrait') sizes.forEach(function (z) { tries.push([true, z]); });
    [8, 7, 6, 5].forEach(function (z) { tries.push([orient !== 'portrait', z, true]); });
    var hit = tries.find(function (t) { return ok(t[0], t[1], t[2]); }) || tries[tries.length - 1];
    b.style.width = 'auto';
    return { land: hit[0], px: hit[1], wrap: !!hit[2] };
  }
  function printIt(spec) {
    var old = document.getElementById('hr-report-frame'); if (old) old.remove();
    var f = document.createElement('iframe');
    f.id = 'hr-report-frame'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
    document.body.appendChild(f);
    var w = f.contentWindow, d = w.document, name = clean(spec.file || spec.title);
    d.open();
    d.write('<!doctype html><html lang="th"><head><meta charset="utf-8"><title>' + esc(name) + '</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap"><style>' + CSS + (spec.brand ? BRAND_CSS : '') + '</style></head><body>' + html(spec) + '</body></html>');
    d.close();
    var loaded = new Promise(function (r) { if (d.readyState === 'complete') r(); else w.addEventListener('load', r); })
      .then(function () { return Promise.all(['400', '600', '700'].map(function (x) { return d.fonts.load(x + ' 11px Sarabun', 'ก'); }).concat([].map.call(d.images, function (i) { return i.decode().catch(function () {}); }))); }).catch(function () {});
    return Promise.race([loaded, new Promise(function (r) { setTimeout(r, 3000); })]).then(function () {
      var m = edges(spec), res = fit(d, spec.orient, m.side), st = d.createElement('style');
      if (res.px < 9) { d.body.innerHTML = html(spec, true); res = fit(d, spec.orient, m.side); }
      st.textContent = pageCss(res.land, m); d.head.appendChild(st);
      var prev = document.title, done = false;
      function back() { if (!done) { done = true; document.title = prev; } }
      document.title = name; // เบราว์เซอร์ใช้ชื่อนี้เป็นชื่อไฟล์ PDF
      w.addEventListener('afterprint', back); setTimeout(back, 60000);
      w.focus(); w.print();
      return res;
    });
  }

  /* ---------- CSV ---------- */
  function csv(spec) {
    function q(v) { var s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
    var list = build(spec).filter(function (s) { return s.csv; }), b = spec.brand;
    function line(r) { return r.map(q).join(','); }
    var head = !b ? '' : [[String(b.company || spec.org).replace(/\n/g, ' · ')], b.taxId ? ['เลขประจำตัวผู้เสียภาษี', b.taxId] : null, [spec.title]].concat(b.info || [], spec.kv || [], [['พิมพ์เมื่อ', now()], []]).filter(Boolean).map(line).join('\r\n') + '\r\n';
    return '\ufeff' + head + list.map(function (s) {
      return (list.length > 1 && s.title ? q(s.title) + '\r\n' : '') + [s.cols.map(function (c) { return c.label; })].concat(s.rows, b && s.total ? [s.total] : []).map(line).join('\r\n');
    }).join('\r\n\r\n');
  }

  /* ---------- Excel (.xlsx) เขียนเองเพื่อกำหนดหน้ากระดาษ A4 / พอดีความกว้าง / หัวตารางซ้ำทุกหน้า ---------- */
  function xml(v) { return esc(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ''); }
  function colName(i) { var s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }
  function width(v) { return String(v).replace(/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g, '').length; }
  // รูปแบบเซลล์: 0 ปกติ 1 ชื่อรายงาน 2 หัวตาราง 3 ข้อความ 4 จำนวนเต็ม 5 ทศนิยม 6-8 แถวรวม 9 ข้อความชิดขวา
  // ชุดหัวบริษัท: 10 ชื่อบริษัท 11 ชื่อรายงาน 12 ตัวรอง 13 หัวตารางกรมท่า 14 ป้าย 15 ค่า 16 ยอดเด่น 17-19 แถวรวม
  var STYLES = (function () {
    function font(size, color, bold) { return '<font>' + (bold ? '<b/>' : '') + '<sz val="' + size + '"/>' + (color ? '<color rgb="FF' + color + '"/>' : '') + '<name val="Tahoma"/></font>'; }
    function fill(rgb) { return '<fill><patternFill patternType="solid"><fgColor rgb="FF' + rgb + '"/></patternFill></fill>'; }
    function edge(tag, style, rgb) { return '<' + tag + ' style="' + style + '"><color rgb="FF' + rgb + '"/></' + tag + '>'; }
    var fonts = [font(10), font(13, '', true), font(10, '', true), font(14, '0B2540', true), font(14, '08707F', true), font(9, '6B7F93'), font(10, 'FFFFFF', true), font(10, '0B2540', true), font(13, '0B2540', true)];
    var fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', fill('E6ECF4'), fill('F1F4F8'), fill('0F3152'), fill('EEFAFC')];
    var borders = ['<border/>', '<border>' + ['left', 'right', 'top', 'bottom'].map(function (x) { return edge(x, 'thin', '8D99A8'); }).join('') + '</border>',
      '<border>' + edge('bottom', 'hair', '8D99A8') + '</border>', '<border>' + edge('top', 'thin', '0F3152') + edge('bottom', 'medium', '0F3152') + '</border>'];
    var mid = '<alignment vertical="center"/>';
    // [numFmt, font, fill, border, alignment]
    var xfs = [[0, 0, 0, 0], [0, 1, 0, 0], [0, 2, 2, 1, '<alignment horizontal="center" vertical="center" wrapText="1"/>'], [0, 0, 0, 1, '<alignment vertical="top" wrapText="1"/>'], [3, 0, 0, 1], [4, 0, 0, 1], [0, 2, 3, 1], [3, 2, 3, 1], [4, 2, 3, 1], [0, 0, 0, 1, '<alignment horizontal="right"/>'],
      [0, 3, 0, 0, mid], [0, 4, 0, 0, mid], [0, 5, 0, 0], [0, 6, 4, 0, '<alignment horizontal="center" vertical="center" wrapText="1"/>'], [0, 5, 0, 0], [0, 7, 0, 0], [0, 8, 5, 0], [0, 7, 5, 3], [3, 7, 5, 3], [4, 7, 5, 3],
      [0, 0, 0, 2, '<alignment vertical="top" wrapText="1"/>'], [3, 0, 0, 2], [4, 0, 0, 2], [0, 0, 0, 2, '<alignment horizontal="right"/>']];
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts><fills count="' + fills.length + '">' + fills.join('') + '</fills><borders count="' + borders.length + '">' + borders.join('') + '</borders>'
      + '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="' + xfs.length + '">'
      + xfs.map(function (x) { return '<xf numFmtId="' + x[0] + '" fontId="' + x[1] + '" fillId="' + x[2] + '" borderId="' + x[3] + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"' + (x[4] ? ' applyAlignment="1">' + x[4] + '</xf>' : '/>'); }).join('') + '</cellXfs></styleSheet>';
  })();
  function sheetXml(spec, s, pics) {
    var out = [], n = 0;
    function cell(v, i, st) {
      var ref = colName(i) + n;
      if (v === '') return st ? '<c r="' + ref + '" s="' + st + '"/>' : '';
      return isNum(v) ? '<c r="' + ref + '" s="' + st + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" s="' + st + '" t="inlineStr"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>';
    }
    function row(vals, st, ht) { n++; out.push('<row r="' + n + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>' + vals.map(function (v, i) { return cell(v, i, typeof st === 'function' ? st(i) : st); }).join('') + '</row>'); }
    var b = spec.brand, firm = b && String(b.company || spec.org).replace(/\n/g, ' · '), title = spec.title + (s.title && s.title !== spec.title ? ' — ' + s.title : '');
    if (b) {
      if ((b.logos || []).length) row([], 0, 36); // ที่ว่างวางโลโก้
      row([firm], 10, 21);
      if (b.taxId) row(['เลขประจำตัวผู้เสียภาษี ' + b.taxId], 12);
      row([title + (b.titleEn ? '  ·  ' + b.titleEn : '')], 11, 21);
      // ข้อมูลงวดและยอดสรุปวางเป็นคู่ ป้าย/ค่า บรรทัดละคู่ อ่านได้ทุกความกว้างคอลัมน์
      (b.info || []).concat((spec.kv || []).filter(function (x) { return !b.highlight || x[0] !== b.highlight[0]; })).forEach(function (x) { row([x[0], '', x[1]], function (i) { return i ? 15 : 14; }); });
      if (b.highlight) row([b.highlight[0], '', b.highlight[1]], 16, 22);
      row([], 0, 6);
    } else {
      if (spec.org) row([spec.org], 0);
      row([title], 1);
      if (spec.sub) row([spec.sub], 0);
    }
    row(s.cols.map(function (c) { return c.label; }), b ? 13 : 2, b ? 24 : 0);
    var head = n;
    s.rows.forEach(function (r) { row(r, function (i) { return (!isNum(r[i]) ? (s.cols[i].right ? 9 : 3) : r[i] % 1 || s.cols[i].dec ? 5 : 4) === 9 ? (b ? 23 : 9) : !isNum(r[i]) ? (b ? 20 : 3) : r[i] % 1 || s.cols[i].dec ? (b ? 22 : 5) : (b ? 21 : 4); }); });
    var last = n;
    if (s.total) row(s.total, function (i) { return s.cols[i].num ? (s.cols[i].dec ? (b ? 19 : 8) : (b ? 18 : 7)) : (b ? 17 : 6); });
    if (b) {
      if (spec.sign) { row([], 0, 30); row(['ลงชื่อ ................................ ผู้จัดทำ', '', '', 'ลงชื่อ ................................ ผู้ตรวจสอบ', '', '', 'ลงชื่อ ................................ ผู้อนุมัติ'].slice(0, Math.max(1, s.cols.length)), 0); }
      if (b.footer) { row([], 0); row([b.footer], 12); }
    }
    var w = s.cols.map(function (c, i) { return Math.min(45, Math.max(6, Math.ceil(width(c.label) / 2) + 2, s.rows.reduce(function (a, r) { return Math.max(a, isNum(r[i]) ? show(r[i], c).length : width(r[i])); }, s.total ? show(s.total[i], c).length : 0) + 2)); });
    var tot = w.reduce(function (a, x) { return a + x; }, 0), land = spec.orient ? spec.orient === 'landscape' : tot > 105, lc = colName(s.cols.length - 1);
    return {
      head: head,
      xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="' + head + '" topLeftCell="A' + (head + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'
        + w.map(function (x, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + x + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' + out.join('') + '</sheetData>' + (s.rows.length ? '<autoFilter ref="A' + head + ':' + lc + last + '"/>' : '')
        + (b ? '<pageMargins left="0.4" right="0.4" top="0.4" bottom="0.55" header="0.2" footer="0.25"/>' : '<pageMargins left="0.2" right="0.2" top="0.2" bottom="0.36" header="0.1" footer="0.18"/>') + '<pageSetup paperSize="9" orientation="' + (land ? 'landscape' : 'portrait') + '" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;R&amp;8หน้า &amp;P / &amp;N</oddFooter></headerFooter>' + (pics ? '<drawing r:id="rId1"/>' : '') + '</worksheet>',
    };
  }
  // โลโก้บนหัวชีต: ทุกชีตใช้ภาพชุดเดียวกัน วางเรียงกันที่แถวแรก สูง 44px ตามสัดส่วนจริงของ PNG
  function drawing(logos, R) {
    var E = 9525, x = 0;
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="' + R + '">'
      + logos.map(function (png, i) {
        var v = new DataView(png.buffer, png.byteOffset), w = Math.round(v.getUint32(16) * 44 / v.getUint32(20)), at = x;
        x += w + 14;
        return '<xdr:absoluteAnchor><xdr:pos x="' + at * E + '" y="' + 2 * E + '"/><xdr:ext cx="' + w * E + '" cy="' + 44 * E + '"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="' + (i + 2) + '" name="logo' + (i + 1) + '"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId' + (i + 1) + '"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:absoluteAnchor>';
      }).join('') + '</xdr:wsDr>';
  }
  function xlsx(spec, logos) {
    logos = spec.brand && logos ? logos : [];
    var used = {}, list = build(spec), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
    var sheets = list.map(function (s, i) {
      var base = clean(s.sheet).replace(/[\[\]']/g, ' ').trim().slice(0, 28) || 'Sheet' + (i + 1), nm = base, k = 2;
      while (used[nm.toLowerCase()]) nm = base + ' ' + k++;
      used[nm.toLowerCase()] = 1;
      return Object.assign(sheetXml(spec, s, logos.length), { name: nm });
    });
    var files = {
      '[Content_Types].xml': H + '<Types xmlns="' + P + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>',
      '_rels/.rels': H + '<Relationships xmlns="' + P + 'relationships"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': H + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + R + '"><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + xml(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><definedNames>'
        + sheets.map(function (s, i) { return '<definedName name="_xlnm.Print_Titles" localSheetId="' + i + '">\'' + xml(s.name) + '\'!$' + s.head + ':$' + s.head + '</definedName>'; }).join('') + '</definedNames></workbook>',
      'xl/_rels/workbook.xml.rels': H + '<Relationships xmlns="' + P + 'relationships">' + sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + R + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + R + '/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml': STYLES,
    };
    sheets.forEach(function (s, i) { files['xl/worksheets/sheet' + (i + 1) + '.xml'] = s.xml; });
    if (logos.length) {
      files['[Content_Types].xml'] = files['[Content_Types].xml'].replace('<Default Extension="xml"', '<Default Extension="png" ContentType="image/png"/><Default Extension="xml"')
        .replace('</Types>', sheets.map(function (s, i) { return '<Override PartName="/xl/drawings/drawing' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'; }).join('') + '</Types>');
      logos.forEach(function (png, i) { files['xl/media/image' + (i + 1) + '.png'] = png; });
      sheets.forEach(function (s, i) {
        files['xl/worksheets/_rels/sheet' + (i + 1) + '.xml.rels'] = H + '<Relationships xmlns="' + P + 'relationships"><Relationship Id="rId1" Type="' + R + '/drawing" Target="../drawings/drawing' + (i + 1) + '.xml"/></Relationships>';
        files['xl/drawings/drawing' + (i + 1) + '.xml'] = drawing(logos, R);
        files['xl/drawings/_rels/drawing' + (i + 1) + '.xml.rels'] = H + '<Relationships xmlns="' + P + 'relationships">' + logos.map(function (x, k) { return '<Relationship Id="rId' + (k + 1) + '" Type="' + R + '/image" Target="../media/image' + (k + 1) + '.png"/>'; }).join('') + '</Relationships>';
      });
    }
    return zip(files);
  }
  // zip แบบไม่บีบอัด (ไม่ต้องพึ่งไลบรารีภายนอก)
  var CRC = null;
  function crc(b) {
    if (!CRC) { CRC = []; for (var i = 0; i < 256; i++) { var c = i; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[i] = c >>> 0; } }
    var x = 0xffffffff; for (var j = 0; j < b.length; j++) x = CRC[(x ^ b[j]) & 255] ^ (x >>> 8);
    return (x ^ 0xffffffff) >>> 0;
  }
  function zip(files) {
    var enc = new TextEncoder(), parts = [], dir = [], off = 0, dirLen = 0, names = Object.keys(files);
    function rec(len, fields) { var u = new Uint8Array(len), v = new DataView(u.buffer); fields.forEach(function (f) { if (f[2] === 4) v.setUint32(f[0], f[1], true); else v.setUint16(f[0], f[1], true); }); return u; }
    names.forEach(function (n) {
      var nb = enc.encode(n), b = typeof files[n] === 'string' ? enc.encode(files[n]) : files[n], c = crc(b);
      parts.push(rec(30, [[0, 0x04034b50, 4], [4, 20], [6, 0x0800], [12, 0x21], [14, c, 4], [18, b.length, 4], [22, b.length, 4], [26, nb.length]]), nb, b);
      dir.push(rec(46, [[0, 0x02014b50, 4], [4, 20], [6, 20], [8, 0x0800], [14, 0x21], [16, c, 4], [20, b.length, 4], [24, b.length, 4], [28, nb.length], [42, off, 4]]), nb);
      off += 30 + nb.length + b.length; dirLen += 46 + nb.length;
    });
    var all = parts.concat(dir, [rec(22, [[0, 0x06054b50, 4], [8, names.length], [10, names.length], [12, dirLen, 4], [16, off, 4]])]);
    var out = new Uint8Array(off + dirLen + 22), p = 0;
    all.forEach(function (u) { out.set(u, p); p += u.length; });
    return out;
  }

  function save(name, data, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function tip(msg) {
    var t = document.createElement('div'); t.setAttribute('role', 'status'); t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99999;background:#0b2545;color:#fff;padding:10px 18px;border-radius:10px;font:14px Sarabun,Tahoma,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);max-width:92vw';
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 4500);
  }
  // ตารางที่เห็นบนจอ → sections (หัวข้อ = h2/h3 ที่อยู่ก่อนหน้า)
  function fromDom(el) {
    return [].map.call(el.querySelectorAll('table'), function (t) {
      function txt(x) { return x.textContent.replace(/\s+/g, ' ').trim(); }
      var hs = [].filter.call(el.querySelectorAll('h2,h3'), function (h) { return h.compareDocumentPosition(t) & 4; });
      var heads = [].map.call(t.querySelectorAll('thead th'), txt);
      return {
        title: hs.length ? txt(hs[hs.length - 1]) : '',
        cols: heads.map(function (l, i) { return { label: l, get: function (r) { return r[i] == null ? '' : r[i]; } }; }),
        rows: [].filter.call(t.querySelectorAll('tbody tr'), function (r) { return r.cells.length === heads.length; }).map(function (r) {
          return [].map.call(r.cells, function (c) { var s = txt(c); return /^-?(0|[1-9]\d{0,2}(,\d{3})*|[1-9]\d*)(\.\d+)?$/.test(s) ? +s.replace(/,/g, '') : s; });
        }),
      };
    });
  }
  function run(kind, spec) {
    var file = clean(spec.file || spec.title);
    if (kind === 'csv') { save(file + '.csv', csv(spec), 'text/csv;charset=utf-8'); return tip('ดาวน์โหลด ' + file + '.csv แล้ว'); }
    if (kind === 'xlsx') {
      var done = function (logos) { save(file + '.xlsx', xlsx(spec, logos), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); tip('ดาวน์โหลด ' + file + '.xlsx แล้ว'); };
      var urls = (spec.brand && spec.brand.logos) || [];
      if (!urls.length) return done([]);
      // โลโก้โหลดไม่ได้ = ได้ไฟล์ที่ไม่มีโลโก้ ไม่ใช่ไม่ได้ไฟล์
      return Promise.all(urls.map(function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.arrayBuffer(); }).then(function (a) { return new Uint8Array(a); }); })).then(done, function () { done([]); });
    }
    if (kind === 'pdf') tipPdf();
    return printIt(spec);
  }
  function tipPdf() { tip('ในหน้าต่างพิมพ์ เลือกปลายทาง “บันทึกเป็น PDF” แล้วกดบันทึก'); }
  function buttons(cls) { return KINDS.map(function (k) { return '<button type="button" class="' + cls + '" data-hrx="' + k[0] + '">' + k[1] + '</button>'; }).join(''); }
  // ผูกปุ่มทั้ง 4 ใน el · getSpec(kind) คืน spec (null = ไม่มีข้อมูล)
  function bind(el, getSpec) {
    [].forEach.call(el.querySelectorAll('[data-hrx]'), function (b) {
      b.addEventListener('click', function () { var s = getSpec(b.dataset.hrx); if (s) run(b.dataset.hrx, s); });
    });
  }

  var api = { KINDS: KINDS, run: run, bind: bind, buttons: buttons, fromDom: fromDom, tipPdf: tipPdf, html: html, csv: csv, xlsx: xlsx, build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.HRReport = api;
})(typeof window !== 'undefined' ? window : globalThis);
