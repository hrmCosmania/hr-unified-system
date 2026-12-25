#!/usr/bin/env node
/*
  ตรวจความผิดพลาดพื้นฐานก่อนบันทึก/ส่งงานขึ้นเว็บจริง (ไม่ต้องติดตั้งอะไรเพิ่ม มีแค่ Node)

    node check.js            ตรวจทั้งหมด
    node check.js --dups     แสดงรายชื่อฟังก์ชันที่ประกาศซ้ำทั้งหมดด้วย

  ตรวจอะไรบ้าง
    1) โค้ด JavaScript ในทุกไฟล์ HTML/API/payroll เขียนถูกไวยากรณ์ (พิมพ์ผิดแล้วหน้าเว็บพังทั้งหน้า) + เทสต์ของโมดูลเงินเดือน
    2) บรรทัดตั้งค่า TAB_RENDERERS.x = ฟังก์ชัน ต้องชี้ไปยังฟังก์ชันที่มีอยู่แล้ว ณ ตอนที่บรรทัดนั้นทำงาน
       (ถ้าไม่ จะเกิด error "is not defined" และโค้ดส่วนที่เหลือของบล็อกนั้นไม่ทำงาน)
    3) ทดสอบตัวนำเข้า Excel ทะเบียนพนักงาน ด้วยข้อมูลสมมติ (สถานะ Out = ลาออก, ไม่รีเซ็ตวันทดลองงาน ฯลฯ)
    4) รายงานฟังก์ชันที่ประกาศซ้ำ (ตัวสุดท้ายชนะ) เพื่อให้รู้ว่าต้องแก้ที่ตัวไหน

  จบด้วยรหัส 0 = ผ่านทั้งหมด, 1 = มีข้อผิดพลาด
*/
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');

process.chdir(__dirname);
const SHOW_DUPS = process.argv.includes('--dups');
let errors = 0;
const ok = (m) => console.log('✅ ' + m);
const bad = (m) => { errors++; console.log('❌ ' + m); };
const note = (m) => console.log('ℹ️  ' + m);

