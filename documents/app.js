/* ระบบเอกสาร HR+ (ต้นแบบ) — หน้าหลักและศูนย์รวมเอกสาร อ่านอย่างเดียว
   ข้อมูล = ทะเบียน hr_documents (supabase/migrations/20261224000200_hr_documents.sql) · บัญชีเดียวกับระบบ HR
   หนังสือรับรองและแบบฟอร์ม FM-HR ทำจบในหน้านี้ (documents/data.js) · สัญญาจ้าง & NDA ใช้ /shared/contract-docs.js · แจ้งเปลี่ยนสถานะ/อื่นๆ ยังอยู่ /#app=docs · ?demo=1 = ข้อมูลตัวอย่าง ไม่แตะฐานข้อมูล */
(function () {
  'use strict';
  var OLD = '/#app=docs';
  var demo = /[?&]demo=1/.test(location.search);
  var S = { rows: [], me: { approver: false, approvers: [] }, view: 'home', tab: '', q: '', cat: '', email: '', loading: true };

  var ICONS = {
    home: '<path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/>', docs: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', move: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    send: '<path d="M21 3 3 10l7 3 3 7z M10 13l5-5"/>', x: '<path d="m7 7 10 10M17 7 7 17"/>', shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-8M3 20h18"/>',
    warn: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>', pen: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>'
  };
  function icon(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[n] + '</svg>'; }

  /* แบบเอกสารที่มีในระบบ · register = เข้าทะเบียน/อนุมัติแล้ว นับสถิติได้ */
  var CATS = ['หนังสือรับรอง', 'จ้างงาน', 'ปรับสถานะ', 'วินัย', 'อื่นๆ'];
  var TYPES = [
    { k: 'cert_salary', name: 'หนังสือรับรองเงินเดือน', cat: 'หนังสือรับรอง', ic: 'docs', c: 'violet', register: true },
    { k: 'cert_work', name: 'หนังสือรับรองการทำงาน', cat: 'หนังสือรับรอง', ic: 'docs', c: 'blue', register: true },
    { k: 'cert_pass', name: 'หนังสือรับรองการผ่านงาน', cat: 'หนังสือรับรอง', ic: 'docs', c: 'teal', register: true },
    { name: 'สัญญาจ้าง & NDA', view: 'contracts', cat: 'จ้างงาน', ic: 'pen', c: 'green' },
    { name: 'ขออัตรากำลัง', code: 'FM-HR-0006', fm: 'FM-HR-0006', cat: 'จ้างงาน', ic: 'user', c: 'blue' },
    { name: 'แจ้งเปลี่ยนแปลงสถานะพนักงาน', code: 'FM-HR 015', cat: 'ปรับสถานะ', ic: 'move', c: 'orange' },
    { name: 'สอบสวนข้อเท็จจริง', code: 'FM-HR 016', cat: 'วินัย', ic: 'search', c: 'orange' },
    { name: 'หนังสือเตือน', code: 'FM-HR-0027', fm: 'FM-HR-0027', cat: 'วินัย', ic: 'warn', c: 'orange' },
    { name: 'เบิก / คืนทรัพย์สิน', code: 'FM-HR-0036', fm: 'FM-HR-0036', cat: 'อื่นๆ', ic: 'check', c: 'teal' },
    { name: 'ใบส่งมอบงาน', code: 'FM-HR-0038', fm: 'FM-HR-0038', cat: 'ปรับสถานะ', ic: 'list', c: 'green' },
    { name: 'ขออนุมัติฝึกอบรม', code: 'FM-HR 026', cat: 'อื่นๆ', ic: 'list', c: 'violet' }
  ];
  /* แบบฟอร์มตามทะเบียนที่เหลือ (แบบพิมพ์อยู่ใน /shared/fm-forms.js) */
  [['0005', 'ปรับสถานะ', 'user', 'orange'], ['0009', 'จ้างงาน', 'check', 'green'], ['0030', 'จ้างงาน', 'chart', 'blue'], ['0031', 'จ้างงาน', 'chart', 'teal'],
    ['0032', 'จ้างงาน', 'chart', 'violet'], ['0033', 'จ้างงาน', 'search', 'blue'], ['0035', 'อื่นๆ', 'list', 'teal'], ['0039', 'ปรับสถานะ', 'pen', 'orange'],
    ['0042', 'อื่นๆ', 'pen', 'violet'], ['0043', 'อื่นๆ', 'list', 'green']].forEach(function (x) {
    var code = 'FM-HR-' + x[0], f = window.HRFmDocs && window.HRFmDocs.FORMS[code];
    if (f) TYPES.push({ name: f.title, code: code, fm: code, cat: x[1], ic: x[2], c: x[3] });
  });
  var STATUS = { pending: 'รออนุมัติ', approved: 'อนุมัติแล้ว', rejected: 'ตีกลับ', cancelled: 'ยกเลิก', void: 'ยกเลิกเลขที่' };

  var $ = function (id) { return document.getElementById(id); };
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function typeOf(k) { return TYPES.filter(function (t) { return t.k === k; })[0] || { name: k, ic: 'docs', c: 'blue' }; }
  function day(v) { return v ? new Date(v).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
  function time(v) { return v ? new Date(v).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.' : ''; }
  function company() { return window.HRUCompany ? window.HRUCompany.get() : ''; }
  function rows() { var c = company(); return S.rows.filter(function (r) { return !c || r.company === c; }); }
  function count(st) { return rows().filter(function (r) { return r.status === st; }).length; }
  function matches(r) {
    var k = S.q.trim().toLowerCase();
    return !k || [r.doc_no, r.emp_name, r.emp_code, typeOf(r.doc_type).name].join(' ').toLowerCase().indexOf(k) >= 0;
  }

  /* ตัวเลขสรุปจากทะเบียนจริง (ไม่นับฉบับที่ยกเลิก) · เส้นกราฟ = 8 สัปดาห์ล่าสุด · % = 30 วันล่าสุดเทียบ 30 วันก่อนหน้า */
  function live() { return rows().filter(function (r) { return r.status !== 'cancelled' && r.status !== 'void'; }); }
  function age(v) { return (Date.now() - new Date(v)) / 86400000; }
  function figures(list) {
    var done = list.filter(function (r) { return r.status === 'approved'; });
    var days = done.reduce(function (s, r) { return s + (new Date(r.decided_at) - new Date(r.submitted_at)) / 86400000; }, 0);
    return { total: list.length, pct: list.length ? done.length * 100 / list.length : null,
      pending: list.filter(function (r) { return r.status === 'pending'; }).length, avg: done.length ? days / done.length : null };
  }
  function stats() {
    var all = live();
    var span = function (from, to) { return figures(all.filter(function (r) { var a = age(r.submitted_at); return a >= from && a < to; })); };
    var weeks = [7, 6, 5, 4, 3, 2, 1, 0].map(function (w) { return span(w * 7, w * 7 + 7); });
    return { now: figures(all), cur: span(0, 30), prev: span(30, 60), weeks: weeks };
  }
  function delta(s, key) {
    var a = s.cur[key], b = s.prev[key];
    if (a === null || !b) return '';
    var d = Math.round((a - b) * 100 / b);
    return '<span class="delta ' + (d < 0 ? 'down' : 'up') + '">' + (d < 0 ? '▼ ' : '▲ +') + d + '%</span>';
  }
  function spark(s, key) {
    var v = s.weeks.map(function (w) { return w[key] || 0; }), max = Math.max.apply(null, v) || 1;
    var pts = v.map(function (n, i) { return (i * 100 / (v.length - 1)).toFixed(1) + ',' + (28 - n * 24 / max).toFixed(1); }).join(' ');
    return '<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,30 ' + pts + ' 100,30"/><polyline points="' + pts + '"/></svg>';
  }

  function table(list, empty) {
    if (!list.length) return '<div class="empty">' + E(S.loading ? 'กำลังโหลด...' : empty) + '</div>';
    return '<div class="scroll"><table><thead><tr><th>วันที่ส่ง</th><th>ประเภทเอกสาร</th><th>พนักงาน</th><th>รายละเอียด</th><th>สถานะ</th><th>ดำเนินการ</th></tr></thead><tbody>'
      + list.map(function (r) {
        var t = typeOf(r.doc_type);
        return '<tr><td>' + E(day(r.submitted_at)) + '<small>' + E(time(r.submitted_at)) + '</small></td>'
          + '<td><span class="doc"><span class="ic sm c-' + t.c + '">' + icon(t.ic) + '</span><span>' + E(t.name) + '<small>' + E(r.doc_no || 'ยังไม่มีเลขที่') + '</small></span></span></td>'
          + '<td>' + E(r.emp_name) + '<small>' + E(r.emp_code) + ' · ' + E(r.company) + '</small></td>'
          + '<td>' + E((r.snap && r.snap.purpose) || '-') + '</td>'
          + '<td><span class="pill s-' + E(r.status) + '">' + E(STATUS[r.status] || r.status) + '</span>' + (r.reason ? '<small>' + E(r.reason) + '</small>' : '') + '</td>'
          + '<td><a class="open" href="#" data-open="' + E(r.id) + '">' + (r.status === 'pending' && S.me.approver ? 'ไปอนุมัติ' : 'ดูรายละเอียด') + '</a></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function statusTabs() {
    var t = function (v, label, n) { return '<button data-tab="' + v + '" class="' + (S.tab === v ? 'on' : '') + '">' + label + '<i>' + n + '</i></button>'; };
    return '<div class="tabs">' + t('', 'ทั้งหมด', rows().length) + t('pending', 'รออนุมัติ', count('pending')) + t('rejected', 'ตีกลับ', count('rejected')) + t('approved', 'อนุมัติแล้ว', count('approved')) + '</div>';
  }
  function filtered(tab) { return rows().filter(function (r) { return (!tab || r.status === tab) && matches(r); }); }

  function activity() {
    var ev = [];
    rows().forEach(function (r) {
      var name = typeOf(r.doc_type).name + ' · ' + r.emp_name;
      ev.push({ at: r.submitted_at, text: 'ส่งอนุมัติ ' + name, by: r.created_by_name, ic: 'send', c: 'blue' });
      if (r.decided_at) {
        var no = r.status === 'rejected';
        ev.push({ at: r.decided_at, text: (no ? 'ตีกลับ ' : 'อนุมัติ ') + name, by: r.decided_by_name, ic: no ? 'x' : 'check', c: no ? 'orange' : 'green' });
      }
    });
    ev.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    if (!ev.length) return '<div class="empty">ยังไม่มีกิจกรรม</div>';
    return '<ul class="feed">' + ev.slice(0, 5).map(function (x) {
      return '<li><span class="dot c-' + x.c + '">' + icon(x.ic) + '</span><div><small>' + E(day(x.at) + ' ' + time(x.at)) + '</small>' + E(x.text) + '<small>โดย ' + E(x.by) + '</small></div></li>';
    }).join('') + '</ul>';
  }

  function home() {
    var s = stats(), n = s.now;
    var quick = [['หนังสือรับรอง', 'เงินเดือน · การทำงาน', 'Certificate', 'docs', 'blue', 'cert_salary'], ['สัญญาจ้าง & NDA', 'จ้างงาน / บรรจุ', 'Employment', 'pen', 'green', 'contracts'],
      ['เปลี่ยนสถานะ', 'โยกย้าย / ปรับตำแหน่ง', 'FM-HR 015', 'move', 'violet'], ['หนังสือเตือน', 'วินัยพนักงาน', 'FM-HR-0027', 'warn', 'orange', 'FM-HR-0027']];
    var go = function (key) { return key === 'contracts' ? 'href="#" data-go="contracts"' : key ? 'href="#" data-pick="' + key + '"' : 'href="' + OLD + '"'; };
    var stat = [[n.total, 'เอกสารทั้งหมด', 'total', 'docs', 'blue'], [n.pct === null ? '-' : Math.round(n.pct) + '%', 'อนุมัติแล้ว', 'pct', 'check', 'green'],
      [n.pending, 'รอการอนุมัติ', 'pending', 'clock', 'orange'], [n.avg === null ? '-' : n.avg.toFixed(1) + ' วัน', 'ระยะเวลาอนุมัติเฉลี่ย', 'avg', 'clock', 'violet']];
    var tile = function (attr, ic, c, a, b, sub) { return '<a class="card tile" ' + attr + '><span class="ic c-' + c + '">' + icon(ic) + '</span><span class="tx"><b>' + a + '</b>' + b + '<small>' + sub + '<i>→</i></small></span></a>'; };
    return '<section class="hero"><div><h1>ระบบเอกสารอัตโนมัติสำหรับงาน HR</h1><p>ลดงานเอกสาร เพิ่มเวลาให้สิ่งที่สำคัญกว่า</p></div><em>Work Smarter<br>Grow Together</em></section>'
      + '<div class="grid quick">' + quick.map(function (q) { return tile(go(q[5]), q[3], q[4], q[0], q[1], q[2]); }).join('')
      + tile('href="#center" data-go="center"', 'grid', 'teal', 'อื่นๆ อีกมาก', 'ศูนย์รวมเอกสาร', 'ดูทั้งหมด') + '</div>'
      + '<div class="grid stats">' + stat.map(function (x) { return '<div class="card stat c-' + x[4] + '-line"><span class="ic c-' + x[4] + '">' + icon(x[3]) + '</span><span class="v"><b>' + x[0] + '</b><span class="t">' + x[1] + '</span></span><span class="trend">' + delta(s, x[2]) + spark(s, x[2]) + '</span></div>'; }).join('') + '</div>'
      + '<div class="grid cols"><section class="card"><h2>' + icon('docs') + ' รายการเอกสารล่าสุด<button data-go="register">ดูทั้งหมด →</button></h2>' + statusTabs()
      + table(filtered(S.tab).slice(0, 6), 'ยังไม่มีเอกสารในทะเบียน') + '</section>'
      + '<div class="stack"><section class="card"><h2>' + icon('clock') + ' กิจกรรมล่าสุด</h2>' + activity() + '</section>'
      + '<section class="card"><h2><span class="gold">' + icon('star') + '</span> แบบเอกสารที่ใช้บ่อย<button data-go="center">ดูทั้งหมด →</button></h2><div class="links">' + [0, 1, 7, 5].map(function (i) { return '<a ' + go(idOf(TYPES[i]) === TYPES[i].name ? '' : idOf(TYPES[i])) + '><span class="c-' + TYPES[i].c + ' mini">' + icon('docs') + '</span>' + E(TYPES[i].name) + '<i>→</i></a>'; }).join('') + '</div></section></div></div>'
      + '<section class="banner"><span class="big">' + icon('check') + '</span><div><b>เอกสารถูกต้อง โปร่งใส ตรวจสอบได้</b><small>อนุมัติก่อนออกเลขที่ และบันทึกว่าใครทำ เมื่อไร</small></div>'
      + [['bolt', 'ทำงานรวดเร็ว', 'ดึงข้อมูลพนักงานให้'], ['shield', 'ปลอดภัย', 'เห็นเฉพาะฝ่ายบุคคล'], ['chart', 'ติดตามได้', 'รู้สถานะทุกฉบับ']].map(function (f) { return '<p>' + icon(f[0]) + '<span><b>' + f[1] + '</b><small>' + f[2] + '</small></span></p>'; }).join('')
      + '<a href="#center" data-go="center">เริ่มจัดทำเอกสาร →</a></section>';
  }

  /* ศูนย์รวมเอกสาร = รายการด้านซ้าย + รายละเอียด/ตัวอย่างด้านขวา (จอแคบ: กดรายการแล้วสลับไปหน้ารายละเอียด) */
  function idOf(t) { return t.k || t.code || t.name; }
  function co() { return (window.HRUCompany && window.HRUCompany.get()) || 'CMN'; }
  function formOf(t) { return t.fm && window.HRFmDocs && window.HRFmDocs.FORMS[t.fm]; }
  function ofType(t) { return rows().filter(function (r) { return r.doc_type === t.k; }); }
  function shownTypes() {
    var k = S.q.trim().toLowerCase();
    return TYPES.filter(function (t) { return (!S.cat || t.cat === S.cat) && (!k || (t.name + ' ' + (t.code || '') + ' ' + t.cat).toLowerCase().indexOf(k) >= 0); });
  }
  function detail(t) {
    var f = formOf(t), mine = t.register ? ofType(t) : [];
    var btn = function (cls, label, attr) { return '<a class="btn ' + cls + '" ' + attr + '>' + label + '</a>'; };
    var head = '<button class="ld-back" data-back="1">← กลับรายการ</button><div class="ld-head"><span class="ic c-' + t.c + '">' + icon(t.ic) + '</span><div><h2>' + E(t.name) + '</h2><small>' + E((t.code ? t.code + ' · ' : '') + t.cat) + '</small></div></div>';
    if (t.view) {
      return head + '<div class="ld-act">' + btn('main', 'จัดทำสัญญา', 'href="#" data-go="' + t.view + '"') + '</div><p class="hint">สัญญาจ้างพนักงานประจำ · มีกำหนดระยะเวลา · NDA — สร้าง พิมพ์ และแนบฉบับเซ็นได้ในหน้านี้</p>';
    }
    if (f) {
      return head + '<div class="ld-act">' + btn('main', 'กรอกและพิมพ์', 'href="#" data-new="' + t.fm + '"') + btn('', 'พิมพ์แบบเปล่า', 'href="#" data-blank="' + t.fm + '"') + '</div>'
        + '<small class="hint">ตัวอย่างแบบเปล่า · หัวกระดาษ ' + co() + '</small><div class="prev"><div class="fit"><iframe id="prev" title="ตัวอย่างแบบฟอร์ม" data-land="' + (f.landscape ? 1 : '') + '"></iframe></div></div><div id="fmSaved"></div>';
    }
    if (t.register) {
      return head + '<div class="ld-act">' + btn('main', 'จัดทำหนังสือ', 'href="#" data-cert="' + t.k.slice(5) + '"') + '</div>'
        + '<p class="hint">ฝ่ายบุคคลจัดทำ → HR Manager อนุมัติ → ออกเลขที่เอกสาร · ประเภทนี้ในทะเบียน ' + mine.length + ' ฉบับ</p><section id="certCard"></section>';
    }
    return head + '<div class="ld-act">' + btn('main', 'เปิดหน้าทำเอกสาร', 'href="' + OLD + '"') + '</div><p class="hint">แบบฟอร์มนี้ยังจัดทำที่หน้าเดิม ยังไม่มีตัวอย่างให้ดูที่หน้านี้</p>';
  }
  function center() {
    var list = shownTypes();
    var sel = list.filter(function (t) { return idOf(t) === S.sel; })[0] || list[0];
    var chip = function (v, label) { return '<button data-cat="' + v + '" class="' + (S.cat === v ? 'on' : '') + '">' + label + '</button>'; };
    var items = CATS.map(function (c) {
      var group = list.filter(function (t) { return t.cat === c; });
      return group.length ? '<h3>' + c + '</h3>' + group.map(function (t) {
        return '<button data-sel="' + E(idOf(t)) + '" class="' + (t === sel ? 'on' : '') + '"><span class="ic sm c-' + t.c + '">' + icon(t.ic) + '</span><span><b>' + E(t.name) + '</b><small>'
          + E(t.register ? 'ในทะเบียน ' + ofType(t).length + ' ฉบับ' : (t.code || (t.view ? 'สร้างในหน้านี้' : 'ทำที่หน้าเดิม'))) + '</small></span></button>';
      }).join('') : '';
    }).join('');
    return '<div class="ld-title"><h1>ศูนย์รวมเอกสาร</h1><div class="tabs">' + chip('', 'ทั้งหมด') + CATS.map(function (c) { return chip(c, c); }).join('') + '</div></div>'
      + (sel ? '<div class="ld' + (S.open ? ' show' : '') + '"><nav class="card ld-list" id="ldList" aria-label="รายการแบบเอกสาร">' + items + '</nav><section class="card ld-detail">' + detail(sel) + '</section></div>'
        : '<div class="card empty">ไม่พบแบบเอกสารที่ค้นหา</div>');
  }
  /* ตัวอย่างแบบฟอร์ม: วาดใน iframe ขนาดกระดาษจริงแล้วย่อให้พอดีช่อง */
  function fit() {
    var f = $('prev'); if (!f || !f.contentDocument || !f.contentDocument.body || !f.clientWidth) return;
    var box = f.parentNode, w = f.dataset.land ? 1123 : 794, k = Math.min(1, box.parentNode.clientWidth / w);
    f.style.width = w + 'px'; f.style.transform = 'scale(' + k + ')';
    var page = f.contentDocument.querySelector('.page'); if (!page) return; // ตัวอย่างยังโหลดไม่เสร็จ
    var h = page.offsetHeight;
    f.style.height = h + 'px'; box.style.width = w * k + 'px'; box.style.height = h * k + 'px';
  }
  function preview() {
    var f = $('prev'); if (!f) return;
    var code = document.querySelector('[data-blank]').dataset.blank;
    f.onload = fit;
    f.srcdoc = window.HRFmDocs.page(code, { rows: [] }, co(), location.origin).replace('</head>', '<style>body{background:#fff}.page{margin:0;width:100%}</style></head>');
  }
  window.addEventListener('resize', fit);

  function listView(title, list, empty, tabs) {
    return '<section class="card"><h2>' + E(title) + '</h2>' + (tabs ? statusTabs() : '') + table(list, empty) + '</section>';
  }

  function paint() {
    var pending = count('pending');
    var nav = [['home', 'หน้าหลัก', 'home'], ['center', 'ศูนย์รวมเอกสาร', 'docs'], ['approvals', 'รออนุมัติ', 'check'], ['register', 'ทะเบียนเอกสาร', 'list']];
    $('nav').innerHTML = nav.map(function (n) {
      return '<button data-go="' + n[0] + '" class="' + (S.view === n[0] ? 'on' : '') + '">' + icon(n[2]) + n[1] + (n[0] === 'approvals' && pending ? '<span class="badge">' + pending + '</span>' : '') + '</button>';
    }).join('');
    $('user').innerHTML = S.email ? '<span class="av">' + E(S.email.charAt(0).toUpperCase()) + '</span><span><b>' + E(S.email.split('@')[0]) + '</b><small>' + (S.me.approver ? 'ผู้อนุมัติเอกสาร' : 'ฝ่ายบุคคล') + '</small></span>' : '';
    $('bell').innerHTML = icon('bell') + (pending ? '<i>' + pending + '</i>' : '');
    var top = $('ldList') ? $('ldList').scrollTop : 0;
    $('view').innerHTML = S.view === 'center' ? center()
      : S.view === 'approvals' ? listView('เอกสารรออนุมัติ', filtered('pending'), 'ไม่มีเอกสารรออนุมัติ')
      : S.view === 'contracts' ? '<div id="contractsPanel"></div>'
      : S.view === 'register' ? listView('ทะเบียนเอกสาร', filtered(S.tab), 'ยังไม่มีเอกสารในทะเบียน', true)
      : home();
    if ($('ldList')) $('ldList').scrollTop = top;
    if ($('contractsPanel')) { if (S.ready) window.renderContractsPanel(); else $('contractsPanel').innerHTML = '<div class="card empty">กำลังโหลด...</div>'; }
    preview();
    if ($('certCard') && window.HRCertReg) window.HRCertReg.mount();
    if ($('fmSaved') && window.HRFmReg) window.HRFmReg.paint($('fmSaved'), document.querySelector('[data-new]').dataset.new);
  }
  function notice(html) { $('notice').innerHTML = html ? '<div class="notice">' + html + '</div>' : ''; }

  document.addEventListener('click', function (ev) {
    var act = ev.target.closest('[data-new],[data-cert],[data-open],[data-pick]');
    if (act) {
      ev.preventDefault();
      var d = act.dataset;
      if (d.pick) { S.view = 'center'; S.cat = ''; S.q = ''; $('q').value = ''; S.sel = d.pick; S.open = true; paint(); window.scrollTo(0, 0); }
      else if (!S.ready) alert('กำลังโหลดข้อมูลพนักงาน ลองอีกครั้งในสักครู่');
      else if (d.new) window.HRFmReg.open(d.new);
      else if (d.cert) window.certNew(d.cert);
      else window.HRCertReg.open(d.open);
      return;
    }
    var b = ev.target.closest('[data-blank]');
    if (b) { ev.preventDefault(); if (!window.HRFmDocs.print(b.dataset.blank, { rows: [] }, co())) alert('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต pop-up ของเว็บนี้'); return; }
    var t = ev.target.closest('[data-go],[data-tab],[data-cat],[data-sel],[data-back]'); if (!t) return;
    ev.preventDefault();
    if (t.dataset.sel) { S.sel = t.dataset.sel; S.open = true; paint(); if (window.innerWidth <= 900) window.scrollTo(0, 0); return; }
    if (t.dataset.back) { S.open = false; }
    else if (t.dataset.go) { S.view = t.dataset.go; S.tab = ''; S.open = false; }
    else if (t.dataset.tab !== undefined) S.tab = t.dataset.tab;
    else { S.cat = t.dataset.cat; S.open = false; }
    paint();
  });
  $('q').addEventListener('input', function (ev) { S.q = ev.target.value; S.open = false; if (S.q) S.view = 'center'; paint(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-icon]'), function (el) { el.innerHTML = icon(el.dataset.icon); });
  window.addEventListener('hru-company-change', paint);
  if (window.HRUCompany) window.HRUCompany.mount($('company'));

  function sample() {
    var at = function (h) { return new Date(Date.now() - h * 3600000).toISOString(); };
    var names = ['หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก'], types = ['cert_salary', 'cert_work', 'cert_pass'], why = ['ยื่นกู้ธนาคาร', 'ทำวีซ่า', 'สมัครเรียนต่อ', 'ทำบัตรเครดิต'];
    var hours = [2, 20, 50, 75, 96, 120, 180, 260, 300, 420, 500, 610, 700, 820, 960, 1100, 1250];
    return hours.map(function (h, i) {
      var st = i < 2 ? 'pending' : i === 4 ? 'rejected' : 'approved', co = i % 5 === 3 ? 'CIL' : 'CMN';
      var r = { id: i + 1, doc_type: types[i % 7 === 3 ? 2 : i % 2], company: co, emp_code: 'DEMO' + (i + 1), emp_name: 'พนักงาน ตัวอย่าง' + names[i % 6],
        status: st, submitted_at: at(h), created_by_name: 'hr@example.test', snap: { purpose: why[i % 4] } };
      if (st !== 'pending') { r.decided_at = at(h - Math.min(h - 1, 6 + i % 4 * 9)); r.decided_by_name = 'manager@example.test'; }
      if (st === 'approved') r.doc_no = co + '-HR ' + ('00' + (hours.length - i)).slice(-3) + '/2569';
      if (st === 'rejected') r.reason = 'ตำแหน่งไม่ตรง';
      return r;
    });
  }

  var sb = null;
  function loadRegister() {
    return Promise.all([sb.from('hr_documents').select('*').order('submitted_at', { ascending: false }).limit(1000), sb.rpc('hr_doc_me')]).then(function (res) {
      S.loading = false;
      var err = res[0].error || res[1].error;
      if (err) notice('เปิดทะเบียนเอกสารไม่ได้: ' + E(err.message));
      S.rows = res[0].data || []; S.me = res[1].data || S.me; paint();
    });
  }
  if (window.HRCertReg) window.HRCertReg.onChange = function () { if (sb && !demo) loadRegister(); };
  if (window.HRFmReg) window.HRFmReg.onChange = paint;

  function start() {
    paint();
    if (demo) {
      window.HRDocData.demo();
      S.rows = sample(); S.me = { approver: true }; S.email = 'demo@example.test'; S.loading = false; S.ready = true;
      notice('กำลังดู<b>ข้อมูลตัวอย่าง</b> ไม่ใช่ข้อมูลจริง'); paint(); return;
    }
    var cfg = window.PL_CONFIG;
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey); // storage key เริ่มต้น = session เดียวกับระบบ HR
    sb.auth.getSession().then(function (r) {
      var session = r.data && r.data.session;
      if (!session) { location.replace('/'); return null; }
      S.email = session.user.email;
      if (window.HRUCompany) window.HRUCompany.ensure();
      window.HRDocData.load(sb).then(function () { S.ready = true; paint(); }, function (e) { notice('โหลดข้อมูลสำหรับจัดทำเอกสารไม่ได้: ' + E(e.message)); });
      return loadRegister();
    }).catch(function (e) { S.loading = false; notice('เชื่อมต่อไม่สำเร็จ: ' + E(e.message)); paint(); });
  }
  start();
})();
