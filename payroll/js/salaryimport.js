/* นำเข้าเงินเดือน / บัญชีธนาคารจากไฟล์ Excel หรือ CSV — ส่วนอ่านและตรวจข้อมูล (ไม่มี DOM ทดสอบด้วย Node ได้)
 * กติกา: ช่องว่าง = ไม่แก้ค่าเดิม · รายการประจำใส่ 0 = เอาออก · ช่องที่ผิดจะข้ามเฉพาะช่องนั้น */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, Pay = PL.Payroll;

  const FIELDS = [
    { key: 'code', label: 'รหัสพนักงาน', alias: ['รหัส'] },
    { key: 'name', label: 'ชื่อ-สกุล', alias: ['ชื่อ', 'ชื่อ-นามสกุล', 'ชื่อ นามสกุล'] },
    { key: 'payType', label: 'ประเภทการจ้าง', alias: ['ประเภท'] },
    { key: 'salary', label: 'เงินเดือน/ค่าแรงต่อวัน', alias: ['เงินเดือน', 'ค่าจ้าง', 'อัตราค่าจ้าง'] },
    { key: 'bank', label: 'ธนาคาร', alias: [] },
    { key: 'acct', label: 'เลขที่บัญชี', alias: ['เลขบัญชี', 'บัญชีธนาคาร'] },
    { key: 'taxId', label: 'เลขประจำตัวผู้เสียภาษี', alias: ['เลขผู้เสียภาษี', 'เลขบัตรประชาชน', 'เลขประจำตัวประชาชน'] },
    { key: 'pvd', label: 'กองทุนสำรองเลี้ยงชีพ %', alias: ['กองทุนสำรองเลี้ยงชีพ', 'กองทุน %'] },
  ];
  const squash = (v) => String(v == null ? '' : v).replace(/[\s*()（）]/g, '').toLowerCase();
  const text = (v) => (v == null ? '' : String(v).trim());
  const toNumber = (v) => {
    if (typeof v === 'number') return v;
    const s = text(v).replace(/[๐-๙]/g, (d) => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d)).replace(/[,\s฿]|บาท/g, '');
    return /^\d+(\.\d+)?$/.test(s) ? +s : NaN;
  };
  const digits = (v) => text(v).replace(/\D/g, '');
  const recurItems = (s) => s.pay.items.filter((x) => x.mode === 'RECUR');

  const I = (PL.SalaryImport = { FIELDS });

  I.headers = (s) => FIELDS.map((f) => f.label).concat(recurItems(s).map((x) => x.name));

  // แถวของแบบฟอร์ม: เติมค่าที่มีอยู่แล้ว (ค่า 0 / ว่าง = เว้นว่าง)
  I.templateRows = (s, employees) =>
    employees.map((e) => {
      const p = e.pay || {};
      return [e.code, e.name, e.payType === 'D' ? 'รายวัน' : 'รายเดือน', +e.salary || '', p.bank || '', p.acct || '', p.taxId || '', +p.pvd || '']
        .concat(recurItems(s).map((x) => +(p.recur || {})[x.code] || ''));
    });

  /** rows = อาร์เรย์ของแถว (แถวแรกๆ ต้องมีหัวตาราง) → แผนการแก้ไข ยังไม่แก้ข้อมูลจริง */
  I.plan = (s, rows) => {
    const names = {};
    FIELDS.forEach((f) => [f.label, ...f.alias].forEach((a) => (names[squash(a)] = f.key)));
    recurItems(s).forEach((x) => (names[squash(x.name)] = names[squash(x.code)] = 'r:' + x.code));
    const hi = rows.findIndex((r) => r && r.some((c) => names[squash(c)] === 'code'));
    if (hi < 0) return { error: 'ไม่พบหัวตาราง "รหัสพนักงาน" ในไฟล์ — ใช้แบบฟอร์มที่ดาวน์โหลดจากปุ่มในหน้านี้', changes: [], problems: [], ignored: [] };
    const cols = rows[hi].map((c) => names[squash(c)] || null);
    const ignored = rows[hi].filter((c, i) => text(c) && !cols[i]).map(text);
    const used = cols.filter(Boolean);
    const dupCol = used.find((k, i) => used.indexOf(k) !== i);
    if (dupCol) return { error: `หัวตารางซ้ำกัน: ${rows[hi].filter((c, i) => cols[i] === dupCol).map(text).join(', ')}`, changes: [], problems: [], ignored };

    const byCode = new Map(s.employees.map((e) => [U.normCode(e.code), e]));
    const data = [];
    rows.slice(hi + 1).forEach((r, i) => {
      const rec = {};
      cols.forEach((k, c) => k && text((r || [])[c]) !== '' && (rec[k] = r[c]));
      if (Object.keys(rec).length) data.push({ line: hi + i + 2, rec });
    });
    const count = {};
    data.forEach((d) => d.rec.code != null && (count[U.normCode(d.rec.code)] = (count[U.normCode(d.rec.code)] || 0) + 1));

    const changes = [], problems = [];
    let unchanged = 0;
    for (const { line, rec } of data) {
      const code = U.normCode(rec.code);
      const bad = (msg, skip) => problems.push({ line, code, msg, skip: !!skip });
      const emp = byCode.get(code);
      if (!code) { bad('ไม่มีรหัสพนักงาน', true); continue; }
      if (!emp) { bad('ไม่พบรหัสนี้ในระบบเงินเดือน', true); continue; }
      if (count[code] > 1) { bad('รหัสนี้มีมากกว่า 1 แถวในไฟล์', true); continue; }
      const p = Object.assign(Pay.profile(), emp.pay);
      const set = {}, recur = {}, diff = [];
      const add = (label, from, to) => diff.push({ label, from, to });

      if (rec.payType != null) {
        const t = squash(rec.payType);
        const v = ['รายเดือน', 'm', 'เดือน'].includes(t) ? 'M' : ['รายวัน', 'd', 'วัน'].includes(t) ? 'D' : null;
        if (!v) bad('ประเภทการจ้างต้องเป็น รายเดือน หรือ รายวัน');
        else if (v !== (emp.payType === 'D' ? 'D' : 'M')) { set.payType = v; add('ประเภทการจ้าง', emp.payType === 'D' ? 'รายวัน' : 'รายเดือน', v === 'D' ? 'รายวัน' : 'รายเดือน'); }
      }
      if (rec.salary != null) {
        const n = toNumber(rec.salary);
        if (!(n > 0)) { if (n !== 0) bad('เงินเดือนไม่ใช่ตัวเลขที่ถูกต้อง'); }
        else {
          const v = U.r2(n), type = set.payType || (emp.payType === 'D' ? 'D' : 'M');
          if (v !== +emp.salary) { set.salary = v; add('อัตรา', +emp.salary || 0, v); }
          if (type === 'M' && v < 3000) bad(`รายเดือนแต่อัตรา ${v} บาท — ตรวจว่าเป็นรายวันหรือไม่ (ยังนำเข้าให้)`);
          if (type === 'D' && v > 5000) bad(`รายวันแต่อัตรา ${v} บาท — ตรวจว่าเป็นรายเดือนหรือไม่ (ยังนำเข้าให้)`);
        }
      }
      if (rec.bank != null && text(rec.bank) !== (p.bank || '')) { set.bank = text(rec.bank); add('ธนาคาร', p.bank || '', set.bank); }
      if (rec.acct != null) {
        const v = text(rec.acct), d = digits(v);
        // ช่องที่ Excel เก็บเป็นตัวเลขจะตัดเลข 0 ข้างหน้าทิ้ง
        if (d.length < 10 || d.length > 15 || /[^\d\s-]/.test(v)) bad(typeof rec.acct === 'number' ? 'เลขบัญชีสั้นเกินไป เลข 0 ข้างหน้าอาจหาย — ตั้งช่องเป็น "ข้อความ" ใน Excel' : 'เลขบัญชีไม่ถูกต้อง (ต้องเป็นตัวเลข 10–15 หลัก)');
        else if (d !== digits(p.acct)) { set.acct = v; add('เลขบัญชี', Pay.maskAcct(p.acct), v); }
      }
      if (rec.taxId != null) {
        const d = digits(rec.taxId), err = U.taxIdError(d);
        if (err || !d) bad('เลขผู้เสียภาษี: ' + (err || 'ไม่ใช่ตัวเลข'));
        else if (d !== digits(p.taxId)) { set.taxId = d; add('เลขผู้เสียภาษี', p.taxId ? 'มีแล้ว' : '', d); }
      }
      if (rec.pvd != null) {
        const n = toNumber(String(rec.pvd).replace('%', ''));
        if (!(n >= 0 && n <= 15)) bad('กองทุนสำรองเลี้ยงชีพต้องเป็น 0–15 (%)');
        else if (n !== (+p.pvd || 0)) { set.pvd = n; add('กองทุนสำรองฯ %', +p.pvd || 0, n); }
      }
      recurItems(s).forEach((it) => {
        const raw = rec['r:' + it.code];
        if (raw == null) return;
        const n = toNumber(raw);
        if (!(n >= 0)) return bad(`${it.name}: ไม่ใช่ตัวเลขที่ถูกต้อง`);
        const old = +(p.recur || {})[it.code] || 0, v = U.r2(n);
        if (v !== old) { recur[it.code] = v; add(it.name, old, v); }
      });

      if (diff.length) changes.push({ id: emp.id, code: emp.code, name: emp.name, set, recur, diff });
      else unchanged++;
    }
    return { changes, problems, ignored, unchanged, total: data.length };
  };

  /** แก้ข้อมูลใน state ตามแผน · คนที่ยังไม่เคยมีอัตรา ใส่ตรงๆ (ใช้กับทุกงวด) ไม่สร้างประวัติ/ตกเบิก */
  I.apply = (s, changes, rateFrom, note) => {
    let n = 0;
    for (const c of changes) {
      const emp = s.employees.find((e) => e.id === c.id);
      if (!emp) continue;
      const p = Object.assign(Pay.profile(), emp.pay);
      const recur = Object.assign({}, p.recur);
      Object.entries(c.recur).forEach(([k, v]) => (v > 0 ? (recur[k] = v) : delete recur[k]));
      p.recur = recur;
      ['bank', 'acct', 'taxId', 'pvd'].forEach((k) => k in c.set && (p[k] = c.set[k]));
      emp.pay = p;
      if (c.set.payType) emp.payType = c.set.payType;
      if (c.set.salary != null) {
        if (!(+emp.salary) && !(emp.rates || []).length) emp.salary = c.set.salary;
        else Pay.setRate(emp, c.set.salary, rateFrom, note);
      }
      n++;
    }
    if (n) E.touch(s, 'config');
    return n;
  };

  /** true = ต้องระบุวันที่มีผล (มีคนที่มีอัตราเดิมอยู่แล้วและกำลังจะเปลี่ยน) */
  I.needsDate = (s, changes) =>
    changes.some((c) => {
      if (c.set.salary == null) return false;
      const e = s.employees.find((x) => x.id === c.id);
      return !!(e && (+e.salary || (e.rates || []).length));
    });
})(typeof window !== 'undefined' ? window : globalThis);
