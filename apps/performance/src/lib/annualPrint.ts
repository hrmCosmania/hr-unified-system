/* แบบฟอร์มทางการ "แบบประเมินผลการปฏิบัติงานประจำปี" (A4 + หัวกระดาษบริษัท) — หน้าตาชุดเดียวกับ shared/probation-print.js
   พิมพ์ด้วยเบราว์เซอร์ เลือก "บันทึกเป็น PDF" · 1 คน หรือหลายคนในไฟล์เดียว (ขึ้นหน้าใหม่ทุกคน) · ใช้ในหน้า HR เท่านั้น
   ฟังก์ชันล้วน (ยกเว้น printForms) ทดสอบด้วย tests/annualPrint.test.ts */
import { ATTENDANCE_RULES, GRADES, RATING_LABELS, levelOf, type AttKey } from './annualScoring.ts'
import type { AnnualForm, CompRow, KpiRow } from './annual.ts'
import type { HrPerson, PersonResult } from './annualHr.ts'

export interface Signer { name: string; position?: string }
export interface PrintPerson { p: HrPerson; r: PersonResult; ev1: Signer; ev2?: Signer | null }
export interface PrintCycle { year: number; start: string; end: string; /** ประกาศผลแล้ว (ขั้นตอน 4) */ final: boolean }

const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
const E = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const text = (s: unknown) => E(String(s ?? '').trim()).replace(/\r?\n/g, '<br>')
const num = (n: unknown) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })
/** 2026-08-10 → 10 สิงหาคม 2569 · เวลาแบบ UTC แปลงเป็นวันที่ไทยก่อน */
export function thaiDate(v: string | null | undefined): string {
  const s = String(v ?? '').trim(), m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return ''
  const d = s.length > 10 ? new Date(Date.parse(s) + 7 * 3600000) : new Date(`${m[0]}T00:00:00Z`)
  return isNaN(+d) ? '' : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear() + 543}`
}
export const companyOf = (p: Pick<HrPerson, 'emp_code' | 'info'>): 'CMN' | 'CIL' => {
  const c = String(p.info.company ?? '').trim().toUpperCase()
  return c === 'CMN' || c === 'CIL' ? c : /^CIL/i.test(p.emp_code) ? 'CIL' : 'CMN'
}

type Row = CompRow | KpiRow
const used = (rows: Row[]) => rows.filter((r) => Number(r.weight) > 0 || String(r.name || '').trim())
const same = (a: Row[], b: Row[]) => a.length === b.length && a.every((r, i) => r.name === b[i].name && Number(r.weight) === Number(b[i].weight))

function ratingTable(kind: 'comp' | 'kpi', cols: { label: string; rows: Row[] }[]): string {
  const comp = kind === 'comp', rows = cols[0].rows
  const head = `<th style="width:6%">ข้อ</th><th>${comp ? 'สมรรถนะ' : 'ตัวชี้วัด (KPI)'}</th><th style="width:10%">น้ำหนัก</th>${comp ? '<th style="width:10%">คาดหวัง</th>' : ''}`
    + cols.map((c) => `<th style="width:${cols.length > 1 ? 17 : 22}%">${c.label}</th>`).join('')
  const body = rows.map((r, i) => {
    const desc = comp ? '' : (r as KpiRow).target ? `<div class="desc">เป้าหมาย: ${text((r as KpiRow).target)}</div>` : ''
    return `<tr><td class="c">${i + 1}</td><td><b>${text(r.name)}</b>${desc}</td><td class="c">${num(r.weight)}%</td>${comp ? `<td class="c">${E((r as CompRow).expected || '-')}</td>` : ''}`
      + cols.map((c) => { const n = Number(c.rows[i].rating) || 0; return `<td class="c"><b class="score">${n || '-'}</b>${RATING_LABELS[n] ? ` <span class="desc">${RATING_LABELS[n]}</span>` : ''}</td>` }).join('') + '</tr>'
  }).join('')
  return `<table class="t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
}

