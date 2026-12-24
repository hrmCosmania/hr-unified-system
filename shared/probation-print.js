/* เอกสารพิมพ์ "แบบประเมินผลการทดลองงาน" (ทางการ + หัวกระดาษบริษัท doc-assets/letterhead-CMN|CIL.png)
   ใช้ร่วมกัน: แบบฟอร์มหัวหน้า, หน้าดูผลเก่า, และระบบหลัก
   พิมพ์ด้วยเครื่องพิมพ์ของเบราว์เซอร์ (เลือก "บันทึกเป็น PDF") — ตัวอักษรไทยไม่ซ้อนและข้อความยาวขึ้นบรรทัดใหม่เอง
   HRProbationDoc.print(p)  p = ข้อมูลชุดเดียวกับที่แบบฟอร์มส่ง (emp_name, emp_id, score_N_*, ...) + company (ไม่ระบุ = ดูจากรหัส) */
(function(){
  'use strict';
  var CRITERIA = [
    ['ความรู้ความเข้าใจในงาน', 'เข้าใจในลักษณะงาน หน้าที่ และขั้นตอนการทำงานที่ได้รับมอบหมาย'],
    ['คุณภาพของงาน', 'ผลงานมีความถูกต้อง ครบถ้วน ได้มาตรฐาน และเป็นไปตามที่กำหนด'],
    ['ปริมาณงาน / ความรับผิดชอบ', 'สามารถปฏิบัติงานได้ตามปริมาณงานและรับผิดชอบงานที่ได้รับมอบหมาย'],
    ['การทำงานเป็นระบบและการวางแผน', 'สามารถจัดลำดับความสำคัญของงาน วางแผนและติดตามงานได้อย่างเหมาะสม'],
    ['การทำงานเป็นทีม', 'ให้ความร่วมมือ ช่วยเหลือเพื่อนร่วมงาน และสื่อสารได้อย่างมีประสิทธิภาพ'],
    ['การสื่อสาร', 'สื่อสารได้ชัดเจน เข้าใจง่าย ทั้งการพูด การเขียน และการประสานงาน'],
    ['ความรับผิดชอบและความน่าเชื่อถือ', 'รับผิดชอบต่องาน ตรงต่อเวลา และสามารถเชื่อถือได้'],
    ['การเรียนรู้และพัฒนา', 'เปิดใจเรียนรู้สิ่งใหม่ และนำความรู้ไปพัฒนาการทำงานได้ดี'],
    ['ทัศนคติและพฤติกรรมในการทำงาน', 'มีทัศนคติที่ดี กระตือรือร้น และปฏิบัติตามระเบียบของงาน'],
    ['การปฏิบัติตามระเบียบและวินัย', 'ปฏิบัติตามนโยบาย ระเบียบ และข้อกำหนดขององค์กรอย่างเคร่งครัด']
  ];
  var MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];

  function E(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function text(s){ return E(String(s == null ? '' : s).trim()).replace(/\r?\n/g, '<br>'); }
  function has(p, keys){ return keys.some(function(k){ return String(p[k] == null ? '' : p[k]).trim() !== ''; }); }

  /* 2026-08-09T17:00:00.000Z (จาก Google Sheets = เที่ยงคืนเวลาไทย) หรือ 2026-08-10 → 10 สิงหาคม 2569 */
  function date(v){
    var s = String(v == null ? '' : v).trim(); if(!s) return '';
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(T.*)?$/); if(!m) return E(s);
    var y = +m[1], mo = +m[2], d = +m[3];
    if(m[4]){ var t = new Date(Date.parse(s) + 7 * 3600000); if(!isNaN(t)){ y = t.getUTCFullYear(); mo = t.getUTCMonth() + 1; d = t.getUTCDate(); } }
    return d + ' ' + MONTHS[mo - 1] + ' ' + (y < 2400 ? y + 543 : y);
  }
  function company(p){
    var c = String(p.company || '').toUpperCase(); if(c === 'CMN' || c === 'CIL') return c;
    return /^CIL/i.test(String(p.emp_id || '').trim()) ? 'CIL' : 'CMN';
  }
  function keyFor(p, prefix){ return Object.keys(p).filter(function(k){ return k.indexOf(prefix) === 0; })[0]; }

  function body(p, base){
    p = p || {};
    var co = company(p), total = 0, section = 0;
    var head = function(t){ return '<h2>' + (++section) + '. ' + t + '</h2>'; };
    var info = function(a, av, b, bv){ return '<tr><th>' + a + '</th><td>' + av + '</td>' + (b ? '<th>' + b + '</th><td>' + bv + '</td>' : '<th></th><td></td>') + '</tr>'; };
    var pairs = function(title, rows){
      /* ไม่มีข้อมูลก็แสดงหัวข้อพร้อมช่องว่างไว้ให้เขียนเพิ่ม */
      return head(title) + '<table class="t pairs"><tbody>' + rows.map(function(r){ return '<tr><th>' + r[0] + '</th><td>' + text(p[r[1]]) + '</td></tr>'; }).join('') + '</tbody></table>';
    };
    var grid = function(title, heads, widths, prefix, keys, count){
      var rows = '';
      for(var i = 1; i <= count; i++){
        var ks = keys.map(function(k){ return prefix + '_' + i + '_' + k; });
        if(has(p, ks)) rows += '<tr>' + ks.map(function(k){ return '<td>' + text(p[k]) + '</td>'; }).join('') + '</tr>';
      }
      if(!rows) rows = new Array(count + 1).join('<tr class="blank">' + new Array(keys.length + 1).join('<td></td>') + '</tr>');
      return head(title) + '<table class="t"><thead><tr>' + heads.map(function(h, i){ return '<th style="width:' + widths[i] + '">' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table>';
    };

    var scores = CRITERIA.map(function(c, i){
      var sk = keyFor(p, 'score_' + (i + 1) + '_'), ck = keyFor(p, 'score_comment_' + (i + 1) + '_');
      var n = Number(sk ? p[sk] : 0) || 0; total += n;
      return '<tr><td class="c">' + (i + 1) + '</td><td><b>' + E(c[0]) + '</b><div class="desc">' + E(c[1]) + '</div></td><td class="c score">' + (n || '-') + '</td><td>' + text(ck ? p[ck] : '') + '</td></tr>';
    }).join('');

    var title = '<h1>แบบประเมินผลการทดลองงาน</h1><div class="en">PROBATION PERFORMANCE EVALUATION FORM</div><div class="conf">เอกสารลับ</div>';
    var html = title;

    html += head('ข้อมูลพนักงานและผู้ประเมิน') + '<table class="t info"><tbody>'
      + info('ชื่อ-นามสกุล', text(p.emp_name), 'รหัสพนักงาน', text(p.emp_id))
      + info('ตำแหน่ง', text(p.position), 'แผนก/ฝ่าย', text(p.department))
      + info('วันเริ่มทดลองงาน', date(p.start_date), 'วันสิ้นสุดทดลองงาน', date(p.end_date))
      + info('ผู้ประเมิน', text(p.evaluator), 'ตำแหน่งผู้ประเมิน', text(p.eval_position))
      + info('วันที่ประเมิน', date(p.eval_date)) + '</tbody></table>';

    html += head('ผลการประเมิน') + '<div class="note">คะแนนข้อละ 1 – 5 (5 = สูงสุด)</div><table class="t"><thead><tr><th style="width:6%">ข้อ</th><th>หัวข้อการประเมิน</th><th style="width:8%">คะแนน</th><th style="width:31%">ความคิดเห็นผู้ประเมิน</th></tr></thead><tbody>' + scores
      + '<tr class="sum"><td></td><td><b>คะแนนรวม (เต็ม 50)</b></td><td class="c score">' + total + '</td><td><b>คิดเป็นร้อยละ ' + total * 2 + '</b></td></tr></tbody></table>';

    var result = String(p.result || '').trim();
    var box = function(label){ return '<span class="opt"><span class="box">' + (result === label ? '✓' : '') + '</span>' + label + '</span>'; };
    html += '<div class="keep">' + head('สรุปผลการทดลองงาน') + '<div class="result">' + box('ผ่านการทดลองงาน') + box('ผ่านการทดลองงาน โดยมีเงื่อนไข') + box('ไม่ผ่านการทดลองงาน') + '</div>'
      + (String(p.cond_note || '').trim() ? '<div class="cond"><b>เงื่อนไข:</b> ' + text(p.cond_note) + '</div>' : '') + '</div>';

    html += pairs('ข้อเสนอแนะ', [['สิ่งที่ควรรักษาไว้ (Keep)', 'feedback_keep'], ['สิ่งที่ควรเริ่มทำ (Start)', 'feedback_start'], ['สิ่งที่ควรปรับหรือหยุดทำ (Stop / Change)', 'feedback_stop']]);
    html += pairs('บันทึกการสนทนา', [['ยืนยันผล', 'note_c1'], ['ทบทวนช่วงทดลองงาน', 'note_c2'], ['KPI รอบถัดไป', 'note_c3'], ['เส้นทางอาชีพ (Career Path)', 'note_c4'], ['สิทธิ์หลังผ่านทดลองงาน', 'note_c5'], ['การสนับสนุนเพิ่มเติม', 'note_c6']]);
    html += pairs('การประเมินการรักษาพนักงาน (Retention Assessment)', [['ระดับ', 'retention_level'], ['บทบาทสำคัญต่อทีม', 'c7_role_impact'], ['ผลกระทบหากขาดพนักงาน', 'c7_loss_impact'], ['ความยากในการทดแทน', 'c7_replacement_difficulty'], ['ปัจจัยรักษาพนักงาน', 'c7_retention_factor']]);
    html += grid('ตัวชี้วัดและเป้าหมาย (KPI)', ['เป้าหมาย / KPI', 'เกณฑ์วัดผล', 'ระยะเวลา', 'น้ำหนัก'], ['35%', '39%', '15%', '11%'], 'kpi', ['goal', 'criteria', 'period', 'weight'], 5);
    html += grid('แผนพัฒนารายบุคคล (IDP)', ['ด้านที่พัฒนา', 'แผนดำเนินการ', 'ทรัพยากร', 'ระยะเวลา', 'ผู้รับผิดชอบ'], ['21%', '30%', '19%', '14%', '16%'], 'idp', ['area', 'plan', 'resource', 'period', 'owner'], 3);

    var sign = function(role, name, pos, d){
      return '<td><div class="line">ลงชื่อ ..................................................</div><div>( ' + (String(name || '').trim() ? E(name) : '..............................................') + ' )</div><div><b>' + role + '</b></div>'
        + '<div>ตำแหน่ง ' + (String(pos || '').trim() ? E(pos) : '..................................') + '</div><div>วันที่ ........../........../..........</div></td>';
    };
    html += '<div class="keep">' + head('การลงนาม') + '<table class="sig"><tr>'
      + sign('ผู้ประเมิน', p.sig_evaluator_name || p.evaluator, p.sig_evaluator_pos || p.eval_position)
      + sign('พนักงานผู้รับการประเมิน', p.sig_receiver_name || p.emp_name, p.sig_receiver_pos || p.position)
      + sign('ผู้อนุมัติ', p.sig_md_name, p.sig_md_pos) + '</tr></table></div>';

    var lh = (base || '') + '/doc-assets/letterhead-' + co + '.png';
    return '<table class="pg"><thead><tr><td><img class="lh" src="' + E(lh) + '" alt="หัวกระดาษ ' + co + '"></td></tr></thead><tbody><tr><td>' + html + '</td></tr></tbody></table>';
  }

  var CSS = '@page{size:A4;margin:8mm 0 14mm;@bottom-right{content:"หน้า " counter(page) " / " counter(pages);font:9pt Sarabun,Tahoma,sans-serif;color:#555;margin-right:14mm}}'
    + 'html,body{margin:0;padding:0;background:#fff}body{font-family:"Sarabun","Tahoma",sans-serif;font-size:10pt;line-height:1.4;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '.pg{width:100%;border-collapse:collapse}.pg>thead>tr>td,.pg>tbody>tr>td{padding:0 14mm}.lh{display:block;width:92%;height:auto;margin:0 auto 2mm}'
    + 'h1{font-size:15pt;text-align:center;margin:0;color:#0b1f4d}.en{text-align:center;font-size:9pt;color:#444}.conf{text-align:right;font-size:9pt;color:#555;margin-top:-4mm}'
    + 'h2{font-size:11pt;color:#0b1f4d;border-bottom:1.2pt solid #0b1f4d;padding-bottom:1mm;margin:3.5mm 0 1.8mm;break-after:avoid}'
    + '.t{width:100%;border-collapse:collapse;table-layout:fixed}.t th,.t td{border:.6pt solid #666;padding:1mm 2mm;vertical-align:top;text-align:left;overflow-wrap:anywhere}'
    + '.t th{background:#eef1f7;font-weight:600}.t thead th{text-align:center}.t tr{break-inside:avoid}.info th{width:20%}.info td{width:30%}.pairs th{width:27%}.pairs td{height:8mm}.blank td{height:7mm}'
    + '.t td.c{text-align:center}.score{font-weight:700;font-size:11.5pt}.desc{font-size:8.3pt;color:#555;line-height:1.3}.sum td{background:#eef1f7}.note{font-size:9pt;color:#555;margin-bottom:1mm}'
    + '.keep{break-inside:avoid}.result{display:flex;flex-wrap:wrap;gap:3mm 9mm}.opt{display:inline-flex;align-items:center;gap:2mm}.box{display:inline-flex;align-items:center;justify-content:center;width:4mm;height:4mm;border:.8pt solid #111;font-weight:700;font-size:11pt;line-height:1}.cond{margin-top:2mm}'
    + '.sig{width:100%;table-layout:fixed;border-collapse:collapse;text-align:center;font-size:10pt}.sig td{padding:2mm 1mm;vertical-align:top}.sig .line{margin-top:6mm}';

  function page(p, base){
    var name = ['แบบประเมินทดลองงาน', p && p.emp_id, p && p.emp_name, p && p.eval_date].filter(Boolean).join('_');
    return '<!doctype html><html lang="th"><head><meta charset="utf-8"><title>' + E(name.replace(/[\\/:*?"<>|]/g, '_')) + '</title>'
      + '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet"><style>' + CSS + '</style></head><body>' + body(p, base) + '</body></html>';
  }

  function print(p){
    var w = window.open('', '_blank');
    if(!w){ window.alert('เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาต pop-up แล้วกดอีกครั้ง'); return false; }
    w.document.write(page(p, location.origin)); w.document.close();
    /* รอหัวกระดาษและฟอนต์โหลดก่อนสั่งพิมพ์ (สูงสุด 5 วินาที) */
    var t0 = Date.now();
    (function go(){
      var waiting = Array.prototype.some.call(w.document.images, function(i){ return !i.complete; }) || (w.document.fonts && w.document.fonts.status !== 'loaded');
      if(waiting && Date.now() - t0 < 5000) return setTimeout(go, 150);
      setTimeout(function(){ try{ w.focus(); w.print(); }catch(e){} }, 400);
    })();
    return true;
  }

  var api = { page: page, print: print, date: date, company: company };
  if(typeof window !== 'undefined') window.HRProbationDoc = api;
  if(typeof module !== 'undefined') module.exports = api;
})();
