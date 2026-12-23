/* ตัวสลับแอป — ปุ่มลอยมุมขวาล่าง กดแล้วเห็นทุกแอปของระบบ HR รวมศูนย์ ข้ามแอปได้ทันที
   ใช้ร่วมกันทุกแอปย่อย (/payroll/, /training/, /performance/, /relations/) — โหลดจาก /shared/apps.js
   แอปหลักเปิดหมวดตามลิงก์ /#app=<key> (rec, emp, analytics, docs, org) และ /#home = หน้ารวมแอป
   เพิ่ม/แก้แอปที่นี่ที่เดียว (APPS) — ไม่ต้องแก้แต่ละแอป */
(function () {
  'use strict';
  if (window.HRUApps) return;
  var APPS = [
    { k: 'home', t: 'หน้ารวมแอป', s: 'ระบบ HR รวมศูนย์', u: '/#home', i: 'dashboard' },
    { k: 'rec', t: 'สรรหาและคัดเลือก', s: 'Recruitment · Onboarding', u: '/#app=rec', i: 'rec' },
    { k: 'emp', t: 'ฐานข้อมูลพนักงาน', s: 'Employee Database', u: '/#app=emp', i: 'employees' },
    { k: 'cb', t: 'ค่าตอบแทนและสวัสดิการ', s: 'Payroll Full Loop', u: '/payroll/#/employees', i: 'cb', p: '/payroll/' },
    { k: 'pm', t: 'บริหารผลการปฏิบัติงาน', s: 'GrowTogether · ประเมินประจำปี', u: '/performance/#/annual', i: 'pm', p: '/performance/' },
    { k: 'ld', t: 'ฝึกอบรมและพัฒนา', s: 'PeopleGrow HRD', u: '/training/', i: 'ld', p: '/training/' },
    { k: 'er', t: 'พนักงานสัมพันธ์', s: 'PeopleConnect ER', u: '/relations/', i: 'er', p: '/relations/' },
    { k: 'analytics', t: 'วิเคราะห์ข้อมูล HR', s: 'HR Analytics', u: '/#app=analytics', i: 'reports' },
    { k: 'docs', t: 'เอกสารอัตโนมัติ', s: 'Documents', u: '/#app=docs', i: 'documents' },
    { k: 'org', t: 'ตั้งค่าองค์กร', s: 'ตั้งค่า · ผังองค์กร · ตำแหน่ง', u: '/#app=org', i: 'settings' },
    { k: 'ess', t: 'แอพพนักงาน', s: 'ลงเวลา · ลา · อนุมัติ (มือถือ)', u: '/me/', e: '📱', p: '/me/' }
  ];
  var here = (function () {
    var p = location.pathname;
    for (var n = 0; n < APPS.length; n++) if (APPS[n].p && p.indexOf(APPS[n].p) === 0) return APPS[n].k;
    return '';
  })();
  var css = '.hrua-fab{position:fixed;right:18px;bottom:18px;z-index:2147482000;width:46px;height:46px;border-radius:50%;border:0;cursor:pointer;'
    + 'background:#14335e;color:#fff;box-shadow:0 8px 24px rgba(15,23,42,.35);display:flex;align-items:center;justify-content:center;transition:transform .15s}'
    + '.hrua-fab:hover{transform:scale(1.07)}.hrua-fab:focus-visible{outline:3px solid #60a5fa;outline-offset:2px}'
    + '.hrua-pop{position:fixed;right:18px;bottom:74px;z-index:2147482001;width:min(360px,calc(100vw - 24px));max-height:calc(100vh - 100px);overflow:auto;'
    + 'background:#fff;color:#0f172a;border-radius:18px;padding:14px;box-shadow:0 24px 70px rgba(15,23,42,.38);font-family:inherit;display:none}'
    + '.hrua-pop.on{display:block}.hrua-h{display:flex;justify-content:space-between;align-items:center;margin:0 4px 10px;font-size:13px;font-weight:700;color:#334155}'
    + '.hrua-h small{font-weight:500;color:#94a3b8}.hrua-g{display:grid;grid-template-columns:1fr 1fr;gap:6px}'
    + '.hrua-a{display:flex;align-items:center;gap:9px;padding:8px;border-radius:12px;text-decoration:none;color:inherit;border:1px solid transparent}'
    + '.hrua-a:hover{background:#f1f5f9}.hrua-a.cur{background:#e8f0fe;border-color:#bfd4fb}'
    + '.hrua-a img{width:34px;height:34px;border-radius:9px;flex:none;object-fit:cover}'
    + '.hrua-e{width:34px;height:34px;border-radius:9px;flex:none;display:flex;align-items:center;justify-content:center;background:#e0f2fe;font-size:19px}'
    + '.hrua-a b{display:block;font-size:12.5px;line-height:1.25;font-weight:650}.hrua-a span{display:block;font-size:10.5px;color:#64748b;line-height:1.3;margin-top:1px}'
    + '@media print{.hrua-fab,.hrua-pop{display:none!important}}';
  function mount() {
    if (document.getElementById('hrua-fab')) return;
    var st = document.createElement('style'); st.id = 'hrua-style'; st.textContent = css; document.head.appendChild(st);
    var b = document.createElement('button'); b.id = 'hrua-fab'; b.type = 'button'; b.className = 'hrua-fab';
    b.title = 'สลับแอป (ทุกแอปของระบบ HR)'; b.setAttribute('aria-label', 'สลับแอป'); b.setAttribute('aria-haspopup', 'true');
    b.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>';
    var pop = document.createElement('div'); pop.className = 'hrua-pop'; pop.setAttribute('role', 'menu');
    pop.innerHTML = '<div class="hrua-h">ไปที่แอปอื่น<small>Esc ปิด</small></div><div class="hrua-g">' + APPS.map(function (a) {
      return '<a class="hrua-a' + (a.k === here ? ' cur' : '') + '" role="menuitem" href="' + a.u + '"' + (a.k === here ? ' aria-current="page"' : '') + '>'
        + (a.i ? '<img src="/app-icons/' + a.i + '.png" alt="" loading="lazy">' : '<span class="hrua-e">' + a.e + '</span>') + '<div><b>' + a.t + '</b><span>' + a.s + '</span></div></a>';
    }).join('') + '</div>';
    var open = function (v) { pop.classList.toggle('on', v); b.setAttribute('aria-expanded', v ? 'true' : 'false'); };
    b.onclick = function (e) { e.stopPropagation(); open(!pop.classList.contains('on')); };
    document.addEventListener('click', function (e) { if (!pop.contains(e.target)) open(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') open(false); });
    document.body.appendChild(pop); document.body.appendChild(b);
    /* มือถือ: ถ้าแอปมีแถบเมนูล่าง (nav ติดขอบล่าง) ยกปุ่มขึ้นไปอยู่เหนือแถบ ไม่ให้ทับเมนู */
    var lift = function () {
      var h = 0;
      if (window.innerWidth < 1024) {
        var ns = document.querySelectorAll('nav, footer, [role="navigation"]');
        for (var n = 0; n < ns.length; n++) {
          var el = ns[n], r = el.getBoundingClientRect();
          if (r.height > 30 && r.height < 120 && r.width > window.innerWidth * 0.8 && Math.abs(r.bottom - window.innerHeight) < 2 && getComputedStyle(el).position === 'fixed') h = Math.max(h, r.height);
        }
      }
      b.style.bottom = h ? (h + 12) + 'px' : '';
      pop.style.bottom = h ? (h + 68) + 'px' : '';
    };
    var tm = 0, later = function () { clearTimeout(tm); tm = setTimeout(lift, 250); };
    window.addEventListener('resize', later);
    try { new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    lift();
  }
  window.HRUApps = { list: APPS, here: here, mount: mount };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