/* ---------- helpers ---------- */
function extractScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (type && !/^(text\/javascript|module|application\/javascript)$/i.test(type)) continue;
    const bodyStart = m.index + m[0].indexOf('>') + 1;
    const startLine = html.slice(0, bodyStart).split('\n').length;
    out.push({ code: m[2], startLine, id: (attrs.match(/\bid\s*=\s*["']([^"']+)/) || [])[1] || '' });
  }
  return out;
}
function lineOf(code, index, startLine) { return startLine + code.slice(0, index).split('\n').length - 1; }

/* ---------- 1) syntax of every script ---------- */
const htmlFiles = ['index.html', 'probation/form/index.html', 'probation/results/index.html', 'probation/index.html', 'namecard.html', 'appraisal/index.html']
  .filter((f) => fs.existsSync(f));
const scriptsByFile = {};
htmlFiles.forEach((f) => {
  const html = fs.readFileSync(f, 'utf8');
  const scripts = extractScripts(html);
  scriptsByFile[f] = scripts;
  let fileOk = true;
  scripts.forEach((s, i) => {
    try { new vm.Script(s.code, { filename: f, lineOffset: s.startLine - 1 }); }
    catch (e) { fileOk = false; bad(`${f}: โค้ด JavaScript ผิดไวยากรณ์ (บล็อกที่ ${i + 1}${s.id ? ' #' + s.id : ''}) — ${e.message}`); }
  });
  if (fileOk) ok(`${f}: ไวยากรณ์ถูกต้องทั้ง ${scripts.length} บล็อก`);
});
if (fs.existsSync('api')) {
  fs.readdirSync('api').filter((f) => f.endsWith('.js')).forEach((f) => {
    try { new vm.Script(fs.readFileSync(path.join('api', f), 'utf8'), { filename: 'api/' + f }); ok(`api/${f}: ไวยากรณ์ถูกต้อง`); }
    catch (e) { bad(`api/${f}: ${e.message}`); }
  });
}

/* ---------- 1c) sub-apps built with Vite: /training (apps/training) และ /performance (apps/performance) ---------- */
[['training', 'แอปฝึกอบรม', 'vite.config.js'], ['performance', 'GrowTogether', 'vite.config.ts'], ['relations', 'PeopleConnect ER', 'vite.config.js']].forEach(([app, label, cfg]) => {
  if (!fs.existsSync(`apps/${app}/src`)) return;
  const idx = fs.existsSync(`${app}/index.html`) ? fs.readFileSync(`${app}/index.html`, 'utf8') : '';
  if (!idx) { bad(`ไม่พบ ${app}/index.html — สั่ง build: npm --prefix apps/${app} run build`); return; }
  const refs = [...idx.matchAll(new RegExp(`(?:src|href)="/${app}/([^"]+)"`, 'g'))].map((m) => m[1]);
  const missing = refs.filter((r) => !fs.existsSync(path.join(app, r)));
  if (!refs.length || missing.length) { bad(`${app}/index.html อ้างไฟล์ที่ไม่มี: ` + (missing.join(', ') || 'ไม่มีไฟล์ assets')); return; }
  const newest = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((m, x) => Math.max(m, x.isDirectory() ? newest(path.join(d, x.name)) : fs.statSync(path.join(d, x.name)).mtimeMs), 0);
  const src = Math.max(newest(`apps/${app}/src`), fs.statSync(`apps/${app}/${cfg}`).mtimeMs);
  if (src > fs.statSync(`${app}/index.html`).mtimeMs + 1000) note(`โค้ด${label}ใหม่กว่าไฟล์ build (ถ้าเพิ่งแก้โค้ด ให้สั่ง: npm --prefix apps/${app} run build)`);
  else ok(`${app}/: build ${label}ล่าสุดตรงกับโค้ด (${refs.length} ไฟล์)`);
});

/* ---------- 1a) shared scripts used by the sub-apps (/shared/*.js) ---------- */
if (fs.existsSync('shared')) {
  const files = fs.readdirSync('shared').filter((f) => f.endsWith('.js'));
  let okAll = true;
  files.forEach((f) => { try { new vm.Script(fs.readFileSync(path.join('shared', f), 'utf8'), { filename: 'shared/' + f }); } catch (e) { okAll = false; bad(`shared/${f}: ${e.message}`); } });
  if (okAll) ok(`shared/: ไวยากรณ์ถูกต้องทั้ง ${files.length} ไฟล์`);
  ['payroll/index.html', 'apps/training/index.html', 'apps/performance/index.html', 'apps/relations/index.html'].forEach((f) => {
    if (fs.existsSync(f) && !fs.readFileSync(f, 'utf8').includes('/shared/company.js')) bad(`${f} ไม่ได้โหลด /shared/company.js (บริษัทที่ทำงาน)`);
    if (fs.existsSync(f) && !fs.readFileSync(f, 'utf8').includes('/shared/apps.js')) bad(`${f} ไม่ได้โหลด /shared/apps.js (ตัวสลับแอป)`);
  });
}

/* ---------- 1b) payroll module (/payroll): syntax of every JS file + its own unit tests ---------- */
if (fs.existsSync('payroll/js')) {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(path.join(d, x.name)) : x.name.endsWith('.js') ? [path.join(d, x.name)] : []));
  const files = walk('payroll/js');
  let synOk = true;
  files.forEach((f) => { try { new vm.Script(fs.readFileSync(f, 'utf8'), { filename: f }); } catch (e) { synOk = false; bad(`${f}: ${e.message}`); } });
  if (synOk) ok(`payroll/js: ไวยากรณ์ถูกต้องทั้ง ${files.length} ไฟล์`);
  const { spawnSync } = require('child_process');
  (fs.existsSync('payroll/tests') ? fs.readdirSync('payroll/tests').filter((f) => f.endsWith('.test.js')) : []).forEach((t) => {
    const r = spawnSync(process.execPath, [path.join('payroll/tests', t)], { encoding: 'utf8', timeout: 60000 });
    const last = ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).pop() || '';
    if (r.status === 0) ok(`เงินเดือน tests/${t}: ${last.trim()}`);
    else bad(`เงินเดือน tests/${t} ไม่ผ่าน — ${last.trim()}`);
  });
}

/* ---------- 1c) เอกสารโอนย้ายข้ามบริษัท (shared/transfer-print.js) ---------- */
if (fs.existsSync('shared/transfer-print.js')) {
  try {
    const T = require(path.resolve('shared/transfer-print.js'));
    const eq = (a, b, m) => (a === b ? ok(`โอนย้าย: ${m}`) : bad(`โอนย้าย: ${m} — ได้ ${JSON.stringify(a)} ควรเป็น ${JSON.stringify(b)}`));
    eq(T.tenure('2023-03-15', '2026-12-01').text, '3 ปี 8 เดือน 16 วัน', 'อายุงานต่อเนื่อง');
    eq(T.tenure('2026-12-01', '2026-12-01').text, '0 วัน', 'อายุงานวันเดียวกัน');
    eq(T.thaiDate('2026-12-01'), '1 ธันวาคม 2569', 'วันที่ พ.ศ.');
    eq(T.periodWarning('2026-12-26', 25), null, 'วันเริ่มงวดไม่เตือน');
    eq(/26/.test(T.periodWarning('2026-12-01', 25) || ''), true, 'วันกลางงวดเตือน');
    const r = { no: 'TR-1', empCode: 'X1', empName: 'ทดสอบ', fromCo: 'CMN', toCo: 'CIL', effective: '2026-12-26', startDate: '2023-03-15', rows: { position: { o: 'ก', n: 'ข' } }, leave: [], signFrom: {}, signTo: {} };
    const h = T.page(r, ['notice', 'consent', 'continuity'], '');
    eq((h.match(/letterhead-CMN/g) || []).length === 2 && (h.match(/letterhead-CIL/g) || []).length === 1, true, 'หัวกระดาษ: แจ้ง/ยินยอมใช้บริษัทเดิม รับรองอายุงานใช้บริษัทใหม่');
  } catch (e) { bad('shared/transfer-print.js: ' + e.message); }
}

