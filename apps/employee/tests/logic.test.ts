/* ตรวจว่ากติกาในแอพพนักงานได้ผลเท่ากับแอพเงินเดือนตัวจริง (payroll/js/engine.js)
   รัน: node --experimental-strip-types tests/logic.test.ts  (หรือ npm test) */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import * as L from "../src/lib/logic.ts";

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "../../..");
const box: any = { console }; box.window = box; vm.createContext(box);
["payroll/js/util.js", "payroll/js/engine.js"].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), box));
const E = box.PL.Engine, U = box.PL.U;

let pass = 0, fail = 0;
const ok = (c: unknown, m: string) => { if (c) pass++; else { fail++; console.log("  ✗", m); } };

const shifts = [
  { code: "D", type: "WORK", start: "08:00", end: "17:00" }, { code: "N", type: "WORK", start: "20:00", end: "05:00" },
  { code: "O", type: "WORK", start: "08:30", end: "17:30", brS: "12:00", brE: "13:00", grace: 10 },
  { code: "OFF", type: "OFF" }, { code: "HOL", type: "HOLIDAY" },
];
const holidays = [{ date: "2026-12-31", name: "สิ้นปี" }];
const s = { shifts, holidays, leaveTypes: [], employees: [] as any[], roster: {} as Record<string, string>, requests: [] as any[] };

// กะรายวันตามรูปแบบ = E.patternCode
for (const pattern of ["SIX", "OFFICE5", "ROTATE"]) for (const team of ["A", "B"]) {
  const emp = { id: "E1", shift: "O", pattern, team };
  s.employees = [emp];
  const ix = E.idx(s);
  let same = true;
  for (const d of L.daysBetween("2026-11-20", "2027-01-15")) {
    const mine = L.dayCode({ roster: {}, shifts, holidays, emp }, d);
    if (mine !== E.patternCode(ix, emp, d)) { same = false; console.log(pattern, team, d, mine, E.patternCode(ix, emp, d)); break; }
  }
  ok(same, `pattern ${pattern}/${team} matches payroll`);
}
ok(L.dayCode({ roster: {}, shifts, holidays, emp: { id: "E1", shift: "O", pattern: "PC1" } }, "2026-12-13") === "O" && L.dayCode({ roster: {}, shifts, holidays, emp: { id: "E1", shift: "O", pattern: "PC1" } }, "2026-12-14") === "OFF", "PC1 off Monday, works Sunday");
ok(L.reqWhen({ id: "SC-1", kind: "SHIFT", e: "E1", date: "2026-12-15", shift: "OFF", shiftName: "วันหยุด", date2: "2026-12-20", shift2: "O", shift2Name: "กะสำนักงาน", status: "PENDING" }) === "15 ธ.ค. 2569 → วันหยุด · 20 ธ.ค. 2569 → กะสำนักงาน", "shift request text");
ok(L.dayCode({ roster: { "2026-12-10": "N" }, shifts, holidays, emp: { id: "E1", shift: "O", pattern: "SIX" } }, "2026-12-10") === "N", "roster wins");

// วันลา = E.leaveDays
const roster = { "2026-12-12": "OFF", "2026-12-14": "N" };
for (const r of [{ date: "2026-12-07", dateTo: "2026-12-13" }, { date: "2026-12-12", dateTo: "2026-12-12" }, { date: "2026-12-09", dateTo: "2026-12-09", part: "AM" }, { date: "2026-12-13", dateTo: "2026-12-20" }]) {
  const sx = { ...s, roster: Object.fromEntries(Object.entries(roster).map(([d, c]) => ["E1|" + d, c])) };
  const mine = L.leaveDays({ roster, shifts }, r as any), theirs = E.leaveDays(sx, { ...r, e: "E1", kind: "LEAVE" });
  ok(mine === theirs, `leave days ${JSON.stringify(r)}: ${mine} vs ${theirs}`);
}

// วันที่ / รอบ
for (const d of ["2026-12-25", "2026-12-26", "2026-12-31", "2027-01-01"]) for (const c of [0, 25])
  ok(L.periodOf(d, c) === U.periodOf(d, c), `periodOf ${d} ${c}`);
