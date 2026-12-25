/* ช่องกรอกหนังสือรับรอง ใช้ในหน้า /documents/ (ตัวแปร DB, saveDB, supabaseClient ฯลฯ มาจาก documents/data.js)
   หนังสือรับรอง (เงินเดือน/การทำงาน/การผ่านงาน) — หัวกระดาษเปลี่ยนตามบริษัทของพนักงาน; พิมพ์จาก /shared/cert-print.js
   ตัวเลขเงินเดือนไม่ลง hr_db; ฉบับที่ส่งอนุมัติเก็บแยกใน hr_document_pay (shared/cert-register.js) · ชื่อผู้ลงนามจำต่อบริษัท (settings.certSigners) */
(function(){
  'use strict';
  var esc = function(s){ return escapeHtml(String(s==null?'':s)); };
  var attr = function(s){ return v4EscapeAttr(s); };
  var C = window.HRCertDoc, S = null;
  function emp(c){ return (DB.employees||[]).find(function(e){ return e.empCode===c; }); }
  function today(){ var d = new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function signers(){ DB.settings = DB.settings||{}; DB.settings.certSigners = DB.settings.certSigners||{}; return DB.settings.certSigners; }
  function signer(co){ return signers()[co] || {name:'', title:'ผู้จัดการฝ่ายทรัพยากรบุคคล'}; }
  function assets(){ DB.settings = DB.settings||{}; DB.settings.certAssets = DB.settings.certAssets||{}; return DB.settings.certAssets; }
  function asset(co){ return assets()[co] || {stamp:'', sign:''}; }
  window.certImg = function(kind, input){
    var f = input.files && input.files[0]; if(!f) return;
    if(!/^image\//.test(f.type)){ toast('เลือกไฟล์รูปภาพ (PNG พื้นหลังโปร่งใสดีที่สุด)'); return; }
    var fr = new FileReader();
    fr.onload = function(){ var im = new Image(); im.onload = function(){
      var k = Math.min(1, 520/Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width*k); c.height = Math.round(im.height*k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      var a = assets(); a[S.company] = Object.assign({stamp:'', sign:''}, a[S.company]); a[S.company][kind] = c.toDataURL('image/png');
      S[kind==='stamp'?'useStamp':'useSign'] = true; saveDB(); view(); toast('บันทึกรูป'+(kind==='stamp'?'ตราบริษัท':'ลายเซ็น')+'ของ '+S.company+' แล้ว'); };
      im.src = fr.result; };
    fr.readAsDataURL(f);
  };
  window.certImgDel = function(kind){ var a = assets(); if(a[S.company]){ a[S.company][kind] = ''; } S[kind==='stamp'?'useStamp':'useSign'] = false; saveDB(); view(); };
  window.certUse = function(k,b){ S[k] = !!b; };
  function withImgs(r){ var a = asset(r.company); r.stampImg = a.stamp||''; r.signImg = a.sign||''; return r; }
  function blank(){ return {kind:'salary', company:'', empCode:'', empName:'', position:'', startDate:'', endDate:'', baseSalary:'', travel:'', extras:[{label:'',amount:''}], docDate:today(), note:'', purpose:'', signer:{name:'',title:'ผู้จัดการฝ่ายทรัพยากรบุคคล'}, useStamp:true, useSign:true}; }
  window.certNew = function(kind){ S = blank(); if(kind) S.kind = kind; view(); };
  /* เปิดฉบับที่ถูกตีกลับมาแก้ (เรียกจาก /shared/cert-register.js) */
  window.certOpen = function(d){ S = Object.assign(blank(), d); if(!S.extras || !S.extras.length) S.extras = [{label:'',amount:''}]; view(); };
  window.certClose = function(){ var o = document.getElementById('certOverlay'); if(o) o.remove(); S = null; };
  window.certPick = function(v){
    var c = String(v||'').split(' · ')[0].trim(), e = emp(c); if(!e) return;
    S.empCode = e.empCode; S.empName = e.fullName||''; S.company = e.company||'CIL'; S.position = e.position||'';
    S.startDate = e.startDate||''; S.endDate = e.status==='Inactive' ? (e.endDate||'') : ''; S.signer = Object.assign({}, signer(S.company)); S.useSys = false; S.sysNote = ''; view();
  };
  window.certSet = function(k,v,rerender){ S[k] = v; if(rerender) view(); };
  window.certExtra = function(i,k,v){ S.extras[i][k] = v; };
  window.certAddExtra = function(){ S.extras.push({label:'',amount:''}); view(); };
  window.certSign = function(k,v){ S.signer[k] = v; };
  /* ฐานเงินเดือน/ค่าเดินทางจากระบบเงินเดือน (RPC plfl_emp_pay — admin/hr/บัญชีเท่านั้น, บันทึกประวัติการเปิดดูให้เอง); เก็บในหน่วยความจำเท่านั้น */
  var SYS = {code:'', d:null};
  function salaryAt(prof, date){
    var cur = +prof.salary||0, rs = (prof.rates||[]).slice().sort(function(a,b){ return String(a.from).localeCompare(String(b.from)); });
    if(!date || !rs.length) return cur;
    var hit = null; rs.forEach(function(h){ if(String(h.from)<=date) hit = h; });
    return hit ? (+hit.salary||cur) : (+rs[0].old||cur);
  }
  function applySys(){
    var d = SYS.d; if(!d){ return; }
    var emp = d.emp||{}, prof = d.prof||{}, p = prof.pay||{}, items = {}; (d.items||[]).forEach(function(it){ items[it.code]=it; });
    S.sysNote = '';
    if(emp.payType==='D'){ S.baseSalary = ''; S.travel = ''; S.sysNote = 'พนักงานรายวัน (ค่าแรง '+C.money(prof.salary)+' บาท/วัน) — กรอกฐานเงินเดือนเองตามที่ต้องการรับรอง'; return; }
    S.baseSalary = String(salaryAt(prof, S.endDate)||'');
    var tr = 0; Object.keys(p.recur||{}).forEach(function(k){ var it = items[k]||{}; if(it.kind!=='DED' && /เดินทาง/.test(it.name||'') && +p.recur[k]) tr += +p.recur[k]; });
    S.travel = tr ? String(tr) : '';
    S.sysNote = 'ดึงจากระบบเงินเดือน'+(S.endDate && (prof.rates||[]).length ? ' (อัตราที่มีผล ณ '+C.thaiDate(S.endDate)+')' : ' (อัตราปัจจุบัน)')+(tr ? '' : ' · ไม่พบรายการค่าเดินทางประจำ');
  }
  window.certResys = function(){ if(S.useSys && SYS.d && SYS.code===S.empCode){ applySys(); view(); } };
  window.certSys = function(on){
    S.useSys = !!on;
    if(!on){ S.sysNote = ''; view(); return; }
    if(!window.supabaseClient){ toast('ยังไม่ได้เชื่อมต่อระบบ'); S.useSys = false; view(); return; }
    toast('กำลังดึงข้อมูลจากระบบเงินเดือน…');
    supabaseClient.rpc('plfl_emp_pay',{p_code:S.empCode}).then(function(r){
      var d = r.data||{};
      if(r.error || d.denied || d.missing){
        S.useSys = false; view();
        toast(r.error ? 'ดึงข้อมูลไม่สำเร็จ: '+r.error.message : d.denied ? 'บัญชีนี้ไม่มีสิทธิ์ดูข้อมูลเงินเดือน' : 'พนักงานคนนี้ยังไม่อยู่ในระบบเงินเดือน'); return;
      }
      SYS = {code:S.empCode, d:d}; applySys(); view();
    }, function(e){ S.useSys = false; view(); toast('ดึงข้อมูลไม่สำเร็จ'); });
  };
  /* ตรวจว่ากรอกครบ และจำชื่อผู้ลงนามต่อบริษัท */
  function ready(){
    if(!S.empCode){ toast('กรุณาเลือกพนักงาน'); return false; }
    if(S.kind==='salary' && !C.money(S.baseSalary)){ toast('หนังสือรับรองเงินเดือนต้องกรอกฐานเงินเดือน'); return false; }
    if(S.signer.name){ signers()[S.company] = {name:S.signer.name, title:S.signer.title||'ผู้จัดการฝ่ายทรัพยากรบุคคล'}; saveDB(); }
    return true;
  }
  /* ดูตัวอย่าง: ฉบับร่าง ไม่มีตรา/ลายเซ็น/เลขที่ */
  window.certPrint = function(){
    if(!ready()) return;
    C.print(Object.assign(JSON.parse(JSON.stringify(S)), {draft:true, no:'', stampImg:'', signImg:''}));
  };
  window.certSubmit = function(){ if(ready()) window.HRCertReg.submit(JSON.parse(JSON.stringify(S))); };
  function inp(label, val, on, extra){ return '<div class="ct-f"><label>'+esc(label)+'</label><input value="'+attr(val)+'" onchange="'+on+'" '+(extra||'')+'></div>'; }
  function view(){
    var old = document.getElementById('certOverlay'); if(old) old.remove();
    var r = S, cf = (typeof companyFilter!=='undefined') ? companyFilter : 'ALL';
    var gone = false, opts = function(){ return (DB.employees||[]).filter(function(x){ return (gone || x.status!=='Inactive') && (cf==='ALL' || x.company===cf); }).map(function(x){ return '<option value="'+attr(x.empCode+' · '+x.fullName)+'" label="'+attr([x.nickname,x.fullName].filter(Boolean).join(' · ')+(x.status==='Inactive'?' (ลาออกแล้ว)':''))+'"></option>'; }).join(''); };
    window.certGone = function(on){ gone = on; document.getElementById('certEmpList').innerHTML = opts(); };
    var h = '<div class="ct-overlay" id="certOverlay" onmousedown="if(event.target===this)certClose()"><div class="ct-box">'
      + '<div class="ct-hd"><h2>📄 หนังสือรับรอง'+(r.company?' · หัวกระดาษ '+esc(r.company):'')+'</h2><button onclick="certClose()">ปิด</button></div><div class="ct-bd">'
      + '<div class="ct-sec"><h3>1) พนักงานและประเภทเอกสาร</h3><div class="ct-grid">'
      + '<div class="ct-f"><label>เลือกพนักงาน (ค้นหาด้วยรหัส ชื่อ หรือชื่อเล่น)</label><input list="certEmpList" value="'+attr(r.empCode?r.empCode+' · '+r.empName:'')+'" onchange="certPick(this.value)" placeholder="พิมพ์เพื่อค้นหา">'
      + '<datalist id="certEmpList">'+opts()+'</datalist><label style="display:flex;gap:6px;align-items:center;margin-top:6px;font-size:12.5px;font-weight:400"><input type="checkbox" style="width:auto" onchange="certGone(this.checked)"> รวมพนักงานที่ลาออกแล้ว</label></div>'
      + '<div class="ct-f"><label>ประเภท</label><select onchange="certSet(\'kind\',this.value,true)">'+Object.keys(C.KINDS).map(function(k){ return '<option value="'+k+'"'+(k===r.kind?' selected':'')+'>'+esc(C.KINDS[k].title)+'</option>'; }).join('')+'</select></div>'
      + (r.company ? '<div class="ct-f"><label>หัวกระดาษ/บริษัทที่ออกเอกสาร</label><select onchange="certSet(\'company\',this.value,true)"><option value="CMN"'+(r.company==='CMN'?' selected':'')+'>CMN — คอสเมเนีย</option><option value="CIL"'+(r.company==='CIL'?' selected':'')+'>CIL — คอสซูติค</option></select></div>' : '')
      + '</div></div>';
    if(r.empCode){
      h += '<div class="ct-sec"><h3>2) รายละเอียดในหนังสือ</h3><div class="ct-grid">'
        + inp('ตำแหน่ง', r.position, "certSet('position',this.value)")
        + inp('วันที่เริ่มงาน', r.startDate, "certSet('startDate',this.value)", 'type="date"')
        + inp('วันสุดท้ายของการทำงาน (เว้นว่าง = ยังทำงานอยู่)', r.endDate, "certSet('endDate',this.value);certResys()", 'type="date"')
        + inp('วันที่ออกหนังสือ', r.docDate, "certSet('docDate',this.value)", 'type="date"')
        + (true ? inp('ฐานเงินเดือน (บาท)', r.baseSalary, "certSet('baseSalary',this.value)", 'inputmode="decimal"'+(r.useSys?' readonly style="background:#F4F8FC"':''))
          + inp('ค่าเดินทาง (บาท) — เว้นว่างได้', r.travel, "certSet('travel',this.value)", 'inputmode="decimal"'+(r.useSys?' readonly style="background:#F4F8FC"':'')) : '')
        + '</div>'
        + (true ? '<label style="display:flex;gap:8px;align-items:center;margin-top:8px;font-size:13px"><input type="checkbox" style="width:auto" '+(r.useSys?'checked':'')+' onchange="certSys(this.checked)"> ใช้ข้อมูลจากระบบเงินเดือน (ฐานเงินเดือน + ค่าเดินทางประจำ)</label>'
          + (r.sysNote ? '<div class="ce-note">'+esc(r.sysNote)+' · ปลดติ๊กเพื่อกรอกเอง</div>' : '') : '')
        + (true ? r.extras.map(function(x,i){ return '<div class="ct-grid" style="margin-top:8px">'+inp('รายการเพิ่มเติม (เช่น ค่าตำแหน่ง)', x.label, "certExtra("+i+",'label',this.value)")+inp('จำนวนเงิน (บาท)', x.amount, "certExtra("+i+",'amount',this.value)", 'inputmode="decimal"')+'</div>'; }).join('')
          + '<button class="btn-ghost btn-sm" style="margin-top:6px" onclick="certAddExtra()">+ เพิ่มรายการ</button>' : '')
        + '<div class="ct-grid" style="margin-top:8px">'+inp('ข้อความเพิ่มเติม (ถ้ามี)', r.note, "certSet('note',this.value)")+inp('วัตถุประสงค์ท้ายหนังสือ (เว้นว่าง = ค่ามาตรฐาน)', r.purpose, "certSet('purpose',this.value)", 'placeholder="'+attr(C.KINDS[r.kind].purpose)+'"')+'</div></div>'
        + '<div class="ct-sec"><h3>3) ผู้ลงนาม ('+esc(r.company)+')</h3><div class="ct-grid">'
        + inp('ชื่อ-สกุลผู้ลงนาม', r.signer.name, "certSign('name',this.value)")+inp('ตำแหน่ง', r.signer.title, "certSign('title',this.value)")+'</div>'
        + '<div class="ct-grid" style="margin-top:10px">'+['stamp','sign'].map(function(k){
            var img = asset(r.company)[k], lbl = k==='stamp' ? 'ตราบริษัท' : 'ลายเซ็นผู้ลงนาม', use = k==='stamp' ? 'useStamp' : 'useSign';
            return '<div class="ct-f"><label>'+lbl+' ('+esc(r.company)+')</label>'
              + (img ? '<div style="border:1px dashed #C9D8E8;border-radius:10px;padding:6px;text-align:center"><img src="'+attr(img)+'" style="max-height:70px;max-width:100%"></div>'
                + '<label style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" style="width:auto" '+(r[use]?'checked':'')+' onchange="certUse(\''+use+'\',this.checked)"> พิมพ์'+lbl+'ในเอกสารนี้</label>'
                + '<button class="btn-ghost btn-sm" style="margin-top:4px" onclick="certImgDel(\''+k+'\')">ลบรูป</button>'
                : '<div class="ce-note">ยังไม่มีรูป — เว้นว่างไว้ให้'+(k==='stamp'?'ประทับตรา':'เซ็น')+'จริง</div>')
              + '<input type="file" accept="image/*" style="margin-top:6px" onchange="certImg(\''+k+'\',this)"></div>'; }).join('')+'</div>'
        + '<div class="ce-note">รูปตรา/ลายเซ็นเก็บในฐานข้อมูล HR (เฉพาะผู้ที่ล็อกอิน HR เห็น) ขึ้นเฉพาะฉบับที่อนุมัติแล้ว ไม่อยู่ในโค้ดสาธารณะ · แนะนำ PNG พื้นหลังโปร่งใส · ชื่อผู้ลงนามจำไว้ต่อบริษัท · เงินเดือนในเอกสารที่ส่งอนุมัติเก็บแยกไว้ ดูได้เฉพาะผู้มีสิทธิ์ดูเงินเดือน</div></div>'
        + '<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn-ghost" onclick="certPrint()">ดูตัวอย่างร่าง</button><button class="btn-primary" onclick="certSubmit()">ส่งให้ HR Manager อนุมัติ</button></div>';
      if(r.rejectReason) h += '<div class="ce-note" style="color:#c53030">ถูกตีกลับ: '+esc(r.rejectReason)+'</div>';
    }
    document.body.insertAdjacentHTML('beforeend', h + '</div></div></div>');
  }
  document.addEventListener('keydown', function(ev){ if(ev.key==='Escape' && document.getElementById('certOverlay')) window.certClose(); });
})();