/* ---------- 1d) หนังสือรับรอง (shared/cert-print.js) ---------- */
if (fs.existsSync('shared/cert-print.js')) {
  try {
    const C = require(path.resolve('shared/cert-print.js'));
    const eq = (a, b, m) => (a === b ? ok(`หนังสือรับรอง: ${m}`) : bad(`หนังสือรับรอง: ${m} — ได้ ${JSON.stringify(a)} ควรเป็น ${JSON.stringify(b)}`));
    eq(C.money('30000'), '30,000', 'จำนวนเงินมีคอมมา');
    eq(C.money(''), '', 'เงินว่างไม่พิมพ์');
    const base = { kind: 'salary', empName: 'ทดสอบ', position: 'ก', startDate: '2023-03-01', baseSalary: '30000', travel: '1500', docDate: '2026-11-11' };
    eq(C.lines(base).map(x => x[0]).join('|'), 'ตำแหน่งงาน|วันที่เริ่มงาน|สถานะปัจจุบัน|ฐานเงินเดือน|ค่าเดินทาง', 'พนักงานปัจจุบัน');
    eq(C.lines(Object.assign({}, base, { endDate: '2026-10-31' })).map(x => x[0]).join('|'), 'ตำแหน่งงานสุดท้าย|วันที่เริ่มงาน|ปฏิบัติงานจนถึง|ฐานเงินเดือน|ค่าเดินทาง', 'พนักงานที่ออกแล้ว');
    eq(C.lines(Object.assign({}, base, { kind: 'work' })).map(x => x[0]).join('|'), 'ตำแหน่งงาน|วันที่เริ่มงาน|สถานะปัจจุบัน|ฐานเงินเดือน|ค่าเดินทาง', 'รับรองการทำงานแสดงเงินเดือนด้วย');
    eq(C.lines(Object.assign({}, base, { kind: 'pass', baseSalary: '' })).length, 4, 'รับรองการผ่านงานไม่กรอกเงินก็ไม่พิมพ์');
    eq(C.nameTh('นัฐณิชา วงศ์ษันทรา') + '|' + C.nameTh('นางสาวกข ค') + '|' + C.nameTh(''), 'คุณนัฐณิชา วงศ์ษันทรา|นางสาวกข ค|คุณ..........', 'ชื่อมีคำนำหน้า คุณ');
    const cil = C.page(Object.assign({ company: 'CIL' }, base), ''), cmn = C.page(Object.assign({ company: 'CMN' }, base), '');
    eq(cil.includes('letterhead-CIL') && !cil.includes('0105559047642') && !cil.includes('letterhead-CMN') && cil.includes('class="ft"></div>'), true, 'หัวกระดาษ CIL · ท้ายกระดาษเหลือแค่เส้น');
    eq(cmn.includes('letterhead-CMN') && !cmn.includes('0655556000853') && !cmn.includes('letterhead-CIL') && cmn.includes('class="ft"></div>'), true, 'หัวกระดาษ CMN · ท้ายกระดาษเหลือแค่เส้น');
  } catch (e) { bad('shared/cert-print.js: ' + e.message); }
}

/* ---------- 1e) แบบฟอร์มตามทะเบียน (shared/fm-forms.js) ---------- */
if (fs.existsSync('shared/fm-forms.js')) {
  try {
    const M = require(path.resolve('shared/fm-forms.js'));
    const bad1 = Object.keys(M.FORMS).filter(code => {
      const F = M.FORMS[code], empty = M.page(code, { rows: [] }, 'CMN', '');
      const data = { rows: [{}] };
      F.fields.forEach(f => { data[f.k] = f.t === 'checks' ? [] : f.t === 'date' ? '2026-12-24' : 'x<b>'; });
      if (F.table) F.table.cols.forEach(c => { data.rows[0][c[0]] = '<i>'; });
      const full = M.page(code, data, 'CIL', '');
      return !(empty.includes('>' + code) || empty.includes(code.replace(/-/g, '–'))) || empty.includes('undefined') || full.includes('undefined') || full.includes('x<b>') || full.includes('<i></td>') || (code !== 'FM-HR-0006' && !full.includes('logo-CIL'));
    });
    bad1.length ? bad('แบบฟอร์มตามทะเบียน: หน้าพิมพ์ผิด ' + bad1.join(', ')) : ok('แบบฟอร์มตามทะเบียน: หน้าพิมพ์ครบ ' + Object.keys(M.FORMS).length + ' แบบ (แบบเปล่า/กรอกแล้ว)');
  } catch (e) { bad('shared/fm-forms.js: ' + e.message); }
}