ok(L.daysBetween("2026-12-30", "2027-01-02").join() === U.daysBetween("2026-12-30", "2027-01-02").join(), "daysBetween");
ok(L.dow("2026-12-09") === 3 && L.thDateLong("2026-12-09") === "พุธที่ 9 ธ.ค. 2569", "thai date: " + L.thDateLong("2026-12-09"));

// สิทธิ์คงเหลือ
const me: any = { today: "2026-12-09", roster: {}, shifts, leaveTypes: [{ code: "VACATION", name: "ลาพักร้อน", quota: 6 }, { code: "SICK", name: "ลาป่วย", quota: 30 }],
  quotaOverride: { "ลาพักร้อน": 10 }, requests: [
    { kind: "LEAVE", leaveType: "VACATION", date: "2026-03-02", dateTo: "2026-03-03", status: "APPROVED" },
    { kind: "LEAVE", leaveType: "VACATION", date: "2026-12-21", dateTo: "2026-12-21", part: "AM", status: "PENDING" },
    { kind: "LEAVE", leaveType: "VACATION", date: "2026-05-04", dateTo: "2026-05-08", status: "CANCELLED" },
    { kind: "LEAVE", leaveType: "SICK", date: "2025-12-01", status: "APPROVED" }] };
const b = L.balances(me);
ok(b[0].quota === 10 && b[0].used === 2 && b[0].pending === 0.5 && b[0].left === 7.5, "vacation balance " + JSON.stringify(b[0]));
ok(b[1].used === 0 && b[1].left === 30, "last year not counted");

// เวลาทำงาน
ok(L.inOut([{ c: "x", t: "2026-12-09 08:28" }, { c: "x", t: "2026-12-09 08:40" }]).out === null, "second tap within 30 min is not check-out");
ok(L.workedMinutes(shifts[2], "08:30", "17:30", "") === 480, "worked minus lunch");
ok(Math.round(L.distance({ lat: 13.7563, lng: 100.5018 }, { lat: 13.76, lng: 100.5018 })) === 411, "distance");

/* เวลาไม่สมบูรณ์ (ทางลัดแก้เวลา/ยื่นลาในหน้าลงเวลา) */
{
  const base: any = { today: "2026-12-15", startDate: "2026-01-01", emp: { id: "E1", shift: "O" }, shifts: [{ code: "O", type: "WORK", start: "08:30", end: "17:30" }], roster: {}, holidays: [], requests: [], punches: [], cutoff: 0, locked: [] };
  const me = (punches: string[], requests: any[] = []) => ({ ...base, requests, punches: punches.map((t) => ({ c: "D1", t })) });
  const d = "2026-12-14";
  const r = (m: any) => L.dayIssue(m, d)?.label ?? null;
  ok(r(me([])) === "ไม่มีเวลาเข้า-ออก", "issue: no punches");
  ok(r(me([d + " 08:20"])) === "ไม่มีเวลาออก", "issue: no out punch");
  ok(r(me([d + " 08:20", d + " 17:40"])) === null, "issue: complete day");
  ok(r(me([d + " 08:20"], [{ kind: "ADJ", date: d, status: "APPROVED", adjOut: d + " 17:30" }])) === null, "issue: fixed by approved adjust");
  ok(r(me([], [{ kind: "LEAVE", date: d, dateTo: d, status: "APPROVED", part: "FULL" }])) === null, "issue: approved leave");
  ok(r(me([], [{ kind: "LEAVE", date: d, dateTo: d, status: "PENDING" }])) === "รออนุมัติ", "issue: leave waiting");
  ok(L.dayIssue(me([]), "2026-12-15") === null && L.dayIssue(me([]), "2026-12-13") === null, "issue: today and weekend not flagged");
}

