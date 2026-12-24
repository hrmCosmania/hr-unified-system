/* แบบฟอร์ม HR ตามทะเบียน (FM-HR-00xx) — หน้าพิมพ์ถอดแบบจากต้นฉบับ PDF ของฝ่ายบุคคล
   กรอก/บันทึกในหน้า /documents/ (shared/fm-register.js) · เก็บในตาราง hr_fm_docs · ช่องเงินเดือนเว้นไว้ให้เขียนด้วยมือ (ไม่เก็บเงินเดือนใน HR)
   ส่วน HRFmDocs.page() เป็นฟังก์ชันล้วน ทดสอบใน check.js ได้ */
(function(){
  'use strict';
  function E(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function N(s){ return E(s).replace(/\n/g, '<br>'); }
  var TH_MONTH = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  function date(v){ var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? (+m[3]) + ' ' + TH_MONTH[+m[2] - 1] + ' ' + (+m[1] + 543) : E(v); }
  function num(v){ var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function sum(rows, k){ var t = (rows || []).reduce(function(s, r){ return s + num(r[k]); }, 0); return t ? String(t) : ''; }
  function rowsOf(list, min){ var a = (list || []).filter(function(r){ return Object.keys(r).some(function(k){ return String(r[k]).trim() !== ''; }); }); while(a.length < min) a.push({}); return a; }
  function box(on){ return '<span class="bx">' + (on ? '✓' : '') + '</span>'; }
  function has(arr, v){ return (arr || []).indexOf(v) >= 0; }
  /* เส้นจุดที่มีค่าอยู่บนเส้น */
  function dot(v, w){ return '<span class="dot" style="' + (w ? 'width:' + w : 'flex:1') + '">' + N(v) + '</span>'; }
  function ruled(text, n){
    var lines = String(text || '').split('\n'), h = '';
    for(var i = 0; i < Math.max(n, lines.length); i++) h += '<div class="rule">' + E(lines[i] || '') + '</div>';
    return h;
  }
  var COMPANY = {
    CMN: { en:'Cosmania Laboratories Company Limited', hq:'บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด (สำนักงานใหญ่)', hqAddr:'113 ม.1 ต.ท่าทอง อ.เมือง จ.พิษณุโลก 65000',
      plant:'บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด (โรงงานนครปฐม)', plantAddr:'143/3 ม.8 ต.บ้านยาง อ.เมือง จ.นครปฐม 73000', web:'www.cosmanialab.com', th:'บริษัท คอสมาเนีย แลบอราทอรี่ส์ จำกัด' },
    CIL: { en:'Cosceutic Innovation Laboratories Co., Ltd', hq:'บริษัท คอสซูติค อินโนเวชั่น แลบอราทอรี่ส์ จำกัด', hqAddr:'47 ซ.สุขุมวิท 60/1 แขวงพระโขนงใต้ เขตพระโขนง กรุงเทพมหานคร 10260',
      plant:'', plantAddr:'', web:'', th:'บริษัท คอสซูติค อินโนเวชั่น แลบอราทอรี่ส์ จำกัด' }
  };
  function logo(co, base){ return '<img class="logo" src="' + E((base || '') + '/doc-assets/logo-' + co + '.png') + '" alt="' + co + '">'; }
  function footer(code, eff, rev){ return '<div class="ft"><span>' + code + '</span><span>แก้ไขครั้งที่ Rev.' + (rev || '00') + '</span><span>วันที่เริ่มบังคับใช้ ' + (eff || '31/01/2026') + '</span></div>'; }
  function head(co, base, title, logoW){ return '<tr><td class="lg" style="width:' + (logoW || '26%') + '">' + logo(co, base) + '</td><td class="tt">' + title + '</td></tr>'; }
  function sign3(titles, d){
    return '<table class="t sign"><tr>' + titles.map(function(t){ return '<th style="width:33.3%">' + t + '</th>'; }).join('') + '</tr><tr>'
      + titles.map(function(t, i){ return '<td><div class="ln">ลงนาม<span class="dot" style="flex:1"></span></div><div class="ln">&emsp;&emsp;(<span style="flex:1;text-align:center">' + E(d['signer' + (i + 1)]) + '</span>)</div><div class="ln">วันที่<span class="dot" style="flex:1"></span></div></td>'; }).join('') + '</tr></table>';
  }
  var SIGN_PLAN = ['ผู้จัดการฝ่าย (ต้นสังกัด)', 'ผู้จัดการฝ่ายทรัพยากรบุคคล', 'กรรมการผู้จัดการ'];
  var SIGN_FIELDS = [['signer1','ชื่อผู้จัดการฝ่าย (ต้นสังกัด)'], ['signer2','ชื่อผู้จัดการฝ่ายทรัพยากรบุคคล'], ['signer3','ชื่อกรรมการผู้จัดการ']];
  var F = function(list){ return list.map(function(x){ return { k:x[0], l:x[1], t:x[2] || 'text', opts:x[3] }; }); };

  var FORMS = {};

  FORMS['FM-HR-0030'] = { title:'แบบฟอร์มพิจารณากำลังคนประจำปี', landscape:true,
    fields:F([['dept','ฝ่าย'], ['year','งบประมาณประจำปี'], ['asOf','พนักงานปัจจุบัน ณ วันที่','date']].concat(SIGN_FIELDS)),
    table:{ min:11, cols:[['cpos','ตำแหน่ง (ปัจจุบัน)'], ['clv','ระดับ'], ['cn','จำนวน'], ['pos','ตำแหน่งที่ขอ'], ['edu','วุฒิการศึกษา'], ['exp','ประสบการณ์ (ปี)'], ['lv','ระดับ'], ['n','จำนวน'],
      ['src','แหล่งที่รับ', ['', 'ภายใน', 'ภายนอก']], ['why','เหตุผลที่ขอเพิ่ม'], ['duty','หน้าที่ความรับผิดชอบ'], ['when','ช่วงเวลา (เดือน)']] },
    page:function(d, co, base){
      var W = [14.5, 5.5, 5.5, 15, 8.5, 8, 5.5, 5.5, 3.3, 3.3, 9.6, 14.8, 7];
      var cols = '<colgroup>' + W.map(function(w){ return '<col style="width:' + (w / 1.06) + '%">'; }).join('') + '</colgroup>';
      var rows = rowsOf(d.rows, 11).map(function(r){
        return '<tr class="r"><td>' + E(r.cpos) + '</td><td class="c">' + E(r.clv) + '</td><td class="c">' + E(r.cn) + '</td><td>' + E(r.pos) + '</td><td>' + E(r.edu) + '</td><td class="c">' + E(r.exp) + '</td><td class="c">' + E(r.lv) + '</td><td class="c">' + E(r.n) + '</td><td class="c">' + (r.src === 'ภายใน' ? '✓' : '') + '</td><td class="c">' + (r.src === 'ภายนอก' ? '✓' : '') + '</td><td>' + E(r.why) + '</td><td>' + E(r.duty) + '</td><td class="c">' + E(r.when) + '</td></tr>';
      }).join('');
      return '<table class="t hd">' + head(co, base, E(this.title), '19%') + '</table>'
        + '<table class="t"><tr><td class="c" style="width:33%">ฝ่าย : ' + E(d.dept) + '</td><td class="c">งบประมาณประจำปี ' + E(d.year) + '</td></tr></table>'
        + '<table class="t grid">' + cols
        + '<tr><th colspan="3">พนักงานปัจจุบัน ณ ' + date(d.asOf) + '</th><th rowspan="2">ตำแหน่ง</th><th rowspan="2">วุฒิ<br>การ<br>ศึกษา</th><th rowspan="2">ประสบการณ์<br>(ปี)</th><th rowspan="2">ระดับ<br>พนักงาน</th><th rowspan="2">จำนวน<br>(คน)</th><th colspan="2">แหล่งที่รับ</th><th rowspan="2">เหตุผลที่<br>ขอเพิ่ม</th><th rowspan="2">หน้าที่ความรับผิดชอบ<br>ของตำแหน่งที่ขอเพิ่ม<br>(โดยย่อ)</th><th rowspan="2" class="s">ช่วงเวลา<br>ที่ต้องการ<br>พนักงานเพิ่ม<br>(เดือน)</th></tr>'
        + '<tr><th>ตำแหน่ง</th><th>ระดับ<br>พนักงาน</th><th>จำนวน<br>(คน)</th><th>ภาย<br>ใน</th><th>ภาย<br>นอก</th></tr>' + rows
        + '<tr class="total"><td class="c" colspan="2">รวม</td><td class="c">' + sum(d.rows, 'cn') + '</td><td class="right" colspan="4">รวม</td><td class="c">' + sum(d.rows, 'n') + '</td><td class="gray" colspan="5"></td></tr></table>'
        + sign3(SIGN_PLAN, d) + footer('FM–HR–0030');
    } };

  FORMS['FM-HR-0031'] = { title:'แบบฟอร์มคาดการกำลังคนทดแทน', landscape:false,
    fields:F([['dept','ฝ่าย'], ['year','งบประมาณประจำปี']].concat(SIGN_FIELDS)),
    table:{ min:18, cols:[['cpos','ตำแหน่ง (ปัจจุบัน)'], ['clv','ระดับ'], ['cn','จำนวน'], ['pos','ตำแหน่ง (คาดว่าจะออก/ย้าย/เลื่อน)'], ['lv','ระดับ'], ['n','จำนวน'], ['out','ออก'], ['move','ย้าย'], ['up','เลื่อนตำแหน่ง'], ['inn','รับทดแทน ภายใน'], ['ext','รับทดแทน ภายนอก']] },
    page:function(d, co, base){
      var W = [14.5, 7.3, 7.3, 14.5, 7.3, 7.3, 7.3, 7.3, 7.3, 7.3, 12.6];
      var keys = ['cpos','clv','cn','pos','lv','n','out','move','up','inn','ext'];
      var rows = rowsOf(d.rows, 18).map(function(r){ return '<tr class="r">' + keys.map(function(k){ return '<td' + (k === 'cpos' || k === 'pos' ? '' : ' class="c"') + '>' + E(r[k]) + '</td>'; }).join('') + '</tr>'; }).join('');
      return '<table class="t hd">' + head(co, base, E(this.title), '29%') + '</table>'
        + '<table class="t"><tr><td class="c" style="width:50%">ฝ่าย : ' + E(d.dept) + '</td><td class="c">งบประมาณประจำปี ' + E(d.year) + '</td></tr></table>'
        + '<table class="t grid"><colgroup>' + W.map(function(w){ return '<col style="width:' + w + '%">'; }).join('') + '</colgroup>'
        + '<tr><th colspan="3">จำนวนพนักงานปัจจุบัน</th><th colspan="6">จำนวนพนักงานที่คาดการณ์ว่าจะ<br>ลาออก/โอนย้าย/เลื่อนตำแหน่ง</th><th colspan="2">การรับ<br>ทดแทน</th></tr>'
        + '<tr><th>ตำแหน่ง</th><th>ระดับ<br>พนักงาน</th><th>จำนวน<br>(คน)</th><th>ตำแหน่ง</th><th>ระดับ<br>พนักงาน</th><th>จำนวน<br>(คน)</th><th>ออก</th><th>ย้าย</th><th>เลื่อน<br>ตำแหน่ง</th><th>ภายใน</th><th>ภายนอก</th></tr>' + rows
        + '<tr class="total"><td class="c" colspan="2">รวม</td><td class="c">' + sum(d.rows, 'cn') + '</td><td class="right" colspan="4">รวม</td><td class="c">' + sum(d.rows, 'n') + '</td><td class="gray" colspan="4"></td></tr></table>'
        + sign3(SIGN_PLAN, d) + footer('FM–HR–0031');
    } };

  FORMS['FM-HR-0032'] = { title:'แบบฟอร์มแผนอัตรากำลังคน', landscape:false, pull:true,
    fields:F([['year','แผนปีงบประมาณ (เช่น 2569 - 2570)']]),
    table:{ min:0, cols:[['dept','ฝ่าย/แผนก'], ['th','ตำแหน่ง (ไทย)'], ['en','Position Name'], ['lv','Job Level'], ['mpw','MPW (ตามแผน)'], ['act','ACT (มีจริง)'], ['note','หมายเหตุ (Job Code)']] },
    page:function(d, co, base){
      var groups = [], at = {};
      rowsOf(d.rows, 0).forEach(function(r){ var k = r.dept || '-'; if(!at[k]){ at[k] = { name:k, rows:[] }; groups.push(at[k]); } at[k].rows.push(r); });
      var vac = function(m, a){ var v = num(m) - num(a); return v > 0 ? String(v) : '-'; };
      var body = groups.map(function(g){
        var m = sum(g.rows, 'mpw'), a = sum(g.rows, 'act');
        return '<tr class="grp"><td></td><td class="c">' + E(g.name) + '</td><td></td><td></td><td class="c">' + m + '</td><td class="c">' + a + '</td><td class="c">' + vac(m, a) + '</td><td></td></tr>'
          + g.rows.map(function(r, i){ return '<tr><td class="c">' + (i + 1) + '</td><td>' + E(r.th) + '</td><td>' + E(r.en) + '</td><td class="c">' + E(r.lv) + '</td><td class="c">' + E(r.mpw) + '</td><td class="c">' + E(r.act) + '</td><td class="c">' + vac(r.mpw, r.act) + '</td><td class="c">' + E(r.note) + '</td></tr>'; }).join('');
      }).join('');
      var M = num(sum(d.rows, 'mpw')), A = num(sum(d.rows, 'act'));
      return '<table class="t grid plan"><colgroup><col style="width:6%"><col style="width:31%"><col style="width:25%"><col style="width:9%"><col style="width:6%"><col style="width:6%"><col style="width:7%"><col style="width:10%"></colgroup>'
        + '<thead><tr class="grp"><td colspan="2">' + logo(co, base) + '</td><td colspan="6" class="tt">กรอบอัตรากำลังคน สำหรับแผนปีงบประมาณ ' + E(d.year) + '<br>' + COMPANY[co].th + '</td></tr>'
        + '<tr><th>ลำดับ</th><th>ฝ่าย/แผนก</th><th>Position Name</th><th>Job Level</th><th>MPW</th><th>ACT</th><th>Vacant</th><th>หมายเหตุ</th></tr></thead><tbody>' + body
        + '<tr><td></td><td>รวม</td><td></td><td></td><td class="c">' + (M || '') + '</td><td class="c">' + (A || '') + '</td><td class="c">' + (M - A > 0 ? M - A : '-') + '</td><td class="c">' + (M ? Math.round(A * 100 / M) + '%' : '') + '</td></tr></tbody></table>'
        + footer('FM–HR–0032');
    } };

  FORMS['FM-HR-0033'] = { title:'แบบฟอร์มตรวจสอบประวัติผู้ผ่านการคัดเลือกก่อนเริ่มงาน', landscape:false,
    fields:F([['no','เลขที่'], ['date','วันที่','date'], ['name','ชื่อ - สกุล ผู้สมัคร'], ['tel','เบอร์โทร ผู้สมัคร'], ['refName','ชื่อ - สกุล บุคคลอ้างอิง'], ['refTel','เบอร์โทร บุคคลอ้างอิง'],
      ['refCo','บริษัทที่อ้างอิง'], ['refPos','ตำแหน่งงานของบุคคลอ้างอิง'], ['refRel','ความเกี่ยวข้องกับผู้สมัคร'],
      ['q1','1. วันที่เริ่มงาน และอายุงานของผู้สมัคร','area'], ['q2','2. ตำแหน่งงาน และรายละเอียดงาน Performance','area'], ['q3','3. เหตุผลที่ลาออก (อัตราเงินเดือนให้เขียนด้วยมือ)','area'], ['q4','4. จุดแข็ง ข้อจำกัด และจุดที่ต้องปรับปรุง','area']]),
    page:function(d, co, base){
      var line = function(label, v, w){ return '<div class="ln"><span style="width:' + (w || '23%') + '">' + label + '</span><span class="ul" style="flex:1">' + E(v) + '</span></div>'; };
      var q = function(t, v, n){ return '<div class="q">' + t + '</div>' + ruled(v, n); };
      return '<table class="t hd">' + head(co, base, 'แบบฟอร์มตรวจสอบประวัติ<br>ผู้ผ่านการคัดเลือกก่อนเริ่มงาน') + '</table>'
        + '<div class="frame pad"><div>สำหรับฝ่ายทรัพยากรบุคคล</div><div>เลขที่ ' + E(d.no) + '</div><div>วันที่ ' + date(d.date) + '</div></div>'
        + '<div class="frame pad"><div style="display:flex;gap:6mm"><div style="flex:1">' + line('ชื่อ - สกุล ผู้สมัคร', d.name, '32%') + line('ชื่อ - สกุล บุคคลอ้างอิง', d.refName, '32%') + '</div><div style="width:30%">' + line('เบอร์โทร', d.tel, '38%') + line('เบอร์โทร', d.refTel, '38%') + '</div></div></div>'
        + '<div class="frame pad">' + line('บริษัทที่อ้างอิง', d.refCo) + line('ตำแหน่งงานของบุคคลอ้างอิง', d.refPos, '32%') + line('ความเกี่ยวข้องกับผู้สมัคร', d.refRel) + '</div>'
        + '<div class="frame pad">' + q('1.วันที่เริ่มงาน และอายุงานของผู้สมัคร ?', d.q1, 1) + q('2.ตำแหน่งงาน และรายละเอียดงาน Perfomance ของผู้สมัคร ?', d.q2, 4) + q('3.เหตุผลที่ผู้สมัครลาออกจากบริษัท และอัตราเงินเดือนล่าสุด ?', d.q3, 2) + q('4.จุดแข็งและข้อจำกัดและจุดที่ต้องปรับปรุงของผู้สมัคร ?', d.q4, 4) + '</div>'
        + '<table class="t appr"><tr><th>ผู้เสนอขอ</th><th>ผู้ตรวจสอบ</th><th>ผู้อนุมัติ</th></tr><tr class="sp"><td>(ผู้จัดการฝ่าย/ผู้บังคับบัญชา)</td><td>(ผู้จัดการฝ่ายทรัพยากรบุคคล)</td><td>(กรรมการผู้จัดการ)</td></tr><tr><td>วันที่ : _____/_____/_____</td><td>วันที่ : _____/_____/_____</td><td>วันที่ : _____/_____/_____</td></tr></table>'
        + footer('FM–HR–0033');
    } };

  FORMS['FM-HR-0035'] = { title:'แบบฟอร์มบันทึกการฝึกอบรมหน้างาน (OJT)', landscape:true, employee:true,
    fields:F([['name','ชื่อพนักงาน'], ['code','รหัสพนักงาน'], ['position','ตำแหน่ง'], ['dept','แผนก'], ['div','ฝ่าย'], ['start','วันที่เริ่มงาน','date']]),
    table:{ min:14, cols:[['step','ขั้นตอนและรายละเอียดการฝึกอบรม'], ['date','วันที่อบรม','date'], ['dur','ระยะเวลา'], ['trainer','ผู้ฝึกอบรม'], ['result','ผลการฝึก'], ['level','ระดับคะแนน (1-4)', ['', '1', '2', '3', '4']]] },
    page:function(d, co, base){
      /* วงกลมแบ่ง 4 ส่วน ระบายตามระดับคะแนน (0 = วงเปล่าให้ระบายเอง) */
      var pie = function(n){
        var q = ['M10 10V1A9 9 0 0 1 19 10Z', 'M10 10H19A9 9 0 0 1 10 19Z', 'M10 10V19A9 9 0 0 1 1 10Z', 'M10 10H1A9 9 0 0 1 10 1Z'];
        return '<svg viewBox="0 0 20 20" class="pie">' + q.slice(0, n).map(function(p){ return '<path d="' + p + '" fill="#000"/>'; }).join('') + '<circle cx="10" cy="10" r="9" fill="none" stroke="#000"/><path d="M10 1V19M1 10H19" stroke="#000" fill="none"/></svg>';
      };
      var rows = rowsOf(d.rows, 14).map(function(r, i){ return '<tr><td class="c">' + (i + 1) + '</td><td>' + E(r.step) + '</td><td class="c">' + (r.date ? E(String(r.date).split('-').reverse().join('/')) : '') + '</td><td class="c">' + E(r.dur) + '</td><td>' + E(r.trainer) + '</td><td>' + E(r.result) + '</td><td class="c">' + pie(num(r.level)) + '</td><td></td></tr>'; }).join('');
      var f = function(label, v){ return '<span class="k">' + label + '</span><span class="ul">' + E(v) + '</span>'; };
      var top = '<div class="ojt-h">' + logo(co, base) + '<div class="tt">แบบบันทึกการฝึกอบรมหน้างาน<br><small>(OJT TRAINING RECCORD)</small></div><div class="photo"></div></div>';
      var step = function(t, li){ return '<div><b>' + t + '</b>' + li.map(function(x){ return '<p>- ' + x + '</p>'; }).join('') + '</div>'; };
      return top
        + '<div class="frame pad emp">' + f('ชื่อพนักงาน', d.name) + f('รหัสพนักงาน', d.code) + f('ตำแหน่ง', d.position) + f('แผนก', d.dept) + f('ฝ่าย', d.div) + f('วันที่เริ่มงาน', d.start ? date(d.start) : '') + '</div>'
        + '<table class="t grid ojt"><colgroup><col style="width:7%"><col style="width:42%"><col style="width:7.5%"><col style="width:7.5%"><col style="width:7.5%"><col style="width:7.5%"><col style="width:8.5%"><col style="width:12.5%"></colgroup>'
        + '<tr><th>ลำดับ</th><th>ขั้นตอนและรายละเอียดการฝึกอบรม</th><th>วันที่อบรม</th><th>ระยะเวลา</th><th>ผู้ฝึกอบรม</th><th>ผลการฝึก</th><th>ระดับคะแนน</th><th>ผู้รับการฝึกอบรม</th></tr>' + rows + '</table>'
        + '<div class="legend"><div>' + ['ไม่สามารถเรียนรู้และปฏิบัติได้', 'เรียนรู้และปฏิบัติอยู่ในเกณฑ์ปานกลาง', 'เรียนรู้และปฏิบัติงานได้ดีมากแต่ยังไม่มีทักษะสอนงานคนอื่น', 'เรียนรู้และปฏิบัติงานได้ดีมากและสามารถถ่ายทอดสอนพนักงานคนอื่นได้'].map(function(t, i){ return '<p>' + pie(i + 1) + ' หมายถึง ' + t + '</p>'; }).join('') + '</div>'
        + '<table class="t appr"><tr><th>ผู้ฝึกอบรม</th><th>ผช.ผจก/ผจก ฝ่าย</th><th>ทรัพยากรบุคคล</th></tr><tr class="sp"><td></td><td></td><td></td></tr></table></div>' + footer('FM–HR–0035')
        + '<div class="pb"></div>' + top + '<div class="steps"><h3>ขั้นตอนการสอนงาน OJT</h3><div class="g">'
        + step('Step 1: Job Briefing – อธิบายภาพรวมงาน', ['หน้าที่ / ความรับผิดชอบ', 'ผลที่คาดหวังของงาน', 'ตัวชี้วัดคุณภาพ (KPI)', 'กฎความปลอดภัยที่เกี่ยวข้อง']) + step('Step 2: Demonstration – ผู้สอนสาธิต', ['ให้เห็น วิธีทำที่ถูกต้อง 100%', 'แสดงตัวอย่างงานดี / งานผิด']) + step('Step 3: Practice – ผู้เรียนลองทำ', ['ทำตาม Step งาน', 'ผู้สอนสังเกตุอย่างใกล้ชิด'])
        + step('Step 4: Coaching – ให้ข้อเสนอแนะ', ['ระบุจุดที่ต้องปรับปรุง', 'อธิบายวิธีแก้แบบชัดเจน']) + step('Step 5: Independent Work – ทำงานด้วยตนเอง', ['ให้พนักงานทำงานจริง (ภายใต้ดูแล)', 'ประเมินความถูกต้อง/ความเร็ว']) + step('Step 6: Evaluation & Certification', ['ตรวจความพร้อมก่อนให้ทำงานจริง', 'ผู้สอน + ผู้จัดการหน่วยงานลงนามรับรอง']) + '</div></div>';
    } };

  var REASONS = ['โอกาสก้าวหน้าของงานใหม่ดีกว่า','เหตุผลเรื่องของการเดินทาง','เงินเดือน/ค่าตอบแทน','สวัสดิการ/สิทธิประโยชน์','ผู้บังคับบัญชาและสายการบังคับบัญชา','ประกอบอาชีพส่วนตัว','ไปศึกษาต่อ','สภาพครอบครัว','ไม่มีโอกาสก้าวหน้าในสายงาน','เหตุผลเรื่องความเจ็บป่วยหรือสุขภาพ','เพื่อนร่วมงาน','อื่นๆ'];
  var REL = ['ดี','พอใช้','ไม่ดี'], RATE = ['ดีเยี่ยม','ดี','พอใช้','ปรับปรุง'];
  var RELS = [['rel1','ระหว่างเพื่อนพนักงาน'], ['rel2','ระหว่างผู้บังคับบัญชากับผู้ใต้บังคับบัญชา'], ['rel3','ระหว่างผู้บังคับบัญชากับผู้บังคับบัญชา']];
  var TOPICS = ['การปฏิบัติของผู้บริหารต่อพนักงานมีความยุติธรรมและเสมอภาค','การพัฒนาความร่วมมือและทีมงาน','การแก้ไขปัญหาในเรื่องร้องเรียน','การสื่อสารจากบริษัท ถึง พนักงาน','การสื่อสารภายในหน่วยงานของท่าน','อัตราเงินเดือนค่าตอบแทน','สิทธิประโยชน์สวัสดิการ','โอกาสก้าวหน้าในสายอาชีพ','การเปิดโอกาสให้แสดงความคิดเห็น'];
  var WORK = ['มากเกินไปสำหรับงานที่ต้องทำ','บางโอกาสหนักหนามากแต่โดยทั่วๆ ไปกำลังดี','กำลังดี ไม่มากไม่น้อยจนเกินไป','งานน้อยทำให้มีเวลาเหลือน้อย'];
  var STAY = ['ทำต่อในตำแหน่งเดิม','ทำต่อในตำแหน่งอื่น','ไม่ทำต่อ'];

  FORMS['FM-HR-0039'] = { title:'แบบฟอร์มสัมภาษณ์เมื่อลาออกจากงาน', landscape:false, employee:true,
    fields:F([['name','ชื่อพนักงาน'], ['position','ตำแหน่ง'], ['dept','แผนก'], ['div','ฝ่าย'], ['start','วันที่เริ่มงาน','date'],
      ['kind','1. ลักษณะการออกจากงาน','radio',['ลาออก','อื่นๆ']], ['kindOther','อื่นๆ ระบุ'], ['effective','มีผลตั้งแต่วันที่','date'],
      ['reasons','2. ปัจจัยที่มีผลให้ตัดสินใจลาออก','checks',REASONS], ['reasonOther','อื่นๆ ระบุ'], ['reasonDetail','เหตุผลประกอบในแต่ละกรณี','area'],
      ['like','3.1 พึงพอใจอะไรมากที่สุด','area'], ['dislike','3.2 พึงพอใจอะไรน้อยที่สุด','area'], ['work','4. ปริมาณงานที่ได้รับ','radio',WORK]]
      .concat(RELS.map(function(r){ return [r[0], '5. ' + r[1], 'radio', REL]; })).concat([['relNote','5. ความคิดเห็นอื่นๆ']])
      .concat(TOPICS.map(function(t, i){ return ['rate' + i, '6.' + (i + 1) + ' ' + t, 'radio', RATE]; }))
      .concat([['newJob','7. ได้งานใหม่แล้วหรือไม่','radio',['ยังไม่มี','มีแล้ว']], ['newAt','ทำที่'], ['newPos','ตำแหน่ง'], ['welfare','9. สวัสดิการที่ได้รับจากที่ทำงานใหม่','area'], ['suggest','10. ข้อเสนอแนะ','area'], ['stay','11. จะทำงานกับบริษัทต่อหรือไม่','radio',STAY], ['stayWhy','เหตุผลที่ไม่ทำต่อ'], ['feeling','ความในใจเกี่ยวกับบริษัท และอื่นๆ','area']])),
    page:function(d, co, base){
      var c = COMPANY[co], years = '', months = '';
      if(d.start && d.effective){ var a = new Date(d.start), b = new Date(d.effective), m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0); if(m >= 0){ years = String(Math.floor(m / 12)); months = String(m % 12); } }
      var top = '<div class="lh">' + logo(co, base) + '<div><b>' + c.en + '</b><br><b>' + c.hq + '</b><br>' + c.hqAddr + (c.plant ? '<br><b>' + c.plant + '</b><br>' + c.plantAddr : '') + (c.web ? '<br>' + c.web : '') + '</div></div>';
      var ln = function(x){ return '<div class="ln">' + x + '</div>'; };
      var H = function(t){ return '<div class="sec">' + t + '</div>'; };
      var two = function(list, opts){ return '<div class="two">' + opts.map(function(o){ return '<div>' + box(has(list, o)) + ' ' + o + (o === 'อื่นๆ' ? ' ' + E(d.reasonOther) : '') + '</div>'; }).join('') + '</div>'; };
      var write = function(v, n){ var lines = String(v || '').split('\n'), h = ''; for(var i = 0; i < Math.max(n, lines.length); i++) h += '<div class="dline">' + E(lines[i] || '') + '</div>'; return h; };
      var p1 = top + '<h2>แบบฟอร์มสัมภาษณ์เมื่อลาออกจากงาน</h2>'
        + ln('ชื่อพนักงาน' + dot(d.name) + 'ตำแหน่ง' + dot(d.position, '24%') + 'แผนก' + dot(d.dept, '20%'))
        + ln('ฝ่าย' + dot(d.div, '22%') + 'วันที่เริ่มงาน' + dot(d.start ? date(d.start) : '') + 'ระยะเวลาการทำงาน' + dot(years, '7%') + 'ปี' + dot(months, '7%') + 'เดือน')
        + H('1.ลักษณะการออกจากงาน') + '<div class="in">' + ln(box(d.kind === 'ลาออก') + ' ลาออก &emsp;&emsp; ' + box(d.kind === 'อื่นๆ') + ' อื่นๆ ระบุ' + dot(d.kindOther)) + ln('มีผลตั้งแต่วันที่' + dot(d.effective ? date(d.effective) : '')) + '</div>'
        + H('2. ปัจจัยที่มีผลให้ท่านตัดสินใจลาออก (ระบุได้หลายข้อ)') + '<div class="in">' + two(d.reasons, REASONS) + ln(box(!!d.reasonDetail) + ' โปรดระบุเหตุผลประกอบในแต่ละกรณี' + dot(d.reasonDetail)) + '</div>'
        + H('3. ความพึงพอใจ') + '<div class="in">' + ln('3.1 ท่านพึงพอใจอะไรมากที่สุดเกี่ยวกับงานหรือหน่วยงานของท่าน' + dot(d.like)) + '<div class="dline"></div>' + ln('3.2 ท่านพึงพอใจอะไรน้อยที่สุด' + dot(d.dislike)) + '<div class="dline"></div></div>'
        + H('4. ปริมาณงานที่ท่านได้รับ (ปัจจุบัน)') + '<div class="in two">' + WORK.map(function(w){ return '<div>' + box(d.work === w) + ' ' + w + '</div>'; }).join('') + '</div>';
      var p2 = top + H('5. ความสัมพันธ์ระหว่างพนักงานในที่ทำงาน') + '<div class="in">' + RELS.map(function(r){ return '<div class="relrow"><span>' + r[1] + '</span>' + REL.map(function(o){ return '<i>' + box(d[r[0]] === o) + ' ' + o + '</i>'; }).join('') + '</div>'; }).join('') + ln('ความคิดเห็นอื่นๆ' + dot(d.relNote)) + '</div>'
        + H('6. ความคิดเห็นที่มีต่อบริษัท') + '<table class="t rate"><tr><th>เรื่อง</th>' + RATE.map(function(x){ return '<th style="width:9%">' + x + '</th>'; }).join('') + '</tr>'
        + TOPICS.map(function(t, i){ return '<tr><td>' + (i + 1) + '. ' + t + '</td>' + RATE.map(function(x){ return '<td class="c">' + (d['rate' + i] === x ? '✓' : '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'
        + H('7. ท่านออกจากงานที่บริษัทแล้ว ได้งานใหม่แล้วหรือไม่') + '<div class="in">' + ln(box(d.newJob === 'ยังไม่มี') + ' ยังไม่มี') + ln(box(d.newJob === 'มีแล้ว') + ' มีแล้ว ทำที่' + dot(d.newAt) + 'ตำแหน่ง' + dot(d.newPos, '30%')) + '</div>'
        + ln('<b>8.</b> เงินเดือนสุดท้ายก่อนออก' + dot('') + 'เงินเดือนใหม่ที่ได้รับ' + dot(''));
      var p3 = top + H('9. สวัสดิการต่าง ที่ได้รับจากที่ทำงานใหม่') + write(d.welfare, 2)
        + H('10. พนักงาน มีข้อเสนอแนะ / ข้อแนะนำ อะไรในการปรับปรุงสภาพการทำงานภายในหน่วยงานและภายในบริษัท') + write(d.suggest, 2)
        + H('11. ท่านจะทำงานกับบริษัทต่อหรือไม่ ถ้าสิ่งต่างๆ ได้รับการปรับปรุงจนเป็นที่น่าพอใจ') + '<div class="in">' + ln(box(d.stay === STAY[0]) + ' ' + STAY[0] + ' &emsp;&emsp; ' + box(d.stay === STAY[1]) + ' ' + STAY[1]) + ln(box(d.stay === STAY[2]) + ' ไม่ทำต่อ (โปรดระบุเหตุผล)' + dot(d.stayWhy)) + '</div>'
        + '<p class="note">สำหรับข้อมูลการสัมภาษณ์ผู้ออกจากงานในครั้งนี้ แผนกทรัพยากรบุคคลจะได้นำข้อมูลดังกล่าวมาปรึกษาหารือ เพื่อปรับปรุงแก้ไขให้เหมาะสมกับความต้องการของพนักงานและความสามารถขององค์กรต่อไป ขอขอบคุณในความร่วมมือเป็นอย่างดีของท่าน มา ณ โอกาสนี้</p>'
        + '<div class="sg">ลงชื่อ.....................................................ผู้กรอกแบบ<br>(...................................................................)<br>............/ ................../ ............</div>'
        + '<div>กรอบนี้ให้ระบายความในใจเกี่ยวกับ บริษัท และอื่นๆ</div>' + write(d.feeling, 3)
        + '<div class="tips"><b>ข้อแนะนำ</b><ol><li>เอกสารแนบท้ายใบลาออก ต้องส่งพร้อมกับใบลาออกที่อนุมัติโดยสังต้นสังกัด ทุกครั้ง</li><li>เอกสารดังกล่าวเป็นส่วนหนึ่งที่ ทางบริษัทฯ อยากรับทราบข้อเท็จจริง เพื่อจะนำไปปรับปรุงในอนาคต</li><li>ข้อความในเอกสารดังกล่าว ไม่มีผลกระทบใด ๆ กับพนักงาน</li></ol></div>';
      var ft = footer('FM-HR-0039', '31/1/2026');
      return '<div class="exit">' + [p1, p2, p3].map(function(p){ return '<div class="sheet">' + p + ft + '</div>'; }).join('') + '</div>';
    } };

  /* ---------- ชุดที่ 2 ---------- */
  function lhead(co, base){ var c = COMPANY[co]; return '<div class="lh">' + logo(co, base) + '<div><b>' + c.en + '</b><br><b>' + c.hq + '</b><br>' + c.hqAddr + (c.plant ? '<br><b>' + c.plant + '</b><br>' + c.plantAddr : '') + '</div></div>'; }
  function sheets(list, ft){ return '<div class="exit">' + list.map(function(p){ return '<div class="sheet">' + p + ft + '</div>'; }).join('') + '</div>'; }
  function dmy(v){ var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '/' + m[2] + '/' + (+m[1] + 543) : E(v); }
  function tick(on, label){ return box(on) + ' ' + label; }

  var QUIT = ['ค่าตอบแทน / สวัสดิการ','ความก้าวหน้าในสายอาชีพ','ลักษณะงาน / ปริมาณงาน','ความสัมพันธ์กับหัวหน้างาน','ความสัมพันธ์กับเพื่อนร่วมงาน','วัฒนธรรมองค์กร','ความสมดุลชีวิตและการทำงาน','ปัญหาสุขภาพ / ครอบครัว','การเดินทาง / ย้ายที่อยู่'];
  var ASSETS = ['บัตรพนักงาน / คีย์การ์ด','คอมพิวเตอร์ / โน้ตบุ๊ก','โทรศัพท์ / ซิมของบริษัท','กุญแจ / ตู้เก็บเอกสาร','เครื่องแบบพนักงาน','บัตรเครดิต / บัตรน้ำมัน','เอกสารและข้อมูลความลับ','ยานพาหนะของบริษัท','อุปกรณ์อื่น ๆ (ระบุ)','ข้อมูล Email / ระบบ IT และอื่นๆ','ข้อมูล Cloud / AI Tools และอื่นๆ','โอนไฟล์งานเข้าระบบส่วนกลาง'];

  FORMS['FM-HR-0005'] = { title:'ใบลาออก', employee:true,
    fields:F([['name','ชื่อ-นามสกุล'], ['code','รหัสพนักงาน'], ['position','ตำแหน่งงาน'], ['dept','ฝ่าย / แผนก'], ['boss','ผู้บังคับบัญชา'], ['start','วันที่เริ่มงาน','date'],
      ['filed','วันที่ยื่นใบลาออก','date'], ['lastDay','วันสุดท้ายที่ปฏิบัติงาน','date'], ['effective','วันที่มีผลพ้นสภาพ','date'], ['result','ผลการตรวจสอบ'],
      ['reasons','เหตุผลการลาออก','checks',QUIT], ['reasonDetail','อื่น ๆ / เหตุผลเพิ่มเติม','area'],
      ['to','ผู้รับมอบงาน'], ['toPos','ตำแหน่ง (ผู้รับมอบ)'], ['toDate','วันที่นัดส่งมอบงาน','date'], ['assets','ทรัพย์สินที่ต้องคืน','checks',ASSETS],
      ['checker','ผู้ตรวจรับทรัพย์สิน'], ['checkDate','วันที่ตรวจรับ','date'], ['note','หมายเหตุ']]),
    page:function(d, co, base){
      var age = '', notice = '';
      if(d.start && d.effective){ var a = new Date(d.start), b = new Date(d.effective), m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0); if(m >= 0) age = Math.floor(m / 12) + ' ปี ' + (m % 12) + ' เดือน'; }
      if(d.filed && d.effective){ var n = Math.round((new Date(d.effective) - new Date(d.filed)) / 864e5); if(n >= 0) notice = String(n); }
      var sec = function(t){ return '<tr><th class="band" colspan="12">' + t + '</th></tr>'; };
      var cell = function(label, v, ls, vs){ return '<td class="lb" colspan="' + ls + '">' + label + '</td><td colspan="' + vs + '">' + E(v) + '</td>'; };
      var grid3 = function(list, chosen){ var h = ''; for(var i = 0; i < list.length; i += 3) h += '<tr>' + list.slice(i, i + 3).map(function(o){ return '<td colspan="4">' + tick(has(chosen, o), o) + '</td>'; }).join('') + '</tr>'; return h; };
      var dots = function(v, n){ var l = String(v || '').split('\n'), h = ''; for(var i = 0; i < Math.max(n, l.length); i++) h += '<div class="dline">' + E(l[i] || '') + '</div>'; return h; };
      var cols = '<colgroup>' + new Array(13).join('<col style="width:8.33%">') + '</colgroup>';
      var p1 = lhead(co, base) + '<table class="t res">' + cols
        + '<tr><th class="band big" colspan="12">ใบลาออก<br>(EMPLOYEE RESIGNATION)</th></tr>'
        + '<tr><td colspan="12" class="red"><b>คำชี้แจง:</b><br>พนักงานต้องยื่นแบบฟอร์มนี้ต่อผู้บังคับบัญชาล่วงหน้าไม่น้อยกว่า 30 วัน หรือตามที่ระบุในสัญญาจ้าง (อ้างอิง พ.ร.บ.คุ้มครองแรงงาน พ.ศ. 2541 มาตรา 17)</td></tr>'
        + sec('ส่วนที่ 1 : ข้อมูลพนักงาน (Employee Information)')
        + '<tr>' + cell('ชื่อ-นามสกุล', d.name, 2, 6) + cell('รหัสพนักงาน', d.code, 2, 2) + '</tr><tr>' + cell('ตำแหน่งงาน', d.position, 2, 4) + cell('ฝ่าย / แผนก', d.dept, 2, 4) + '</tr><tr>' + cell('ผู้บังคับบัญชา', d.boss, 2, 4) + cell('วันที่เริ่มงาน', dmy(d.start), 2, 4) + '</tr>'
        + sec('ส่วนที่ 2 : รายละเอียดการลาออก (Resignation Details)')
        + '<tr>' + cell('วันที่ยื่นใบลาออก', dmy(d.filed), 2, 2) + cell('วันสุดท้ายที่ปฏิบัติงาน', dmy(d.lastDay), 2, 2) + cell('วันที่มีผลพ้นสภาพ', dmy(d.effective), 2, 2) + '</tr><tr>' + cell('อายุงานรวม', age, 2, 2) + cell('แจ้งล่วงหน้า (วัน)', notice, 2, 2) + cell('ผลการตรวจสอบ', d.result, 2, 2) + '</tr>'
        + sec('ส่วนที่ 3 : เหตุผลการลาออก (เลือกได้มากกว่า 1 ข้อ)') + grid3(QUIT, d.reasons)
        + '<tr><td colspan="12">' + tick(!!d.reasonDetail, 'อื่น ๆ โปรดระบุรายละเอียด / เหตุผลเพิ่มเติม:') + dots(d.reasonDetail, 3) + '</td></tr>'
        + sec('ส่วนที่ 4 : การส่งมอบงานและการคืนทรัพย์สินของบริษัท (Handover & Clearance)')
        + '<tr>' + cell('ผู้รับมอบงาน', d.to, 2, 2) + cell('ตำแหน่ง', d.toPos, 2, 2) + cell('วันที่นัดส่งมอบงาน', dmy(d.toDate), 2, 2) + '</tr>' + grid3(ASSETS, d.assets)
        + '<tr>' + cell('ผู้ตรวจรับทรัพย์สิน', d.checker, 2, 2) + cell('วันที่ตรวจรับ', dmy(d.checkDate), 2, 3) + cell('หมายเหตุ', d.note, 1, 2) + '</tr></table>';
      var sg = function(role){ return '<td colspan="6" class="c sig">ลงชื่อ .........................................................<br>(.............................................................................)<br>' + role + ' วันที่ ............../.........................../...............</td>'; };
      var p2 = lhead(co, base) + '<table class="t res">' + cols + sec('ส่วนที่ 5 : ข้อตกลงและคำรับรองของพนักงาน')
        + ['ข้าพเจ้าขอลาออกด้วยความสมัครใจ มิได้ถูกบังคับหรือชักจูง และรับรองว่าข้อมูลทั้งหมดข้างต้นเป็นความจริงทุกประการ',
           'ข้าพเจ้าจะรักษาความลับทางการค้า ข้อมูลลูกค้า ข้อมูลส่วนบุคคล และทรัพย์สินทางปัญญาของบริษัทต่อไปแม้พ้นสภาพการเป็นพนักงานแล้ว และจะไม่ชักชวนพนักงานหรือลูกค้าของบริษัทตามเงื่อนไขที่ระบุไว้ในสัญญาจ้าง',
           'ข้าพเจ้ารับทราบว่าบริษัทจะเก็บรักษาข้อมูลส่วนบุคคลเท่าที่จำเป็นตามระยะเวลาที่กฎหมายกำหนด ตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) และยินยอมให้บริษัทติดต่อเพื่อยืนยันประวัติการทำงานตามที่ข้าพเจ้าร้องขอ'].map(function(t){ return '<tr><td colspan="12">' + tick(false, t) + '</td></tr>'; }).join('')
        + sec('ส่วนที่ 6 : การลงนาม (ลายมือชื่อ หรือ ลายมือชื่ออิเล็กทรอนิกส์ที่บริษัทรับรอง)')
        + '<tr>' + sg('พนักงานผู้ขอลาออก') + sg('ผู้จัดการฝ่าย / ต้นสังกัด') + '</tr><tr>' + sg('ฝ่ายทรัพยากรบุคคล') + sg('ผู้มีอำนาจอนุมัติ') + '</tr>'
        + sec('สำหรับเจ้าหน้าที่ฝ่ายทรัพยากรมนุษย์ (HR Use Only)')
        + '<tr>' + cell('วันที่รับเอกสาร', '', 2, 2) + cell('เลขที่บันทึก', '', 2, 2) + cell('สถานะการอนุมัติ', '', 2, 2) + '</tr><tr><td colspan="12">■ นัดหมาย Exit Interview วันที่ ............../.........................../...............</td></tr>'
        + '<tr><td class="lb" colspan="2">ผลการพิจารณาอนุมัติ</td><td colspan="4">' + tick(false, 'อนุมัติการลาออก') + '</td><td colspan="6">' + tick(false, 'ไม่อนุมัติ (ระบุ: ................................................)') + '</td></tr>'
        + '<tr><td class="lb" colspan="2">การทำ Exit Interview</td><td colspan="4">' + tick(false, 'สัมภาษณ์แล้ว') + '<br>วันที่ ........./...................../............<br>' + tick(false, 'พนักงานปฏิเสธเข้าสัมภาษณ์') + '</td><td class="lb" colspan="2">ลงชื่อ HR<br>ผู้ประมวลผล</td><td class="c sig" colspan="4">(..........................................................)</td></tr>'
        + sec('บันทึก ข้อเสนอแนะ และการสรุปภาระงาน/บัญชีเพิ่มเติม (Notes & Remarks)')
        + '<tr><td colspan="12">ระบุผู้บันทึก: ' + tick(false, 'พนักงาน') + ' ' + tick(false, 'ผู้บังคับบัญชา / HR') + ' ' + tick(false, 'ฝ่ายบัญชี / การเงิน') + '<br>บันทึกเพิ่มเติม:' + dots('', 5) + '</td></tr></table>'
        + '<div class="c"><i>เอกสารนี้เป็นเอกสารควบคุมภายใน จัดเก็บและทำลายตามนโยบายคุ้มครองข้อมูลส่วนบุคคล (PDPA Retention Policy)</i></div>';
      return sheets([p1, p2], footer('FM-HR-0005', '14/8/2026', '03'));
    } };

  var NEED = ['เป็นตำแหน่งทดแทน','เป็นตำแหน่งพนักงานประจำที่ขอเพิ่ม','เป็นตำแหน่งชั่วคราว'];
  FORMS['FM-HR-0006'] = { title:'แบบฟอร์มขออัตรากำลัง',
    fields:F([['dept','ฝ่าย'], ['needDate','วันที่ต้องการ','date'], ['position','ตำแหน่งที่ต้องการ'], ['place','สถานที่ทำงาน'], ['level','ระดับตำแหน่ง'], ['reportTo','รายงานโดยตรงต่อ'], ['count','จำนวนที่ต้องการ'],
      ['kind','ประเภทการขอ','checks',NEED], ['replaceWho','ทดแทนใคร'], ['leaveDate','วันที่พ้นหน้าที่','date'], ['years','ชั่วคราว (ปี)'], ['months','ชั่วคราว (เดือน)'], ['duty','หน้าที่รับผิดชอบโดยย่อ','area'],
      ['transfer','โอนย้าย/แต่งตั้งจากภายในได้หรือไม่','radio',['ไม่ได้','ได้']], ['transferName','ระบุชื่อพนักงาน'], ['edu','วุฒิการศึกษาขั้นต่ำ'], ['major','สาขาวิชา'], ['age','อายุ (ปี)'], ['expField','ประสบการณ์ที่จำเป็นด้าน'], ['skills','ความสามารถและคุณสมบัติพิเศษ','area'],
      ['requester','ผู้ขอ'], ['requesterPos','ตำแหน่งผู้ขอ'], ['plan','ความเห็น HR: แผนอัตรากำลังคน','radio',['มีในแผนอัตรากำลังคน','ไม่มีในแผนอัตรากำลังคน']], ['hrNote','ความเห็นเพิ่มเติม (HR)','area'],
      ['md','คำสั่งกรรมการผู้จัดการ','radio',['อนุมัติ','ไม่อนุมัติ']], ['mdWhy','ไม่อนุมัติเพราะ']]),
    page:function(d, co, base){
      var u = function(v, w){ return '<span class="ul" style="' + (w ? 'width:' + w : 'flex:1') + '">' + N(v) + '</span>'; };
      var ln = function(x){ return '<div class="ln">' + x + '</div>'; };
      var half = function(a, b){ return '<div class="split"><div>' + a + '</div><div>' + b + '</div></div>'; };
      var lab = function(t, v){ return ln('<span style="width:33%">' + t + '</span>' + u(v)); };
      var sig = function(role){ return ln('ลงชื่อ' + u('') + role) + ln('&emsp;&emsp;วันที่' + u('', '55%')); };
      return '<div class="req"><table class="t hd"><tr><td class="c" style="width:19%">รหัสแบบฟอร์ม<br>FM-HR-0006</td><td class="tt">แบบฟอร์มขออัตรากำลัง</td><td style="width:23%">เริ่มใช้วันที่ :<br>ครั้งที่ปรับปรุง :<br>วันที่ปรับปรุง :</td></tr></table>'
        + half(lab('ฝ่าย', d.dept) + lab('ตำแหน่งที่ต้องการ', d.position) + lab('ระดับตำแหน่ง', d.level) + lab('จำนวนที่ต้องการ', d.count), lab('วันที่ต้องการ', d.needDate ? date(d.needDate) : '') + lab('สถานที่ทำงาน', d.place) + lab('รายงานโดยตรงต่อ', d.reportTo) + lab('ช่วงเงินเดือน', ''))
        + '<div class="frame fp">' + ln(tick(has(d.kind, NEED[0]), 'เป็นตำแหน่งทดแทน (ระบุ ทดแทนใคร)') + u(d.replaceWho) + 'วันที่พ้นหน้าที่' + u(d.leaveDate ? date(d.leaveDate) : '', '22%')) + ln(tick(has(d.kind, NEED[1]), NEED[1]) + ' &emsp; ' + tick(has(d.kind, NEED[2]), NEED[2]) + u(d.years, '10%') + 'ปี' + u(d.months, '10%') + 'เดือน') + ln('ระบุหน้าที่รับผิดชอบโดยย่อ') + ruled(d.duty, 2) + '</div>'
        + '<div class="frame fp">ตำแหน่งนี้สามารถโอนย้าย หรือแต่งตั้งจากพนักงานภายในบริษัทหรือไม่' + ln(tick(d.transfer === 'ไม่ได้', 'ไม่ได้') + ' &emsp;&emsp; ' + tick(d.transfer === 'ได้', 'ได้ ระบุชื่อพนักงาน') + u(d.transferName)) + '</div>'
        + half(ln('วุฒิการศึกษาขั้นต่ำ' + u(d.edu)) + ln('สาขาวิชา' + u(d.major)), ln('อายุ' + u(d.age, '18%') + 'ปี &emsp; ประสบการณ์ที่จำเป็นด้าน' + u('')) + ln(u(d.expField)))
        + '<div class="frame fp">ความสามารถและคุณสมบัติพิเศษ : (ภาษาต่างประเทศ, ทำงานเป็นกะได้, มียานพาหนะส่วนตัว, ทำงานต่างจังหวัดได้)' + ruled(d.skills, 2) + '</div>'
        + '<div class="frame fp">' + ln('<br>ลงชื่อ' + u(d.requester) + 'ผู้ขอ &emsp; ตำแหน่ง' + u(d.requesterPos) + 'วันที่' + u('', '14%')) + '</div>'
        + '<div class="frame c">พิจารณาและอนุมัติโดยผู้บังคับบัญชาตามสายงาน</div>'
        + half('<br>' + sig('ผู้จัดการฝ่าย'), '<br>' + sig('ผู้อำนวยการฝ่าย'))
        + half('ความเห็นฝ่ายทรัพยากรบุคคล' + ln(tick(d.plan === 'มีในแผนอัตรากำลังคน', 'มีในแผนอัตรากำลังคน') + ' ' + tick(d.plan === 'ไม่มีในแผนอัตรากำลังคน', 'ไม่มีในแผนอัตรากำลังคน')) + lab('ช่วงเงินเดือน', '') + ln('ความเห็นเพิ่มเติม') + ruled(d.hrNote, 2) + '<br>' + sig('ผู้จัดการฝ่าย'),
               'คำสั่งของกรรมการผู้จัดการ' + ln(tick(d.md === 'อนุมัติ', 'อนุมัติ')) + ln(tick(d.md === 'ไม่อนุมัติ', 'ไม่อนุมัติ เพราะ') + u(d.mdWhy)) + ruled('', 3) + '<br>' + sig('กรรมการผู้จัดการ')) + '</div>';
    } };

  var ORIENT_L = ['ประวัติความเป็นมาของบริษัทฯ (โดยย่อ)','นโยบายหลักของบริษัทฯ / การดำเนินกิจการของบริษัทฯ','วิสัยทัศน์ / พันธกิจ','เงื่อนไขระยะเวลาทดลองงาน / สัญญาจ้าง','การประเมินผลการปฏิบัติงาน','การอบรมของแผนกในงาน JOB DESCRIPTION','ระเบียบข้อบังคับในการทำงาน','วินัยและโทษทางวินัย','การแนะนำให้รู้จักผู้บังคับบัญชาและพนักงานในสายงานต่าง ๆ'];
  var ORIENT_R = ['สวัสดิการ','อบรม GMP','อบรม HALAL','การแต่งกายส่วนบุคคล','กิจกรรม 5 ส.','การรักษาความลับในหน้าที่ ที่ปฏิบัติงาน','การล้างมือ 7 ขั้นตอน','สวัสดิการต่าง ๆ'];
  var ORIENT_DOCS = ['หนังสือสัญญาจ้าง','กฎระเบียบบริษัทฯ','ใบกำหนดหน้าที่งาน','คู่มือปฐมนิเทศพนักงาน','อื่น ๆ'];
  FORMS['FM-HR-0009'] = { title:'แบบฟอร์มการปฐมนิเทศพนักงานใหม่', employee:true,
    fields:F([['name','ชื่อผู้เข้ารับการปฐมนิเทศ'], ['position','ตำแหน่ง'], ['div','ฝ่าย'], ['dept','แผนก'], ['date','วันที่','date'],
      ['items','หัวข้อที่ปฐมนิเทศแล้ว','checks',ORIENT_L.concat(ORIENT_R)], ['docs','เอกสารที่ให้รับทราบ','checks',ORIENT_DOCS], ['docOther','อื่น ๆ ระบุ'], ['trainer','ชื่อผู้ปฐมนิเทศ']]),
    page:function(d, co, base){
      var rows = ORIENT_L.map(function(l, i){
        var r = ORIENT_R[i];
        return '<tr><td class="c">' + box(has(d.items, l)) + '</td>' + (r ? '<td>' + l + '</td><td class="c">' + box(has(d.items, r)) + '</td><td>' + r + '</td>' : '<td colspan="3">' + l + '</td>') + '</tr>';
      }).join('');
      var doc = function(o){ return '<div>' + tick(has(d.docs, o), o) + (o === 'อื่น ๆ' ? ' ' + dot(d.docOther, '70%') : '') + '</div>'; };
      var sg = function(t, n){ return '<div class="c"><div style="text-align:left">' + t + '</div><br><br>.........................................................<br>(' + (E(n) || '................................................................') + ')<br>............/............./.............</div>'; };
      var p = lhead(co, base) + '<h2>แบบฟอร์มการปฐมนิเทศพนักงานใหม่</h2>'
        + '<div class="ln">ชื่อผู้เข้ารับการปฐมนิเทศ' + dot(d.name) + 'ตำแหน่ง' + dot(d.position, '28%') + '</div>'
        + '<div class="ln">ฝ่าย' + dot(d.div) + 'แผนก' + dot(d.dept) + 'วันที่' + dot(d.date ? date(d.date) : '', '28%') + '</div><br>'
        + '<table class="t orient"><colgroup><col style="width:8.5%"><col style="width:43%"><col style="width:7.5%"><col style="width:41%"></colgroup><tr><th><b>ลำดับ</b></th><th><b>รายละเอียดการปฐมนิเทศ</b></th><th><b>ลำดับ</b></th><th><b>รายละเอียดการปฐมนิเทศ</b></th></tr>' + rows + '</table>'
        + '<div class="frame fp">เอกสารที่ให้ผู้สมัครรับทราบ<div class="two" style="margin:4mm 0 4mm 14mm">' + ORIENT_DOCS.map(doc).join('') + '</div><p class="c">ข้าพเจ้ารับทราบและเข้าใจข้อความทั้งหมดที่ได้รับการปฐมนิเทศและได้ลงลายมือชื่อในเอกสารดังกล่าวข้างต้น เรียบร้อยแล้ว</p><div class="two">' + sg('ผู้ปฐมนิเทศ', d.trainer) + sg('ผู้เข้ารับการปฐมนิเทศ', d.name) + '</div></div>';
      return sheets([p], footer('FM-HR-0009', '15/01/2024', '01'));
    } };

  FORMS['FM-HR-0027'] = { title:'หนังสือเตือน', employee:true,
    fields:F([['place','เขียนที่'], ['date','วันที่','date'], ['name','เรียน (ชื่อพนักงาน)'], ['position','ตำแหน่ง'], ['facts','1. ข้อเท็จจริงและพฤติการณ์ของการกระทำผิด','area'],
      ['warner','ผู้ตักเตือน'], ['witness1','พยาน คนที่ 1'], ['witness2','พยาน คนที่ 2']]),
    page:function(d, co, base){
      var lines = String(d.facts || '').split('\n'), facts = '';
      for(var i = 0; i < Math.max(12, lines.length); i++) facts += '<div class="dline" style="min-height:5.9mm">' + E(lines[i] || '') + '</div>';
      var sg = function(role, n, paren){ return '<div class="c">ลงชื่อ......................................................' + role + (paren ? '<br>( ' + (E(n) || '.................................................................') + ' )' : (n ? '<br>' + E(n) : '')) + '<br>........../........../..........</div>'; };
      var p = lhead(co, base) + '<h2>หนังสือเตือน</h2>'
        + '<div class="ln" style="margin-left:52%">เขียนที่' + dot(d.place) + '</div><div class="ln" style="margin-left:66%">วันที่' + dot(d.date ? date(d.date) : '') + '</div>'
        + '<div class="ln">เรียน' + dot(d.name, '45%') + '</div><p>เรื่อง การตักเตือนการกระทำผิดเป็นหนังสือ</p>'
        + '<p class="note">ตามที่ท่านได้ทำงานกับบริษัทฯ ในตำแหน่ง' + dot(d.position, '45%') + ' เนื่องจากท่านได้กระทำความผิดตามระเบียบข้อบังคับเกี่ยวกับการทำงานของบริษัทฯ ซึ่งบริษัทฯ ได้สอบสวนความผิดของท่านแล้ว ปรากฏว่าท่านได้กระทำความผิด ดังนี้</p>'
        + '<p class="note">1. ข้อเท็จจริงและพฤติการณ์ของการกระทำผิด</p>' + facts
        + '<p class="note">2. บริษัทฯ ได้พิจารณาความผิดของท่านทั้งหมดแล้ว จึงเห็นสมควรลงโทษตักเตือนท่านเป็นหนังสือ หากท่านได้กระทำความผิดซ้ำอีกภายใน 1 ปีนับแต่วันที่กระทำความผิดครั้งนี้ บริษัทฯ จะพิจารณาลงโทษเลิกจ้างท่านโดยไม่จ่ายค่าชดเชย และค่าเสียหายใดๆ ทั้งสิ้น</p>'
        + '<p class="note">จึงแจ้งมาเพื่อทราบและถือปฏิบัติโดยเคร่งครัด</p><br><div class="two">' + sg('ผู้ตักเตือน', d.warner, true) + sg('ผู้ถูกตักเตือน', d.name, true) + '</div><br><br><div class="two">' + sg('พยาน', d.witness1) + sg('พยาน', d.witness2) + '</div>';
      return sheets([p], footer('FM-HR-0027', '31/1/2026', '02'));
    } };

  var KIT = [
    ['HR', 'หมวด 1 : Human Resource Department', ['กุญแจ Locker/โต๊ะ','กุญแจห้อง/อาคาร','บัตรพนักงาน','เครื่องแบบ/ยูนิฟอร์ม','บัตรประกันกลุ่ม','โทรศัพท์','ซิมการ์ด','นามบัตร / นามบัตร Electronic','บัตรน้ำมัน Fleet Card','','อื่นๆ']],
    ['IT', 'หมวด 2 : Information Technology', ['Computer PC','Computer Notebook','Mouse','Keyboard','จอ Monitor','External Harddisk','Email','IP Phone','อื่นๆ']],
    ['บัญชี', 'หมวด 3 : Accounting And Financial', ['เงินทดรองจ่าย','เงินสดย่อย','อื่นๆ']]
  ];
  var KIT_OPTS = [''].concat([].concat.apply([], KIT.map(function(g){ return g[2].filter(Boolean).map(function(x){ return g[0] + ': ' + x; }); })));
  FORMS['FM-HR-0036'] = { title:'แบบฟอร์มบันทึกการ เบิก/ยืม-เคลียร์/คืน ทรัพย์สินบริษัทฯ', landscape:true, employee:true,
    fields:F([['code','รหัสพนักงาน'], ['name','ผู้เบิก/ยืม'], ['dept','แผนก/ฝ่าย'], ['position','ตำแหน่ง'], ['start','วันที่เริ่มงาน','date'], ['fund','กองทุนสำรองเลี้ยงชีพ','radio',['ถอนกองทุน','คงเงินไว้ในกองทุน']]]),
    table:{ min:0, cols:[['item','รายการ', KIT_OPTS], ['other','อื่นๆ ระบุ'], ['qty','จำนวน'], ['asset','รหัสทรัพย์สิน'], ['date','วันที่เบิก','date'], ['by','ผู้รับ'], ['chk','ตรวจสอบสภาพ (เบิก)'], ['rdate','วันที่คืน','date'], ['rby','ผู้รับคืน'], ['rchk','ตรวจสอบสภาพ (คืน)'], ['amt','ต้องหักชดใช้ / หมายเหตุ']] },
    page:function(d, co, base){
      var W = [3, 17.5, 6, 10, 7, 9, 10, 7, 9, 9, 12.5];
      var cols = '<colgroup>' + W.map(function(w){ return '<col style="width:' + w + '%">'; }).join('') + '</colgroup>';
      var keys = ['qty','asset','date','by','chk','rdate','rby','rchk','amt'];
      var body = KIT.map(function(g, gi){
        var last = gi === 2;
        var h = '<tr><td colspan="11" class="band">' + g[1] + '</td></tr><tr><th rowspan="2">ลำดับ</th><th rowspan="2">รายการทรัพย์สิน/อุปกรณ์</th><th rowspan="2">จำนวน</th><th>รหัสทรัพย์สิน</th><th colspan="2">เบิก/ยืม</th><th rowspan="2">' + (last ? 'บันทึกเพิ่มเติม' : 'บันทึกตรวจสอบสภาพ') + '</th><th colspan="2">เคลียร์/คืน</th><th rowspan="2">' + (last ? 'บันทึกเพิ่มเติม' : 'บันทึกตรวจสอบสภาพ') + '</th><th rowspan="2">' + (last ? 'หมายเหตุ' : 'จำนวนเงินที่ต้องหักชดใช้คืน') + '</th></tr><tr><th>(ถ้ามี)</th><th>วันที่</th><th>ผู้รับ</th><th>วันที่</th><th>ผู้รับคืน</th></tr>';
        h += g[2].map(function(name, i){
          var r = (d.rows || []).filter(function(x){ return name && x.item === g[0] + ': ' + name; })[0] || {};
          var label = name === 'อื่นๆ' ? 'อื่นๆ ระบุ ' + (E(r.other) || '.....................................') : E(name);
          return '<tr><td class="c">' + (i + 1) + '</td><td>' + label + '</td>' + keys.map(function(k){ return '<td class="c">' + (k === 'date' || k === 'rdate' ? (r[k] ? dmy(r[k]) : '') : E(r[k])) + '</td>'; }).join('') + '</tr>';
        }).join('');
        if(!gi) h += '<tr><td class="c">13</td><td colspan="10">กองทุนในกรณีที่ท่านเป็นสมาชิกกองทุนสำรองเลี้ยงชีพ ท่านมีความประสงค์จะ &emsp; ' + tick(d.fund === 'ถอนกองทุน', 'ถอนกองทุน') + ' &emsp; ' + tick(d.fund === 'คงเงินไว้ในกองทุน', 'คงเงินไว้ในกองทุนแจ้งความประสงค์ต่อ HR') + '</td></tr>';
        return h;
      }).join('');
      var f = function(l, v){ return '<span>' + l + ' <b>' + E(v) + '</b></span>'; };
      return '<table class="t kit">' + cols + '<tr><td colspan="2">' + logo(co, base) + '</td><td colspan="9"><div class="c" style="font-size:10pt">แบบฟอร์มบันทึกการ เบิก/ยืม-เคลียร์/คืน ทรัพย์สินบริษัทฯ</div><div class="who">' + f('รหัสพนักงาน', d.code) + f('ผู้เบิก/ยืม', d.name) + f('แผนก/ฝ่าย', d.dept) + f('ตำแหน่ง', d.position) + f('วันที่เริ่มงาน', d.start ? date(d.start) : '') + '</div></td></tr>' + body + '</table>'
        + '<div class="s">*หากทรัพย์สินมีการชำรุด สูญหาย หรือมีหนี้คงค้างที่เกี่ยวข้อง ทางพนักงานยินยอมให้ดำเนินการหักค่าใช้จ่ายที่เกิดจากเงินเดือนพนักงานของรอบเงินเดือนสุดท้ายที่พนักงานปฏิบัติงานตามมูลค่าทางบัญชีที่บริษัทกำหนด</div>' + footer('FM–HR–0036');
    } };

  function sign3line(titles){ return '<table class="t appr"><tr>' + titles.map(function(t){ return '<th>' + t + '</th>'; }).join('') + '</tr><tr class="sp">' + titles.map(function(){ return '<td>(......................................................)<br>วันที่ .....................................</td>'; }).join('') + '</tr></table>'; }

  FORMS['FM-HR-0038'] = { title:'ใบส่งมอบงาน', landscape:true, employee:true,
    fields:F([['name','ชื่อพนักงาน'], ['code','รหัสพนักงาน'], ['dept','แผนก/ฝ่าย'], ['lastDay','ปฏิบัติงานวันสุดท้ายวันที่','date'], ['to','มอบหมายงานให้แก่พนักงานชื่อ'], ['toDept','แผนก/ฝ่าย (ผู้รับมอบ)']]),
    table:{ min:16, cols:[['task','งาน'], ['detail','รายละเอียดงาน'], ['todo','สิ่งที่ต้องดำเนินการ'], ['how','วิธีปฏิบัติงาน']] },
    page:function(d, co, base){
      var u = function(v){ return '<span class="ul">' + E(v) + '</span>'; };
      var rows = rowsOf(d.rows, 16).map(function(r, i){ return '<tr class="r"><td class="c">' + (r.task || r.detail || r.todo || r.how ? i + 1 : '') + '</td><td>' + E(r.task) + '</td><td>' + E(r.detail) + '</td><td>' + E(r.todo) + '</td><td>' + E(r.how) + '</td><td></td><td></td></tr>'; }).join('');
      return '<table class="t hd">' + head(co, base, 'ใบส่งมอบงาน', '18%') + '</table>'
        + '<div class="emp" style="padding:4mm 0 3mm">ชื่อพนักงาน' + u(d.name) + 'รหัสพนักงาน' + u(d.code) + 'แผนก/ฝ่าย' + u(d.dept) + 'ปฏิบัติงานวันสุดท้ายวันที่' + u(d.lastDay ? date(d.lastDay) : '') + 'มอบหมายงานให้แก่พนักงานชื่อ' + u(d.to) + 'แผนก/ฝ่าย' + u(d.toDept) + '</div>'
        + '<table class="t grid ho"><colgroup><col style="width:3.5%"><col style="width:15%"><col style="width:27%"><col style="width:19%"><col style="width:19.5%"><col style="width:8%"><col style="width:8%"></colgroup><tr><th>ลำดับ</th><th>งาน</th><th>รายละเอียดงาน</th><th>สิ่งที่ต้องดำเนินการ</th><th>วิธีปฏิบัติงาน</th><th>ผู้ส่งมอบ</th><th>ผู้รับมอบ</th></tr>' + rows + '</table>'
        + '<div class="s">*หากพนักงานไม่ดำเนินการส่งมอบงานก่อนวันที่ปฏิบัติงานวันสุดท้าย ทางบริษัทฯ จะสงวนสิทธิ์ในการจ่ายเงินเดือนจนกว่าพนักงานจะดำเนินการส่งมอบงานให้เป็นที่เรียบร้อย</div>'
        + '<div style="width:72%">' + sign3line(['ผู้ส่งมอบ', 'ผู้บังคับบัญชา', 'ผู้รับมอบงาน']) + '</div>' + footer('FM–HR–0038');
    } };

  FORMS['FM-HR-0042'] = { title:'แบบฟอร์มสำรวจความต้องการในการฝึกอบรม',
    fields:F([['q1','1. ปัญหาในการทำงานของหน่วยงาน','area'], ['q2','2. จุดอ่อนของพนักงาน (บรรทัดละข้อ ไม่เกิน 5)','area'], ['q3','3. ลำดับความสำคัญและเร่งด่วน','area'], ['q4','4. สิ่งที่ควรเรียนรู้เพิ่มเติมในปีนี้','area'], ['q5','5. เรื่องที่ต้องการให้ช่วยเหลือ','area'], ['signer1','ชื่อผู้จัดการฝ่าย'], ['signer2','ชื่อผู้จัดการฝ่ายทรัพยากรบุคคล']]),
    page:function(d, co, base){
      var q2 = String(d.q2 || '').split('\n');
      var sg = function(n){ return '<td>ลงชื่อ ______________________<br>( ' + (E(n) || '&emsp;'.repeat(12)) + ' )</td>'; };
      return '<div class="boxed"><table class="t hd">' + head(co, base, 'แบบฟอร์มสำรวจความต้องการในการฝึกอบรม', '20%') + '</table><div class="pad">'
        + '<div class="q">1. การทำงานของหน่วยงานท่านมีปัญหาเรื่องใดบ้าง</div>' + ruled(d.q1, 3)
        + '<div class="q">2. จากปัญหาดังกล่าวในส่วนที่เกี่ยวข้องกับความรู้ความสามารถและทักษะของพนักงานในหน่วยงานของท่าน ท่านคิดว่าพนักงานในหน่วยงานของท่านยังมีจุดอ่อนในเรื่องใด</div>' + [0, 1, 2, 3, 4].map(function(i){ return '<div class="ln">2.' + (i + 1) + '<span class="ul" style="flex:1">' + E(q2[i]) + '</span></div>'; }).join('')
        + '<div class="q">3. จากข้อที่ 2 โปรดเรียงลำดับความสำคัญ และเร่งด่วนของสิ่งที่ต้องการให้พนักงาน เพื่อให้สามารถลดจุดอ่อนลง</div>' + ruled(d.q3, 3)
        + '<div class="q">4. เพื่อการพัฒนาใน 5 ปีข้างหน้า ท่านคิดว่าพนักงานของท่านควรได้เรียนรู้สิ่งใดเพิ่มเติมในปีนี้ เพื่อรับทราบแนวคิดและวิธีการเป็นการเตรียมความพร้อมสำหรับการดำเนินการใน 5 ปีข้างหน้า</div>' + ruled(d.q4, 3)
        + '<div class="q">5. ท่านคิดว่าผู้ใต้บังคับบัญชาของท่านต้องการให้ท่านช่วยเหลือเรื่องอะไรบ้าง</div>' + ruled(d.q5, 3)
        + '<table class="t appr" style="width:66%;margin:5mm 0 0 34%"><tr><th>ผู้จัดการฝ่าย/ผู้อำนวยการฝ่าย</th><th>ผู้จัดการฝ่ายทรัพยากรบุคคล</th></tr><tr class="sp">' + sg(d.signer1) + sg(d.signer2) + '</tr></table></div>' + footer('FM–HR–0042') + '</div>';
    } };

  var WHY = ['ผลงานไม่ได้มาตรฐาน','ความรู้/ทักษะไม่เพียงพอ','พัฒนาเพื่อรองรับแผนงานในอนาคต','อื่นๆ'];
  var SUPPORT = ['จุดอ่อน ข้อบกพร่องด้านไหน','มีศักยภาพที่จะเติบโตอย่างไร','อื่นๆ'];
  FORMS['FM-HR-0043'] = { title:'แบบสรุปความจำเป็นในการฝึกอบรม', landscape:true,
    fields:F([['why','ความจำเป็นที่เกิดขึ้น','checks',WHY], ['whyOther','อื่นๆ (ความจำเป็น)'], ['support','คำอธิบาย/ข้อมูลสนับสนุน','checks',SUPPORT], ['supportOther','อื่นๆ (ข้อมูลสนับสนุน)']]),
    table:{ min:11, cols:[['dept','ฝ่าย'], ['pos','ตำแหน่ง'], ['lv','ระดับ'], ['need','ความจำเป็นที่เกิดขึ้น'], ['desc','คำอธิบาย/ข้อมูลสนับสนุน'], ['topic','หัวข้อที่เสนอ'], ['when','กำหนดเวลา']] },
    page:function(d, co, base){
      var keys = ['dept','pos','lv','need','desc','topic','when'];
      var rows = rowsOf(d.rows, 11).map(function(r){ return '<tr class="r">' + keys.map(function(k){ return '<td' + (k === 'lv' || k === 'when' ? ' class="c"' : '') + '>' + E(r[k]) + '</td>'; }).join('') + '</tr>'; }).join('');
      var list = function(all, on, other){ return all.map(function(o){ return '<div>' + tick(has(on, o), o) + (o === 'อื่นๆ' ? ' ' + (E(other) || '..........................................') : '') + '</div>'; }).join(''); };
      return '<table class="t hd">' + head(co, base, 'แบบสรุปความจำเป็นในการฝึกอบรม', '15%') + '</table>'
        + '<table class="t grid"><colgroup>' + [20, 15, 5, 20.5, 20.5, 10, 9].map(function(w){ return '<col style="width:' + w + '%">'; }).join('') + '</colgroup><tr><th style="height:9mm">ฝ่าย</th><th>ตำแหน่ง</th><th>ระดับ</th><th>ความจำเป็นที่เกิดขึ้น</th><th>คำอธิบาย/ข้อมูลสนับสนุน</th><th>หัวข้อที่เสนอ</th><th>กำหนดเวลา</th></tr>' + rows + '</table>'
        + '<div class="whybox"><div>' + list(WHY, d.why, d.whyOther) + '</div><div>' + list(SUPPORT, d.support, d.supportOther) + '</div></div><br>'
        + '<div style="width:92%;margin:auto">' + sign3line(['ผู้สรุป (ฝ่ายทรัพยากรบุคคล)', 'ให้ความเห็นและพิจารณา (ผู้จัดการฝ่าย)', 'พิจารณาและเห็นชอบ (กรรมการผู้จัดการ)']) + '</div>' + footer('FM–HR–0043');
    } };

  function css(land){
    var w = land ? 297 : 210;
    return '@page{size:A4 ' + (land ? 'landscape' : 'portrait') + ';margin:9mm}'
      + '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
      + 'body{margin:0;font:11pt/1.35 "Sarabun","TH Sarabun New",Tahoma,sans-serif;color:#000;background:#777}'
      + '.page{width:' + w + 'mm;margin:8px auto;background:#fff;padding:9mm}@media print{body{background:#fff}.page{width:auto;margin:0;padding:0}}'
      + 'table.t{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:-1px}.t td,.t th{border:1px solid #000;padding:1px 4px;vertical-align:middle;overflow-wrap:anywhere}.t th{font-weight:400;text-align:center}'
      + '.c{text-align:center}.right{text-align:right}.gray{background:#808080}.s{font-size:8.5pt}'
      + '.logo{max-width:100%;max-height:19mm;display:block;margin:auto}.hd td{height:21mm}.hd .tt{text-align:center;font-size:12.5pt}'
      + '.grid{font-size:9.5pt}.grid th{padding:1px;font-size:8.8pt}.grid tr.r td{height:7mm}.total td{height:13mm}'
      + '.plan{font-size:7.8pt;line-height:1.25}.plan td{padding:0 3px}.plan .grp td{background:#c8ecfa;font-weight:600}.plan .tt{text-align:center;font-size:11pt}.plan .logo{max-height:11mm}.plan thead{display:table-header-group}'
      + '.ln{display:flex;align-items:flex-end;gap:4px;margin:5px 0;min-height:6.5mm}.dot{border-bottom:1px dotted #000;min-height:1.3em;padding:0 4px;display:inline-block}.ul{border-bottom:1px solid #000;min-height:1.3em;padding:0 4px;display:inline-block}'
      + '.sign td{height:30mm;border-top:0}.sign .ln{margin:2px 6px}'
      + '.ft{display:flex;justify-content:space-around;font-size:9pt;margin-top:3px}'
      + '.frame{border:1px solid #000;margin-top:-1px}.pad{padding:3px 8mm 6px}.q{margin-top:11px}.rule{border-bottom:1px solid #000;height:9.5mm;display:flex;align-items:flex-end;padding:0 4px;white-space:nowrap;overflow:hidden}'
      + '.appr{font-size:9.5pt}.appr td{text-align:center;height:8mm}.appr tr.sp td{height:22mm;vertical-align:bottom}'
      + '.ojt-h{display:flex;align-items:center;gap:8mm;margin-bottom:4mm}.ojt-h .logo{max-height:18mm;margin:0}.ojt-h .tt{flex:1;text-align:center;font-size:14pt}.ojt-h small{font-size:12pt}.photo{width:30mm;height:30mm;border:1px solid #000}'
      + '.emp{display:grid;grid-template-columns:auto 1fr auto 1fr auto 1fr;gap:4px 6px;align-items:end;padding:6px 4mm}.ojt td{height:6.6mm}.pie{width:14px;height:14px;vertical-align:middle}'
      + '.legend{display:flex;gap:8mm;margin-top:2mm;font-size:9.5pt}.legend>div{flex:1}.legend p{margin:1px 0}.legend table{width:45%;align-self:flex-start}.legend .appr tr.sp td{height:17mm}'
      + '.pb{break-before:page;height:0}.steps h3{font-weight:400}.steps .g{display:grid;grid-template-columns:repeat(3,1fr);gap:18mm 8mm;font-size:9.5pt}.steps b{font-weight:600}.steps p{margin:2px 0 2px 6mm}'
      + '.exit{font-size:10.5pt}.sheet{min-height:272mm;display:flex;flex-direction:column;break-after:page}.sheet:last-child{break-after:auto}.sheet .ft{margin-top:auto;justify-content:space-between;padding-top:3mm}'
      + '.lh{display:flex;gap:10mm;align-items:center;border-bottom:1px solid #999;padding-bottom:2mm;font-size:9.5pt}.lh .logo{width:42mm;margin:0}'
      + '.exit h2{text-align:center;font-size:13pt;margin:4mm 0 2mm}.sec{font-weight:700;margin:3.5mm 0 1.5mm}.in{padding-left:12mm}.two{display:grid;grid-template-columns:1fr 1fr;gap:2.6mm 4mm}'
      + '.bx{display:inline-block;width:11px;height:11px;border:1px solid #000;line-height:10px;font-size:11px;text-align:center;vertical-align:middle}'
      + '.relrow{display:grid;grid-template-columns:1fr 24mm 24mm 24mm;margin:3mm 0}.relrow i{font-style:normal}.rate td{height:8.5mm}.rate th{font-weight:700}'
      + '.res{font-size:9.5pt}.res td{height:7.2mm}.res .band{background:#d9d9d9;text-align:left;font-weight:700;height:8.5mm}.res .big{text-align:center;background:#bfbfbf;font-size:12pt;height:16mm}.res .lb{background:#f2f2f2}.res .red{color:#c00;font-size:8.5pt}.res .sig{height:24mm;vertical-align:bottom;line-height:2;padding-bottom:2mm}.res .dline{min-height:5mm}'
      + '.fp{padding:3px 4mm 6px}.split{display:flex;border:1px solid #000;margin-top:-1px}.split>div{width:50%;padding:3px 4mm 5px}.split>div+div{border-left:1px solid #000}'
      + '.orient td{height:8.6mm}.orient .bx,.res .bx{width:12px;height:12px}'
      + '.kit{font-size:7.6pt;line-height:1.15}.kit td,.kit th{padding:0 3px;height:4.1mm}.kit .band{background:#f2f2f2}.kit .logo{max-height:11mm}.kit .who{display:grid;grid-template-columns:1fr 1.4fr 1fr;gap:1px 8px}.kit .bx{width:9px;height:9px;line-height:8px;font-size:9px}'
      + '.boxed{border:1.5px solid #000}.boxed .hd{margin:0}.boxed .pad{padding-bottom:3mm}.boxed .ft{padding-bottom:3mm}'
      + '.whybox{display:grid;grid-template-columns:1fr 1fr;width:41%;margin-left:40%;font-size:8.5pt}.whybox>div{border:1px solid #000;border-top:0;padding:2px 4px;line-height:1.9}.whybox>div+div{border-left:0}'
      + '.req .ln{margin:3px 0;min-height:6mm}.req .rule{height:8.6mm}.req .hd td{height:18mm}.grid.ho tr.r td{height:6.6mm}'
      + '.dline{border-bottom:1px dotted #000;min-height:8mm;display:flex;align-items:flex-end}.note{text-indent:12mm;margin:5mm 0}.sg{margin:4mm 0 4mm 55%;text-align:center;line-height:2.3}.tips{border:1px solid #000;margin-top:4mm;padding:2px 6px}.tips ol{margin:2px 0;border-top:1px solid #000;padding-top:2px}';
  }

  function page(code, d, co, base){
    var F0 = FORMS[code], c = co === 'CIL' ? 'CIL' : 'CMN';
    return '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>' + E([code, F0.title, d && d.code, d && (d.name || d.dept || d.year)].filter(Boolean).join('_').replace(/\//g, '-')) + '</title>'
      + '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet"><style>' + css(F0.landscape) + '</style></head><body><div class="page">'
      + F0.page(d || {}, c, base) + '</div></body></html>';
  }
  function print(code, d, co){
    var w = window.open('', '_blank'); if(!w) return false;
    w.document.write(page(code, d, co, location.origin)); w.document.close();
    var go = function(){ setTimeout(function(){ w.focus(); w.print(); }, 500); };
    if(w.document.readyState === 'complete') go(); else w.onload = go;
    return true;
  }

  var api = { FORMS:FORMS, page:page, print:print, COMPANY:COMPANY };
  if(typeof module !== 'undefined') module.exports = api;
  if(typeof window !== 'undefined') window.HRFmDocs = api;
})();