/* ---------- 2) top-level TAB_RENDERERS.x = fn must point at something that already exists ---------- */
const main = scriptsByFile['index.html'] || [];
const declared = main.map((s) => {
  const fns = new Set(), vars = [], wins = [];
  let m;
  const fnRe = /^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/gm;
  while ((m = fnRe.exec(s.code))) fns.add(m[1]);
  const varRe = /^(?:var|let|const)\s+([A-Za-z_$][\w$]*)/gm;
  while ((m = varRe.exec(s.code))) vars.push([m[1], m.index]);
  const winRe = /^[ \t]*window\.([A-Za-z_$][\w$]*)\s*=/gm;
  while ((m = winRe.exec(s.code))) wins.push([m[1], m.index]);
  return { fns, vars, wins };
});
let regOk = true;
main.forEach((s, i) => {
  const re = /^TAB_RENDERERS\.([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$]*)\s*;/gm;
  let m;
  while ((m = re.exec(s.code))) {
    const name = m[2], pos = m.index;
    let found = declared[i].fns.has(name)
      || declared[i].vars.some(([n, p]) => n === name && p < pos)
      || declared[i].wins.some(([n, p]) => n === name && p < pos);
    for (let k = 0; k < i && !found; k++) {
      found = declared[k].fns.has(name) || declared[k].vars.some(([n]) => n === name) || declared[k].wins.some(([n]) => n === name);
    }
    if (!found) { regOk = false; bad(`index.html บรรทัด ${lineOf(s.code, pos, s.startLine)}: TAB_RENDERERS.${m[1]} = ${name} แต่ฟังก์ชัน ${name} ยังไม่ถูกประกาศในตอนนั้น (จะเกิด error และโค้ดที่เหลือในบล็อกไม่ทำงาน)`); }
  }
});
if (regOk) ok('index.html: บรรทัดตั้งค่า TAB_RENDERERS ชี้ไปยังฟังก์ชันที่มีอยู่ทั้งหมด');

/* ---------- 3) employee Excel import logic (fake data only) ---------- */
(function importerTests() {
  const umd = main.find((s) => s.code.includes('root.HRDataLogic = api'));
  if (!umd) { bad('ไม่พบโค้ดอ่านทะเบียนพนักงาน (HRDataLogic) ใน index.html'); return; }
  const sandbox = {};
  vm.createContext(sandbox);
  try { vm.runInContext(umd.code, sandbox); } catch (e) { bad('โหลดโค้ดอ่านทะเบียนพนักงานไม่ได้: ' + e.message); return; }
  const L = sandbox.HRDataLogic;
  let fails = 0;
  const eq = (name, actual, expected) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) { fails++; bad(`ทดสอบตัวนำเข้า "${name}": ได้ ${JSON.stringify(actual)} ควรเป็น ${JSON.stringify(expected)}`); }
  };
  const H = ['ลำดับ', 'สถานะ', 'รหัสพนักงาน', 'บริษัท', 'แผนก', 'ตำแหน่ง', 'ชื่อเล่น', 'ชื่อ-นามสกุล', 'วันที่บรรจุ', 'วันที่เริ่มงาน', 'วันที่ลาออก'];
  const CO = 'บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด';
  const aoa = [
    ['รายงานทะเบียนพนักงาน (ข้อมูลพื้นฐาน)'], H,
    [1, 'Out', 'T001', CO, 'แผนกขาย', 'พนักงานขาย', '', 'ทดสอบ หนึ่ง', '', '27/06/2016', '26/08/2024'],
    [2, 'Active', 'T002', CO, 'แผนกบัญชี', 'นักบัญชี', '', 'ทดสอบ สอง', '01/01/2020', '01/09/2019', ''],
    [3, 'ลาออก', 'T003', CO, 'แผนกบัญชี', 'นักบัญชี', '', 'ทดสอบ สาม', '', '15/03/2569', '01/04/2569'],
    [4, 'Active', 'T004', CO, 'แผนกผลิต', 'ช่างเทคนิค', '', 'ทดสอบ สี่', '', '10/10/2025', '']
  ];
  const recs = L.parseEmployeeAoa(aoa, 'CMN');
  eq('อ่านครบทุกแถว', recs.length, 4);
  eq('สถานะ Out = Inactive', recs[0].status, 'Inactive');
  eq('สถานะ Active = Active', recs[1].status, 'Active');
  eq('สถานะ "ลาออก" = Inactive', recs[2].status, 'Inactive');
  eq('วันที่ลาออก -> endDate', recs[0].endDate, '2024-08-26');
  eq('ปี พ.ศ. แปลงเป็น ค.ศ.', recs[2].startDate, '2026-03-15');
  eq('ใช้ "วันที่เริ่มงาน" ไม่ใช่ "วันที่บรรจุ"', recs[1].startDate, '2019-09-01');
  eq('ไม่มีคอลัมน์วันทดลองงาน = 0 (ไม่ไปรีเซ็ตของเดิม)', recs[1].probationDays, 0);
  eq('ตรวจจับบริษัทจากชื่อ', recs[0].company, 'CMN');

  const db = { employees: [
    { empCode: 'T002', fullName: 'ทดสอบ สอง', company: 'CMN', status: 'Active', probationDays: 90, parentId: null, note: 'เดิม' },
    { empCode: 'T003', fullName: 'ทดสอบ สาม', company: 'CMN', status: 'Active', probationDays: 120, parentId: null, note: '' }
  ] };
  const sum = L.mergeEmployeeRecords(db, recs);
  const by = (c) => db.employees.find((e) => e.empCode === c);
  eq('พนักงานเดิมไม่ถูกรีเซ็ตวันทดลองงาน', by('T002').probationDays, 90);
  eq('พนักงานเดิมไม่ถูกลบหมายเหตุ', by('T002').note, 'เดิม');
  eq('คนในระบบที่ไฟล์บอกว่าลาออก = Inactive', by('T003').status, 'Inactive');
  eq('คนในระบบที่ลาออกได้วันสิ้นสุดงาน', by('T003').endDate, '2026-04-01');
  eq('พนักงานใหม่ได้วันทดลองงาน 120', by('T004').probationDays, 120);
  eq('จำนวนเพิ่มใหม่/อัปเดต', [sum.added, sum.updated], [2, 2]);
  /* นำเข้า JD/KPI/Competency แบบ "แทนที่ของเดิม" (ข้อมูลสมมติ) */
  const fw = { jd: [{ jobCode: 'J1', position: 'ใหม่', level: 'O2', responsibility: 'งานใหม่' }], kpiDefinitions: [{ code: 'K1', jobCode: 'J1' }], competencies: [{ code: 'C1', jobCode: 'J1' }], competencyDictionary: [], employeeAssignments: [{ empCode: 'E1', jobCode: 'J1' }] };
  const fdb = { employees: [{ empCode: 'E1', jobCode: 'OLD', level: 'O1' }], jd: [{ jobCode: 'J1', education: 'ป.ตรี', responsibility: 'เก่า' }, { jobCode: 'GONE' }], kpiDefinitions: [{ code: 'KX', jobCode: 'GONE' }], competencies: [{ code: 'CX' }], competencyDictionary: [{ code: 'D', name: 'D' }] };
  L.mergeFrameworkData(fdb, fw, { replace: true });
  eq('แทนที่: JD ที่ไม่มีในไฟล์ถูกเอาออก', fdb.jd.map((x) => x.jobCode), ['J1']);
  eq('แทนที่: JD เดิมยังเก็บวุฒิการศึกษา', [fdb.jd[0].education, fdb.jd[0].responsibility], ['ป.ตรี', 'งานใหม่']);
  eq('แทนที่: KPI/Competency เป็นชุดในไฟล์', [fdb.kpiDefinitions.map((x) => x.code), fdb.competencies.map((x) => x.code)], [['K1'], ['C1']]);
  eq('แทนที่: ชุดที่ไฟล์ไม่มีไม่ถูกแตะ', fdb.competencyDictionary.length, 1);
  eq('แทนที่: พนักงานได้ Job Code และระดับใหม่', [fdb.employees[0].jobCode, fdb.employees[0].level], ['J1', 'O2']);
  if (!fails) ok('ตัวนำเข้าทะเบียนพนักงาน + แทนที่ Framework: ผ่านการทดสอบ');
})();

