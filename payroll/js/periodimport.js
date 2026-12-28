/* นำเข้ารายการเงินได้/เงินหักประจำงวดจาก Excel หรือ CSV — ส่วนอ่านและตรวจข้อมูล (ไม่มี DOM ทดสอบด้วย Node ได้)
 * รูปแบบไฟล์: หนึ่งแถวต่อพนักงาน · หนึ่งคอลัมน์ต่อรายการ (หัวคอลัมน์ = ชื่อหรือรหัสรายการ)
 * กติกา: ช่องว่าง = ไม่แก้ · 0 = เอารายการเดิมออก · เลขอื่น = ตั้งเป็นจำนวนนี้ (ทับของเดิม) · งวดที่ปิดแล้วนำเข้าไม่ได้ */
(function (g) {
  'use strict';
  const PL = g.PL, U = PL.U, E = PL.Engine, Pay = PL.Payroll;

  const squash = (v) => String(v == null ? '' : v).replace(/[\s*()（）]/g, '').toLowerCase();
  const text = (v) => (v == null ? '' : String(v).trim());
  const toNumber = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    const s = text(v).replace(/[๐-๙]/g, (d) => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d)).replace(/[,\s฿]|บาท/g, '');
    return /^-?\d+(\.\d+)?$/.test(s) ? +s : NaN;
  };
  const CODE_HEAD = ['รหัสพนักงาน', 'รหัส'].map(squash);
  const NAME_HEAD = ['ชื่อ-สกุล', 'ชื่อ', 'ชื่อ-นามสกุล', 'ชื่อ นามสกุล'].map(squash);

  const PI = (PL.PeriodImport = {});

  /** รายการที่นำเข้าได้ = ทุกรายการที่ไม่ใช่ของระบบ (เหมือนช่องเพิ่มรายการประจำงวด) */
  // เงินได้ก่อน เงินหักตามหลัง — ลำดับเดียวกับรายการในหน้าตั้งค่าเงินเดือน
  PI.items = (s) => {
    const list = s.pay.items.filter((x) => !x.sys);
    return list.filter((x) => x.kind !== 'DED').concat(list.filter((x) => x.kind === 'DED'));
  };
  const sumOf = (list) => U.r2(U.sum(list, (r) => +r.amount || 0));
  const inputsOf = (s, pk, empId, code) => (s.pay.inputs[pk] || []).filter((x) => x.e === empId && x.code === code);

  PI.headers = (s) => ['รหัสพนักงาน', 'ชื่อ-สกุล'].concat(PI.items(s).map((x) => x.name));

  /** แถวของแบบฟอร์ม: พนักงานที่อยู่ในรอบจ่ายงวดนั้น · เติมจำนวนที่บันทึกไว้แล้ว (ว่าง = ยังไม่มี) */
  PI.templateRows = (s, pk) =>
    Pay.members(s, pk)
      .map((m) => m.emp)
      .sort((a, b) => String(a.code).localeCompare(String(b.code)))
      .map((e) => [e.code, e.name].concat(PI.items(s).map((it) => { const v = sumOf(inputsOf(s, pk, e.id, it.code)); return v || ''; })));

  /** แบบฟอร์มนำเข้า (ตารางแถว): แถว 1 ชื่อฟอร์ม · แถว 2 รหัสรายการ (Salary Type ID) · แถว 3 หัวตาราง
   *  คอลัมน์ข้อมูลพนักงาน (สาขา/แผนก/ตำแหน่ง) + หนึ่งคอลัมน์ต่อรายการเงินได้/เงินหักที่ตั้งไว้ในหน้าตั้งค่าเงินเดือน
   *  เพิ่ม/ลดรายการที่นั่น แบบฟอร์มจะเพิ่ม/ลดคอลัมน์ตาม */
  const INFO = ['รหัสพนักงาน', 'สำนักงานสาขา', 'แผนก', 'ตำแหน่ง', 'ชื่อ-นามสกุล'];
  PI.sheet = (s, pk) => {
    const items = PI.items(s);
    const pad = (a) => a.concat(Array(Math.max(0, INFO.length + items.length - a.length)).fill(null));
    const rows = Pay.members(s, pk)
      .map((m) => m.emp)
      .sort((a, b) => String(a.code).localeCompare(String(b.code)))
      .map((e) => [e.code, e.company || '', e.dept || '', e.position || '', e.name].concat(items.map((it) => { const v = sumOf(inputsOf(s, pk, e.id, it.code)); return v || ''; })));
    return {
      aoa: [
        pad(['นำเข้าข้อมูลรายรับรายจ่ายระหว่างเดือน']),
        pad(['Salary Type ID', null, null, null, null].concat(items.map((x) => (x.kind === 'DED' ? 'Expense-' : 'Income-') + x.code))),
        INFO.concat(items.map((x) => x.name)),
        ...rows,
      ],
      info: INFO.length,
      count: items.length,
      rows: rows.length,
    };
  };
  const INFO_HEADS = ['สำนักงานสาขา', 'แผนก', 'ตำแหน่ง', 'ชื่อ-นามสกุล'].map(squash);

  /** rows = อาร์เรย์ของแถว → แผนการแก้ไข ยังไม่แก้ข้อมูลจริง */
  PI.plan = (s, pk, rows) => {
    const empty = { cells: [], problems: [], ignored: [], unchanged: 0, total: 0, people: 0 };
    if (Pay.status(s, pk).approved) return { ...empty, error: `งวด ${U.fmtPeriod(pk)} ปิดแล้ว — ต้องยกเลิกการปิดงวดก่อนจึงจะนำเข้าได้`, locked: true };
    const items = PI.items(s);
    const names = {};
    items.forEach((x) => (names[squash(x.name)] = names[squash(x.code)] = 'i:' + x.code));
    CODE_HEAD.forEach((a) => (names[a] = 'code'));
    NAME_HEAD.forEach((a) => (names[a] = names[a] || 'name'));
    const hi = rows.findIndex((r) => r && r.some((c) => names[squash(c)] === 'code'));
    if (hi < 0) return { ...empty, error: 'ไม่พบหัวตาราง "รหัสพนักงาน" ในไฟล์ — ใช้แบบฟอร์มที่ดาวน์โหลดจากปุ่มในหน้านี้' };
    const cols = rows[hi].map((c) => names[squash(c)] || null);
    const ignored = rows[hi].filter((c, i) => text(c) && !cols[i] && !INFO_HEADS.includes(squash(c))).map(text);
    const used = cols.filter(Boolean);
    const dupCol = used.find((k, i) => used.indexOf(k) !== i);
    if (dupCol) return { ...empty, ignored, error: `หัวตารางซ้ำกัน: ${rows[hi].filter((c, i) => cols[i] === dupCol).map(text).join(', ')}` };
    if (!used.some((k) => k.startsWith('i:'))) return { ...empty, ignored, error: 'ไม่พบคอลัมน์รายการเงินได้/เงินหักที่ระบบรู้จักในไฟล์' };

    const ix = { byCode: {} }, byCode = ix.byCode;
    s.employees.forEach((e) => (byCode[U.normCode(e.code)] = e.id));
    const members = new Set(Pay.members(s, pk).map((m) => m.emp.id));
    const empById = new Map(s.employees.map((e) => [e.id, e]));
    const itemBy = Object.fromEntries(items.map((x) => [x.code, x]));

    const data = [];
    rows.slice(hi + 1).forEach((r, i) => {
      const rec = {};
      cols.forEach((k, c) => k && text((r || [])[c]) !== '' && (rec[k] = r[c]));
      if (Object.keys(rec).length) data.push({ line: hi + i + 2, rec });
    });
    const count = {};
    data.forEach((d) => { const k = U.normCode(d.rec.code); if (k) count[k] = (count[k] || 0) + 1; });

    const cells = [], problems = [];
    let unchanged = 0, people = 0;
    for (const { line, rec } of data) {
      const codeRaw = text(rec.code), code = U.normCode(codeRaw);
      const bad = (msg, skip) => problems.push({ line, code: codeRaw, msg, skip: !!skip });
      if (!code) { bad('ไม่มีรหัสพนักงาน', true); continue; }
      const id = E.resolveCode(ix, code), emp = empById.get(id);
      if (!emp) { bad('ไม่พบรหัสนี้ในระบบเงินเดือน', true); continue; }
      if (count[code] > 1) { bad('รหัสนี้มีมากกว่า 1 แถวในไฟล์', true); continue; }
      if (!members.has(id)) { bad(`${emp.name} ไม่อยู่ในรอบจ่ายงวดนี้ (เพิ่มที่ "รายชื่อรอบจ่าย" ก่อน)`, true); continue; }
      let any = false;
      for (const k of Object.keys(rec)) {
        if (!k.startsWith('i:')) continue;
        const it = itemBy[k.slice(2)], raw = rec[k], n = toNumber(raw);
        if (!Number.isFinite(n)) { bad(`${it.name}: "${text(raw)}" ไม่ใช่ตัวเลข`); continue; }
        if (n < 0) { bad(`${it.name}: ติดลบไม่ได้ (${text(raw)})`); continue; }
        const amount = U.r2(n), old = inputsOf(s, pk, id, it.code), oldSum = sumOf(old);
        if (amount === oldSum) { unchanged++; continue; }
        any = true;
        cells.push({ e: id, code: emp.code, name: emp.name, item: it.code, itemName: it.name, kind: it.kind, from: oldSum, to: amount, replaces: old.length, action: !old.length ? 'add' : amount === 0 ? 'remove' : 'overwrite' });
      }
      if (any) people++;
    }
    const sum = (a) => cells.filter((c) => c.action === a).length;
    return { cells, problems, ignored, unchanged, total: data.length, people, added: sum('add'), overwritten: sum('overwrite'), removed: sum('remove') };
  };

  /** เขียนลง state ตามแผน (ทับ = แทนที่รายการเดิมของพนักงาน+รายการนั้น แต่คงหมายเหตุ/การคิดภาษีของรายการแรกไว้) */
  PI.apply = (s, pk, cells) => {
    if (Pay.status(s, pk).approved) return 0;
    s.pay.inputs[pk] = s.pay.inputs[pk] || [];
    let n = 0;
    for (const c of cells) {
      const old = inputsOf(s, pk, c.e, c.item);
      const first = old[0];
      s.pay.inputs[pk] = s.pay.inputs[pk].filter((x) => !old.includes(x));
      if (c.to > 0) {
        const rec = first ? { ...first, amount: c.to } : { id: E.nextId(s, 'PI'), e: c.e, code: c.item, amount: c.to, note: 'นำเข้าจากไฟล์' };
        s.pay.inputs[pk].push(rec);
      }
      n++;
    }
    if (n) Pay.touch(s, pk);
    return n;
  };

  /* ---------- เงินได้/เงินหักประจำ (เมนู #/recurring): ไฟล์ → ร่างให้ตรวจ ยังไม่บันทึก ---------- */
  PI.recurItems = (s) => PI.items(s).filter((x) => x.mode === 'RECUR');
  const recurSum = (s, emp, code, pk) => U.r2(U.sum(Pay.recurOn(emp.pay, pk).filter((r) => r.code === code), (r) => +r.amount));

  PI.recurSheet = (s, pk, employees) =>
    [['รหัสพนักงาน', 'ชื่อ-สกุล'].concat(PI.recurItems(s).map((x) => x.name))].concat(
      employees.map((e) => [e.code, e.name].concat(PI.recurItems(s).map((x) => recurSum(s, e, x.code, pk) || ''))));

  /** ช่องว่าง = ไม่แก้ · 0 = หยุด · เท่ายอดเดิม = ข้าม → { rows: [{ e, code, amount }], problems, ignored, unchanged } */
  PI.recurRows = (s, pk, rows, employees) => {
    const items = PI.recurItems(s), names = {}, out = { rows: [], problems: [], ignored: [], unchanged: 0 };
    items.forEach((x) => (names[squash(x.name)] = names[squash(x.code)] = 'i:' + x.code));
    CODE_HEAD.forEach((a) => (names[a] = 'code'));
    const hi = rows.findIndex((r) => r && r.some((c) => names[squash(c)] === 'code'));
    if (hi < 0) return { ...out, error: 'ไม่พบหัวตาราง "รหัสพนักงาน" ในไฟล์ — ใช้แบบฟอร์มที่ดาวน์โหลดจากปุ่มในหน้านี้' };
    const cols = rows[hi].map((c) => names[squash(c)] || null), used = cols.filter(Boolean);
    out.ignored = rows[hi].filter((c, i) => text(c) && !cols[i] && !NAME_HEAD.includes(squash(c)) && !INFO_HEADS.includes(squash(c))).map(text);
    if (used.some((k, i) => used.indexOf(k) !== i)) return { ...out, error: 'หัวตารางซ้ำกันในไฟล์' };
    if (!used.some((k) => k !== 'code')) return { ...out, error: 'ไม่พบคอลัมน์รายการประจำที่ระบบรู้จักในไฟล์' };
    const byCode = new Map(employees.map((e) => [U.normCode(e.code), e])), at = cols.indexOf('code'), seen = new Set();
    rows.slice(hi + 1).forEach((r, i) => {
      const line = hi + i + 2, filled = cols.some((k, c) => k && k !== 'code' && text((r || [])[c]) !== '');
      if (!filled) return;
      const codeRaw = text(r[at]), code = U.normCode(codeRaw), emp = byCode.get(code);
      const bad = (msg) => out.problems.push({ line, code: codeRaw, msg });
      if (!code) return bad('ไม่มีรหัสพนักงาน');
      if (!emp) return bad('ไม่พบรหัสนี้ในรายชื่อพนักงาน');
      if (seen.has(code)) return bad('รหัสนี้ซ้ำในไฟล์ ใช้แถวแรก');
      seen.add(code);
      cols.forEach((k, c) => {
        if (!k || k === 'code' || text(r[c]) === '') return;
        const n = toNumber(r[c]), it = k.slice(2);
        if (!(n >= 0)) return bad(`${rows[hi][c]}: "${text(r[c])}" ไม่ใช่จำนวนเงิน`);
        if (U.r2(n) === recurSum(s, emp, it, pk)) return out.unchanged++;
        out.rows.push({ e: emp.id, code: it, amount: U.r2(n) });
      });
    });
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