export function formBody(x: PrintPerson, cy: PrintCycle, base = ''): string {
  const { p, r } = x, i = p.info, co = companyOf(p), two = !!r.second
  const f1 = p.forms.find((f) => f.slot === 1), f2 = two ? p.forms.find((f) => f.slot === 2) : undefined
  const by = cy.year + 543, w = r.weights, gradeWord = cy.final ? 'เกรด' : 'เกรดเบื้องต้น'
  let n = 0
  const head = (t: string) => `<h2>${++n}. ${t}</h2>`
  const info = (a: string, av: string, b: string, bv: string) => `<tr><th>${a}</th><td>${av}</td><th>${b}</th><td>${bv}</td></tr>`
  const w1 = 100 - (r.second?.weight ?? 0)

  let h = `<h1>แบบประเมินผลการปฏิบัติงานประจำปี ${by}</h1><div class="en">ANNUAL PERFORMANCE APPRAISAL FORM</div><div class="conf">เอกสารลับ</div>`
  if (!cy.final) h += '<div class="prelim">ฉบับเบื้องต้น — ยังไม่เป็นทางการ จนกว่าฝ่ายทรัพยากรบุคคลจะปรับเทียบคะแนนและประกาศผล</div>'
  h += head('ข้อมูลพนักงานและผู้ประเมิน') + '<table class="t info"><tbody>'
    + info('ชื่อ-นามสกุล', text(i.name || p.emp_code), 'รหัสพนักงาน', text(p.emp_code))
    + info('ตำแหน่ง', text(i.position), 'แผนก/ฝ่าย', text(i.dept))
    + info('ระดับ', i.level ? `${E(i.level)} · ${E(i.levelName || levelOf(i.level).name)}` : '', 'วันที่เริ่มงาน', `${thaiDate(i.hireDate)}${i.hireDate ? ` (อายุงาน ${r.tenure} ปี)` : ''}`)
    + info('รอบการประเมิน', `${thaiDate(cy.start)} – ${thaiDate(cy.end)}`, 'วันที่ส่งผลประเมิน', thaiDate((two && f2?.submitted_at) || f1?.submitted_at))
    + (two ? info('ผู้ประเมินคนที่ 1', `${text(x.ev1.name)} (น้ำหนัก ${num(w1)}%)`, 'ผู้ประเมินคนที่ 2', `${text(x.ev2?.name)} (น้ำหนัก ${num(r.second!.weight)}%)`)
      : `<tr><th>ผู้ประเมิน</th><td colspan="3">${text(x.ev1.name)}</td></tr>`)
    + '</tbody></table>'

  const section = (kind: 'comp' | 'kpi', title: string) => {
    const pick = (f?: AnnualForm) => used((kind === 'comp' ? f?.comps : f?.kpi) ?? [])
    const a = pick(f1?.form), b = pick(f2?.form)
    const s1 = r.primary[kind], s2 = r.second?.[kind], s = r[kind]
    let out = head(title) + '<div class="note">ระดับคะแนน 1 – 5 (5 = ดีเยี่ยม)</div>'
    if (!two) out += ratingTable(kind, [{ label: 'คะแนน', rows: a }])
    else if (same(a, b)) out += ratingTable(kind, [{ label: 'ผู้ประเมินคนที่ 1', rows: a }, { label: 'ผู้ประเมินคนที่ 2', rows: b }])
    else out += '<div class="sub">ผู้ประเมินคนที่ 1</div>' + ratingTable(kind, [{ label: 'คะแนน', rows: a }]) + '<div class="sub">ผู้ประเมินคนที่ 2</div>' + ratingTable(kind, [{ label: 'คะแนน', rows: b }])
    return out + `<div class="total">${two ? `คนที่ 1: ${num(s1.score)} · คนที่ 2: ${num(s2!.score)} · ` : ''}<b>คะแนนที่ได้ ${num(s.score)} / ${num(s.max)}</b></div>`
  }
  h += section('comp', 'สมรรถนะและพฤติกรรม (Competency)') + section('kpi', 'ผลการปฏิบัติงานตามตัวชี้วัด (KPI)')

  h += '<div class="keep">' + head('สถิติการมาทำงานและการปฏิบัติตามระเบียบ') + '<table class="t"><thead><tr><th>รายการ</th><th style="width:34%">จำนวน / ผล</th><th style="width:20%">คะแนนที่ได้</th></tr></thead><tbody>'
    + (Object.keys(ATTENDANCE_RULES) as AttKey[]).map((k) => `<tr><td>${ATTENDANCE_RULES[k].label}</td><td class="c">${num(r.attValues[k])} ${ATTENDANCE_RULES[k].unit}</td><td class="c">${num(r.attendance.parts[k])} / ${ATTENDANCE_RULES[k].max}</td></tr>`).join('')
    + `<tr><td>การปฏิบัติตามระเบียบข้อบังคับ</td><td class="c">${E(r.discipline.label)}</td><td class="c">${num(r.discipline.score)} / ${r.discipline.max}</td></tr></tbody></table></div>`

  const line = (t: string, got: number, max: number, pct: number, full: number) => `<tr><td>${t}</td><td class="c">${num(got)} / ${num(max)}</td><td class="c">${full}%</td><td class="c"><b>${num(pct)}%</b></td></tr>`
  h += '<div class="keep">' + head('สรุปผลการประเมิน') + '<table class="t"><thead><tr><th>ส่วนที่ประเมิน</th><th style="width:20%">คะแนนที่ได้</th><th style="width:16%">สัดส่วน</th><th style="width:18%">ผลคิดเป็น</th></tr></thead><tbody>'
    + line('ผลงานและพฤติกรรม (สมรรถนะ + KPI)', r.behaviorRaw, r.behaviorMax, r.behaviorPct, w.behavior)
    + line('สถิติการมาทำงาน', r.attendance.total, r.attendance.max, r.attendancePct, w.attendance)
    + line('การปฏิบัติตามระเบียบข้อบังคับ', r.discipline.score, r.discipline.max, r.regulationPct, w.regulation)
    + `<tr class="sum"><td colspan="3"><b>คะแนนรวม</b></td><td class="c score">${num(r.total)}%</td></tr></tbody></table>`
    + `<div class="grade"><div class="g"><span>${gradeWord}</span><b>${E(r.grade.grade)}</b></div><div><b>${E(r.grade.level)}</b><div>${E(r.grade.desc)}</div></div></div>`
    + `<div class="desc">เกณฑ์: ${GRADES.map((g, k) => (k === 0 ? `${g.grade} ≥ ${g.min}%` : k === GRADES.length - 1 ? `${g.grade} < ${GRADES[k - 1].min}%` : `${g.grade} ≥ ${g.min}%`)).join(' · ')}</div></div>`

  const say = (t: string, k: 'strengths' | 'develop' | 'comment') => {
    const a = text(f1?.form[k]), b = two ? text(f2?.form[k]) : ''
    return `<tr><th>${t}</th><td>${two ? [a && `<b>คนที่ 1:</b> ${a}`, b && `<b>คนที่ 2:</b> ${b}`].filter(Boolean).join('<br>') : a}</td></tr>`
  }
  h += head('ความเห็นของผู้ประเมิน') + `<table class="t pairs"><tbody>${say('จุดเด่น', 'strengths')}${say('ข้อควรพัฒนา', 'develop')}${say('ความเห็นเพิ่มเติม', 'comment')}</tbody></table>`
  h += '<div class="keep">' + head('ความเห็นของพนักงาน') + '<div class="write"></div></div>'

  const sign = (role: string, name?: string, pos?: string) => `<td><div class="line">ลงชื่อ ....................................</div><div>( ${name?.trim() ? E(name) : '....................................'} )</div><div><b>${role}</b></div>`
    + `<div>ตำแหน่ง ${pos?.trim() ? E(pos) : '..........................'}</div><div>วันที่ ......../......../........</div></td>`
  const signs = [sign(two ? 'ผู้ประเมินคนที่ 1' : 'ผู้ประเมิน', x.ev1.name, x.ev1.position), ...(two ? [sign('ผู้ประเมินคนที่ 2', x.ev2?.name, x.ev2?.position)] : []),
    sign('พนักงานผู้รับการประเมิน', i.name, i.position), sign('ฝ่ายทรัพยากรบุคคล')]
  h += `<div class="keep">${head('การลงนาม')}<table class="sig"><tr>${signs.join('')}</tr></table></div>`

  return `<table class="pg"><thead><tr><td><img class="lh" src="${E(base)}/doc-assets/letterhead-${co}.png" alt="หัวกระดาษ ${co}"><div class="who">${E(p.emp_code)} · ${E(i.name || '')} · ประจำปี ${by}</div></td></tr></thead><tbody><tr><td>${h}</td></tr></tbody></table>`
}

