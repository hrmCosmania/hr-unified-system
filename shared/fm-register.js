/* กรอกแบบฟอร์ม FM-HR → บันทึก → พิมพ์ (แบบพิมพ์อยู่ใน /shared/fm-forms.js) · ใช้ในหน้า /documents/
   ที่เก็บข้อมูลมาจาก window.HRFmStore { list(), save(rec), remove(rec) } (save/remove คืน Promise) · พนักงานมาจาก DB.employees */
(function(){
  'use strict';
  if(!window.HRFmDocs) return;
  var FM = window.HRFmDocs, S = null, busy = false;
  function E(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function today(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function company(){ return (window.HRUCompany && window.HRUCompany.get()) === 'CIL' ? 'CIL' : 'CMN'; }
  function emp(c){ return (DB.employees || []).find(function(e){ return e.empCode === c; }); }
  function title(rec){ var d = rec.data; return d.name || d.dept || d.year || (d.rows && d.rows[0] && d.rows[0].dept) || ''; }
  function show(ok){ if(!ok) alert('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต pop-up ของเว็บนี้'); }
  function changed(){ if(api.onChange) api.onChange(); }

  /* รายการที่บันทึกไว้ของแบบฟอร์มหนึ่ง วาดลงใน el */
  function paint(el, code){
    var list = window.HRFmStore.list().filter(function(r){ return r.code === code; }).slice().reverse();
    el.innerHTML = list.length ? '<h3>ที่บันทึกไว้ ' + list.length + ' รายการ</h3><div class="scroll"><table><tbody>' + list.map(function(r){
      var btn = function(a, label, cls){ return '<button class="' + cls + ' btn-sm" data-rec="' + a + '" data-id="' + E(r.id) + '">' + label + '</button> '; };
      return '<tr><td>' + E(title(r) || '-') + '<div class="small">' + E(r.company) + ' · ' + E(r.updated) + '</div></td><td style="text-align:right;white-space:nowrap">'
        + btn('edit', 'แก้ไข', 'btn-ghost') + btn('print', 'พิมพ์', 'btn-primary') + btn('del', 'ลบ', 'btn-danger') + '</td></tr>';
    }).join('') + '</tbody></table></div>' : '';
    el.onclick = function(ev){
      var b = ev.target.closest('[data-rec]'); if(!b) return;
      var rec = window.HRFmStore.list().find(function(x){ return x.id === b.dataset.id; }); if(!rec) return;
      if(b.dataset.rec === 'edit') openRec(JSON.parse(JSON.stringify(rec)));
      else if(b.dataset.rec === 'print') show(FM.print(rec.code, rec.data, rec.company));
      else if(confirm('ลบ ' + rec.code + ' ของ ' + (title(rec) || '-') + ' ใช่ไหม?')) window.HRFmStore.remove(rec).then(changed, function(e){ alert('ลบไม่สำเร็จ: ' + e.message); });
    };
  }

  function openRec(rec){ S = rec; if(!S.data.rows) S.data.rows = []; if(!S.data.rows.length && FM.FORMS[S.code].table) S.data.rows.push({}); view(); }
  function close(){ var o = document.getElementById('fmOverlay'); if(o) o.remove(); S = null; }

  function input(attrs, v, type, opts){
    if(opts) return '<select ' + attrs + '>' + opts.map(function(o){ return '<option' + (o === (v || '') ? ' selected' : '') + '>' + E(o) + '</option>'; }).join('') + '</select>';
    return '<input type="' + (type === 'date' ? 'date' : 'text') + '" ' + attrs + ' value="' + E(v) + '">';
  }
  function field(f){
    var v = S.data[f.k], key = 'data-k="' + f.k + '"';
    if(f.t === 'area') return '<label class="ct-f" style="grid-column:1/-1">' + E(f.l) + '<textarea rows="3" ' + key + '>' + E(v) + '</textarea></label>';
    if(f.t === 'radio' || f.t === 'checks'){
      return '<div class="ct-f" style="grid-column:1/-1">' + E(f.l) + '<div style="display:flex;flex-wrap:wrap;gap:4px 14px">' + f.opts.map(function(o){
        var on = f.t === 'radio' ? v === o : (v || []).indexOf(o) >= 0;
        return '<label style="display:flex;gap:5px;align-items:center"><input type="checkbox" style="width:auto" ' + key + ' data-t="' + f.t + '" value="' + E(o) + '"' + (on ? ' checked' : '') + '>' + E(o) + '</label>';
      }).join('') + '</div></div>';
    }
    return '<label class="ct-f">' + E(f.l) + input(key, v, f.t) + '</label>';
  }

  function empOpts(gone){
    return (DB.employees || []).filter(function(e){ return gone || e.status !== 'Inactive'; }).map(function(e){ return '<option value="' + E(e.empCode + ' · ' + (e.fullName || '')) + '"' + (e.status === 'Inactive' ? ' label="' + E(e.fullName || '') + ' (ลาออกแล้ว)"' : '') + '>'; }).join('');
  }
  function view(){
    var F = FM.FORMS[S.code], old = document.getElementById('fmOverlay'), top = old ? old.scrollTop : 0;
    if(old) old.remove();
    var h = '<div class="ct-box" style="max-width:' + (F.table ? '1100px' : '820px') + '"><div class="ct-hd"><h2>' + S.code + ' · ' + E(F.title) + '</h2><button data-a="close">ปิด</button></div><div class="ct-bd">';
    h += '<div class="ct-grid"><label class="ct-f">บริษัท (หัวกระดาษ)' + input('data-co="1"', S.company, '', ['CMN', 'CIL']) + '</label>';
    if(F.employee) h += '<label class="ct-f">เลือกพนักงาน (เติมข้อมูลให้)<input data-emp="1" list="fmEmps" placeholder="พิมพ์รหัสหรือชื่อ"><datalist id="fmEmps">'
      + empOpts(false) + '</datalist><span style="display:flex;gap:6px;align-items:center;margin-top:6px;font-size:12.5px;font-weight:400"><input type="checkbox" data-gone="1" style="width:auto"> รวมพนักงานที่ลาออกแล้ว</span></label>';
    h += F.fields.map(field).join('') + '</div>';
    if(F.table){
      h += (F.pull ? '<p><button class="btn-ghost btn-sm" data-a="pull">⬇️ ดึงตำแหน่งและจำนวนคนจากฐานข้อมูลพนักงาน</button></p>' : '')
        + '<div class="scroll"><table><thead><tr><th>#</th>' + F.table.cols.map(function(c){ return '<th>' + E(c[1]) + '</th>'; }).join('') + '<th></th></tr></thead><tbody>'
        + S.data.rows.map(function(r, i){
          return '<tr><td>' + (i + 1) + '</td>' + F.table.cols.map(function(c){
            var opts = Array.isArray(c[2]) ? c[2] : null;
            return '<td>' + input('style="min-width:' + (c[2] === 'date' ? '130px' : '90px') + '" data-r="' + i + '" data-k="' + c[0] + '"', r[c[0]], c[2] === 'date' ? 'date' : '', opts) + '</td>';
          }).join('') + '<td><button class="btn-ghost btn-sm" data-a="delrow" data-i="' + i + '">✕</button></td></tr>';
        }).join('') + '</tbody></table></div><div><button class="btn-ghost btn-sm" data-a="addrow">+ เพิ่มแถว</button></div>';
    }
    h += '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"><button class="btn-ghost" data-a="preview">พิมพ์โดยไม่บันทึก</button><button class="btn-primary" data-a="save">บันทึกและพิมพ์</button></div></div></div>';
    var o = document.createElement('div'); o.id = 'fmOverlay'; o.className = 'ct-overlay'; o.innerHTML = h; document.body.appendChild(o);
    o.scrollTop = top;
    o.addEventListener('input', onInput); o.addEventListener('change', onChange); o.addEventListener('click', onClick);
  }
  function onInput(ev){
    var t = ev.target, k = t.dataset.k; if(!k || t.type === 'checkbox') return;
    if(t.dataset.r != null) S.data.rows[+t.dataset.r][k] = t.value; else S.data[k] = t.value;
  }
  function onChange(ev){
    var t = ev.target;
    if(t.dataset.gone){ document.getElementById('fmEmps').innerHTML = empOpts(t.checked); return; }
    if(t.dataset.co){ S.company = t.value; return; }
    if(t.dataset.emp){
      var e = emp(t.value.split(' · ')[0].trim()); if(!e) return;
      Object.assign(S.data, { name:e.fullName || '', code:e.empCode, position:e.position || '', dept:e.department || '', div:e.division || '', start:e.startDate || '',
        boss:((DB.employees || []).find(function(x){ return e.parentId && (x.empCode === e.parentId || x.id === e.parentId); }) || {}).fullName || '' });
      S.company = e.company === 'CMN' ? 'CMN' : 'CIL'; return view();
    }
    if(t.type === 'checkbox'){
      var k = t.dataset.k;
      if(t.dataset.t === 'radio'){ S.data[k] = t.checked ? t.value : ''; if(t.checked) t.closest('.ct-f').querySelectorAll('input').forEach(function(x){ if(x !== t) x.checked = false; }); }
      else { var a = (S.data[k] || []).filter(function(v){ return v !== t.value; }); if(t.checked) a.push(t.value); S.data[k] = a; }
      return;
    }
    onInput(ev);
  }
  /* FM-HR-0032: หนึ่งแถวต่อ ฝ่าย+ตำแหน่ง นับพนักงานที่ยังทำงานอยู่ · ตัวเลขตามแผน (MPW) ที่กรอกไว้แล้วคงเดิม */
  function pull(){
    var keep = {}, at = {}, rows = [];
    S.data.rows.forEach(function(r){ keep[r.dept + '|' + r.th] = r; });
    (DB.employees || []).filter(function(e){ return e.status !== 'Inactive' && (e.company || 'CIL') === S.company; }).forEach(function(e){
      var k = (e.department || '-') + '|' + (e.position || '-');
      if(!at[k]){ var old = keep[k] || {}; at[k] = { dept:e.department || '-', th:e.position || '-', en:old.en || '', lv:e.level || '', mpw:old.mpw || '', act:0, note:e.jobCode || '' }; rows.push(at[k]); }
      at[k].act++;
    });
    Object.keys(keep).forEach(function(k){ if(!at[k] && keep[k].mpw){ keep[k].act = 0; rows.push(keep[k]); } });
    rows.sort(function(a, b){ return a.dept.localeCompare(b.dept, 'th') || String(a.note).localeCompare(String(b.note)); });
    rows.forEach(function(r){ r.act = String(r.act); });
    S.data.rows = rows; view();
    alert(rows.length ? 'ดึงมา ' + rows.length + ' ตำแหน่ง · กรอกช่อง MPW (อัตราตามแผน) เอง' : 'ไม่พบพนักงานของบริษัท ' + S.company);
  }
  function onClick(ev){
    var b = ev.target.closest('[data-a]'); if(!b) return;
    var a = b.dataset.a;
    if(a === 'close') close();
    else if(a === 'addrow'){ S.data.rows.push({}); view(); }
    else if(a === 'delrow'){ S.data.rows.splice(+b.dataset.i, 1); view(); }
    else if(a === 'pull') pull();
    else if(a === 'preview') show(FM.print(S.code, S.data, S.company));
    else if(a === 'save'){
      if(busy) return; busy = true;
      show(FM.print(S.code, S.data, S.company));
      var rec = S;
      rec.updated = today();
      if(!rec.id) rec.id = 'fm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      window.HRFmStore.save(rec).then(function(){ busy = false; close(); changed(); alert('บันทึกแล้ว'); },
        function(e){ busy = false; alert('บันทึกไม่สำเร็จ: ' + e.message); });
    }
  }

  var api = { paint:paint, open:function(code){ openRec({ code:code, company:company(), data:{ rows:[] } }); }, onChange:null };
  window.HRFmReg = api;
})();