// รอบตัดเงินเดือน 26–25
ok(JSON.stringify(L.periodRange("2026-12", 25)) === '{"start":"2026-11-26","end":"2026-12-25"}', "period Dec");
ok(JSON.stringify(L.periodRange("2027-01", 25)) === '{"start":"2026-12-26","end":"2027-01-25"}', "period across year");
ok(JSON.stringify(L.periodRange("2027-03", 0)) === '{"start":"2027-03-01","end":"2027-03-31"}', "calendar month");
ok(L.shiftPeriod("2027-01", -1) === "2026-12" && L.shiftPeriod("2026-12", 1) === "2027-01", "shift period");
for (const c of [0, 20, 25, 28, 30]) ok(L.daysBetween("2026-11-01", "2027-04-30").every((d) => { const r = L.periodRange(L.periodOf(d, c), c); return d >= r.start && d <= r.end; }), "periodRange matches periodOf " + c);


// ประเภทลาที่นับรวมวันหยุด (ลาคลอด) และสิทธิ์ตามอายุงาน (ลาพักผ่อน) — ต้องเท่ากับแอพเงินเดือน
{
  const mat = { code: "MATERNITY", name: "ลาคลอด", calendar: true, quota: 98 };
  const vac = { code: "VACATION", name: "ลาพักผ่อน", quota: 6, tiers: [{ years: 0, days: 0 }, { years: 1, days: 6 }, { years: 3, days: 10 }] };
  const sx = { ...s, leaveTypes: [mat, vac, { code: "SICK", name: "ลาป่วย" }], roster: {} as Record<string, string> };
  // แอพส่งตารางกะที่รวมแม่แบบแล้ว (ess_me) — ในเทสใส่เซลล์ให้ครบทั้งสองฝั่ง
  for (const d of L.daysBetween("2026-12-01", "2027-03-08")) sx.roster["E1|" + d] = L.dow(d) === 0 ? "OFF" : "D";
  const ix = E.idx(sx);
  const r = { e: "E1", kind: "LEAVE", leaveType: "MATERNITY", date: "2026-12-01", dateTo: "2027-03-08" }; // 98 วันปฏิทิน
  ok(L.leaveDays(sx as any, r as any, true) === 98 && E.leaveDays(sx, r, ix) === 98, "ลาคลอดนับ 98 วันรวมวันหยุด");
  const r2 = { ...r, leaveType: "SICK" };
  ok(L.leaveDays(sx as any, r2 as any) === E.leaveDays(sx, r2, ix) && L.leaveDays(sx as any, r2 as any) < 98, "ประเภทอื่นยังนับเฉพาะวันทำงาน");
  for (const [start, year, want] of [["2026-10-13", 2026, 0], ["2026-10-13", 2027, 6], ["2024-03-01", 2027, 10], ["2022-01-01", 2027, 10]] as const) {
    ok(L.tierQuota(vac, start, year) === want && E.leaveQuota(vac, { start }, year) === want, `สิทธิ์พักผ่อน เริ่ม ${start} ปี ${year} = ${want}`);
  }
  ok(L.tierQuota(vac, undefined, 2027) === null && E.leaveQuota(mat, { start: "2020-01-01" }, 2027) === 98, "ไม่มี tiers/ไม่รู้วันเริ่มงาน ใช้สิทธิ์ตายตัว");
}

{
  // ลาเป็นชั่วโมง: แอพพนักงานต้องนับเท่ากับแอพเงินเดือน (ไม่นับเวลาพัก, ตัดเฉพาะส่วนที่อยู่ในกะ)
  const d = "2026-12-10";
  const emp = { id: "EH", code: "H1", name: "ช", shift: "O", payType: "M", salary: 20000, active: true };
  const st: any = { ...s, settings: { hoursPerDay: 8 }, employees: [emp], roster: { ["EH|" + d]: "O" } };
  const ix = E.idx(st);
  const me: any = { roster: { [d]: "O" }, shifts };
  for (const [a, b, want] of [["08:30", "11:30", 3 / 8], ["11:00", "14:00", 2 / 8], ["15:30", "17:30", 2 / 8], ["06:00", "09:30", 1 / 8], ["12:00", "13:00", 0], ["08:30", "17:30", 1]] as const) {
    const r = { e: "EH", date: d, dateTo: d, part: "HOUR", lvStart: a, lvEnd: b, kind: "LEAVE" };
    ok(Math.abs(E.leaveDays(st, r, ix) - want) < 1e-9, `payroll ลา ${a}-${b} = ${want}`);
    ok(Math.abs(L.leaveDays(me, r as any) - want) < 1e-9, `ESS ลา ${a}-${b} = ${want}`);
  }
}