const CSS = (paged: boolean) => `@page{size:A4;margin:8mm 0 14mm${paged ? ';@bottom-right{content:"หน้า " counter(page) " / " counter(pages);font:9pt Sarabun,Tahoma,sans-serif;color:#555;margin-right:14mm}' : ''}}
html,body{margin:0;padding:0;background:#fff}body{font-family:"Sarabun","Tahoma",sans-serif;font-size:10pt;line-height:1.4;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pg{width:100%;border-collapse:collapse}.pg+.pg{break-before:page}.pg>thead>tr>td,.pg>tbody>tr>td{padding:0 14mm}.lh{display:block;width:80%;height:auto;margin:0 auto 1mm}.who{text-align:right;font-size:8pt;color:#666;margin-bottom:1mm}
h1{font-size:15pt;text-align:center;margin:0;color:#0b1f4d}.en{text-align:center;font-size:9pt;color:#444}.conf{text-align:right;font-size:9pt;color:#555;margin-top:-4mm}.prelim{border:.8pt solid #b45309;color:#8a3f06;text-align:center;font-size:9.5pt;padding:1mm 2mm;margin-top:2mm}
h2{font-size:11pt;color:#0b1f4d;border-bottom:1.2pt solid #0b1f4d;padding-bottom:1mm;margin:2.6mm 0 1.3mm;break-after:avoid}
.t{width:100%;border-collapse:collapse;table-layout:fixed}.t th,.t td{border:.6pt solid #666;padding:.7mm 2mm;vertical-align:top;text-align:left;overflow-wrap:anywhere}.t th{background:#eef1f7;font-weight:600}.t thead th{text-align:center;vertical-align:middle}.t tr{break-inside:avoid}
.info th{width:18%}.info td{width:32%}.pairs th{width:22%}.pairs td{height:7mm}.t td.c{text-align:center}.score{font-weight:700;font-size:11.5pt}.desc{font-size:8.3pt;color:#555;line-height:1.3}.sum td{background:#eef1f7}.note{font-size:9pt;color:#555;margin-bottom:1mm;break-after:avoid}.sub{font-weight:600;margin:1.5mm 0 1mm;break-after:avoid}
.total{text-align:right;margin-top:1mm;break-before:avoid}.keep{break-inside:avoid}.grade{display:flex;gap:4mm;align-items:center;border:1pt solid #0b1f4d;padding:2mm 3mm;margin:2mm 0 1mm;font-size:9.5pt}.g{flex:none;min-width:26mm;text-align:center;color:#0b1f4d}.g span{display:block;font-size:9pt}.g b{font-size:22pt;line-height:1.1}
.write{border:.6pt solid #666;height:14mm}.sig{width:100%;table-layout:fixed;border-collapse:collapse;text-align:center;font-size:9.2pt}.sig td{padding:1mm;vertical-align:top}.sig .line{margin-top:5mm}`

