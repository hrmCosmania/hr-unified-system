/* ค้นหาพนักงานด้วยการพิมพ์ — ใช้ร่วมกันทุกโมดูล (/shared/emp-search.js)
   แปลงช่องเลือกพนักงานแบบ <select> ให้พิมพ์ค้นหา ชื่อ/รหัส ได้ โดยยังใช้ <select> เดิมเป็นตัวเก็บค่า
   (โค้ดเดิมที่อ่าน select.value / onchange ทำงานเหมือนเดิม) */
(function(){
  if (window.__empSearchLoaded) return; window.__empSearchLoaded = true;
  var LABEL_RE = /พนักงาน|ผู้ประเมิน|ผู้บังคับบัญชา|หัวหน้า|ผู้ร้อง|ผู้ถูกร้อง|ผู้สัมภาษณ์|ผู้อนุมัติ|ผู้สมัคร|พนง|employee|\bemp\b|emp_|empcode|reporter|evaluator|manager/i;
  var CODE_RE = /^\s*[A-Za-z]{2,5}\d{2,}\b/;
  var setVal = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;
  var css = document.createElement('style');
  css.textContent = '.es-input{width:100%;box-sizing:border-box;font:inherit;cursor:text}'
    + '.es-pop{position:fixed;z-index:2147483000;background:#fff;color:#142B45;border:1px solid #C9D8E8;border-radius:12px;box-shadow:0 14px 40px rgba(13,43,69,.28);max-height:280px;overflow-y:auto;padding:4px;display:none;font:14px/1.4 Prompt,"IBM Plex Sans Thai",system-ui,sans-serif}'
    + '.es-pop div{padding:8px 10px;border-radius:8px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.es-pop div.on,.es-pop div:hover{background:#E3F0FD}.es-pop div.sel{font-weight:700}.es-pop .none{color:#7A8CA3;cursor:default;white-space:normal}';
  document.head.appendChild(css);
  var pop = document.createElement('div'); pop.className = 'es-pop'; pop.setAttribute('role','listbox');
  document.addEventListener('DOMContentLoaded', function(){ document.body.appendChild(pop); });
  if (document.body) document.body.appendChild(pop);

  /* ดัชนีพนักงาน: รหัส/ชื่อ → ชื่อเล่น ชื่อจริง (จาก DB ในหน้าหลัก หรือดึงจาก hr_db ตามสิทธิ์ล็อกอินเดียวกัน) */
  var SB_URL='https://zkqewnwulnugbhndtnkr.supabase.co', SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InprcWV3bnd1bG51Z2JobmR0bmtyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTM5MjEsImV4cCI6MjEwMTQ4OTkyMX0.Rfo2492G7DtkhQuPfHCXCPX0jRIHUceRpDDd8AlHJh0', TOKEN_KEY='sb-zkqewnwulnugbhndtnkr-auth-token', CACHE_KEY='hru_emp_index_v1';
  var idx = null, idxN = -1;
  function hrDB(){ try{ return (typeof DB!=='undefined' && DB) ? DB : window.DB; }catch(e){ return window.DB; } }
  function strip(n){ return String(n||'').replace(/^(นาย|นางสาว|นาง|น\.ส\.|คุณ)\s*/,'').trim(); }
  function mkIdx(list){
    var m = {}; list.forEach(function(e){
      var code = String(e.empCode||e.code||'').trim(), name = String(e.fullName||e.name||'').trim(), nick = String(e.nickname||e.nick||'').trim();
      var extra = [code, nick, strip(name).split(/\s+/)[0], e.nickEn||''].filter(Boolean).join(' ');
      if(code) m[code.toLowerCase()] = extra; if(name) m[name.toLowerCase()] = extra;
    }); return m;
  }
  function getIdx(){
    var list = hrDB() && hrDB().employees;
    if(list && list.length){ if(idx && idxN===list.length && idx.__local) return idx; idx = mkIdx(list); idx.__local = true; idxN = list.length; return idx; }
    return idx;
  }
  function loadRemote(){
    if(hrDB() && hrDB().employees && hrDB().employees.length) return;
    try{ var c = JSON.parse(sessionStorage.getItem(CACHE_KEY)||'null'); if(c && Date.now()-c.t < 600000){ idx = mkIdx(c.list); return; } }catch(e){}
    var tok; try{ tok = JSON.parse(localStorage.getItem(TOKEN_KEY)||'null'); }catch(e){}
    if(!tok || !tok.access_token || !window.fetch) return;
    fetch(SB_URL+'/rest/v1/hr_db?id=eq.main&select=employees:data->employees', {headers:{apikey:SB_KEY, Authorization:'Bearer '+tok.access_token}})
      .then(function(r){ return r.ok ? r.json() : null; }).then(function(j){
        var emps = j && j[0] && j[0].employees; if(!emps || !emps.length) return;
        var list = emps.map(function(e){ return {code:e.empCode, name:e.fullName, nick:e.nickname, nickEn:e.nickEn}; });
        try{ sessionStorage.setItem(CACHE_KEY, JSON.stringify({t:Date.now(), list:list})); }catch(e){}
        idx = mkIdx(list);
      }).catch(function(){});
  }
  function extraFor(o){
    var m = getIdx(); if(!m) return '';
    var keys = [String(o.value||'').toLowerCase()].concat(o.text.split(/\s*[·\-–()]\s*/).map(function(x){ return x.trim().toLowerCase(); }));
    for(var i=0;i<keys.length;i++){ if(keys[i] && m[keys[i]]) return m[keys[i]]; }
    var codes = o.text.match(/[A-Za-z]{2,5}\d{2,}/g)||[]; for(var j=0;j<codes.length;j++){ if(m[codes[j].toLowerCase()]) return m[codes[j].toLowerCase()]; }
    return '';
  }
  var dbNames = null;
  function empNamesFromDB(){
    try{
      var list = (hrDB() && hrDB().employees) || null; if(!list || !list.length) return null;
      if (dbNames && dbNames.n === list.length) return dbNames.set;
      var set = {}; list.forEach(function(e){ if(e.fullName) set[String(e.fullName).trim()] = 1; if(e.empCode) set[String(e.empCode).trim()] = 1; });
      dbNames = {n:list.length,set:set}; return set;
    }catch(e){ return null; }
  }
  function ctxText(sel){
    var t = [sel.getAttribute('aria-label')||'', sel.id||'', sel.name||'', sel.getAttribute('data-f')||'', sel.getAttribute('data-in')||'', sel.getAttribute('title')||''];
    var lab = sel.closest && sel.closest('label'); if(lab) t.push(lab.textContent.slice(0,80));
    if(sel.id){ var l2 = document.querySelector('label[for="'+sel.id+'"]'); if(l2) t.push(l2.textContent); }
    var p = sel.previousElementSibling; if(p && /LABEL|SPAN|DIV|B/.test(p.tagName) && p.textContent.length<60) t.push(p.textContent);
    var par = sel.parentElement; if(par){ var pl = par.querySelector(':scope > label, :scope > .lbl'); if(pl) t.push(pl.textContent); }
    return t.join(' ');
  }
  function isEmpSelect(sel){
    if(sel.multiple || sel.size>1 || sel.hasAttribute('data-no-search') || sel.__es) return false;
    var opts = Array.prototype.slice.call(sel.options).filter(function(o){ return o.value!=='' ; });
    if(opts.length < 6) return false;
    var codeLike = opts.filter(function(o){ return CODE_RE.test(o.text) || /\(\s*[A-Za-z]{2,5}\d{2,}\s*\)/.test(o.text) || /[A-Za-z]{2,5}\d{2,}\s*[·\-–]/.test(o.text); }).length;
    if(codeLike/opts.length >= .6) return true;
    var names = empNamesFromDB() || (getIdx() ? getIdx() : null);
    if(names){
      var hit = opts.filter(function(o){ var t=o.text.trim(); if(names[t]) return true; var m=t.split(/\s*[·\-–(]\s*/); return m.some(function(x){ return names[x.trim()]; }); }).length;
      if(hit/opts.length >= .6) return true;
    }
    return LABEL_RE.test(ctxText(sel));
  }
  function label(sel){ var o = sel.options[sel.selectedIndex]; return o ? o.text.trim() : ''; }

  var active = null, items = [], hi = -1;
  function closePop(){ pop.style.display = 'none'; active = null; items = []; hi = -1; }
  function place(inp){
    var r = inp.getBoundingClientRect(), below = window.innerHeight - r.bottom;
    pop.style.left = r.left+'px'; pop.style.minWidth = Math.max(r.width,220)+'px';
    if(below < 200 && r.top > below){ pop.style.top = 'auto'; pop.style.bottom = (window.innerHeight - r.top + 4)+'px'; pop.style.maxHeight = Math.min(280, r.top-12)+'px'; }
    else { pop.style.bottom = 'auto'; pop.style.top = (r.bottom+4)+'px'; pop.style.maxHeight = Math.min(280, below-12)+'px'; }
  }
  function render(state, q){
    var toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    items = Array.prototype.slice.call(state.sel.options).map(function(o,i){ return {i:i,t:o.text.trim(),v:o.value,d:o.disabled,x:extraFor(o)}; })
      .filter(function(x){ if(x.d) return false; var s = (x.t+' '+x.x).toLowerCase(); return toks.every(function(k){ return s.indexOf(k)>=0; }); }).slice(0,200);
    pop.innerHTML = '';
    if(!items.length){ var n = document.createElement('div'); n.className='none'; n.textContent='ไม่พบรายชื่อที่ตรงกับ "'+q+'"'; pop.appendChild(n); hi=-1; }
    items.forEach(function(x,k){
      var d = document.createElement('div'); d.textContent = x.t || '—'; d.setAttribute('role','option');
      if(x.i === state.sel.selectedIndex) d.className='sel';
      d.addEventListener('mousedown', function(ev){ ev.preventDefault(); choose(state, x.i); });
      d.addEventListener('mousemove', function(){ setHi(k); });
      pop.appendChild(d);
    });
    hi = items.length ? 0 : -1; setHi(hi, true);
  }
  function setHi(k, noScroll){
    var kids = pop.children; if(hi>=0 && kids[hi]) kids[hi].classList.remove('on');
    hi = k; if(hi>=0 && kids[hi]){ kids[hi].classList.add('on'); if(!noScroll) kids[hi].scrollIntoView({block:'nearest'}); }
  }
  function open(state, q){ active = state; render(state, q||''); place(state.inp); pop.style.display = 'block'; }
  function choose(state, idx){
    var sel = state.sel;
    if(sel.selectedIndex !== idx){
      setVal.call(sel, sel.options[idx].value);
      sel.dispatchEvent(new Event('input',{bubbles:true}));
      sel.dispatchEvent(new Event('change',{bubbles:true}));
    }
    state.inp.value = label(sel); sync(state); closePop(); state.inp.blur();
  }
  function sync(state){
    var sel = state.sel;
    if(document.activeElement !== state.inp) state.inp.value = label(sel);
    state.inp.disabled = sel.disabled;
    if(state.req) state.inp.setCustomValidity(sel.value==='' ? 'กรุณาเลือกพนักงาน' : '');
  }
  function enhance(sel){
    if(sel.__es) return; var state = {sel:sel};
    var inp = document.createElement('input'); inp.type='text'; inp.autocomplete='off'; inp.spellcheck=false;
    inp.className = (sel.className||'') + ' es-input'; inp.setAttribute('style', sel.getAttribute('style')||'');
    inp.placeholder = '🔎 พิมพ์ชื่อหรือรหัสเพื่อค้นหา';
    var aria = sel.getAttribute('aria-label'); if(aria) inp.setAttribute('aria-label', aria);
    state.inp = inp; state.req = sel.required; if(sel.required){ sel.required = false; inp.required = true; }
    sel.parentNode.insertBefore(inp, sel); sel.style.display='none'; sel.__es = state; inp.__es = state;
    inp.addEventListener('focus', function(){ inp.select(); open(state,''); });
    inp.addEventListener('click', function(){ if(pop.style.display!=='block') open(state,''); });
    inp.addEventListener('input', function(){ open(state, inp.value); });
    inp.addEventListener('keydown', function(ev){
      if(ev.key==='ArrowDown'){ ev.preventDefault(); if(pop.style.display!=='block') open(state,''); else if(items.length) setHi(Math.min(hi+1, items.length-1)); }
      else if(ev.key==='ArrowUp'){ ev.preventDefault(); if(items.length) setHi(Math.max(hi-1,0)); }
      else if(ev.key==='Enter'){ if(pop.style.display==='block'){ ev.preventDefault(); if(hi>=0 && items[hi]) choose(state, items[hi].i); } }
      else if(ev.key==='Escape'){ if(pop.style.display==='block'){ ev.preventDefault(); ev.stopPropagation(); inp.value = label(sel); closePop(); } }
      else if(ev.key==='Tab'){ closePop(); }
    });
    inp.addEventListener('blur', function(){ setTimeout(function(){ if(active===state) closePop(); inp.value = label(sel); }, 120); });
    new MutationObserver(function(){ sync(state); }).observe(sel,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
    sync(state);
  }
  function scan(root){
    var list = (root.querySelectorAll ? root.querySelectorAll('select') : []);
    Array.prototype.forEach.call(list, function(s){ try{ if(isEmpSelect(s)) enhance(s); }catch(e){} });
    if(root.tagName==='SELECT'){ try{ if(isEmpSelect(root)) enhance(root); }catch(e){} }
  }
  var pending = false, roots = [];
  new MutationObserver(function(muts){
    muts.forEach(function(m){ Array.prototype.forEach.call(m.addedNodes, function(n){ if(n.nodeType===1) roots.push(n); }); });
    if(!pending && roots.length){ pending = true; setTimeout(function(){ pending=false; var r = roots; roots=[]; r.forEach(function(n){ if(n.isConnected) scan(n); }); }, 60); }
  }).observe(document.documentElement,{childList:true,subtree:true});
  // เก็บตกกรณีโค้ดเดิมตั้งค่า select.value เอง หรือเติมตัวเลือกทีหลัง
  var tries=0; setInterval(function(){
    if(!idx && tries++<20) { try{ loadRemote(); }catch(e){} }
    var all = document.querySelectorAll('select');
    Array.prototype.forEach.call(all, function(s){ if(s.__es){ if(!s.__es.inp.isConnected){ s.__es=null; s.style.display=''; } else sync(s.__es); } else { try{ if(isEmpSelect(s)) enhance(s); }catch(e){} } });
  }, 1500);
  window.addEventListener('resize', closePop); window.addEventListener('scroll', function(e){ if(active && !pop.contains(e.target)) closePop(); }, true);
  loadRemote();
  if(document.readyState!=='loading') scan(document); else document.addEventListener('DOMContentLoaded', function(){ scan(document); });
})();