/* ---------- 3a2) เกณฑ์ KPI ในหน้าผู้ประเมินต้องไม่กลับด้าน: เก็บเรียงคะแนน 1→5 และอ่าน r[คะแนน - 1] ---------- */
(function kpiAnchorOrder() {
  const rd = (f) => fs.readFileSync(path.join(__dirname, 'apps/performance/src', f), 'utf8');
  const stored = /r: d \? \[d\.rating1, d\.rating2, d\.rating3, d\.rating4, d\.rating5\]/.test(rd('lib/annualRoster.ts'));
  const form = rd('pages/appraisal/AppraisalForm.tsx');
  if (stored && form.includes('{anchors[v - 1]}') && !form.includes('anchors[5 - v]')) ok('เกณฑ์ KPI ในหน้าผู้ประเมินเรียงตรงกับคะแนน 1→5');
  else bad('เกณฑ์ KPI ในหน้าผู้ประเมินอาจกลับด้าน (ต้องเก็บ rating1→5 และอ่าน anchors[v - 1])');
})();

/* ---------- 3b) annual appraisal scoring (same cases as the original appraisal app's tests) ---------- */
(function appraisalTests() {
  const blk = main.find((s) => s.code.includes('AP_SCORING') && s.code.includes('computeResult'));
  if (!blk) { bad('ไม่พบโค้ดคำนวณคะแนนประเมินประจำปีใน index.html'); return; }
  const sandbox = {};
  vm.createContext(sandbox);
  try { vm.runInContext(blk.code, sandbox); } catch (e) { bad('โหลดโค้ดคำนวณคะแนนประเมินประจำปีไม่ได้: ' + e.message); return; }
  const S = sandbox.AP_SCORING;
  let fails = 0;
  const eq = (name, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; bad(`คะแนนประเมินประจำปี "${name}": ได้ ${JSON.stringify(a)} ควรเป็น ${JSON.stringify(b)}`); } };
  const c = S.combine({ group: 'ops', level: 'S1', behaviorRaw: 35, attTotal: 42, discScore: 40 });
  eq('ปฏิบัติการ 35/50,42/50,40/40 -> ผลงาน 42%', c.behaviorPct, 42);
  eq('สถิติ 25.2%', c.attendancePct, 25.2); eq('ระเบียบ 10%', c.regulationPct, 10);
  eq('รวม 77.2%', c.total, 77.2); eq('เกรด B+', c.grade.grade, 'B+');
  eq('O1 ขึ้นไป คะแนนเต็ม = 100', S.combine({ group: 'office', level: 'O1', behaviorRaw: 50, attTotal: 50, discScore: 40 }).total, 100);
  eq('สัดส่วน office 70/20/10', S.WEIGHTS.office, { behavior: 70, attendance: 20, regulation: 10 });
  eq('คะแนนสถิติตัวอย่าง = 44', S.attendanceScore({ late: 2, sick: 8, personal: 4, absent: 0 }).total, 44);
  eq('ลาป่วย 31 วัน = 0', S.attendanceItemScore('sick', 31), 0); eq('ขาดงาน 3 ครั้ง = 0', S.attendanceItemScore('absent', 3), 0);
  eq('เกรด 79.99 = B+', S.gradeOf(79.99).grade, 'B+'); eq('เกรด 54.9 = D', S.gradeOf(54.9).grade, 'D'); eq('เกรด 55 = D+', S.gradeOf(55).grade, 'D+');
  const comps = [{ id: 'a', weight: 40, rating: 5 }, { id: 'b', weight: 60, rating: 3 }];
  eq('สมรรถนะถ่วงน้ำหนัก (S1 เต็ม 15) = 11.4', S.competencyScore('S1', comps).score, 11.4);
  const kpis = [{ name: 'x', weight: 70, rating: 4 }, { name: 'y', weight: 30, rating: 5 }];
  const k = S.kpiScore('S1', kpis);
  eq('KPI ถ่วงน้ำหนัก (S1 เต็ม 35) = 30.1', k.score, 30.1); eq('KPI ครบ', k.complete, true);
  eq('KPI น้ำหนักไม่ครบ 100 = ไม่ครบ', S.kpiScore('S1', [{ name: 'x', weight: 70, rating: 4 }]).complete, false);
  eq('M1 เต็ม 75', S.behaviorMax('M1'), 75); eq('O3 เต็ม 50', S.behaviorMax('O3'), 50); eq('S3 เต็ม 50 กลุ่ม ops', [S.behaviorMax('S3'), S.groupOf({ level: 'S3' }), S.canEvaluateLevel('S3')], [50, 'ops', false]);
  eq('ผู้ประเมินต้อง M1 ขึ้นไป', [S.canEvaluateLevel('M1'), S.canEvaluateLevel('C'), S.canEvaluateLevel('O3')], [true, true, false]);
  const r = S.computeResult({ emp: { level: 'S1', hireDate: '2020-01-01' }, ev: { comps, kpi: kpis }, att: {}, discCode: 'none', cycleEnd: '2025-12-31' });
  eq('ผลงานดิบรวม 41.5', r.behaviorRaw, 41.5); eq('มีสิทธิ์โบนัสและปรับเงินเดือน', [r.bonusEligible, r.raiseEligible], [true, true]);
  eq('อายุงานไม่ครบ 1 ปี ไม่มีสิทธิ์โบนัส', S.computeResult({ emp: { level: 'S1', hireDate: '2025-06-01' }, ev: { comps, kpi: kpis }, att: {}, discCode: 'none', cycleEnd: '2025-12-31' }).bonusEligible, false);
  eq('ทดลองงานไม่ได้ปรับเงินเดือน', S.computeResult({ emp: { level: 'S1', hireDate: '2020-01-01', status: 'probation' }, ev: { comps, kpi: kpis }, att: {}, discCode: 'none', cycleEnd: '2025-12-31' }).raiseEligible, false);
  // ผู้ประเมิน 2 คน: เฉลี่ยตามน้ำหนัก (S1: สมรรถนะเต็ม 15 + KPI เต็ม 35 = 50)
  const emp2 = { level: 'S1', hireDate: '2020-01-01' };
  const two = (ev, ev2, w2) => S.computeResult({ emp: emp2, ev, ev2, w2, att: {}, discCode: 'none', cycleEnd: '2025-12-31' });
  const all = (n) => ({ comps: comps.map((x) => Object.assign({}, x, { rating: n })), kpi: kpis.map((x) => Object.assign({}, x, { rating: n })) });
  eq('2 ผู้ประเมินให้คะแนนเท่ากัน = เท่าคนเดียว', two({ comps, kpi: kpis }, { comps, kpi: kpis }, 40).behaviorRaw, 41.5);
  const b = two(all(5), all(3), 40);
  eq('หลักให้ 5 / คนที่ 2 ให้ 3 น้ำหนัก 40% = 50×0.6 + 30×0.4 = 42', b.behaviorRaw, 42);
  eq('เฉลี่ยแล้วถือว่าพร้อมคิดเกรด', [b.blended, b.ready], [true, true]);
  eq('น้ำหนัก 50/50 = 40', two(all(5), all(3), 50).behaviorRaw, 40);
  const inc = two(all(5), { comps: all(3).comps, kpi: [] }, 40);
  eq('คนที่ 2 ให้ไม่ครบ = ยังไม่พร้อม (คนหลักครบแล้ว)', [inc.ready, inc.readyPrimary, inc.blended], [false, true, false]);
  eq('มีคนที่ 2 แต่ยังไม่ส่งอะไรเลย = ยังไม่พร้อม', two(all(5), null, 40).ready, false);
  eq('ไม่มีคนที่ 2 (w2=0) = เหมือนเดิม', [two(all(5), null, 0).ready, two(all(5), null, 0).behaviorRaw], [true, 50]);
  eq('น้ำหนักเกิน 99 ถูกจำกัดที่ 99', two(all(5), all(3), 150).second.weight, 99);
  if (!fails) ok('คะแนนประเมินประจำปี: ผ่านการทดสอบ 34 ข้อ (ชุดเดียวกับแอปต้นฉบับ + ผู้ประเมิน 2 คน)');
})();