export function formTitle(list: PrintPerson[], cy: PrintCycle): string {
  const by = String(cy.year + 543), one = list.length === 1 ? list[0].p : null
  return ['แบบประเมินผลประจำปี', by, ...(one ? [one.emp_code, one.info.name] : [`${list.length} คน`]), cy.final ? '' : 'ฉบับเบื้องต้น'].filter(Boolean).join('_').replace(/[\\/:*?"<>|\r\n\t]+/g, '-')
}
export function formPage(list: PrintPerson[], cy: PrintCycle, base = ''): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${E(formTitle(list, cy))}</title><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet"><style>${CSS(list.length === 1)}</style></head><body>${list.map((x) => formBody(x, cy, base)).join('')}</body></html>`
}

/** เปิดหน้าต่างพิมพ์ — คืน false เมื่อเบราว์เซอร์บล็อกหน้าต่างใหม่ */
export function printForms(list: PrintPerson[], cy: PrintCycle): boolean {
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.write(formPage(list, cy, location.origin)); w.document.close()
  const t0 = Date.now()
  const go = () => {   // รอหัวกระดาษและฟอนต์ (สูงสุด 5 วินาที)
    if (w.closed) return
    const waiting = Array.from(w.document.images).some((im) => !im.complete) || (w.document.fonts && w.document.fonts.status !== 'loaded')
    if (waiting && Date.now() - t0 < 5000) { setTimeout(go, 150); return }
    setTimeout(() => { try { w.focus(); w.print() } catch { /* ผู้ใช้ปิดหน้าต่างไปแล้ว */ } }, 400)
  }
  go()
  return true
}
