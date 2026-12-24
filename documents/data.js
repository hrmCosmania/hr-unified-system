/* ข้อมูลสำหรับช่องกรอกในหน้า /documents/ — อ่านพนักงานจาก hr_db อย่างเดียว (ไม่เขียนกลับ)
   แบบฟอร์มที่บันทึกอยู่ตาราง hr_fm_docs · ผู้ลงนาม/ตรา/ลายเซ็นอยู่ hr_doc_settings (migration 20261224000300)
   ตัวแปร DB, saveDB, toast ฯลฯ คือชื่อที่ /shared/cert-form.js ใช้ */
(function () {
  'use strict';
  var sb = null, forms = [], saved = {};
  window.DB = { employees: [], settings: { certSigners: {}, certAssets: {}, docTemplates: {} } };
  window.DB_KEY = 'hr_documents_app'; // contract-docs.js: ไม่มีเอกสารค้างในเครื่องให้ย้าย
  window.uid = function (p) { return (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  window.HRContractExternal = true;
  window.escapeHtml = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  window.v4EscapeAttr = window.escapeHtml;
  window.toast = function (m) { window.alert(m); };
  Object.defineProperty(window, 'companyFilter', { get: function () { return (window.HRUCompany && window.HRUCompany.get()) || 'ALL'; } });

  function check(r) { if (r.error) throw new Error(r.error.message); return r.data; }
  function settingsOf(co) {
    var a = DB.settings.certAssets[co] || {};
    return { signer: DB.settings.certSigners[co] || null, stamp: a.stamp || '', sign: a.sign || '' };
  }
  /* cert-form เรียกหลังแก้ชื่อผู้ลงนาม/รูป — บันทึกเฉพาะบริษัทที่เปลี่ยน */
  window.saveDB = function () {
    ['CMN', 'CIL'].forEach(function (co) {
      var data = settingsOf(co), text = JSON.stringify(data);
      if (saved[co] === text || !sb) return;
      saved[co] = text;
      sb.from('hr_doc_settings').upsert({ company: co, data: data }).then(check).catch(function (e) { delete saved[co]; window.alert('บันทึกผู้ลงนาม/ตราไม่สำเร็จ: ' + e.message); });
    });
  };
  window.HRFmStore = {
    list: function () { return forms; },
    save: function (rec) {
      var put = function () { forms = forms.filter(function (x) { return x.id !== rec.id; }).concat([rec]); };
      if (!sb) { put(); return Promise.resolve(); }
      return sb.from('hr_fm_docs').upsert({ id: rec.id, code: rec.code, company: rec.company, doc: rec }).then(check).then(put);
    },
    remove: function (rec) {
      var drop = function () { forms = forms.filter(function (x) { return x.id !== rec.id; }); };
      if (!sb) { drop(); return Promise.resolve(); }
      return sb.from('hr_fm_docs').update({ deleted_at: new Date().toISOString() }).eq('id', rec.id).then(check).then(drop);
    }
  };

  window.HRDocData = {
    load: function (client) {
      sb = client; window.supabaseClient = client;
      var emp = sb.from('hr_db').select('employees:data->employees,tpl:data->settings->docTemplates').eq('id', 'main').then(check).then(function (rows) {
        if (!rows || !rows[0]) throw new Error('บัญชีนี้ไม่มีสิทธิ์อ่านฐานข้อมูลพนักงาน');
        DB.employees = rows[0].employees || [];
        DB.settings.docTemplates = rows[0].tpl || {}; // แม่แบบสัญญาที่แก้ไว้ในแอปหลัก (อ่านอย่างเดียว)
      });
      var fm = sb.from('hr_fm_docs').select('doc').is('deleted_at', null).order('created_at').limit(2000).then(check).then(function (rows) { forms = rows.map(function (r) { return r.doc; }); });
      var set = sb.from('hr_doc_settings').select('company,data').then(check).then(function (rows) {
        rows.forEach(function (r) {
          var d = r.data || {};
          if (d.signer) DB.settings.certSigners[r.company] = d.signer;
          DB.settings.certAssets[r.company] = { stamp: d.stamp || '', sign: d.sign || '' };
        });
        ['CMN', 'CIL'].forEach(function (co) { saved[co] = JSON.stringify(settingsOf(co)); });
      });
      return Promise.all([emp, fm, set]);
    },
    /* ?demo=1: พนักงานสมมติ เก็บในหน่วยความจำ ไม่แตะฐานข้อมูล */
    demo: function () {
      DB.employees = [{ empCode: 'DEMO1', fullName: 'พนักงาน ตัวอย่างหนึ่ง', company: 'CMN', position: 'เจ้าหน้าที่', department: 'บัญชี', startDate: '2023-03-01' },
        { empCode: 'DEMO2', fullName: 'พนักงาน ตัวอย่างสอง', company: 'CMN', position: 'หัวหน้างาน', department: 'บัญชี', startDate: '2021-01-04' }];
      var chain = { is: function () { return chain; }, upsert: function () { return chain; }, update: function () { return chain; }, select: function () { return chain; }, order: function () { return chain; }, limit: function () { return chain; }, eq: function () { return chain; },
        then: function (ok, no) { return Promise.resolve({ data: [] }).then(ok, no); } };
      window.supabaseClient = { auth: { getSession: function () { return Promise.resolve({ data: {} }); } }, from: function () { return chain; }, rpc: function () { return Promise.resolve({ data: { approver: true, admin: false, approvers: ['demo@example.test'] } }); } };
    }
  };
})();