/* ---------- 3c) คะแนนประเมินประจำปีฝั่ง GrowTogether (apps/performance/src/lib/annualScoring.ts) ----------
   ทดสอบด้วยชุดเดิม + เทียบผลกับโค้ดเดิมใน index.html ด้วยข้อมูลสุ่ม (ต้องใช้ Node ที่รันไฟล์ .ts ได้ เช่น 22.6+) */
(function annualScoringTsTests() {
  const file = path.join('apps', 'performance', 'tests', 'annualScoring.test.ts');
  if (!fs.existsSync(file)) return;
  const r = require('child_process').spawnSync(process.execPath, [file], { encoding: 'utf8' });
  if (r.status === 0) ok('คะแนนประเมินประจำปี (GrowTogether, TypeScript): ผ่านการทดสอบ + ตรงกับโค้ดเดิมทุกตัวเลข');
  else bad('คะแนนประเมินประจำปี (GrowTogether, TypeScript) ไม่ผ่าน:\n' + ((r.stdout || '') + (r.stderr || '')).split('\n').filter((l) => /✖|not ok|Error|ไม่ตรง/.test(l)).slice(0, 8).join('\n'));
})();

/* ---------- 3c-2) สถิติขาด ลา มาสายอัตโนมัติฝั่ง GrowTogether (apps/performance/src/lib/annualAttendance.ts) ----------
   เทียบกับฟังก์ชันเดิมใน index.html ด้วยข้อมูลสุ่ม */
