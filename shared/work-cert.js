/* หนังสือรับรองการทำงาน (หน้าจัดทำเอกสาร): ออกเลขที่ + ทะเบียนการออก + พิมพ์ด้วยหัวกระดาษบริษัท
   เลขที่และทะเบียนอยู่ในตาราง hr_certificates (supabase/migrations/20261224000100_hr_certificates.sql)
   ตัวเลขเงินเดือนพิมพ์ลงเอกสารอย่างเดียว ไม่บันทึกลงฐานข้อมูล */
(function(){
  'use strict';
  var CO = { CMN:'บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด', CIL:'บริษัท คอสซูติค อินโนเวชั่น แลบอราทอรี่ส์ จำกัด' };
  var PURPOSES = ['ใช้เป็นหลักฐานตามที่พนักงานร้องขอ','ยื่นขอสินเชื่อ / บัตรเครดิต','ยื่นขอวีซ่า','สมัครงาน / ศึกษาต่อ'];

  function E(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function thDate(v){
    var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if(!m) return '';
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.toLocaleDateString('th-TH', { day:'numeric', month:'long', year:'numeric', timeZone:'UTC' });
  }
  /* จำนวนเงินเป็นตัวอักษร */
  function bahtText(v){
    var n = Number(String(v || '').replace(/[^\d.]/g, '')); if(!v || !isFinite(n) || n <= 0) return '';
    var D = ['','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'], P = ['','สิบ','ร้อย','พัน','หมื่น','แสน'];
    function read(x){ var t = '', s = String(x), L = s.length; for(var i = 0; i < L; i++){ var d = +s[i], p = L - i - 1; if(!d) continue;
      t += (p === 0 && d === 1 && L > 1 ? 'เอ็ด' : p === 1 && d === 2 ? 'ยี่' : p === 1 && d === 1 ? '' : D[d]) + P[p]; } return t; }
    function big(x){ return x >= 1e6 ? big(Math.floor(x / 1e6)) + 'ล้าน' + (x % 1e6 ? read(x % 1e6) : '') : read(x); }
    var all = Math.round(n * 100), baht = Math.floor(all / 100), st = all % 100;
    return (baht ? big(baht) + 'บาท' : '') + (st ? read(st) + 'สตางค์' : 'ถ้วน');
  }

  /* ฉบับพิมพ์: rec = แถวในทะเบียน · salary = ตัวเลขที่กรอกตอนพิมพ์ (ไม่เก็บ) */
  function body(rec, salary, base){
    var s = rec.snap || {}, co = rec.company === 'CIL' ? 'CIL' : 'CMN';
    var money = Number(String(salary || '').replace(/[^\d.]/g, ''));
    var name = E(rec.emp_name), cname = E(CO[co]);
    var work = s.endDate
      ? 'เคยเป็นพนักงานของ ' + cname + ' ตั้งแต่วันที่ ' + E(thDate(s.startDate)) + ' ถึงวันที่ ' + E(thDate(s.endDate))
      : 'เป็นพนักงานของ ' + cname + ' ตั้งแต่วันที่ ' + E(thDate(s.startDate)) + ' จนถึงปัจจุบัน';
    var pos = 'ตำแหน่ง ' + E(s.position || '-') + (s.department ? ' แผนก ' + E(s.department) : '');
    var pay = money > 0 ? ' โดย' + (s.endDate ? 'ได้รับเงินเดือนสุดท้าย' : 'ได้รับเงินเดือน') + 'เดือนละ ' + money.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 }) + ' บาท (' + bahtText(money) + ')' : '';
    return '<img class="lh" src="' + E((base || '') + '/doc-assets/letterhead-' + co + '.png') + '" alt="">'
      + (rec.voided_at ? '<div class="void">ยกเลิก</div>' : '')
      + '<div class="no">ที่ ' + E(rec.doc_no) + '</div>'
      + '<h1>หนังสือรับรองการทำงาน</h1>'
      + '<p>หนังสือฉบับนี้ให้ไว้เพื่อรับรองว่า <b>' + name + '</b> รหัสพนักงาน ' + E(rec.emp_code) + ' ' + work + ' ' + pos + pay + '</p>'
      + (rec.purpose ? '<p>ออกให้เพื่อ' + E(rec.purpose) + '</p>' : '')
      + '<p class="given">ให้ไว้ ณ วันที่ ' + E(thDate(s.date)) + '</p>'
      + '<div class="sign">ลงชื่อ ......................................................<br>( ' + E(s.signer || '......................................') + ' )<br>' + E(s.signerTitle || '') + '<br>' + cname + '</div>';
  }
  var CSS = '@page{size:A4;margin:10mm 0}html,body{margin:0;background:#fff;color:#111;font:12.5pt/1.9 "Sarabun",Tahoma,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '.wrap{padding:0 22mm;position:relative}.lh{display:block;width:100%;height:auto;margin:0 0 6mm}.no{text-align:right}h1{text-align:center;font-size:17pt;margin:8mm 0}'
    + 'p{text-indent:18mm;margin:0 0 5mm;text-align:justify}.given{margin-top:10mm}.sign{margin:22mm 0 0 45%;text-align:center}'
    + '.void{position:absolute;top:45%;left:0;right:0;text-align:center;font-size:90pt;font-weight:700;color:rgba(200,0,0,.22);transform:rotate(-20deg)}';
  function page(rec, salary, base){
    return '<!doctype html><html lang="th"><head><meta charset="utf-8"><title>' + E(('หนังสือรับรอง ' + rec.doc_no + ' ' + rec.emp_name).replace(/[\\/:*?"<>|]/g, '-')) + '</title>'
      + '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet"><style>' + CSS + '</style></head><body><div class="wrap">' + body(rec, salary, base) + '</div></body></html>';
  }

  var api = { page: page, thDate: thDate, bahtText: bahtText };
  if(typeof module !== 'undefined') module.exports = api;
  if(typeof window === 'undefined' || typeof document === 'undefined') return;
  window.HRWorkCert = api;

  /* ---------- หน้าจอ ---------- */
  var rows = [], loaded = false, loadErr = '', q = '', busy = false;
  function cf(){ return (typeof companyFilter !== 'undefined') ? companyFilter : 'ALL'; }
  function emps(){ return ((typeof DB !== 'undefined' && DB.employees) || []).filter(function(e){ return cf() === 'ALL' || e.company === cf(); })
    .sort(function(a, b){ return String(a.fullName || '').localeCompare(String(b.fullName || ''), 'th'); }); }
  function label(e){ return e.empCode + ' · ' + e.fullName; }
  function today(){ return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10); }
  function signer(co){ var t = (typeof DB !== 'undefined' && DB.settings && DB.settings.docTemplates && DB.settings.docTemplates.signer) || {}; return t[co] || {}; }

  /* เปิดหน้าต่างพิมพ์ (ต้องเปิดทันทีตอนคลิก ไม่งั้นเบราว์เซอร์บล็อก) */
  function openWin(){ var w = window.open('', '_blank'); if(!w) window.alert('เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาต pop-up แล้วกดอีกครั้ง'); else w.document.write('กำลังเตรียมเอกสาร...'); return w; }
  function printIn(w, rec, salary){
    w.document.open(); w.document.write(page(rec, salary, location.origin)); w.document.close();
    var t0 = Date.now();
    (function go(){
      var wait = Array.prototype.some.call(w.document.images, function(i){ return !i.complete; }) || (w.document.fonts && w.document.fonts.status !== 'loaded');
      if(wait && Date.now() - t0 < 5000) return setTimeout(go, 150);
      setTimeout(function(){ try{ w.focus(); w.print(); }catch(e){} }, 400);
    })();
  }

  function load(){
    if(typeof supabaseClient === 'undefined') return Promise.resolve();
    return supabaseClient.from('hr_certificates').select('*').order('issued_at', { ascending:false }).limit(1000).then(function(r){
      loadErr = r.error ? r.error.message : ''; rows = r.data || []; loaded = !r.error; paintLog();
    });
  }

  function card(){
    var view = document.getElementById('view-documents'); if(!view) return null;
    var c = document.getElementById('wcCard');
    if(!c){
      c = document.createElement('section'); c.className = 'card sc-hist'; c.id = 'wcCard';
      var first = view.querySelector(':scope > section.card'); if(first) first.insertAdjacentElement('beforebegin', c); else view.appendChild(c);
      c.innerHTML = '<div class="sc-top"><h2>📄 หนังสือรับรองการทำงาน</h2></div>'
        + '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:8px">'
        + '<label style="flex:2;min-width:220px">พนักงาน<input id="wc_emp" list="wcEmps" placeholder="พิมพ์ชื่อ / รหัส" autocomplete="off"></label><datalist id="wcEmps"></datalist>'
        + '<label style="flex:2;min-width:200px">ออกให้เพื่อ<input id="wc_purpose" list="wcPurposes"></label><datalist id="wcPurposes">' + PURPOSES.map(function(p){ return '<option value="' + E(p) + '"></option>'; }).join('') + '</datalist>'
        + '<label style="flex:1;min-width:150px">เงินเดือน (ถ้าต้องระบุ)<input id="wc_salary" inputmode="decimal" placeholder="เว้นว่าง = ไม่ระบุ" autocomplete="off"></label>'
        + '<label style="flex:1;min-width:150px">ผู้ลงนาม<input id="wc_signer"></label>'
        + '<label style="flex:1;min-width:150px">ตำแหน่งผู้ลงนาม<input id="wc_title"></label>'
        + '<button class="btn-primary" id="wc_issue">ออกเลขที่ + พิมพ์</button></div>'
        + '<div class="sub" style="margin-bottom:10px">ตัวเลขเงินเดือนพิมพ์ลงเอกสารเท่านั้น ไม่บันทึกไว้ · ทุกฉบับมีเลขที่และอยู่ในทะเบียนด้านล่าง (ลบไม่ได้ ยกเลิกได้)</div>'
        + '<div class="sc-top"><b>ทะเบียนการออกหนังสือรับรอง</b><input id="wc_q" placeholder="ค้นหา เลขที่ / ชื่อ / รหัส"></div>'
        + '<div class="table-wrap" id="wc_log"></div>';
      c.querySelector('#wc_issue').addEventListener('click', issue);
      c.querySelector('#wc_q').addEventListener('input', function(ev){ q = ev.target.value; paintLog(); });
      c.querySelector('#wc_emp').addEventListener('change', function(){
        var e = pick(); if(!e) return;
        var last = rows.find(function(r){ return r.company === e.company && r.snap && r.snap.signer; }); var s = signer(e.company); if(!s.name && last) s = { name:last.snap.signer, title:last.snap.signerTitle };
        if(!c.querySelector('#wc_signer').value) c.querySelector('#wc_signer').value = s.name || '';
        if(!c.querySelector('#wc_title').value) c.querySelector('#wc_title').value = s.title || '';
      });
      c.querySelector('#wc_log').addEventListener('click', function(ev){
        var b = ev.target.closest('button[data-act]'); if(!b) return;
        var rec = rows.find(function(x){ return String(x.id) === b.dataset.id; }); if(!rec) return;
        if(b.dataset.act === 'print') reprint(rec); else voidDoc(rec);
      });
    }
    return c;
  }
  function pick(){ var v = (document.getElementById('wc_emp') || {}).value || ''; return emps().find(function(e){ return label(e) === v || e.empCode === v.trim(); }); }

  function paintLog(){
    var box = document.getElementById('wc_log'); if(!box) return;
    if(loadErr){ box.innerHTML = '<div class="empty">เปิดทะเบียนไม่ได้: ' + E(loadErr) + '</div>'; return; }
    var k = q.trim().toLowerCase();
    var list = rows.filter(function(r){ return (cf() === 'ALL' || r.company === cf()) && (!k || [r.doc_no, r.emp_name, r.emp_code, r.purpose].join(' ').toLowerCase().indexOf(k) >= 0); });
    box.innerHTML = '<table><thead><tr><th>เลขที่</th><th>พนักงาน</th><th>ออกให้เพื่อ</th><th>ผู้ออก / เวลา</th><th></th></tr></thead><tbody>'
      + (list.length ? list.map(function(r){
        return '<tr><td><b>' + E(r.doc_no) + '</b>' + (r.voided_at ? '<div class="small" style="color:#c00">ยกเลิก: ' + E(r.void_reason) + '</div>' : '') + '</td>'
          + '<td>' + E(r.emp_name) + '<div class="small">' + E(r.emp_code) + (r.has_salary ? ' · ระบุเงินเดือน' : '') + '</div></td>'
          + '<td>' + E(r.purpose || '-') + '</td>'
          + '<td>' + E(r.issued_by_name) + '<div class="small">' + E(new Date(r.issued_at).toLocaleString('th-TH', { dateStyle:'medium', timeStyle:'short' })) + '</div></td>'
          + '<td style="white-space:nowrap"><button class="btn-ghost btn-sm" data-act="print" data-id="' + E(r.id) + '">🖨 พิมพ์ซ้ำ</button>'
          + (r.voided_at ? '' : ' <button class="btn-danger btn-sm" data-act="void" data-id="' + E(r.id) + '">ยกเลิก</button>') + '</td></tr>';
      }).join('') : '<tr><td colspan="5"><div class="empty">' + (loaded ? 'ยังไม่มีการออกหนังสือรับรอง' : 'กำลังโหลด...') + '</div></td></tr>')
      + '</tbody></table>';
  }

  function issue(){
    if(busy) return;
    var e = pick(); if(!e) return window.alert('กรุณาเลือกพนักงานจากรายชื่อ');
    if(!e.startDate) return window.alert('พนักงานคนนี้ยังไม่มีวันเริ่มงานในทะเบียน กรุณาใส่ก่อนออกหนังสือ');
    var val = function(id){ return document.getElementById(id).value.trim(); };
    var salary = val('wc_salary');
    if(salary && !(Number(salary.replace(/[^\d.]/g, '')) > 0)) return window.alert('เงินเดือนไม่ถูกต้อง');
    var ended = e.status === 'Inactive';
    if(ended && !e.endDate) return window.alert('พนักงานพ้นสภาพแล้วแต่ยังไม่มีวันสิ้นสุดงานในทะเบียน กรุณาใส่ก่อน');
    var snap = { startDate:e.startDate, endDate:ended ? e.endDate : '', position:e.position || '', department:e.department || '', signer:val('wc_signer'), signerTitle:val('wc_title'), date:today() };
    if(!window.confirm('ออกเลขที่หนังสือรับรองให้ ' + e.fullName + ' ใช่ไหม?\n(เลขที่จะถูกบันทึกในทะเบียนและลบไม่ได้)')) return;
    var w = openWin(); if(!w) return;
    busy = true;
    supabaseClient.rpc('hr_cert_issue', { p: { company:e.company, empCode:e.empCode, empName:e.fullName, purpose:val('wc_purpose'), hasSalary:!!salary, snap:snap } }).then(function(r){
      busy = false;
      if(r.error){ w.close(); return window.alert('ออกเอกสารไม่สำเร็จ: ' + r.error.message); }
      var rec = Array.isArray(r.data) ? r.data[0] : r.data;
      printIn(w, rec, salary);
      document.getElementById('wc_emp').value = ''; document.getElementById('wc_salary').value = '';
      load();
    }, function(err){ busy = false; w.close(); window.alert('ออกเอกสารไม่สำเร็จ: ' + err.message); });
  }
  function reprint(rec){
    var salary = '';
    if(rec.has_salary){ salary = window.prompt('ฉบับนี้ระบุเงินเดือน (ระบบไม่เก็บตัวเลขไว้) กรุณากรอกเงินเดือนตามฉบับเดิม'); if(salary === null) return; }
    var w = openWin(); if(w) printIn(w, rec, salary);
  }
  function voidDoc(rec){
    var why = window.prompt('ยกเลิกเลขที่ ' + rec.doc_no + ' เพราะอะไร?'); if(!why || !why.trim()) return;
    supabaseClient.rpc('hr_cert_void', { p_id: rec.id, p_reason: why }).then(function(r){ if(r.error) window.alert(r.error.message); load(); });
  }

  function render(){
    var c = card(); if(!c) return;
    document.getElementById('wcEmps').innerHTML = emps().map(function(e){ return '<option value="' + E(label(e)) + '"></option>'; }).join('');
    paintLog(); load();
  }
  window.wcRender = render;
  if(typeof TAB_RENDERERS !== 'undefined' && TAB_RENDERERS.documents){
    var prev = TAB_RENDERERS.documents;
    TAB_RENDERERS.documents = function(){ prev.apply(this, arguments); render(); };
  }
})();