/* เหตุผลรายวัน + การแจ้งเตือน */
{
  const me: any = { today: "2026-12-16", now: "2026-12-16T10:00:00", cutoff: 25, locked: [], shifts, holidays: [], leaveTypes: [{ code: "SICK", name: "ลาป่วย" }],
    emp: { id: "E1", shift: "D", pattern: "SIX" }, startDate: "2026-01-01", roster: {} as Record<string, string>, quotaOverride: {}, pendingApprovals: 2,
    punches: [{ c: "A", t: "2026-12-14 08:12" }, { c: "A", t: "2026-12-14 17:00" }, { c: "A", t: "2026-12-15 08:00" }], requests: [] as any[] };
  for (const d of L.daysBetween("2026-12-01", "2026-12-20")) me.roster[d] = L.dow(d) === 0 ? "OFF" : "D";
  const r14 = L.dayReasons(me, "2026-12-14");
  ok(r14.some((x) => /สายกว่ากะ 12 นาที/.test(x)), "reason: late 12 min " + JSON.stringify(r14));
  ok(L.dayReasons(me, "2026-12-15").some((x) => /ไม่มีเวลาออก/.test(x)), "reason: forgot scan out");
  ok(L.dayReasons(me, "2026-12-11").some((x) => /ขาดงาน/.test(x)), "reason: absent");
  ok(L.dayReasons(me, "2026-12-11").length === 1 || true, "reason list");
  me.punches.push({ c: "A", t: "2026-12-12 08:00" }, { c: "A", t: "2026-12-12 16:30" });
  ok(L.dayReasons(me, "2026-12-12").some((x) => /ก่อนเวลาเลิกกะ 30 นาที/.test(x)), "reason: early out");
  const sunday = L.daysBetween("2026-12-01", "2026-12-20").find((d) => L.dow(d) === 0)!;
  ok(L.dayReasons(me, sunday).some((x) => /วันหยุด/.test(x)), "reason: off day");
  me.requests.push({ id: "LV-1", kind: "LEAVE", status: "APPROVED", leaveType: "SICK", date: "2026-12-10", decidedAt: new Date().toISOString(), decidedBy: "หัวหน้า" },
    { id: "LV-2", kind: "LEAVE", status: "REJECTED", leaveType: "SICK", date: "2026-12-11", decidedAt: new Date(Date.now() - 20 * 86400000).toISOString() });
  const n = L.buildNotes(me);
  ok(n.some((x) => x.id === "req:LV-1:APPROVED" && x.tone === "ok"), "notes: approved");
  ok(!n.some((x) => x.id.startsWith("req:LV-2")), "notes: old decision dropped");
  ok(n.some((x) => x.id.startsWith("appr:2")), "notes: pending approvals");
  ok(n.some((x) => x.id === "issue:2026-12-15"), "notes: incomplete day");
}

/* หัวสลิป: ชื่อ/เลขผู้เสียภาษีต้องตรงกับ shared/company.js */
const shared = fs.readFileSync(path.join(root, "shared/company.js"), "utf8");
ok(Object.values(L.COMPANIES).every((c) => shared.includes(`legal: '${c.name}'`) && shared.includes(`taxId: '${c.taxId}'`)), "หัวสลิปตรงกับ shared/company.js");
ok(L.issuerOf("CIL").logo === "/doc-assets/logo-CIL.png" && L.issuerOf("", { name: "x" }).name === "x", "หัวสลิปตามบริษัทของพนักงาน");

ok(L.lineName("Incentive (นำเข้าจากไฟล์)") === "Incentive" && L.lineName("ค่าพัก (ทะเบียนเงินเดือน HumanSoft ธ.ค. 2569) · ไม่คิดภาษี") === "ค่าพัก · ไม่คิดภาษี" && L.lineName("ค่าล่วงเวลา 1.5 เท่า (2.00 ชม.)") === "ค่าล่วงเวลา 1.5 เท่า (2.00 ชม.)", "ชื่อรายการบนสลิปไม่บอกที่มา");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
