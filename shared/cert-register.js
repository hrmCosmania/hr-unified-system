/* ทะเบียนและการอนุมัติหนังสือรับรอง (หน้าจัดทำเอกสาร) — ต่อท้ายการ์ด #certCard ของ script#cert-script
   HR ส่งอนุมัติ → ผู้อนุมัติตรวจ (เห็นฉบับร่าง) → อนุมัติ = ออกเลขที่ · พิมพ์ฉบับจริง (ตรา/ลายเซ็น) ได้เฉพาะที่อนุมัติแล้ว
   ฐานข้อมูล: supabase/migrations/20261224000200_hr_documents.sql */
(function(){
  'use strict';
  var STATUS = { pending:['รออนุมัติ','#b7791f'], rejected:['ตีกลับ','#c53030'], approved:['อนุมัติแล้ว','#2f855a'], cancelled:['ยกเลิก','#718096'], void:['ยกเลิกเลขที่','#718096'] };
  var rows = [], me = { approver:false, admin:false, approvers:[] }, err = '', loaded = false, filter = '', q = '', busy = false;

  function E(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function when(v){ return v ? new Date(v).toLocaleString('th-TH', { dateStyle:'medium', timeStyle:'short' }) : ''; }
  function cf(){ return (typeof companyFilter !== 'undefined') ? companyFilter : 'ALL'; }
  function say(m){ window.alert(m); }

  /* ฟอร์มในหน้าจอ → ข้อมูลที่ส่งเก็บ: ตัวเลขเงินแยกออกจากเนื้อหา */
  function split(S){
    var has = function(v){ return String(v == null ? '' : v).trim() !== ''; };
    var extras = (S.extras || []).filter(function(x){ return has(x.label) && has(x.amount); });
    var pay = (has(S.baseSalary) || has(S.travel) || extras.length) ? { baseSalary:S.baseSalary || '', travel:S.travel || '', extras:extras } : null;
    return {
      p: { type:'cert_' + S.kind, company:S.company, empCode:S.empCode, empName:S.empName,
        snap:{ kind:S.kind, position:S.position, startDate:S.startDate, endDate:S.endDate, docDate:S.docDate, note:S.note, purpose:S.purpose,
          signer:{ name:S.signer.name, title:S.signer.title }, useStamp:!!S.useStamp, useSign:!!S.useSign } },
      pay: pay
    };
  }
  /* แถวในทะเบียน → ข้อมูลสำหรับ HRCertDoc · ฉบับที่ยังไม่อนุมัติไม่มีตรา/ลายเซ็น และมีลายน้ำ */
  function toDoc(rec, pay, assets){
    var r = Object.assign({ signer:{}, extras:[] }, rec.snap || {}, pay || {});
    r.company = rec.company; r.empCode = rec.emp_code; r.empName = rec.emp_name; r.no = rec.doc_no || '';
    var ok = rec.status === 'approved';
    r.draft = !ok && rec.status !== 'void'; r.voided = rec.status === 'void';
    var a = (assets && assets[rec.company]) || {};
    r.stampImg = ok ? a.stamp || '' : ''; r.signImg = ok ? a.sign || '' : '';
    return r;
  }
  var api = { split: split, toDoc: toDoc };
  if(typeof module !== 'undefined') module.exports = api;
  if(typeof window === 'undefined' || typeof document === 'undefined') return;
  window.HRCertReg = api;

  function assets(){ return (typeof DB !== 'undefined' && DB.settings && DB.settings.certAssets) || {}; }
  function fetchPay(id){
    return supabaseClient.from('hr_document_pay').select('data').eq('doc_id', id).then(function(r){
      if(r.error) throw new Error(r.error.message);
      return (r.data && r.data[0] && r.data[0].data) || null;
    });
  }
  /* ฉบับที่ระบุเงินเดือนแต่บัญชีนี้อ่านตัวเลขไม่ได้ ต้องไม่พิมพ์ออกมาแบบไม่มีตัวเลข */
  function full(rec){
    return fetchPay(rec.id).then(function(pay){
      if(!pay && rec.doc_type === 'cert_salary') throw new Error('บัญชีนี้ไม่มีสิทธิ์ดูตัวเลขเงินเดือนของเอกสารนี้');
      return toDoc(rec, pay, assets());
    });
  }

  function load(){
    if(typeof supabaseClient === 'undefined') return Promise.resolve();
    return Promise.all([
      supabaseClient.from('hr_documents').select('*').order('submitted_at', { ascending:false }).limit(1000),
      supabaseClient.rpc('hr_doc_me')
    ]).then(function(res){
      var e = res[0].error || res[1].error;
      err = e ? e.message : ''; loaded = !e; rows = res[0].data || []; me = res[1].data || me; paint();
    }, function(e){ err = e.message; paint(); });
  }
  function rpc(name, args, done){
    if(busy) return; busy = true;
    supabaseClient.rpc(name, args).then(function(r){
      busy = false;
      if(r.error){ say(r.error.message); } else if(done) done(Array.isArray(r.data) ? r.data[0] : r.data);
      load();
    }, function(e){ busy = false; say(e.message); });
  }

  api.submit = function(S){
    var x = split(S);
    rpc('hr_doc_submit', { p:x.p, p_pay:x.pay, p_id:S.docId || null }, function(){
      window.certClose();
      say('ส่งให้ HR Manager อนุมัติแล้ว' + (me.approvers.length ? '' : '\n(ยังไม่ได้กำหนดผู้อนุมัติ — ให้ผู้ดูแลระบบกำหนดในการ์ดหนังสือรับรอง)'));
    });
  };

  /* หน้าตรวจ: แสดงเอกสารในหน้าจอ พร้อมปุ่มตามสถานะ */
  function review(rec){
    full(rec).then(function(r){
      close();
      var btn = function(act, label, cls){ return '<button class="' + cls + ' btn-sm" data-rv="' + act + '">' + label + '</button>'; };
      var o = document.createElement('div'); o.id = 'crOverlay'; o.className = 'ct-overlay';
      o.innerHTML = '<div class="ct-box"><div class="ct-hd"><h2>' + E(rec.doc_no || 'ฉบับร่าง') + ' · ' + E(rec.emp_name) + '</h2><button data-rv="close">ปิด</button></div><div class="ct-bd">'
        + '<div class="small">จัดทำโดย ' + E(rec.created_by_name) + ' · ส่งเมื่อ ' + E(when(rec.submitted_at)) + '</div>'
        + '<iframe title="ตัวอย่างเอกสาร" style="width:100%;height:65vh;border:1px solid #C9D8E8;border-radius:10px;background:#fff;margin:8px 0"></iframe>'
        + '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">'
        + (rec.status === 'pending' && me.approver ? btn('reject', 'ตีกลับ', 'btn-danger') + btn('approve', '✅ อนุมัติและออกเลขที่', 'btn-primary') : '')
        + (rec.status === 'pending' && !me.approver ? '<span class="small">รอผู้อนุมัติ: ' + E(me.approvers.join(', ') || 'ยังไม่ได้กำหนด') + '</span>' : '')
        + (rec.status === 'approved' ? btn('print', '🖨️ พิมพ์ / บันทึก PDF', 'btn-primary') : '')
        + '</div></div></div>';
      document.body.appendChild(o);
      o.querySelector('iframe').srcdoc = window.HRCertDoc.page(r, location.origin);
      o.addEventListener('click', function(ev){
        var b = ev.target.closest('[data-rv]'); if(ev.target === o) return close(); if(!b) return;
        var act = b.dataset.rv;
        if(act === 'close') close();
        else if(act === 'print') window.HRCertDoc.print(r);
        else if(act === 'approve'){
          if(window.confirm('อนุมัติเอกสารของ ' + rec.emp_name + ' และออกเลขที่ใช่ไหม?'))
            rpc('hr_doc_decide', { p_id:rec.id, p_rev:rec.rev, p_approve:true, p_reason:'' }, function(d){ close(); say('อนุมัติแล้ว เลขที่ ' + d.doc_no); });
        } else if(act === 'reject'){
          var why = window.prompt('ตีกลับเพราะอะไร?');
          if(why && why.trim()) rpc('hr_doc_decide', { p_id:rec.id, p_rev:rec.rev, p_approve:false, p_reason:why }, close);
        }
      });
    }).catch(function(e){ say(e.message); });
  }
  function close(){ var o = document.getElementById('crOverlay'); if(o) o.remove(); }

  function edit(rec){
    fetchPay(rec.id).then(function(pay){
      var s = rec.snap || {};
      window.certOpen(Object.assign({}, s, pay || {}, { docId:rec.id, rejectReason:rec.reason, company:rec.company, empCode:rec.emp_code, empName:rec.emp_name }));
    }).catch(function(e){ say(e.message); });
  }

  function box(){
    var card = document.getElementById('certCard'); if(!card) return null;
    var b = document.getElementById('crBox');
    if(!b){
      b = document.createElement('div'); b.id = 'crBox'; b.className = 'sc-hist'; card.appendChild(b);
      b.addEventListener('click', function(ev){
        var t = ev.target.closest('[data-act]'); if(!t) return;
        var act = t.dataset.act;
        if(act === 'filter'){ filter = t.dataset.v; return paint(); }
        if(act === 'ap-add'){ var v = document.getElementById('cr_ap').value.trim(); if(v) rpc('hr_doc_approver_set', { p_email:v, p_on:true }); return; }
        if(act === 'ap-del'){ if(window.confirm('เอา ' + t.dataset.v + ' ออกจากผู้อนุมัติ?')) rpc('hr_doc_approver_set', { p_email:t.dataset.v, p_on:false }); return; }
        var rec = rows.find(function(x){ return String(x.id) === t.dataset.id; }); if(!rec) return;
        if(act === 'open') review(rec);
        else if(act === 'edit') edit(rec);
        else if(act === 'close'){
          var why = window.prompt('ยกเลิก' + (rec.doc_no ? 'เลขที่ ' + rec.doc_no : 'คำขอนี้') + ' เพราะอะไร?');
          if(why && why.trim()) rpc('hr_doc_close', { p_id:rec.id, p_reason:why });
        }
      });
      b.addEventListener('input', function(ev){ if(ev.target.id === 'cr_q'){ q = ev.target.value; table(); } });
    }
    return b;
  }

  function visible(){ return rows.filter(function(r){ return cf() === 'ALL' || r.company === cf(); }); }
  function paint(){
    var b = box(); if(!b) return;
    if(err){ b.innerHTML = '<div class="empty">เปิดทะเบียนไม่ได้: ' + E(err) + '</div>'; return; }
    var all = visible();
    var tab = function(v, label){ var n = v ? all.filter(function(r){ return r.status === v; }).length : all.length;
      return '<button class="' + (filter === v ? 'btn-primary' : 'btn-ghost') + ' btn-sm" data-act="filter" data-v="' + v + '">' + label + ' ' + n + '</button>'; };
    b.innerHTML = '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:12px 0 8px"><b style="margin-right:6px">ทะเบียนเอกสาร</b>'
      + tab('', 'ทั้งหมด') + tab('pending', 'รออนุมัติ') + tab('rejected', 'ตีกลับ') + tab('approved', 'อนุมัติแล้ว')
      + '<input id="cr_q" placeholder="ค้นหา เลขที่ / ชื่อ / รหัส" value="' + E(q) + '" style="margin-left:auto;max-width:240px"></div>'
      + '<div class="table-wrap" id="cr_table"></div>'
      + '<div class="small" style="margin-top:8px">ผู้อนุมัติ: ' + (me.approvers.length ? me.approvers.map(function(a){
          return E(a) + (me.admin ? ' <a href="#" data-act="ap-del" data-v="' + E(a) + '" onclick="return false">ลบ</a>' : ''); }).join(' · ') : '<b style="color:#c53030">ยังไม่ได้กำหนด</b>')
      + (me.admin ? ' <input id="cr_ap" type="email" placeholder="อีเมลบัญชี HR Manager" style="max-width:240px;margin-left:8px"> <button class="btn-ghost btn-sm" data-act="ap-add">+ เพิ่มผู้อนุมัติ</button>' : '') + '</div>';
    table();
  }
  function table(){
    var t = document.getElementById('cr_table'); if(!t) return;
    var k = q.trim().toLowerCase();
    var list = visible().filter(function(r){ return (!filter || r.status === filter) && (!k || [r.doc_no, r.emp_name, r.emp_code].join(' ').toLowerCase().indexOf(k) >= 0); });
    var kinds = window.HRCertDoc.KINDS;
    t.innerHTML = '<table><thead><tr><th>เลขที่</th><th>พนักงาน</th><th>เอกสาร</th><th>สถานะ / ดำเนินการ</th><th>จัดทำ / อนุมัติ</th></tr></thead><tbody>'
      + (list.length ? list.map(function(r){
        var st = STATUS[r.status] || [r.status, '#333'], id = ' data-id="' + E(r.id) + '"', done = r.status === 'cancelled' || r.status === 'void';
        var btn = function(a, label, cls){ return '<button class="' + cls + ' btn-sm" data-act="' + a + '"' + id + '>' + label + '</button> '; };
        return '<tr><td><b>' + E(r.doc_no || '-') + '</b></td><td>' + E(r.emp_name) + '<div class="small">' + E(r.emp_code) + ' · ' + E(r.company) + '</div></td>'
          + '<td>' + E((kinds[(r.snap || {}).kind] || {}).title || r.doc_type) + '</td>'
          + '<td><b style="color:' + st[1] + '">' + st[0] + '</b>' + (r.reason ? '<div class="small">' + E(r.reason) + '</div>' : '')
          + '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">' + btn('open', r.status === 'pending' && me.approver ? 'ตรวจ / อนุมัติ' : r.status === 'approved' ? '🖨️ เปิด / พิมพ์' : 'ดู', r.status === 'pending' && me.approver ? 'btn-primary' : 'btn-ghost')
          + (r.status === 'rejected' ? btn('edit', '✏️ แก้และส่งใหม่', 'btn-primary') : '')
          + (!done && (r.status !== 'approved' || me.approver) ? btn('close', 'ยกเลิก', 'btn-danger') : '') + '</div></td>'
          + '<td class="small">' + E(r.created_by_name) + '<br>' + E(when(r.submitted_at)) + (r.decided_by_name ? '<br>→ ' + E(r.decided_by_name) + '<br>' + E(when(r.decided_at)) : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="5"><div class="empty">' + (loaded ? 'ยังไม่มีเอกสาร' : 'กำลังโหลด...') + '</div></td></tr>')
      + '</tbody></table>';
  }

  /* ทางเข้าหน้าระบบเอกสารใหม่ (/documents/) อยู่บนสุดของหน้าจัดทำเอกสาร */
  function appLink(){
    var view = document.getElementById('view-documents'); if(!view || document.getElementById('docAppLink')) return;
    var a = document.createElement('a'); a.id = 'docAppLink'; a.href = '/documents/'; a.className = 'btn-primary';
    a.style.cssText = 'display:inline-block;text-decoration:none;margin:0 0 12px;padding:11px 18px;border-radius:12px';
    a.textContent = '📊 เปิดหน้าระบบเอกสาร (ภาพรวม · รออนุมัติ · ทะเบียน) →';
    view.insertBefore(a, view.firstChild);
  }

  if(typeof TAB_RENDERERS !== 'undefined' && TAB_RENDERERS.documents){
    var prev = TAB_RENDERERS.documents;
    TAB_RENDERERS.documents = function(){ prev.apply(this, arguments); appLink(); paint(); load(); };
  }
})();