(function annualAttendanceTsTests() {
  const file = path.join('apps', 'performance', 'tests', 'annualAttendance.test.ts');
  if (!fs.existsSync(file)) return;
  const r = require('child_process').spawnSync(process.execPath, [file], { encoding: 'utf8' });
  if (r.status === 0) ok('สถิติขาด ลา มาสายอัตโนมัติ (GrowTogether, TypeScript): ผ่านการทดสอบ + ตรงกับโค้ดเดิมทุกกรณี');
  else bad('สถิติขาด ลา มาสายอัตโนมัติ (GrowTogether, TypeScript) ไม่ผ่าน:\n' + ((r.stdout || '') + (r.stderr || '')).split('\n').filter((l) => /✖|not ok|Error|ไม่ตรง/.test(l)).slice(0, 8).join('\n'));
})();

/* ---------- 3c-4) ปรับเงินเดือนตามผลประเมิน → ระบบเงินเดือน (apps/performance/src/lib/annualRaise.ts) ---------- */
(function annualRaiseTsTests() {
  const file = path.join('apps', 'performance', 'tests', 'annualRaise.test.ts');
  if (!fs.existsSync(file)) return;
  const r = require('child_process').spawnSync(process.execPath, [file], { encoding: 'utf8' });
  if (r.status === 0) ok('ปรับเงินเดือนตามผลประเมิน (GrowTogether, TypeScript): ผ่านการทดสอบ');
  else bad('ปรับเงินเดือนตามผลประเมิน (GrowTogether, TypeScript) ไม่ผ่าน:\n' + ((r.stdout || '') + (r.stderr || '')).split('\n').filter((l) => /✖|not ok|Error/.test(l)).slice(0, 8).join('\n'));
})();

/* ---------- 3c-3) ดึงพนักงานเข้ารอบประเมิน (apps/performance/src/lib/annualRoster.ts) ---------- */
(function annualRosterTsTests() {
  const file = path.join('apps', 'performance', 'tests', 'annualRoster.test.ts');
  if (!fs.existsSync(file)) return;
  const r = require('child_process').spawnSync(process.execPath, [file], { encoding: 'utf8' });
  if (r.status === 0) ok('ดึงพนักงานเข้ารอบประเมิน (GrowTogether, TypeScript): ผ่านการทดสอบ');
  else bad('ดึงพนักงานเข้ารอบประเมิน (GrowTogether, TypeScript) ไม่ผ่าน:\n' + ((r.stdout || '') + (r.stderr || '')).split('\n').filter((l) => /✖|not ok|Error|ไม่ตรง/.test(l)).slice(0, 8).join('\n'));
})();

