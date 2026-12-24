/* ชื่อไฟล์ตอน "บันทึกเป็น PDF": เบราว์เซอร์ใช้ <title> ของหน้าเป็นชื่อไฟล์ — ตั้งให้ก่อนพิมพ์ แล้วคืนชื่อเดิม
   HRPdf.next(HRPdf.name('เอกสาร', รหัส, ชื่อ)) ก่อนสั่งพิมพ์ · ไม่ได้ตั้ง = หัวข้อที่เห็นบนหน้าจอ_วันที่ */
(function (g) {
  'use strict';
  function clean(s) { return String(s == null ? '' : s).replace(/[\\/:*?"<>|\r\n\t]+/g, '-').replace(/\s+/g, ' ').trim(); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function name() { return Array.prototype.map.call(arguments, clean).filter(Boolean).concat(today()).join('_').slice(0, 150); }
  var base = document.title, pending = '', prev = null;
  function guess() {
    var cert = document.querySelector('.print-area'); // ใบประกาศนียบัตร (แอพอบรม)
    if (cert) { var who = cert.querySelector('.text-3xl.font-bold'); return name('ใบประกาศนียบัตร', who && who.textContent); }
    var h = Array.prototype.find.call(document.querySelectorAll('h1,h2'), function (x) { return x.offsetParent && x.textContent.trim(); });
    return h ? name(h.textContent.slice(0, 80)) : name(base);
  }
  g.addEventListener('beforeprint', function () {
    if (!pending && document.title !== base) return; // หน้านั้นตั้งชื่อเองไว้แล้ว
    prev = document.title; document.title = pending || guess();
  });
  g.addEventListener('afterprint', function () { if (prev !== null) document.title = prev; prev = null; pending = ''; });
  g.HRPdf = { name: name, next: function (n) { pending = n || ''; } };
})(window);
