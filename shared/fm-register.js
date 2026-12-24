/* การ์ด "แบบฟอร์มตามทะเบียน" ในหน้าจัดทำเอกสาร: กรอก → บันทึก → พิมพ์ (แบบพิมพ์อยู่ใน /shared/fm-forms.js) */
(function(){
  'use strict';
  if(!window.HRFmDocs || typeof TAB_RENDERERS === 'undefined' || !TAB_RENDERERS.documents) return;
  var FM = window.HRFmDocs, S = null;
  function E(s){ return escapeHtml(String(s == null ? '' : s)); }
  function list(){ if(!Array.isArray(DB.fmDocs)) DB.fmDocs = []; return DB.fmDocs; }
  function today(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function company(){ return (typeof companyFilter !== 'undefined' && companyFilter === 'CIL') ? 'CIL' : 'CMN'; }
  function emp(c){ return (DB.employees || []).find(function(e){ return e.empCode === c; }); }
  function title(rec){ var d = rec.data; return d.name || d.dept || d.year || ''; }

  function card(){
    var view = document.getElementById('view-documents'); if(!view) return null;
    var c = document.getElementById('fmRegCard');
    if(!c){
      c = document.createElement('div'); c.id = 'fmRegCard'; c.className = 'card';
      var after = document.getElementById('certCard') || document.getElementById('fmHistoryCard');
      if(after) after.after(c); else view.appendChild(c);
      c.addEventListener('click', function(ev){
        var b = ev.target.closest('[data-fm]'); if(!b) return;
        var act = b.dataset.fm, code = b.dataset.code, rec = list().find(function(x){ return x.id === b.dataset.id; });
        if(act === 'new') open({ code:code, company:company(), data:{ rows:[] } });
        else if(act === 'blank') show(FM.print(code, { rows:[] }, company()));
        else if(rec && act === 'edit') open(JSON.parse(JSON.stringify(rec)));
        else if(rec && act === 'print') show(FM.print(rec.code, rec.data, rec.company));
        else if(rec && act === 'del' && confirm('ลบ ' + rec.code + ' ของ ' + (title(rec) || '-') + ' ใช่ไหม?')){ DB.fmDocs = list().filter(function(x){ return x !== rec; }); saveDB(); paint(); }
      });
    }
    return c;
  }
  function show(ok){ if(!ok) toast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต pop-up ของเว็บนี้'); }

  function paint(){
    var c = card(); if(!c) return;
    var btn = function(a, label, cls, extra){ return '<button class="' + cls + ' btn-sm" data-fm="' + a + '" ' + extra + '>' + label + '</button> '; };
    var saved = list().slice().reverse();
    c.innerHTML = '<h3>📚 แบบฟอร์มตามทะเบียน FM-HR</h3><div class="small">หน้าพิมพ์ถอดแบบจากต้นฉบับของฝ่ายบุคคล · พิมพ์แบบเปล่าไว้เขียนมือได้</div>'
      + '<div class="table-wrap"><table><tbody>' + Object.keys(FM.FORMS).map(function(code){
        return '<tr><td style="white-space:nowrap"><b>' + code + '</b></td><td>' + E(FM.FORMS[code].title) + '</td><td style="white-space:nowrap;text-align:right">'
          + btn('new', '✏️ กรอก', 'btn-primary', 'data-code="' + code + '"') + btn('blank', '🖨️ แบบเปล่า', 'btn-ghost', 'data-code="' + code + '"') + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      + (saved.length ? '<h4>ที่บันทึกไว้</h4><div class="table-wrap"><table><tbody>' + saved.map(function(r){
        var id = 'data-id="' + E(r.id) + '"';
        return '<tr><td><b>' + E(r.code) + '</b></td><td>' + E(title(r)) + '</td><td class="small">' + E(r.company) + ' · ' + E(r.updated) + '</td><td style="white-space:nowrap;text-align:right">'
          + btn('edit', 'แก้ไข', 'btn-ghost', id) + btn('print', '🖨️ พิมพ์', 'btn-primary', id) + btn('del', 'ลบ', 'btn-danger', id) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '');
  }

  function open(rec){ S = rec; if(!S.data.rows) S.data.rows = []; if(!S.data.rows.length && FM.FORMS[S.code].table) S.data.rows.push({}); view(); }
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

  function view(){
    var F = FM.FORMS[S.code], old = document.getElementById('fmOverlay'), top = old ? old.scrollTop : 0, box = old && old.querySelector('.ct-box'), boxTop = box ? box.scrollTop : 0;
    if(old) old.remove();
    var h = '<div class="ct-box" style="max-width:' + (F.table ? '1100px' : '820px') + '"><div class="ct-hd"><h2>' + S.code + ' · ' + E(F.title) + '</h2><button data-a="close">ปิด</button></div><div class="ct-bd">';
    h += '<div class="ct-grid"><label class="ct-f">บริษัท (หัวกระดาษ)' + input('data-co="1"', S.company, '', ['CMN', 'CIL']) + '</label>';
    if(F.employee) h += '<label class="ct-f">เลือกพนักงาน (เติมข้อมูลให้)<input data-emp="1" list="fmEmps" placeholder="พิมพ์รหัสหรือชื่อ"><datalist id="fmEmps">'
      + (DB.employees || []).map(function(e){ return '<option value="' + E(e.empCode + ' · ' + (e.fullName || '')) + '">'; }).join('') + '</datalist></label>';
    h += F.fields.map(field).join('') + '</div>';
    if(F.table){
      h += (F.pull ? '<p><button class="btn-ghost btn-sm" data-a="pull">⬇️ ดึงตำแหน่งและจำนวนคนจากฐานข้อมูลพนักงาน</button></p>' : '')
        + '<div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>#</th>' + F.table.cols.map(function(c){ return '<th>' + E(c[1]) + '</th>'; }).join('') + '<th></th></tr></thead><tbody>'
        + S.data.rows.map(function(r, i){
          return '<tr><td>' + (i + 1) + '</td>' + F.table.cols.map(function(c){
            var opts = Array.isArray(c[2]) ? c[2] : null;
            return '<td>' + input('style="min-width:' + (c[2] === 'date' ? '130px' : '90px') + '" data-r="' + i + '" data-k="' + c[0] + '"', r[c[0]], c[2] === 'date' ? 'date' : '', opts) + '</td>';
          }).join('') + '<td><button class="btn-ghost btn-sm" data-a="delrow" data-i="' + i + '">✕</button></td></tr>';
        }).join('') + '</tbody></table></div><button class="btn-ghost btn-sm" data-a="addrow">+ เพิ่มแถว</button>';
    }
    h += '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn-ghost" data-a="preview">พิมพ์โดยไม่บันทึก</button><button class="btn-primary" data-a="save">บันทึกและพิมพ์</button></div></div></div>';
    var o = document.createElement('div'); o.id = 'fmOverlay'; o.className = 'ct-overlay'; o.innerHTML = h; document.body.appendChild(o);
    o.scrollTop = top; o.querySelector('.ct-box').scrollTop = boxTop;
    o.addEventListener('input', onInput); o.addEventListener('change', onChange); o.addEventListener('click', onClick);
  }
  function onInput(ev){
    var t = ev.target, k = t.dataset.k; if(!k || t.type === 'checkbox') return;
    if(t.dataset.r != null) S.data.rows[+t.dataset.r][k] = t.value; else S.data[k] = t.value;
  }
  function onChange(ev){
    var t = ev.target;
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
    toast(rows.length ? 'ดึงมา ' + rows.length + ' ตำแหน่ง · กรอกช่อง MPW (อัตราตามแผน) เอง' : 'ไม่พบพนักงานของบริษัท ' + S.company);
  }
  function onClick(ev){
    if(ev.target.id === 'fmOverlay') return;
    var b = ev.target.closest('[data-a]'); if(!b) return;
    var a = b.dataset.a;
    if(a === 'close') close();
    else if(a === 'addrow'){ S.data.rows.push({}); view(); }
    else if(a === 'delrow'){ S.data.rows.splice(+b.dataset.i, 1); view(); }
    else if(a === 'pull') pull();
    else if(a === 'preview') show(FM.print(S.code, S.data, S.company));
    else if(a === 'save'){
      show(FM.print(S.code, S.data, S.company));
      S.updated = today();
      if(!S.id){ S.id = 'fm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); list().push(S); }
      else DB.fmDocs = list().map(function(x){ return x.id === S.id ? S : x; });
      saveDB(); close(); paint(); toast('บันทึกแล้ว');
    }
  }

  /* มาจากหน้า /documents/ โดยกดแบบฟอร์ม → เปิดช่องกรอกให้เลย (รอให้โหลดข้อมูลเสร็จก่อน) */
  function openWanted(tries){
    var code; try { code = sessionStorage.getItem('hru_open_fm'); } catch(e){}
    if(!code) return;
    if(document.documentElement.classList.contains('auth-checking') && tries < 40) return setTimeout(function(){ openWanted(tries + 1); }, 500);
    try { sessionStorage.removeItem('hru_open_fm'); } catch(e){}
    if(FM.FORMS[code]) open({ code:code, company:company(), data:{ rows:[] } });
  }

  var prev = TAB_RENDERERS.documents;
  TAB_RENDERERS.documents = function(){ prev.apply(this, arguments); paint(); setTimeout(function(){ openWanted(0); }, 0); };
})();