/* ---------- 3d) ขาด ลา มาสาย จากระบบเงินเดือน → รูปแบบบันทึกของระบบ HR ---------- */
(function payrollAttendanceTests() {
  const blk = main.find((s) => s.code.includes('payrollAttendanceFromDocs = function'));
  if (!blk) { bad('ไม่พบโค้ดดึงขาด ลา มาสาย จากระบบเงินเดือนใน index.html'); return; }
  const sandbox = { window: {}, document: { addEventListener() {} }, LEAVE_SUBTYPES: ['ลาป่วย', 'ลากิจ', 'ลาพักร้อน', 'ลาคลอด', 'ลาบวช', 'อื่นๆ'], supabaseClient: { auth: { onAuthStateChange() {} } }, console };
  vm.createContext(sandbox);
  try { vm.runInContext(blk.code, sandbox); } catch (e) { bad('โหลดโค้ดดึงขาด ลา มาสาย ไม่ได้: ' + e.message); return; }
  let fails = 0;
  const eq = (name, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; bad(`ขาด ลา มาสาย จากเงินเดือน "${name}": ได้ ${JSON.stringify(a)} ควรเป็น ${JSON.stringify(b)}`); } };
  const docs = [
    { key: 'employees', data: { E0001: { code: 't001' }, E0002: { code: 'T002' } } },
    { key: 'config', data: { leaveTypes: [{ code: 'SICK', name: 'ลาป่วย' }, { code: 'PERSONAL', name: 'ลากิจ' }, { code: 'UNPAID', name: 'ลาไม่รับค่าจ้าง' }] } },
    { key: 'period:2026-10', data: { calc: [
      { e: 'E0001', d: '2026-10-01', late: 12 },
      { e: 'E0001', d: '2026-10-02', leave: 0.5, lt: 'SICK', late: 0 },
      { e: 'E0001', d: '2026-10-03' },
      { e: 'E0002', d: '2026-10-01', absent: 1 },
      { e: 'E0002', d: '2026-10-02', leave: 1, lt: 'UNPAID' },
      { e: 'E9999', d: '2026-10-01', absent: 1 },
    ] } },
  ];
  const two = sandbox.window.payrollAttendanceFromDocs([docs[0], docs[1], { key: 'period:2026-11', data: { calc: [{ e: 'E0001', d: '2026-11-02', leave: 1, lt: 'SICK', lt2: 'PERSONAL' }] } }], ['T001']);
  eq('ลาสองประเภทในวันเดียวนับประเภทละครึ่งวัน', two.rows.map((x) => [x.leaveType, x.days]), [['ลาป่วย', 0.5], ['ลากิจ', 0.5]]);
  const r = sandbox.window.payrollAttendanceFromDocs(docs, ['T001', 'T002']);
  const pick = (x) => [x.employeeCode, x.date, x.type, x.lateMinutes || x.leaveType || '', x.days || 0];
  eq('แปลงแถวเป็นบันทึก', r.rows.map(pick), [
    ['T001', '2026-10-01', 'late', 12, 0], ['T001', '2026-10-02', 'leave', 'ลาป่วย', 0.5],
    ['T002', '2026-10-01', 'absent', '', 1], ['T002', '2026-10-02', 'leave', 'อื่นๆ', 1]]);
  eq('รหัสพนักงานจับคู่ไม่สนตัวพิมพ์', r.rows[0].employeeCode, 'T001');
  eq('ประเภทลาที่ไม่มีใน HR เก็บชื่อเดิมในหมายเหตุ', r.rows[3].note, 'ลาไม่รับค่าจ้าง');
  eq('วันที่คำนวณแล้วถูกนับว่าครอบคลุม (กันซ้ำกับที่กรอกใน HR)', [!!r.covered['T001|2026-10-03'], !!r.covered['T001|2026-10-04']], [true, false]);
  eq('ทุกแถวมาจากระบบเงินเดือน', r.rows.every((x) => x.source === 'payroll'), true);
  eq('งวดที่อ่าน', r.periods, ['2026-10']);
  if (!fails) ok('ขาด ลา มาสาย จากระบบเงินเดือน: ผ่านการทดสอบ 7 ข้อ');
})();

/* ---------- 4) functions declared more than once (information) ---------- */
(function duplicates() {
  const seen = new Map();
  main.forEach((s) => {
    const re = /^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/gm;
    let m;
    while ((m = re.exec(s.code))) {
      if (!seen.has(m[1])) seen.set(m[1], []);
      seen.get(m[1]).push(lineOf(s.code, m.index, s.startLine));
    }
  });
  const dups = [...seen.entries()].filter(([, lines]) => lines.length > 1).sort((a, b) => b[1].length - a[1].length);
  if (!dups.length) { ok('ไม่มีฟังก์ชันประกาศซ้ำ'); return; }
  note(`ฟังก์ชันที่ประกาศซ้ำ ${dups.length} ชื่อ (ตัวสุดท้ายชนะ — แก้ที่บรรทัดสุดท้ายของแต่ละชื่อ)` + (SHOW_DUPS ? '' : ' · ดูทั้งหมดด้วย: node check.js --dups'));
  (SHOW_DUPS ? dups : dups.slice(0, 8)).forEach(([name, lines]) => note(`   ${name}  →  บรรทัด ${lines.join(', ')}  (ใช้ตัวที่ ${lines[lines.length - 1]})`));
})();

console.log('\n' + (errors ? `❌ ตรวจไม่ผ่าน ${errors} รายการ — ยังไม่ควรส่งขึ้นเว็บจริง` : '✅ ผ่านทุกข้อ'));
process.exit(errors ? 1 : 0);
