/* สัญญาจ้าง & NDA — ใช้ร่วมกันระหว่างแอปหลัก (index.html) และหน้า /documents/
   ต้องมี DB, DB_KEY, saveDB, toast, supabaseClient · แก้ที่ไฟล์นี้ที่เดียว */
(function(){
  var esc = function(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); };
  var attr = esc;
  var CO = { CMN:{th:'บริษัท คอสเมเนีย แลบอราทอรี่ส์ จำกัด',en:'Cosmania Laboratories Co., Ltd.'}, CIL:{th:'บริษัท คอสซูติค อินโนเวชั่น แลบอราทอรี่ส์ จำกัด',en:'Cosceutic Innovation Laboratories Co., Ltd.'} };
  var KINDS = {
    contract:{label:'สัญญาจ้างพนักงานประจำ',icon:'📄',desc:'พนักงานประจำ มีช่วงทดลองงาน'},
    fixed:{label:'สัญญาจ้างมีกำหนดระยะเวลา',icon:'⏳',desc:'ระบุวันเริ่มและวันสิ้นสุดสัญญา'},
    nda:{label:'ข้อตกลงรักษาความลับ (NDA)',icon:'🔒',desc:'พนักงานยอมรับการรักษาความลับ'}
  };
  var STATUSES = ['ร่าง','ส่งให้ลงนามแล้ว','ลงนามแล้ว'];
  var EXT = !!window.HRContractExternal; // true = หน้า /documents/

  /* ---------- ที่เก็บเอกสาร: ตาราง hr_contract_docs (1 เอกสาร = 1 แถว) ----------
     แยกจากข้อมูลก้อนใหญ่ (hr_db) ตั้งแต่ 2026-12-07: สร้าง/แก้ฉบับไหนก็บันทึกเฉพาะฉบับนั้น ไม่ทับงานของคนอื่น
     สิทธิ์: บัญชี admin/hr (plfl_profile) · ลบ = ซ่อน (deleted_at) กู้คืนได้ */
  var DOCS = [], loaded = false, loadingP = null, pending = {};
  var SAL = {};   // เงินเดือนที่เพิ่งกรอกตอนสร้าง/แก้เอกสาร (หน่วยความจำเท่านั้น ใช้เติมช่องตอนส่งเข้าระบบเงินเดือน)
  function rowOf(d){ return { id:d.id, company:d.company||null, kind:d.kind, emp_code:d.empCode||null, emp_name:d.empName||'', status:d.status||'ร่าง', doc:d, created_at:d.createdAt||new Date().toISOString(), updated_at:new Date().toISOString() }; }
  function persist(){
    var list = Array.prototype.slice.call(arguments).filter(Boolean); if(!list.length) return Promise.resolve();
    list.forEach(function(d){ pending[d.id] = (pending[d.id]||0) + 1; });
    var done = function(){ list.forEach(function(d){ if(!--pending[d.id]) delete pending[d.id]; }); };
    return supabaseClient.from('hr_contract_docs').upsert(list.map(rowOf)).then(function(r){
      done(); if(r.error){ toast('บันทึกเอกสารไม่สำเร็จ: '+r.error.message); throw r.error; }
    }, function(e){ done(); toast('บันทึกเอกสารไม่สำเร็จ — ตรวจการเชื่อมต่ออินเทอร์เน็ต'); throw e; });
  }
  function loadDocs(){
    if(loadingP) return loadingP;
    loadingP = supabaseClient.from('hr_contract_docs').select('doc').is('deleted_at', null).then(function(r){
      loadingP = null;
      if(r.error){ toast('โหลดรายการเอกสารไม่สำเร็จ: '+r.error.message); return false; }
      var fresh = (r.data||[]).map(function(x){ return x.doc; });
      /* ย้ายเอกสารเดิมที่อยู่ในข้อมูลก้อนใหญ่ / สำเนาในเครื่อง (ก่อนแยกตาราง) เข้าตารางครั้งเดียว */
      var have = {}; fresh.forEach(function(d){ have[d.id] = 1; });
      var rescue = []; try{ rescue = JSON.parse(localStorage.getItem(DB_KEY + '_ctrescue')||'[]'); }catch(e){}
      var old = [].concat(DB.contractDocs||[], rescue).filter(function(d){ if(!d || !d.id || have[d.id]) return false; have[d.id] = 1; return true; });
      var moved = DOCS.length > 0;
      var ok = !old.length;
      var done = old.length ? persist.apply(null, old).then(function(){ ok = true; fresh = fresh.concat(old); try{ localStorage.removeItem(DB_KEY + '_ctrescue'); }catch(e){} }, function(){}) : Promise.resolve();
      if(!old.length){ try{ localStorage.removeItem(DB_KEY + '_ctrescue'); }catch(e){} }
      return done.then(function(){
        if(moved && ok){ DB.contractDocs = []; saveDB(); }
        /* ฉบับที่กำลังบันทึกอยู่ ใช้ของในหน้านี้ (ยังไม่ถึงฐานข้อมูล) */
        var byId = {}; fresh.forEach(function(d,i){ byId[d.id] = i; });
        DOCS.forEach(function(d){ if(pending[d.id]){ if(byId[d.id]!=null) fresh[byId[d.id]] = d; else fresh.push(d); } });
        var changed = !loaded || JSON.stringify(fresh) !== JSON.stringify(DOCS);
        DOCS = fresh; loaded = true; return changed;
      });
    }, function(e){ loadingP = null; toast('โหลดรายการเอกสารไม่สำเร็จ'); return false; });
    return loadingP;
  }
  setInterval(function(){ var host = document.getElementById('contractsPanel'); if(host && host.offsetParent && !document.hidden && !document.getElementById('ctModal')) loadDocs().then(function(ch){ if(ch) paint(); }); }, 30000);

  /* ---------- แม่แบบเริ่มต้น = แบบฟอร์มที่บริษัทใช้จริง (สัญญาจ้างพนักงานประจำ / สัญญาเก็บรักษาความลับ)
     รูปแบบ: บรรทัดแรก = หัวเรื่อง · 1 บรรทัด = 1 ย่อหน้า · "[R] " ชิดขวา · "[C] " กึ่งกลาง
     "ข้อ N หัวข้อ" (สั้น) = หัวข้อตัวหนา · "ข้อ N. ข้อความ" = ย่อหน้าที่ขึ้นต้นตัวหนา · "(ก)" "3.1" "- " = ย่อหน้าย่อย ---------- */
  var DEFAULT_TPL = {
contract: "หนังสือสัญญาจ้างพนักงานประจำ (รายเดือน)\n[R] วันที่ {{docDate}}\nหนังสือสัญญาจ้างพนักงานประจำฉบับนี้ ทำขึ้นระหว่าง {{company}} โดย {{signerName}} ตำแหน่ง {{signerTitle}} ผู้มีอำนาจลงนามผูกพันบริษัทฯ ซึ่งต่อไปในสัญญานี้ให้เรียกว่า “บริษัท” ฝ่ายหนึ่ง กับ {{empTitleName}} อายุ {{age}} ปี อยู่บ้านเลขที่ {{address}} เลขบัตรประจำตัวประชาชน {{idNumber}} ซึ่งต่อไปในสัญญานี้ให้เรียกว่า “พนักงาน” อีกฝ่ายหนึ่ง\nทั้งสองฝ่ายตกลงทำสัญญาจ้างเป็นหนังสือ มีข้อความดังต่อไปนี้\nข้อ 1. บริษัทฯ ตกลงจ้างและพนักงานตกลงรับจ้าง ปฏิบัติงานในฐานะพนักงานประจำของบริษัทฯ ในตำแหน่ง {{position}} โดยเริ่มปฏิบัติงานวันที่ {{startDate}}\nข้อ 2. บริษัทฯ ตกลงจ่ายค่าจ้างให้พนักงาน เดือนละ {{salary}}.- บาท ({{salaryText}}) โดยตัดรอบทุกวันที่ 25 ของเดือนและจ่ายให้เดือนละ 1 ครั้ง ภายในวันที่ 30 ของทุกเดือน ผ่านทางธนาคาร ซึ่งเป็นหน้าที่ของพนักงานเปิดบัญชีออมทรัพย์กับธนาคารที่บริษัทฯ ได้แจ้งให้พนักงานทราบ\nข้อ 3. วันเวลาทำงานปกติ เวลาพัก และวันหยุดประจำสัปดาห์ของบริษัท มีดังนี้\n3.1 เวลาทำงานปกติ คือ {{hours}} โดยได้รับค่าจ้าง เว้นแต่พนักงานละเว้นมิได้ปฏิบัติตามกฎระเบียบข้อบังคับของบริษัทฯ\n3.2 วันหยุดประจำสัปดาห์ คือ {{dayOff}}\n3.3 เวลาพัก บริษัทฯ จัดเวลาพักให้แก่พนักงานวันละ 1 ชั่วโมง คือ {{breakTime}}\nข้อ 4. สถานที่ในการปฏิบัติงาน {{workplace}} ได้ตามความเหมาะสม\nข้อ 5. พนักงานต้องปฏิบัติตามกฎระเบียบข้อบังคับในการทำงานของบริษัทฯ เชื่อฟังและปฏิบัติตามประกาศ คำสั่งของบริษัทฯ หรือผู้บังคับบัญชาอย่างเคร่งครัด หากพนักงานฝ่าฝืนหรือไม่ปฏิบัติตาม บริษัทฯ จะพิจารณาดำเนินการลงโทษทางวินัย ตามระเบียบข้อบังคับของบริษัทฯ\nข้อ 6. พนักงานจะได้รับสิทธิต่าง ๆ ตามที่บริษัทฯ ได้กำหนดไว้ทุกประการ รวมถึงสิทธิต่าง ๆ ที่พนักงานควรมีควรได้ตามพระราชบัญญัติคุ้มครองแรงงาน พ.ศ. 2541 ตลอดระยะเวลาการจ้างงานตามสัญญาฉบับนี้\nข้อ 7. ในกรณีที่มีเหตุจำเป็น หรือมีความเหมาะสม บริษัทฯ มีสิทธิเปลี่ยนแปลงโยกย้ายหน้าที่การงาน สถานที่ทำงาน และวันเวลาทำงานของพนักงาน และพนักงานตกลงยินยอมปฏิบัติ\nข้อ 8. หากพนักงานมีความประสงค์จะลาออกจากการเป็นพนักงานของบริษัทฯ จะต้องแจ้งให้บริษัทฯ ทราบเป็นลายลักษณ์อักษร โดยยื่นใบลาออกล่วงหน้าอย่างน้อย 30 วัน\nสัญญานี้ทำขึ้นเป็นสองฉบับ มีข้อความถูกต้องตรงกัน ทั้งสองฝ่ายได้อ่านและเข้าใจดีแล้ว จึงลงลายมือชื่อไว้ต่อหน้าพยานเป็นสำคัญ และต่างฝ่ายต่างเก็บรักษาไว้ฝ่ายละฉบับ",
fixed: "สัญญาจ้างแรงงานมีกำหนดระยะเวลา\n[R] วันที่ {{docDate}}\nสัญญาฉบับนี้ทำขึ้นระหว่าง {{company}} โดย {{signerName}} ตำแหน่ง {{signerTitle}} ผู้มีอำนาจลงนามผูกพันบริษัทฯ ซึ่งต่อไปในสัญญานี้ให้เรียกว่า “บริษัท” ฝ่ายหนึ่ง กับ {{empTitleName}} อายุ {{age}} ปี อยู่บ้านเลขที่ {{address}} เลขบัตรประจำตัวประชาชน {{idNumber}} ซึ่งต่อไปในสัญญานี้ให้เรียกว่า “พนักงาน” อีกฝ่ายหนึ่ง\nทั้งสองฝ่ายตกลงทำสัญญาจ้างเป็นหนังสือ มีข้อความดังต่อไปนี้\nข้อ 1. บริษัทฯ ตกลงจ้างและพนักงานตกลงรับจ้าง ปฏิบัติงานในตำแหน่ง {{position}} แผนก {{department}} ตามคำบรรยายลักษณะงานของตำแหน่งดังกล่าว\nข้อ 2. สัญญานี้มีกำหนดตั้งแต่วันที่ {{startDate}} ถึงวันที่ {{contractEnd}} และสิ้นสุดลงเมื่อครบกำหนดโดยไม่ต้องบอกกล่าวล่วงหน้า หากคู่สัญญาประสงค์จะจ้างต่อ ให้ทำสัญญาฉบับใหม่เป็นหนังสือ\nข้อ 3. บริษัทฯ ตกลงจ่ายค่าจ้างให้พนักงาน เดือนละ {{salary}}.- บาท ({{salaryText}}) โดยตัดรอบทุกวันที่ 25 ของเดือนและจ่ายให้เดือนละ 1 ครั้ง ภายในวันที่ 30 ของทุกเดือน ผ่านทางธนาคาร\nข้อ 4. วันเวลาทำงานปกติ เวลาพัก และวันหยุดประจำสัปดาห์ของบริษัท มีดังนี้\n4.1 เวลาทำงานปกติ คือ {{hours}}\n4.2 วันหยุดประจำสัปดาห์ คือ {{dayOff}}\n4.3 เวลาพัก บริษัทฯ จัดเวลาพักให้แก่พนักงานวันละ 1 ชั่วโมง คือ {{breakTime}}\nข้อ 5. สถานที่ในการปฏิบัติงาน {{workplace}} ได้ตามความเหมาะสม\nข้อ 6. พนักงานต้องปฏิบัติตามกฎระเบียบข้อบังคับในการทำงานของบริษัทฯ เชื่อฟังและปฏิบัติตามประกาศ คำสั่งของบริษัทฯ หรือผู้บังคับบัญชาอย่างเคร่งครัด\nข้อ 7. พนักงานจะได้รับสิทธิต่าง ๆ ตามที่บริษัทฯ กำหนด และตามพระราชบัญญัติคุ้มครองแรงงาน พ.ศ. 2541 ตลอดระยะเวลาการจ้างงานตามสัญญาฉบับนี้\nข้อ 8. พนักงานต้องรักษาความลับของบริษัทฯ ตามสัญญาเก็บรักษาความลับที่ลงนามไว้ต่างหาก\nสัญญานี้ทำขึ้นเป็นสองฉบับ มีข้อความถูกต้องตรงกัน ทั้งสองฝ่ายได้อ่านและเข้าใจดีแล้ว จึงลงลายมือชื่อไว้ต่อหน้าพยานเป็นสำคัญ และต่างฝ่ายต่างเก็บรักษาไว้ฝ่ายละฉบับ",
nda: "สัญญาเก็บรักษาความลับ\nสัญญาเก็บรักษาความลับฉบับนี้ ทำขึ้นที่ {{signPlace}} เมื่อวันที่ {{docDate}} ระหว่าง\n{{company}} ทะเบียนนิติบุคคลเลขที่ {{companyRegNo}} โดย{{signerName}} ผู้มีอำนาจกระทำการแทนนิติบุคคล สำนักงานตั้งอยู่ที่ {{companyAddress}} ซึ่งต่อไปในสัญญาฉบับนี้จะเรียกว่า \"ผู้เปิดเผยข้อมูล\" ฝ่ายหนึ่ง กับ\n{{empTitleName}} ถือบัตรประจำตัวประชาชนเลขที่ {{idNumber}} อยู่บ้านเลขที่ {{address}} ซึ่งต่อไปในสัญญาฉบับนี้จะเรียกว่า \"ผู้รับข้อมูล\" อีกฝ่ายหนึ่ง\nโดยที่จะรวมกันเรียกว่า \"คู่สัญญาทั้งสองฝ่าย\" และ โดยที่\n(ก) คู่สัญญาทั้งสองฝ่ายได้จัดเตรียม อยู่ในระหว่างการดำเนินการ และ/หรือเข้าทำการ ดังต่อไปนี้ การจ้างงาน โดยที่ การจ้างงาน มีรายละเอียด ดังต่อไปนี้\nปฏิบัติงานในตำแหน่ง {{position}} และงานอื่น ๆ ที่ได้รับมอบหมาย\n(ข) ในการดังกล่าว ผู้เปิดเผยข้อมูลได้เปิดเผยข้อมูลอันเป็นความลับ ให้ผู้รับข้อมูลได้รู้ ซึ่งผู้เปิดเผยข้อมูลประสงค์ที่จะคุ้มครองข้อมูลดังกล่าวไว้เป็นความลับ\nคู่สัญญาทั้งสองฝ่ายจึงตกลงทำสัญญาฉบับนี้ โดยมีข้อความ ดังต่อไปนี้\nข้อ 1 ข้อมูลความลับ\nข้อมูลความลับ ให้หมายความ ดังต่อไปนี้\n(ก) ข้อมูลใด ๆ ซึ่งผู้เปิดเผยข้อมูลได้เปิดเผยแก่ผู้รับข้อมูลหรือตัวแทนของผู้รับข้อมูล และผู้เปิดเผยข้อมูลประสงค์ที่จะให้ผู้รับข้อมูลหรือตัวแทนของผู้รับข้อมูลเก็บรักษาข้อมูลดังกล่าวไว้เป็นความลับ โดยที่ข้อมูลซึ่งเกี่ยวข้องกับ การจ้างงาน ไม่ว่าโดยวาจา ทั้งในรูปแบบที่เป็นลายลักษณ์อักษร หรือในรูปแบบอิเล็กทรอนิกส์ หรือในรูปแบบอื่นใด ซึ่งรวมถึง แต่ไม่จำกัดเพียงองค์ความรู้หรือประสบการณ์ต่าง ๆ (Know-how) แบบจำลองผลิตภัณฑ์ ตัวอย่างสินค้า การวางกฎเกณฑ์ต่าง ๆ ส่วนผสม วัตถุดิบ รายละเอียดของผลิตภัณฑ์ การออกแบบ ภาพถ่าย แบบร่าง กระบวนการผลิต วิธีใช้ ข้อมูลด้านเทคนิค ข้อมูลทางการค้า รายละเอียดทางเทคนิค แผนธุรกิจ ความชำนาญ ประสบการณ์ กลยุทธ์ทางธุรกิจ ปริมาณสินค้า ความลับทางการค้า สูตรการผลิต ข้อมูลการเงินและการตลาด และบรรดาสำเนา บันทึก รายงาน การวิเคราะห์ และการตรวจสอบใด ๆ อันเกี่ยวข้องกับการจ้างงาน ดังกล่าวข้างต้น\n(ข) ข้อมูลเกี่ยวกับสิทธิในทรัพย์สินทางปัญญาทั้งปวง อันรวมถึงลิขสิทธิ์ สิทธิบัตร เครื่องหมายการค้า เครื่องหมายบริการ ชื่อทางการค้า หรือการออกแบบที่เกี่ยวข้องกับระบบงานและความลับทางการค้าใด ๆ ของผู้เปิดเผยข้อมูล\n(ค) เอกสาร รายงาน บทวิเคราะห์ งานวิจัย สำเนา งานทำซ้ำ การทำวิศวกรรมย้อนกลับ หรือข้อมูลต่าง ๆ ที่ได้จัดทำขึ้นจากข้อมูลในข้อ (ก) และ (ข)\nอนึ่ง ข้อมูลความลับไม่รวมถึงข้อมูลที่มีลักษณะ ดังต่อไปนี้\n(ก) ข้อมูลที่ในขณะที่ได้มีการเปิดเผยได้กลายเป็นข้อมูลสาธารณะซึ่งเป็นที่รับรู้ และมีการเปิดเผยโดยทั่วไปแล้วซึ่งไม่ได้เกิดจากการที่คู่สัญญาปฏิบัติผิดสัญญาฉบับนี้\n(ข) ข้อมูลที่ตกเป็นสาธารณสมบัติในเวลาที่ได้มีการเปิดเผยข้อมูล\n(ค) ข้อมูลที่ผู้รับข้อมูลสามารถพิสูจน์ได้ว่า ได้รับรู้หรืออยู่ในครอบครองของผู้รับข้อมูลอยู่ก่อนแล้วไม่ว่าจะบันทึกอยู่ในรูปแบบใด ๆ ก่อนวันที่มีการเปิดเผยข้อมูล และไม่ใช่ข้อมูลที่ได้รับจากผู้เปิดเผยข้อมูล\n(ง) ข้อมูลที่ผู้รับข้อมูลได้รับมาจากแหล่งอื่นที่มิใช่ผู้เปิดเผยข้อมูล โดยไม่มีข้อผูกพันในการเก็บรักษาความลับ\n(จ) ข้อมูลที่ถูกพัฒนาขึ้นโดยหรือเพื่อผู้รับข้อมูลไม่ว่าในเวลาใด ๆ โดยไม่ได้พัฒนาจากข้อมูลของผู้เปิดเผยข้อมูล\nเพื่อประโยชน์แห่งความชัดเจนแห่งสัญญาฉบับนี้ ให้ \"ตัวแทน\" หมายความว่า บริษัทในเครือ บริษัทร่วม หุ้นส่วน กรรมการ เจ้าหน้าที่ ลูกจ้าง ที่ปรึกษา หรือตัวแทนใด ๆ ของคู่สัญญาฝ่ายนั้น\nข้อ 2 การเปิดเผยข้อมูลความลับ\nผู้รับข้อมูลตกลงจะไม่เปิดเผย ตีพิมพ์ จัดทำบทความ ประกาศ เผยแพร่ หรือโฆษณา ข้อมูลความลับ รวมถึงการเปิดเผยสถานะ การรับรองการมีอยู่และความเท็จจริงของข้อมูลความลับ ไม่ว่าทั้งหมดหรือบางส่วน รวมทั้งการดำเนินการใด ๆ ที่เกี่ยวข้องกับข้อมูลความลับ อันทำให้ข้อมูลความลับของผู้เปิดเผยข้อมูล ปรากฏต่อบุคคลภายนอก รวมถึง ตกลงจะกำหนดให้ตัวแทนของตนดำเนินการเช่นว่านั้นด้วย เว้นแต่การเปิดเผย ดังต่อไปนี้\n(ก) การเปิดเผยข้อมูลความลับนั้นเป็นการทำตามกฎหมายที่เกี่ยวข้อง หรือตามคำสั่งของศาล ตลาดหลักทรัพย์ หรือหน่วยงานของรัฐที่มีอำนาจ รวมถึงแต่ไม่จำกัดเพียง การสอบปากคำ คำร้องให้สอบสวนทางแพ่ง หมายเรียกพยานเอกสารของศาล ทั้งนี้ ผู้รับข้อมูลตกลงจะเปิดเผยเพียงเท่าที่ กฎหมาย หรือคำสั่งนั้นกำหนดไว้เท่านั้น\nอนึ่ง การเปิดเผยข้อมูลตามข้อสัญญานี้ ผู้รับข้อมูลตกลงจะแจ้งเป็นลายลักษณ์อักษรให้ผู้เปิดเผยข้อมูลทราบอย่างน้อย 30 (สามสิบ) วันทำการล่วงหน้าก่อนการเปิดเผย หากกฎหมายหรือคำสั่งนั้นให้กระทำเช่นนั้นได้\n(ข) การเปิดเผยข้อมูลความลับนั้นได้รับความยินยอมเป็นลายลักษณ์อักษรจากผู้เปิดเผยข้อมูล เป็นการล่วงหน้าแล้ว ทั้งนี้ ผู้รับข้อมูลตกลงจะเปิดเผยข้อมูลความลับเพียงเท่าที่ผู้เปิดเผยข้อมูล ได้ให้ความยินยอมไว้เท่านั้น รวมทั้งเปิดเผยตามเงื่อนไขที่ผู้เปิดเผยข้อมูลได้อาจกำหนดไว้ในการยินยอมนั้นด้วย (ถ้ามี)\nข้อ 3 คำรับรองของผู้รับข้อมูล\nภายใต้ข้อสัญญาข้อ 2 ผู้รับข้อมูลตกลงจะเก็บรักษาและใช้ข้อมูลความลับอย่างเคร่งครัดตามสัญญาฉบับนี้ รวมถึงให้คำรับรองไว้แก่ผู้เปิดเผยข้อมูล ดังต่อไปนี้\n(ก) ผู้รับข้อมูลจะเก็บรักษาข้อมูลความลับไว้ด้วย ความระมัดระวัง ความเคร่งครัด และด้วยมาตรการและวิธีการที่เหมาะสมและในระดับเดียวกับที่ผู้เปิดเผยข้อมูลปฏิบัติต่อข้อมูลความลับของผู้เปิดเผยข้อมูลเอง\n(ข) ผู้รับข้อมูลจะดำเนินการป้องกันอย่างเพียงพอจากการเปิดเผยข้อมูลความลับ การใช้งาน หรือการคัดลอกโดยไม่เป็นไปตามสัญญาฉบับนี้ หรือโดยไม่ได้รับอนุญาต\n(ค) ผู้รับข้อมูลจะใช้ข้อมูลความลับเพื่อการจ้างงาน และการที่เกี่ยวข้องเท่านั้น และจะไม่ใช้เพื่อวัตถุประสงค์อื่น\n(ง) ผู้รับข้อมูลจะไม่ใช้ข้อมูลความลับเพื่อประโยชน์ของตนเอง หรือของผู้อื่นอันนอกไปจากประโยชน์ของผู้เปิดเผยข้อมูล\n(จ) ผู้รับข้อมูลจะใช้ข้อมูลความลับเท่าที่กำหนดและภายในระหว่างระยะเวลาสัญญาฉบับนี้ เท่านั้น\nข้อ 4 การป้องกันการเปิดเผยข้อมูลอันมิชอบ\n(ก) ผู้รับข้อมูลตกลงจะกำหนดสิทธิการเข้าถึงข้อมูลความลับของตัวแทนของตน ตามความจำเป็นและสมควรแก่ตำแหน่งหน้าที่ของตัวแทนนั้น\n(ข) ผู้รับข้อมูลตกลงจะบังคับตัวแทนของตนให้เป็นไปตามภาระหน้าที่ของผู้รับข้อมูลที่กำหนดเอาไว้ในสัญญาฉบับนี้\n(ค) ผู้รับข้อมูลตกลงจะไม่ทำสำเนา ทำซ้ำ คัดลอก วิศวกรรมย้อนกลับ ประกอบ แยก แก้ไข บันทึกส่วนหนึ่งส่วนใดของข้อมูลความลับ เว้นเสียแต่มีเหตุสมควร และมีความจำเป็นต้องดำเนินการดังกล่าว\n(ง) ผู้รับข้อมูลตกลงที่จะแจ้งให้ผู้เปิดเผยข้อมูลทราบในทันทีที่รับทราบเกี่ยวกับกิจกรรมใด ๆ ที่อาจเป็นการขัดต่อสัญญาฉบับนี้ ไม่ว่ากิจกรรมนั้นจะกระทำโดยผู้ใดก็ตาม\n(จ) เพื่อป้องกันการเปิดเผยข้อมูลอันมิชอบตามสัญญาฉบับนี้ ผู้รับข้อมูลตกลงที่จะดำเนินการ ดังต่อไปนี้\nไม่เปิดเผย หรือจัดเก็บข้อมูลความลับลงในระบบแม่ข่าย (Server) หรือประมวลผลข้อมูลความลับในระบบคลาวด์ (Cloud) อื่นใด นอกเหนือจากระบบที่ทางบริษัทมอบหมายให้จัดเก็บ หรือประมวลผลข้อมูลความลับเท่านั้น\nข้อ 5 ระยะเวลาสัญญา\nให้สัญญาฉบับนี้มีผลบังคับใช้ตั้งแต่ วันที่ {{startDate}} ไปจนกว่า สัญญาจ้างงานจะสิ้นสุดลง\nทั้งนี้ คู่สัญญาตกลงว่าสิทธิของผู้เปิดเผยข้อมูล และหน้าที่ของผู้รับข้อมูลตามสัญญาฉบับนี้จะยังคงมีผลบังคับใช้อยู่เป็นระยะเวลา 36 (สามสิบหก) เดือน นับตั้งแต่วันที่สัญญาฉบับนี้สิ้นสุด\nอนึ่ง ไม่ว่าเวลาใดหลังจากสัญญาฉบับนี้สิ้นสุดลง คู่สัญญาตกลงให้สิทธิและหน้าที่ตามสัญญาฉบับนี้ที่เกี่ยวกับข้อมูลความลับที่เป็นความลับทางการค้า ตามกฎหมายความลับทางการค้า ยังคงมีผลผูกพันแก่คู่สัญญาต่อไป\nข้อ 6 การสิ้นสุดสัญญา\nไม่ว่าในกรณีใด ๆ เมื่อสัญญาฉบับนี้สิ้นสุดลง ผู้รับข้อมูลตกลงจะดำเนินการ รวมถึงจะดำเนินการให้ตัวแทนของผู้รับข้อมูล ดำเนินการ ดังต่อไปนี้ โดยทันทีโดยมิพักต้องบอกกล่าว\n(ก) เลิกใช้ข้อมูลความลับไม่ว่าด้วยวิธีใดและไม่ว่าเพื่อวัตถุประสงค์ใด เว้นแต่ การใช้เพื่อประโยชน์ของผู้เปิดเผยข้อมูลเท่านั้น\n(ข) ส่งคืนแก่ผู้เปิดเผยข้อมูลซึ่ง รายงาน บทวิเคราะห์ งานวิจัย ความเห็น สำเนา หรือเอกสารอื่นใด ไม่ว่าจัดเก็บไว้ในฐานข้อมูล เอกสาร หรือระบบเก็บข้อมูลรูปแบบอื่นใด ซึ่งปรากฏหรือได้จัดทำขึ้นจากข้อมูลความลับ ซึ่งอยู่ในความครอบครองของผู้รับข้อมูล และ/หรือตัวแทนของผู้รับข้อมูลนั้นทั้งสิ้น\nข้อ 7 สิทธิในข้อมูลความลับ\nผู้รับข้อมูลเข้าใจและรับทราบว่า ข้อมูลความลับนี้เป็นสิทธิของผู้เปิดเผยข้อมูลแต่เพียงผู้เดียว ซึ่งการเปิดเผยข้อมูลความลับให้แก่ผู้รับข้อมูลหรือตัวแทนของผู้รับข้อมูลมิได้ก่อให้เกิดสิทธิใดเหนือข้อมูลความลับดังกล่าวนอกจากที่ได้กำหนดไว้อย่างชัดแจ้งและอย่างจำกัดในสัญญาฉบับนี้ และ\nไม่ว่า ณ เวลาใด ๆ ไม่มีข้อตกลงใดในสัญญาฉบับนี้ ไม่ว่าโดยชัดแจ้งหรือโดยปริยาย ที่เป็นการโอนสิทธิใด ๆ อันเกี่ยวกับข้อมูลความลับให้แก่ผู้รับข้อมูล ทั้งทางตรง และทางอ้อม อันรวมถึงแต่ไม่จำกัดเพียง ลิขสิทธิ์ สิทธิบัตร ความลับทางการค้า สิทธิในทรัพย์สินทางปัญญาอื่น ๆ หรือสิทธิในข้อมูลทางการค้าใด ๆ\nข้อ 8 การค้าแข่ง\nตลอดระยะเวลาสัญญาฉบับนี้และภายใน 60 (หกสิบ) เดือนนับแต่วันที่สัญญาฉบับนี้สิ้นสุดลง ผู้รับข้อมูลตกลงจะ\n(ก) ไม่ประกอบกิจการหรือให้บริการในลักษณะเดียวกันหรือคล้ายคลึงกับกิจการของผู้เปิดเผยข้อมูลอันเป็นการแข่งขันกับกิจการของผู้เปิดเผยข้อมูล\n(ข) ไม่เป็นผู้เกี่ยวข้องกับกิจการที่มีลักษณะดังกล่าวใน ข้อ (ก) อันรวมถึงแต่ไม่จำกัดเพียง ผู้ถือหุ้น หุ้นส่วน กรรมการ หุ้นส่วนผู้จัดการ ลูกจ้าง พนักงาน ที่ปรึกษา หรือตัวแทนใด ๆ\n(ค) ไม่ทำการใด ๆ ให้ผู้เปิดเผยข้อมูลเสียประโยชน์จากการประกอบกิจการในลักษณะเช่นว่า ไม่ว่าโดยตรงหรือโดยอ้อม\nข้อ 9 การชดใช้ความเสียหาย\nผู้รับข้อมูลตกลงจะชดใช้ความสูญเสีย ความเสียหายใด ๆ ที่เกิดแก่ผู้เปิดเผยข้อมูล ให้แก่ผู้เปิดเผยข้อมูลอันเกิดจากการกระทำ ไม่ว่าโดยจงใจ หรือประมาท ของ ผู้รับข้อมูลหรือตัวแทนของผู้รับข้อมูลอันรวมถึงแต่ไม่จำกัดเพียง การเปิดเผยข้อมูลหรือการใช้ข้อมูลความลับนั้นโดยไม่เป็นตามสัญญาฉบับนี้ หรือผู้รับข้อมูลปฏิบัติผิดคำรับรองที่ให้ไว้แก่ผู้เปิดเผยข้อมูลตามสัญญาฉบับนี้\nข้อ 10 ค่าปรับ\nในกรณีที่ ผู้รับข้อมูล หรือตัวแทนของผู้รับข้อมูลปฏิบัติผิดสัญญาฉบับนี้ ไม่ว่าข้อหนึ่งข้อใด ผู้รับข้อมูลตกลงจะชำระค่าปรับให้แก่ผู้เปิดเผยข้อมูล ภายใต้เงื่อนไข ดังต่อไปนี้\n- ค่าปรับ 100,000 บาท หากผู้รับข้อมูลใช้ข้อมูลนอกเหนือจากวัตถุประสงค์แห่งการเปิดเผยข้อมูล\n- ค่าปรับ 10,000,000 บาท หากผู้รับข้อมูลเปิดเผยข้อมูลความลับ\nอนึ่ง การเรียกค่าปรับตามข้อสัญญานี้ไม่เป็นการตัดสิทธิของผู้เปิดเผยข้อมูล ที่จะเรียกร้องค่าเสียหายอื่น ๆ (ถ้ามี)\nข้อ 11 ความสัมพันธ์ของคู่สัญญา\nโดยที่คู่สัญญาทั้งสองฝ่ายเข้าใจและทราบดีว่า การเข้าทำเพียงสัญญาฉบับนี้ ลำพัง ไม่ทำให้คู่สัญญาทั้งสองฝ่าย พนักงาน และตัวแทนของคู่สัญญาต่างมีความสัมพันธ์ในฐานะเป็นหุ้นส่วนกันตามกฎหมายหุ้นส่วนและบริษัทแต่อย่างใด\nข้อ 12 การโอนสิทธิ\nเว้นแต่จะได้กำหนดไว้เป็นอย่างอื่นในสัญญาฉบับนี้ คู่สัญญาแต่ละฝ่ายตกลงจะไม่โอนสิทธิ หน้าที่ และ/หรือความรับผิดตามสัญญาฉบับนี้ให้แก่บุคคลใดโดยมิได้รับความยินยอมเป็นลายลักษณ์อักษรจากคู่สัญญาอีกฝ่ายหนึ่งเป็นการล่วงหน้า\nข้อ 13 การสละสิทธิ\nการที่คู่สัญญาฝ่ายหนึ่งฝ่ายใดไม่ใช้สิทธิหรือใช้สิทธิล่าช้าในเรื่องหนึ่งเรื่องใดหรือคราวหนึ่งคราวใดก็ดี มิให้ถือว่าคู่สัญญาฝ่ายนั้นสละสิทธิในเรื่องดังกล่าว และการที่คู่สัญญาฝ่ายหนึ่งฝ่ายใดใช้สิทธิแต่เพียงบางส่วนหรือสละสิทธิในเรื่องหนึ่งเรื่องใดหรือคราวหนึ่งคราวใด ก็มิให้ถือว่าเป็นการสละสิทธิในเรื่องอื่นหรือในคราวอื่นด้วย\nข้อ 14 ความเป็นที่สุดของสัญญา\nสัญญาฉบับนี้ เป็นความตกลงอันเป็นที่สุดระหว่างคู่สัญญาทั้งสองฝ่าย การรับรอง ความเข้าใจ การพูดคุย หรือการเจรจาใด ๆ ที่ได้ทำก่อนวันที่ทำสัญญาฉบับนี้ระหว่างคู่สัญญาที่เกี่ยวข้องกับสัญญาฉบับนี้ ที่ขัดหรือแย้งกับข้อความในสัญญาฉบับนี้ ให้ใช้ข้อความในสัญญาฉบับนี้บังคับ\nข้อ 15 การแยกส่วนของสัญญา\nหากมีข้อความหรือข้อตกลงใดในสัญญาฉบับนี้ที่ตกเป็นโมฆะ ไม่สมบูรณ์ หรือไม่มีผลบังคับใช้ ไม่ว่าด้วยเหตุใด ๆ ก็ตาม คู่สัญญาตกลงให้ข้อความและข้อตกลงอื่น ๆ ในสัญญาฉบับนี้ยังคงมีผลสมบูรณ์และผูกพันคู่สัญญาอยู่เสมือนหนึ่งว่าไม่มีส่วนที่เป็นโมฆะ ไม่สมบูรณ์ หรือไม่มีผลบังคับใช้นั้นอยู่ในสัญญาฉบับนี้\nข้อ 16 การบอกกล่าว\nคู่สัญญาตกลงกันว่าคำบอกกล่าวหรือหนังสือซึ่งต้องแจ้งให้แก่กันภายใต้สัญญาฉบับนี้จะถือว่าได้มีการแจ้งแก่กันแล้ว หากว่าได้มีการส่งไปยังที่อยู่ของคู่สัญญาแต่ละฝ่ายตามที่ระบุไว้ในสัญญาฉบับนี้ โดยวิธีการ ดังต่อไปนี้\n- ไปรษณีย์อิเล็กทรอนิกส์\nในกรณีที่คู่สัญญาฝ่ายใดฝ่ายหนึ่ง ย้ายหรือเปลี่ยนแปลงที่อยู่ คู่สัญญาฝ่ายนั้นตกลงจะแจ้งให้คู่สัญญาอีกฝ่ายทราบเป็นลายลักษณ์อักษรภายในเวลา 3 (สาม) วัน นับจากวันที่ย้ายหรือเปลี่ยนแปลงที่อยู่ มิฉะนั้นให้ถือตามที่อยู่ในสัญญาฉบับนี้เป็นสำคัญ\nข้อ 17 การแก้ไขเปลี่ยนแปลง\nการแก้ไขและเปลี่ยนแปลงข้อความในสัญญาฉบับนี้ไม่อาจทำได้ เว้นแต่คู่สัญญาทั้งสองฝ่ายจะได้ตกลงกันเป็นลายลักษณ์อักษรและให้ถือว่าข้อตกลงดังกล่าวเป็นส่วนหนึ่งของสัญญาฉบับนี้ด้วย\nข้อ 18 กฎหมายที่ใช้บังคับ\nสัญญาฉบับนี้ให้อยู่ภายใต้บังคับกฎหมายของประเทศไทย\nข้อ 19 การระงับข้อพิพาท\nหากมีข้อโต้เถียง ข้อขัดแย้งใด ๆ เกิดขึ้นอันเนื่องมาจากสัญญาฉบับนี้ หากคู่สัญญาไม่สามารถตกลงกันได้ คู่สัญญาตกลงจะนำข้อพิพาทดังกล่าวขึ้นฟ้องต่อศาลในประเทศไทย\nสัญญาฉบับนี้ คู่สัญญาทั้งสองฝ่ายได้อ่านและเข้าใจข้อความและเงื่อนไขต่าง ๆ แห่งสัญญาฉบับนี้โดยละเอียดตลอดดีแล้ว เห็นว่าถูกต้องตามเจตนาทุกประการ เพื่อเป็นหลักฐานจึงได้ลงลายมือชื่อและประทับตราสำคัญไว้ (ถ้ามี) เป็นสำคัญ"
  };
  var DEF_SIGNER = { CMN:{name:'',title:'กรรมการผู้จัดการ'}, CIL:{name:'',title:'กรรมการผู้จัดการ'} };
  /* ข้อมูลนิติบุคคล (ใช้ในสัญญาเก็บรักษาความลับ) — แก้ได้ที่ "แก้ไขแม่แบบ / ผู้ลงนาม" */
  var DEF_CO_INFO = { CMN:{regNo:'0655556000853',address:'143/3 ม.8 ต.บ้านยาง อ.เมือง จ.นครปฐม 73000'}, CIL:{regNo:'0105559047642',address:'47 ซ.สุขุมวิท 60/1 แขวงพระโขนงใต้ เขตพระโขนง กรุงเทพมหานคร'} };
  var DEF_WORK = { hours:'วันจันทร์ ถึง วันเสาร์ ตั้งแต่เวลา 08.30 – 17.30 น.', dayOff:'วันอาทิตย์', breakTime:'12.00 – 13.00 น.', workplace:'กรุงเทพมหานคร หรือ สำนักงานที่นครปฐม หรือ สาขาอื่น ๆ ของบริษัท', signPlace:'กรุงเทพมหานคร' };

  function settings(){ DB.settings = DB.settings||{}; var s = DB.settings.docTemplates = DB.settings.docTemplates||{}; s.signer = s.signer||{}; return s; }
  function tpl(kind){ var s = settings(); return s[kind] || DEFAULT_TPL[kind]; }
  function signerOf(co){ var s = settings().signer[co] || {}; return { name:s.name||DEF_SIGNER[co].name, title:s.title||DEF_SIGNER[co].title, w1:s.w1||'', w2:s.w2||'', regNo:s.regNo!=null?s.regNo:DEF_CO_INFO[co].regNo, address:s.address!=null?s.address:DEF_CO_INFO[co].address }; }
  /* จำนวนเงินเป็นตัวอักษร เช่น 33000 → สามหมื่นสามพันบาทถ้วน */
  function bahtText(v){
    var n = Number(String(v||'').replace(/[^\d.]/g,'')); if(!v || !isFinite(n) || n<=0) return '';
    var D=['','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'], P=['','สิบ','ร้อย','พัน','หมื่น','แสน'];
    function read(x){ var t='', s=String(x), L=s.length; for(var i=0;i<L;i++){ var d=+s[i], p=L-i-1; if(!d) continue;
      t += (p===0&&d===1&&L>1?'เอ็ด':p===1&&d===2?'ยี่':p===1&&d===1?'':D[d]) + P[p]; } return t; }
    function big(x){ return x>=1e6 ? big(Math.floor(x/1e6))+'ล้าน'+read(x%1e6) : read(x); }
    var baht=Math.floor(n), st=Math.round((n-baht)*100);
    return (baht?big(baht)+'บาท':'')+(st?big(st)+'สตางค์':'ถ้วน');
  }
  function money(v){ var n = Number(String(v||'').replace(/[^\d.]/g,'')); return v && isFinite(n) && n>0 ? n.toLocaleString('en-US',{minimumFractionDigits:0,maximumFractionDigits:2}) : ''; }
  function ageAt(birth, at){ var b=new Date(birth), d=at?new Date(at):new Date(); if(!birth||isNaN(b)||isNaN(d)) return ''; var a=d.getFullYear()-b.getFullYear(); if(d.getMonth()<b.getMonth()||(d.getMonth()===b.getMonth()&&d.getDate()<b.getDate())) a--; return a>0&&a<100?String(a):''; }
  function longDate(v){ var d = v ? new Date(v) : null; if(!d || isNaN(d)) return '____________'; return d.toLocaleDateString('th-TH',{day:'numeric',month:'long',year:'numeric'}); }
  function who(){ return new Promise(function(res){ try{ supabaseClient.auth.getSession().then(function(r){ res((r&&r.data&&r.data.session&&r.data.session.user&&r.data.session.user.email)||'ไม่ทราบผู้ใช้'); }).catch(function(){res('ไม่ทราบผู้ใช้');}); }catch(e){ res('ไม่ทราบผู้ใช้'); } }); }

  /* ---------- หน้าจอหลัก ---------- */
  function render(){ paint(); if(!loaded) loadDocs().then(function(ch){ if(ch) paint(); }); }
  function refresh(){ paint(); loadDocs().then(function(ch){ if(ch) paint(); }); }
  function paint(){
    var host = document.getElementById('contractsPanel'); if(!host) return;
    var docs = DOCS.slice().sort(function(a,b){ return (b.createdAt||'').localeCompare(a.createdAt||''); });
    var kindsHtml = Object.keys(KINDS).map(function(k){ return '<button class="ct-kind" onclick="ctNew(\''+k+'\')"><div class="ic">'+KINDS[k].icon+'</div><b>'+KINDS[k].label+'</b><span>'+KINDS[k].desc+'</span></button>'; }).join('');
    var rows = docs.map(function(d){
      var files = (d.files||[]).map(function(f,i){ return '<div class="small"><a href="#" onclick="ctFileOpen(\''+attr(d.id)+'\','+i+');return false">📎 '+esc(f.name)+'</a> <a href="#" title="ลบไฟล์" onclick="ctFileDel(\''+attr(d.id)+'\','+i+');return false">✕</a></div>'; }).join('');
      var sel = '<select onchange="ctStatus(\''+attr(d.id)+'\',this.value)">'+STATUSES.map(function(s){ return '<option'+(s===d.status?' selected':'')+'>'+s+'</option>'; }).join('')+'</select>';
      return '<tr><td><strong>'+esc(d.empName)+'</strong><div class="small">'+esc(d.empCode||'')+'</div></td><td>'+esc((KINDS[d.kind]||{}).label||d.kind)+'</td><td><span class="badge '+esc(d.company)+'">'+esc(d.company)+'</span></td><td>'+esc(longDate(d.createdAt))+'<div class="small">'+esc(d.by||'')+'</div></td><td>'+sel+'</td><td>'+files+'<button class="btn-ghost btn-sm" onclick="ctFileAdd(\''+attr(d.id)+'\')">+ แนบไฟล์ที่เซ็นแล้ว</button></td><td>'+(!EXT && isNewHire(d)?'<button class="btn-primary btn-sm" onclick="ctToEmp(\''+attr(d.id)+'\')">👤 ส่งเข้าฐานข้อมูลพนักงาน</button> ':'')+(!EXT && d.kind!=='nda' && d.empCode && !isNewHire(d)?'<button class="btn-primary btn-sm" onclick="ctToPay(\''+attr(d.id)+'\')">💰 ส่งเข้าระบบเงินเดือน</button> '+(d.payrollAt?'<div class="small">ส่งเงินเดือนแล้ว '+esc(longDate(d.payrollAt))+'</div>':''):'')+'<button class="btn-ghost btn-sm" onclick="ctEdit(\''+attr(d.id)+'\')">✏️ แก้ไข</button> <button class="btn-ghost btn-sm" onclick="ctReprint(\''+attr(d.id)+'\')">🖨️ พิมพ์ซ้ำ</button> <button class="btn-danger btn-sm" onclick="ctDel(\''+attr(d.id)+'\')">ลบ</button></td></tr>';
    }).join('');
    host.innerHTML =
      '<section class="card"><div class="toolbar"><div class="toolbar-left"><h2 style="margin:0">📝 สัญญาจ้าง & NDA</h2></div><div class="toolbar-right">'+(EXT?'<a class="btn-ghost" href="/#app=docs">แก้แม่แบบ / ส่งเข้าฐานพนักงาน·เงินเดือน (แอปหลัก)</a>':'<button class="btn-ghost" onclick="ctEditTpl()">⚙️ แก้ไขแม่แบบ / ผู้ลงนาม</button>')+'</div></div>'
      +'<div class="sub">เลือกพนักงานแล้วระบบเติมข้อมูลลงเอกสารให้อัตโนมัติ พิมพ์หรือบันทึกเป็น PDF ได้ทันที</div>'
      +'<div class="ct-warn">⚠️ ข้อความในแม่แบบเป็น<b>ข้อความตั้งต้น</b>เพื่อให้ใช้งานได้ทันที ควรให้ฝ่ายกฎหมายหรือที่ปรึกษาตรวจก่อนใช้จริง และแก้ไขได้ที่ปุ่ม "แก้ไขแม่แบบ" • เงินเดือนที่กรอกจะแสดงในเอกสารเท่านั้น ระบบ<b>ไม่บันทึก</b>เงินเดือนและเลขบัตร</div>'
      +'<div class="ct-grid">'+kindsHtml+'</div></section>'
      +'<section class="card"><h3 style="margin-top:0">เอกสารที่สร้างแล้ว ('+docs.length+')</h3><div class="table-wrap"><table><thead><tr><th>พนักงาน</th><th>เอกสาร</th><th>บริษัท</th><th>สร้างเมื่อ</th><th>สถานะ</th><th>ไฟล์ที่ลงนาม</th><th></th></tr></thead><tbody>'
      +(rows||'<tr><td colspan="7"><div class="empty">'+(loaded?'ยังไม่มีเอกสาร — กดเลือกประเภทเอกสารด้านบนเพื่อเริ่ม':'กำลังโหลดรายการเอกสาร…')+'</div></td></tr>')+'</tbody></table></div></section>';
  }
  window.renderContractsPanel = render;

  /* ---------- สร้างเอกสาร ---------- */
  function modal(html){
    closeModal();
    var bg = document.createElement('div'); bg.className='ct-modal-bg'; bg.id='ctModal';
    bg.innerHTML = '<div class="ct-modal">'+html+'</div>';
    bg.addEventListener('mousedown',function(e){ if(e.target===bg) closeModal(); });
    document.body.appendChild(bg);
  }
  function closeModal(){ var m = document.getElementById('ctModal'); if(m) m.remove(); }
  window.ctClose = function(){ editingId = null; closeModal(); };
  function val(id){ var e = document.getElementById(id); return e ? e.value.trim() : ''; }
  function employees(){ return (DB.employees||[]).filter(function(e){ return !e.status || e.status==='active' || e.status==='Active' || e.status==='ปฏิบัติงาน'; }); }

  var editingId = null;
  window.ctNew = function(kind){
    editingId = null;
    var emps = employees().slice().sort(function(a,b){ return String(b.startDate||'').localeCompare(String(a.startDate||'')); });
    var empOpts = emps.map(function(e){ return '<option value="'+attr(e.empCode)+'">'+esc(e.fullName)+' ('+esc(e.empCode)+(e.startDate?' · เริ่ม '+esc(e.startDate):'')+')</option>'; }).join('');
    /* NDA: ผู้สมัครที่ทำสัญญาจ้างไว้แล้ว (ยังไม่อยู่ในฐานข้อมูลพนักงาน) ขึ้นเป็นตัวเลือกแรก พร้อมข้อมูลที่กรอกไว้ในสัญญาจ้าง */
    var cands = kind==='nda' ? DOCS.filter(isNewHire).sort(function(a,b){ return (b.createdAt||'').localeCompare(a.createdAt||''); }) : [];
    var opts = '<option value="">— กรอกเอง (ผู้สมัครที่ยังไม่อยู่ในระบบ) —</option>'
      +(cands.length ? '<optgroup label="ผู้สมัครที่ทำสัญญาจ้างแล้ว">'+cands.map(function(d){ var sn = d.snap||{}; return '<option value="doc:'+attr(d.id)+'">'+esc(d.empName)+' ('+esc(d.company)+(sn.position?' · '+esc(sn.position):'')+(sn.startDate?' · เริ่ม '+esc(sn.startDate):'')+')</option>'; }).join('')+'</optgroup><optgroup label="พนักงาน">'+empOpts+'</optgroup>' : empOpts);
    modal('<h3 style="margin-top:0">'+KINDS[kind].icon+' สร้าง'+KINDS[kind].label+'</h3>'
      +'<div class="ct-form">'
      +'<div class="full"><label>เลือกพนักงาน (ใหม่สุดอยู่บนสุด)</label><select id="ct_emp" onchange="ctFill()">'+opts+'</select></div>'
      +'<div><label>บริษัท</label><select id="ct_co" onchange="ctFill(true)"><option value="CMN">CMN</option><option value="CIL">CIL</option></select></div>'
      +'<div><label>คำนำหน้า</label><select id="ct_pre"><option value="">( นาย / นาง / นางสาว ) — ให้เขียนเอง</option><option>นาย</option><option>นาง</option><option>นางสาว</option></select></div>'
      +'<div><label>ชื่อ-นามสกุล</label><input id="ct_name"></div>'
      +'<div><label>อายุ (ปี) — คำนวณจากวันเกิด</label><input id="ct_age" type="number" min="15" max="99"></div>'
      +'<div><label>เลขบัตรประชาชน/พาสปอร์ต</label><input id="ct_id"></div>'
      +'<div class="full"><label>ที่อยู่ลูกจ้าง (ต่อจาก "อยู่บ้านเลขที่")</label><input id="ct_addr" placeholder="เช่น 55/1 หมู่ที่ 1 ต.บางใหญ่ อ.บางใหญ่ จ.นนทบุรี — ตามบัตรประชาชน"></div>'
      +'<div><label>ตำแหน่ง</label><input id="ct_pos"></div>'
      +'<div><label>แผนก</label><input id="ct_dept"></div>'
      +'<div><label>วันเริ่มงาน</label><input id="ct_start" type="date" onchange="ctEndDate()"></div>'
      +(kind==='fixed'?'<div><label>วันสิ้นสุดสัญญา</label><input id="ct_end" type="date"></div>':'')
      +(/\{\{probationDays\}\}/.test(tpl(kind))?'<div><label>ระยะทดลองงาน (วัน)</label><input id="ct_prob" type="number" value="120"></div>':'')
      +(kind!=='nda'?'<div><label>เงินเดือน (บาท) — ไม่บันทึกในระบบ</label><input id="ct_sal" placeholder="เช่น 25,000" oninput="ctSalText()"><div class="small" id="ct_saltext"></div></div>':'')
      +'<div><label>วันที่ทำสัญญา</label><input id="ct_date" type="date" value="'+new Date().toISOString().slice(0,10)+'" onchange="ctFill(\'age\')"></div>'
      +(kind!=='nda'
        ?'<div class="full"><label>เวลาทำงานปกติ</label><input id="ct_hours" value="'+attr(DEF_WORK.hours)+'"></div>'
          +'<div><label>วันหยุดประจำสัปดาห์</label><input id="ct_off" value="'+attr(DEF_WORK.dayOff)+'"></div>'
          +'<div><label>เวลาพัก</label><input id="ct_break" value="'+attr(DEF_WORK.breakTime)+'"></div>'
          +'<div class="full"><label>สถานที่ปฏิบัติงาน</label><input id="ct_place" value="'+attr(DEF_WORK.workplace)+'"></div>'
        :'<div><label>สถานที่ทำสัญญา</label><input id="ct_splace" value="'+attr(DEF_WORK.signPlace)+'"></div>')
      +'<div><label>ผู้ลงนามฝ่ายบริษัท (ใส่คำนำหน้า)</label><input id="ct_sname"></div>'
      +'<div><label>ตำแหน่งผู้ลงนาม</label><input id="ct_stitle"></div>'
      +(kind!=='nda'?'<div><label>พยานคนที่ 1</label><input id="ct_w1"></div><div><label>พยานคนที่ 2</label><input id="ct_w2"></div>':'')
      +'</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button class="btn-ghost" onclick="ctClose()">ยกเลิก</button><button class="btn-primary" id="ct_go" onclick="ctGenerate(\''+kind+'\')">🖨️ สร้างและพิมพ์ / บันทึก PDF</button></div>');
    window.ctFill(true);
  };
  window.ctFill = function(coOnly){
    var code = val('ct_emp'), e = (DB.employees||[]).find(function(x){ return x.empCode===code; });
    var set = function(id,v){ var el = document.getElementById(id); if(el) el.value = v==null?'':v; };
    var doc = code.indexOf('doc:')===0 && DOCS.find(function(x){ return 'doc:'+x.id===code; });
    if(doc && !coOnly){
      var sn = doc.snap||{};
      set('ct_co', doc.company||'CMN'); set('ct_pre', sn.prefix); set('ct_name', doc.empName); set('ct_age', sn.age); set('ct_id', sn.idNumber); set('ct_addr', sn.address);
      set('ct_pos', sn.position); set('ct_dept', sn.department); set('ct_start', sn.startDate);
    }
    if(e && !coOnly){
      set('ct_co', e.company||'CMN'); set('ct_name', e.fullName); set('ct_id', e.idNumber||''); set('ct_pos', e.position); set('ct_dept', e.department);
      set('ct_start', (e.startDate||'').slice(0,10)); set('ct_prob', e.probationDays||120); set('ct_end', (e.contractEndDate||'').slice(0,10));
      if(!e.contractEndDate) window.ctEndDate();
    }
    if(e) set('ct_age', ageAt(e.birthDate, val('ct_date')));
    /* พนักงานที่มีสัญญาจ้างในระบบ: ดึงเลขบัตร ที่อยู่ คำนำหน้า จากสัญญาฉบับล่าสุดของคนนั้น */
    if(e && !coOnly){
      var last = DOCS.filter(function(x){ return x.empCode===code && x.id!==editingId && x.snap && (x.snap.idNumber || x.snap.address); })
        .sort(function(a,b){ return (b.updatedAt||b.createdAt||'').localeCompare(a.updatedAt||a.createdAt||''); })[0];
      if(last){ var ls = last.snap; if(ls.idNumber && !e.idNumber) set('ct_id', ls.idNumber); if(ls.address) set('ct_addr', ls.address); if(ls.prefix) set('ct_pre', ls.prefix); }
    }
    if(coOnly==='age') return;
    var co = val('ct_co')||'CMN', s = signerOf(co); set('ct_sname', s.name); set('ct_stitle', s.title); set('ct_w1', s.w1); set('ct_w2', s.w2);
  };
  /* สัญญามีกำหนดระยะเวลา: วันสิ้นสุด = วันเริ่มงาน + 119 วัน (ช่วงทดลองงาน 120 วันนับวันแรก) · แก้เองทีหลังได้ */
  window.ctEndDate = function(){
    var end = document.getElementById('ct_end'), t = Date.parse(val('ct_start')); if(!end) return;
    end.value = isNaN(t) ? '' : new Date(t + 119*86400000).toISOString().slice(0,10);
  };
  window.ctSalText = function(){ var el=document.getElementById('ct_saltext'); if(el) el.textContent = bahtText(val('ct_sal')) ? '('+bahtText(val('ct_sal'))+')' : ''; };

  var BLANK = '____________________';
  function build(kind, f){
    var co = CO[f.company]||CO.CMN, info = signerOf(f.company||'CMN');
    var empTitleName = f.prefix ? f.prefix+f.empName : '( นาย / นาง / นางสาว ) '+f.empName;
    var vars = { company:co.th, companyRegNo:f.companyRegNo||info.regNo||BLANK, companyAddress:f.companyAddress||info.address||BLANK,
      empName:f.empName, empTitleName:empTitleName, age:f.age||'____', idNumber:f.idNumber||BLANK, address:f.address||'______________________________________', position:f.position||'-', department:f.department||'-',
      startDate:longDate(f.startDate), probationDays:f.probationDays||120, contractEnd:longDate(f.contractEnd), salary:money(f.salary)||'__________', salaryText:bahtText(f.salary)||'______________________',
      hours:f.hours||DEF_WORK.hours, dayOff:f.dayOff||DEF_WORK.dayOff, breakTime:f.breakTime||DEF_WORK.breakTime, workplace:f.workplace||DEF_WORK.workplace, signPlace:f.signPlace||DEF_WORK.signPlace,
      signerName:f.signerName||BLANK, signerTitle:f.signerTitle||'', docDate:longDate(f.docDate), empCode:f.empCode||'' };
    var text = tpl(kind).replace(/\{\{(\w+)\}\}/g,function(m,k){ return vars[k]!=null ? vars[k] : m; });
    var lines = text.split('\n').map(function(l){ return l.trim(); }).filter(Boolean);
    var body = lines.map(function(l,i){
      if(i===0) return '<h1>'+esc(l)+'</h1>';
      var mm;
      if(/^\[R\]\s*/.test(l)) return '<p class="r">'+esc(l.replace(/^\[R\]\s*/,''))+'</p>';
      if(/^\[C\]\s*/.test(l)) return '<p class="c">'+esc(l.replace(/^\[C\]\s*/,''))+'</p>';
      if((mm = l.match(/^(ข้อ\s*\d+\.?)(\s+.*)?$/)) && l.length <= 60 && !/[.]\s/.test(l.slice(mm[1].length))) return '<p class="h"><b>'+esc(l)+'</b></p>';
      if((mm = l.match(/^(ข้อ\s*\d+\.)\s*(.*)$/))) return '<p class="i"><b>'+esc(mm[1])+'</b> '+esc(mm[2])+'</p>';
      if(/^(\([ก-ฮ]\)|\d+\.\d+|-\s)/.test(l)) return '<p class="s">'+esc(l.replace(/^-\s+/,'• '))+'</p>';
      return '<p class="i">'+esc(l)+'</p>';
    }).join('');
    var box = function(name, role, extra){ return '<td>ลงชื่อ ....................................... '+esc(role)+'<br>( '+esc(name||'.....................................................')+' )'+(extra?'<br>'+esc(extra):'')+'<br><span class="d">วันที่ ........../........../..........</span></td>'; };
    var sig = kind==='nda'
      ? '<table class="sig"><tr>'+box(vars.signerName===BLANK?'':vars.signerName,'ผู้เปิดเผยข้อมูล','เพื่อและในนาม '+co.th)+box(empTitleName.indexOf('(')===0?f.empName:empTitleName,'ผู้รับข้อมูล')+'</tr></table>'
      : '<table class="sig"><tr>'+box(vars.signerName===BLANK?'':vars.signerName,'บริษัทฯ',vars.signerTitle)+box(empTitleName.indexOf('(')===0?f.empName:empTitleName,'พนักงาน')+'</tr>'
        +'<tr>'+box(f.witness1,'พยาน')+box(f.witness2,'พยาน')+'</tr></table>';
    /* หัวกระดาษแยกบริษัท (doc-assets/letterhead-CMN.png / -CIL.png) อยู่ใน thead → พิมพ์ซ้ำทุกหน้า */
    var lh = location.origin + '/doc-assets/letterhead-' + (f.company==='CIL'?'CIL':'CMN') + '.png';
    return '<table class="pg"><thead><tr><td><div class="lh"><img src="'+attr(lh)+'" alt="'+attr(co.th)+'"></div></td></tr></thead><tbody><tr><td>'+body+'<div class="sigwrap">'+sig+'</div></td></tr></tbody><tfoot><tr><td></td></tr></tfoot></table>';
  }
  var PRINT_CSS = 'table.pg{width:100%;border-collapse:collapse}table.pg>thead>tr>td{padding:10mm 16mm 0}table.pg>tbody>tr>td{padding:0 16mm}table.pg>tfoot>tr>td{padding:0;height:16mm}html,body{margin:0;padding:0}.lh{margin:0 0 12px}.lh img{display:block;width:100%;height:auto}@page{size:A4;margin:0}body{font-family:"Sarabun","Tahoma",sans-serif;font-size:15px;line-height:1.65;color:#000}h1{font-size:20px;text-align:center;margin:0 0 10px}p{margin:0 0 6px;text-align:justify}p.c{text-align:center}p.r{text-align:right;margin-bottom:10px}p.i{text-indent:2.5em}p.s{padding-left:2.5em;text-indent:1.5em}p.h{margin-top:10px}.sigwrap{padding-top:60px;break-inside:avoid;page-break-inside:avoid}table.sig{width:100%;border-collapse:collapse}table.sig tr{break-inside:avoid}table.sig td{width:50%;text-align:center;padding:22px 6px 26px;vertical-align:top}table.sig .d{color:#333}';
  function printDoc(title, body){
    var w = window.open('','_blank'); if(!w){ toast('เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาต pop-up'); return; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(title)+'</title><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600&display=swap" rel="stylesheet"><style>'+PRINT_CSS+'</style></head><body>'+body+'</body></html>');
    w.document.close();
    /* รอรูปหัวกระดาษและฟอนต์โหลดก่อนสั่งพิมพ์ (สูงสุด 4 วินาที) */
    var t0 = Date.now();
    (function go(){ var imgs = Array.from(w.document.images||[]); if(imgs.some(function(i){ return !i.complete; }) && Date.now()-t0 < 4000) return setTimeout(go, 150);
      setTimeout(function(){ try{ w.focus(); w.print(); }catch(e){} }, 400); })();
  }
  function readForm(kind){
    var pick = val('ct_emp'), fromDoc = pick.indexOf('doc:')===0 ? pick.slice(4) : '';
    return { company:val('ct_co')||'CMN', empCode:fromDoc?'':pick, fromDoc:fromDoc, prefix:val('ct_pre'), empName:val('ct_name'), age:val('ct_age'), idNumber:val('ct_id'), address:val('ct_addr'), position:val('ct_pos'), department:val('ct_dept'),
      startDate:val('ct_start'), contractEnd:val('ct_end'), probationDays:val('ct_prob'), salary:val('ct_sal'), docDate:val('ct_date'), hours:val('ct_hours'), dayOff:val('ct_off'), breakTime:val('ct_break'), workplace:val('ct_place'), signPlace:val('ct_splace'),
      signerName:val('ct_sname'), signerTitle:val('ct_stitle'), witness1:val('ct_w1'), witness2:val('ct_w2') };
  }
  window.ctGenerate = function(kind){
    var f = readForm(kind);
    if(!f.empName){ toast('กรุณากรอกชื่อ-นามสกุล'); return; }
    if(kind==='fixed' && !f.contractEnd){ toast('กรุณาระบุวันสิ้นสุดสัญญา'); return; }
    if(kind!=='nda' && !f.salary){ if(!confirm('ยังไม่ได้กรอกเงินเดือน เอกสารจะเว้นช่องว่างไว้ ต้องการสร้างต่อไหม?')) return; }
    var old = editingId && DOCS.find(function(x){ return x.id===editingId; });
    if(old && old.status==='ลงนามแล้ว' && !confirm('เอกสารนี้ลงนามแล้ว ถ้าแก้ไขต้องพิมพ์ให้ลงนามใหม่ — ต้องการแก้ไขต่อไหม?')) return;
    who().then(function(by){
      var snap = { idNumber:f.idNumber, address:f.address, age:f.age, prefix:f.prefix, position:f.position, department:f.department, startDate:f.startDate, contractEnd:f.contractEnd, probationDays:f.probationDays, docDate:f.docDate, hours:f.hours, dayOff:f.dayOff, breakTime:f.breakTime, workplace:f.workplace, signPlace:f.signPlace, signerName:f.signerName, signerTitle:f.signerTitle, witness1:f.witness1, witness2:f.witness2 };
      if(old){
        Object.assign(old, { fromDoc:f.fromDoc||old.fromDoc||'', empCode:f.empCode, empName:f.empName, company:f.company, snap:snap, updatedAt:new Date().toISOString(), updatedBy:by });
        if(old.status==='ลงนามแล้ว'){ old.status='ร่าง'; delete old.signedAt; }
        editingId = null; persist(old); SAL[old.id] = f.salary;
        printDoc([KINDS[kind].label, f.empCode, f.empName].filter(Boolean).join('_'), build(kind,f));
        closeModal(); render(); toast('บันทึกการแก้ไขแล้ว'); return;
      }
      var rec = { id:uid('ctd_'), empCode:f.empCode, empName:f.empName, company:f.company, kind:kind, createdAt:new Date().toISOString(), by:by, status:'ร่าง', files:[],
        fromDoc:f.fromDoc||'', snap:snap };
      DOCS.push(rec); persist(rec); SAL[rec.id] = f.salary;
      printDoc([KINDS[kind].label, f.empCode, f.empName].filter(Boolean).join('_'), build(kind,f));
      closeModal(); render(); toast('สร้างเอกสารแล้ว');
    });
  };
  /* แก้ไขเอกสารที่สร้างแล้ว: เปิดฟอร์มเดิมพร้อมข้อมูลที่บันทึกไว้ · บันทึกทับรายการเดิม (ไฟล์แนบคงไว้) */
  window.ctEdit = function(id){
    var d = DOCS.find(function(x){ return x.id===id; }); if(!d || !KINDS[d.kind]) return;
    window.ctNew(d.kind); editingId = id;
    var set = function(k,v){ var el = document.getElementById(k); if(el && v!=null && v!=='') el.value = v; };
    var sel = document.getElementById('ct_emp');
    if(sel && d.empCode && !Array.from(sel.options).some(function(o){ return o.value===d.empCode; })){ var o = document.createElement('option'); o.value = d.empCode; o.textContent = d.empName+' ('+d.empCode+')'; sel.appendChild(o); }
    set('ct_emp', d.empCode || (d.fromDoc ? 'doc:'+d.fromDoc : '')); set('ct_co', d.company); window.ctFill();
    var sn = d.snap||{};
    set('ct_name', d.empName); set('ct_pre', sn.prefix); set('ct_id', sn.idNumber); set('ct_addr', sn.address); set('ct_age', sn.age); set('ct_pos', sn.position); set('ct_dept', sn.department); set('ct_start', sn.startDate); set('ct_end', sn.contractEnd); set('ct_prob', sn.probationDays);
    set('ct_date', sn.docDate); set('ct_hours', sn.hours); set('ct_off', sn.dayOff); set('ct_break', sn.breakTime); set('ct_place', sn.workplace); set('ct_splace', sn.signPlace);
    set('ct_sname', sn.signerName); set('ct_stitle', sn.signerTitle); set('ct_w1', sn.witness1); set('ct_w2', sn.witness2);
    window.ctFill('age');
    var h = document.querySelector('#ctModal h3'); if(h) h.textContent = '✏️ แก้ไข'+KINDS[d.kind].label;
    var go = document.getElementById('ct_go'); if(go) go.textContent = '💾 บันทึกการแก้ไขและพิมพ์';
    var form = document.querySelector('#ctModal .ct-form');
    if(form) form.insertAdjacentHTML('beforebegin', '<div class="ct-warn" style="margin-bottom:10px">'+(d.kind!=='nda'?'เงินเดือนไม่ได้เก็บไว้ในระบบ — กรอกใหม่ก่อนพิมพ์ ถ้าเว้นว่างจะเป็นช่องให้เขียนเอง':'ตรวจข้อมูลแล้วกดบันทึก')+(d.status==='ลงนามแล้ว'?'<br><b>เอกสารนี้ลงนามแล้ว</b> — บันทึกการแก้ไขจะเปลี่ยนสถานะกลับเป็น "ร่าง" เพื่อพิมพ์ลงนามใหม่ (ไฟล์ที่แนบไว้ยังอยู่)':'')+'</div>');
  };
  /* ---------- ส่งผู้สมัครที่ทำสัญญาแล้วเข้าฐานข้อมูลพนักงาน (HR ระบุรหัสเอง · แสดงรหัสล่าสุดในระบบเป็นข้อมูลอ้างอิง) ---------- */
  var DEF_PREFIX = { CMN:'CB', CIL:'CIL' };
  function isNewHire(d){ return d.kind!=='nda' && !(d.empCode && (DB.employees||[]).some(function(e){ return e.empCode===d.empCode; })); }
  function codeParts(c){ var m = String(c||'').trim().toUpperCase().match(/^([A-Z]+)-?(\d+)$/); return m ? { pre:m[1], n:+m[2], w:m[2].length } : null; }
  /* รหัสถัดไปของ prefix: มากสุดจากพนักงานทุกบริษัท/ทุกสถานะ + รหัสที่สัญญาอื่นจองไว้ แล้ว +1 (จำนวนหลักเท่าเดิม ขั้นต่ำ 3 หลัก) */
  function nextCode(pre){
    var max = 0, w = 3;
    (DB.employees||[]).map(function(e){ return e.empCode; }).concat(DOCS.map(function(d){ return d.empCode; })).forEach(function(c){
      var p = codeParts(c); if(p && p.pre===pre){ if(p.n>max) max = p.n; if(p.w>w) w = p.w; }
    });
    return pre + String(max+1).padStart(w,'0');
  }
  function prefixesOf(co){
    var set = {}; set[DEF_PREFIX[co]||'CB'] = 1;
    (DB.employees||[]).forEach(function(e){ var p = codeParts(e.empCode); if(p && (e.company||'CMN')===co) set[p.pre] = 1; });
    set.PT = 1; return Object.keys(set);
  }
  window.ctToEmp = function(id){
    var d = DOCS.find(function(x){ return x.id===id; }); if(!d) return;
    var sn = d.snap||{}, co = d.company||'CMN', pre = DEF_PREFIX[co]||'CB';
    var type = d.kind==='fixed' ? 'สัญญาจ้าง' : 'ประจำ';
    modal('<h3 style="margin-top:0">👤 ส่งเข้าฐานข้อมูลพนักงาน</h3>'
      +'<div class="sub" style="margin-bottom:10px">'+esc(d.empName)+' · '+esc((KINDS[d.kind]||{}).label||'')+' · '+esc(co)+'</div>'
      +'<div class="ct-form">'
      +'<div class="full"><label>รหัสพนักงาน * (ระบุเอง — ตรวจกับทะเบียนพนักงาน/เงินเดือนก่อน)</label><input id="te_code" placeholder="เช่น '+attr(pre)+'xxx" autocomplete="off">'
      +'<div class="small">รหัสล่าสุดที่มีในระบบ: '+prefixesOf(co).map(function(p){ var n = nextCode(p), c = codeParts(n); return c.n>1 ? esc(p+String(c.n-1).padStart(c.w,'0')) : ''; }).filter(Boolean).join(' · ')+'</div></div>'
      +'<div><label>ชื่อ-นามสกุล</label><input id="te_name" value="'+attr(d.empName)+'"></div>'
      +'<div><label>ชื่อเล่น</label><input id="te_nick"></div>'
      +'<div><label>ตำแหน่ง</label><input id="te_pos" value="'+attr(sn.position||'')+'"></div>'
      +'<div><label>แผนก</label><input id="te_dept" value="'+attr(sn.department||'')+'"></div>'
      +'<div><label>ประเภทการจ้าง</label><select id="te_type">'+['ประจำ','ทดลองงาน','สัญญาจ้าง','พาร์ทไทม์'].map(function(t){ return '<option'+(t===type?' selected':'')+'>'+t+'</option>'; }).join('')+'</select></div>'
      +'<div><label>วันเริ่มงาน</label><input id="te_start" type="date" value="'+attr(sn.startDate||'')+'"></div>'
      +'<div><label>จำนวนวันทดลองงาน</label><input id="te_prob" type="number" value="'+attr(sn.probationDays||120)+'"></div>'
      +(d.kind==='fixed'?'<div><label>วันสิ้นสุดสัญญาจ้าง</label><input id="te_end" type="date" value="'+attr(sn.contractEnd||'')+'"></div>':'')
      +'<div><label>วันเกิด</label><input id="te_birth" type="date"></div>'
      +'<div><label>เบอร์โทร</label><input id="te_phone"></div>'
      +'<div><label>Email</label><input id="te_email" type="email"></div>'
      +'</div><div class="ct-warn" style="margin-top:10px">ฝ่าย หัวหน้างาน Job Code และระดับ — เพิ่มต่อได้ที่หน้าพนักงานหลังส่งแล้ว</div>'
      +'<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button class="btn-ghost" onclick="ctClose()">ยกเลิก</button><button class="btn-primary" onclick="ctToEmpSave(\''+attr(id)+'\')">บันทึกเข้าฐานข้อมูลพนักงาน</button></div>');
  };
  window.ctToEmpSave = function(id){
    var d = DOCS.find(function(x){ return x.id===id; }); if(!d) return;
    var code = val('te_code').toUpperCase(), name = val('te_name');
    if(!code || !name){ toast('กรุณาระบุรหัสพนักงานและชื่อ-นามสกุล'); var c = document.getElementById(code?'te_name':'te_code'); if(c) c.focus(); return; }
    DB.employees = DB.employees||[];
    if(DB.employees.some(function(e){ return String(e.empCode).toUpperCase()===code; })){ toast('รหัส "'+code+'" ถูกใช้แล้ว — ใช้รหัสอื่น'); return; }
    var rec = { empCode:code, fullName:name, nickname:val('te_nick'), company:d.company||'CMN', employmentType:val('te_type')||'ประจำ', contractEndDate:val('te_end'),
      division:'', department:val('te_dept'), position:val('te_pos'), jobCode:'', level:'', parentId:null, supervisorEmail:'', phone:val('te_phone'), email:val('te_email'),
      birthDate:val('te_birth'), startDate:val('te_start'), probationDays:Number(val('te_prob'))||120, status:'Active', endDate:'', note:'สร้างจากสัญญาจ้าง', dottedLineManagerCodes:[],
      emergencyName:'', emergencyPhone:'', emergencyRelation:'', idNumber:(d.snap||{}).idNumber||'', updatedAt:new Date().toISOString() };
    DB.employees.push(rec);
    try{ if(window.hrdAudit) hrdAudit(code,[{field:'empCode',label:'เพิ่มพนักงานใหม่',from:'',to:name}],'เพิ่มพนักงานจากสัญญาจ้าง'); }catch(e){}
    d.empCode = code; d.empName = name;
    var linked = DOCS.filter(function(x){ return x.fromDoc===d.id; }); linked.forEach(function(x){ x.empCode = code; x.empName = name; });
    saveDB(); persist.apply(null, [d].concat(linked)); closeModal(); render();
    try{ if(typeof renderEmployeesTable==='function') renderEmployeesTable(); if(typeof renderEmployeeSummary==='function') renderEmployeeSummary(); }catch(e){}
    toast('เพิ่ม '+name+' เป็นพนักงานรหัส '+code+' แล้ว');
  };
  window.ctToPay = function(id){
    var d = DOCS.find(function(x){ return x.id===id; }); if(!d || !d.empCode || !window.plSendRate) return;
    window.plSendRate({ code:d.empCode, name:d.empName, salary:SAL[d.id], from:(d.snap||{}).startDate, note:'สัญญาจ้าง ลงวันที่ '+((d.snap||{}).docDate||String(d.createdAt||'').slice(0,10)),
      onDone:function(){ d.payrollAt = new Date().toISOString(); persist(d); render(); } });
  };
  window.ctReprint = function(id){
    var d = DOCS.find(function(x){ return x.id===id; }); if(!d) return;
    var e = (DB.employees||[]).find(function(x){ return x.empCode===d.empCode; }) || {};
    var f = Object.assign({ company:d.company, empCode:d.empCode, empName:d.empName, address:'', salary:'' }, d.snap||{});
    if(!f.idNumber) f.idNumber = e.idNumber||''; if(!f.age) f.age = ageAt(e.birthDate, f.docDate);
    if(d.kind!=='nda') toast('พิมพ์ซ้ำ: เงินเดือนไม่ได้บันทึกไว้ จะเป็นช่องว่างให้เขียนเอง (หรือกด ✏️ แก้ไข เพื่อกรอก)');
    printDoc([KINDS[d.kind].label, d.empCode, d.empName].filter(Boolean).join('_'), build(d.kind,f));
  };
  window.ctStatus = function(id,s){ var d=DOCS.find(function(x){return x.id===id;}); if(!d) return; d.status=s; if(s==='ลงนามแล้ว') d.signedAt=new Date().toISOString(); persist(d); render(); };
  window.ctDel = function(id){ if(!confirm('ลบรายการเอกสารนี้ใช่ไหม? (ไฟล์ที่แนบไว้จะถูกลบด้วย กู้คืนไม่ได้)')) return;
    var d=DOCS.find(function(x){return x.id===id;}); if(d&&d.files&&d.files.length){ try{ supabaseClient.storage.from('resumes').remove(d.files.map(function(f){return f.path;})); }catch(e){} }
    DOCS=DOCS.filter(function(x){return x.id!==id;});
    supabaseClient.from('hr_contract_docs').update({deleted_at:new Date().toISOString()}).eq('id',id).then(function(r){ if(r.error) toast('ลบไม่สำเร็จ: '+r.error.message); });
    paint(); };

  /* ---------- ไฟล์ที่ลงนาม ---------- */
  window.ctFileAdd = function(id){
    var inp=document.createElement('input'); inp.type='file'; inp.multiple=true; inp.accept='.pdf,image/*,.doc,.docx';
    inp.onchange=function(){
      var files=Array.from(inp.files||[]); if(!files.length) return;
      supabaseClient.auth.getSession().then(function(r){
        if(!r||!r.data||!r.data.session){ toast('ต้องล็อกอินก่อนจึงจะแนบไฟล์ได้'); return; }
        var d=DOCS.find(function(x){return x.id===id;}); if(!d) return; d.files=d.files||[];
        Promise.all(files.map(function(f){
          if(f.size>10*1024*1024){ toast('ไฟล์ '+f.name+' ใหญ่เกิน 10 MB'); return Promise.resolve(); }
          var path='hrd/cdoc/'+id+'/'+Date.now()+'_'+Math.random().toString(36).slice(2,6)+'_'+f.name.replace(/[^\w.\-]+/g,'_');
          return supabaseClient.storage.from('resumes').upload(path,f,{contentType:f.type||'application/octet-stream'}).then(function(u){
            if(u.error) toast('แนบไฟล์ไม่สำเร็จ: '+u.error.message+' (ต้องรัน recruit_setup.sql ใน Supabase ก่อน)');
            else d.files.push({name:f.name,path:path,size:f.size,at:new Date().toISOString()});
          });
        })).then(function(){ if(d.files.length && d.status!=='ลงนามแล้ว'){ d.status='ลงนามแล้ว'; d.signedAt=new Date().toISOString(); } persist(d); render(); toast('แนบไฟล์แล้ว'); });
      });
    };
    inp.click();
  };
  window.ctFileOpen = function(id,i){
    var d=DOCS.find(function(x){return x.id===id;}), f=d&&d.files&&d.files[i]; if(!f) return;
    var w=window.open('','_blank');
    supabaseClient.storage.from('resumes').createSignedUrl(f.path,3600).then(function(r){
      if(r.error){ if(w) w.close(); toast('เปิดไฟล์ไม่สำเร็จ: '+r.error.message); } else if(w) w.location.href=r.data.signedUrl; else toast('เบราว์เซอร์บล็อกหน้าต่างใหม่');
    });
  };
  window.ctFileDel = function(id,i){
    var d=DOCS.find(function(x){return x.id===id;}), f=d&&d.files&&d.files[i]; if(!f) return;
    if(!confirm('ลบไฟล์ "'+f.name+'" ใช่ไหม? (กู้คืนไม่ได้)')) return;
    try{ supabaseClient.storage.from('resumes').remove([f.path]); }catch(e){}
    d.files.splice(i,1); persist(d); render();
  };

  /* ---------- แก้ไขแม่แบบ / ผู้ลงนาม ---------- */
  window.ctEditTpl = function(){
    var ph = ['company','companyRegNo','companyAddress','empTitleName','empName','age','idNumber','address','position','department','startDate','probationDays','contractEnd','salary','salaryText','hours','dayOff','breakTime','workplace','signPlace','signerName','signerTitle','docDate'];
    var sg = settings().signer;
    modal('<h3 style="margin-top:0">⚙️ แก้ไขแม่แบบเอกสาร</h3>'
      +'<div class="ct-warn">ตัวแปรที่ใช้ได้ (พิมพ์ในรูปแบบ <code>{{ชื่อตัวแปร}}</code> ระบบจะเติมข้อมูลให้อัตโนมัติ):<br><code>'+ph.map(function(p){return '{{'+p+'}}';}).join(' ')+'</code><br>บรรทัดแรก = หัวเรื่อง · 1 บรรทัด = 1 ย่อหน้า · ขึ้นต้น <code>[R]</code> = ชิดขวา · "ข้อ 1 หัวข้อ" = หัวข้อตัวหนา · "ข้อ 1. ข้อความ" = ย่อหน้าขึ้นต้นตัวหนา · "(ก)" / "3.1" / "- " = ย่อหน้าย่อย</div>'
      +'<div class="ct-form">'+['CMN','CIL'].map(function(c){ var x = signerOf(c), k = c.toLowerCase();
        return '<div class="full"><b>'+c+' — '+esc(CO[c].th)+'</b></div>'
          +'<div><label>ผู้ลงนาม (ใส่คำนำหน้า)</label><input id="st_'+k+'_n" value="'+attr(x.name)+'"></div><div><label>ตำแหน่ง</label><input id="st_'+k+'_t" value="'+attr(x.title)+'"></div>'
          +'<div><label>พยานคนที่ 1</label><input id="st_'+k+'_w1" value="'+attr(x.w1)+'"></div><div><label>พยานคนที่ 2</label><input id="st_'+k+'_w2" value="'+attr(x.w2)+'"></div>'
          +'<div><label>ทะเบียนนิติบุคคลเลขที่</label><input id="st_'+k+'_r" value="'+attr(x.regNo)+'"></div><div><label>ที่ตั้งสำนักงาน</label><input id="st_'+k+'_a" value="'+attr(x.address)+'"></div>'; }).join('')
      +['contract','fixed','nda'].map(function(k){ return '<div class="full"><label>'+KINDS[k].label+' <a href="#" onclick="ctResetTpl(\''+k+'\');return false">รีเซ็ตเป็นค่าเริ่มต้น</a></label><textarea id="tp_'+k+'" rows="9">'+esc(tpl(k))+'</textarea></div>'; }).join('')
      +'</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button class="btn-ghost" onclick="ctClose()">ยกเลิก</button><button class="btn-primary" onclick="ctSaveTpl()">บันทึก</button></div>');
  };
  window.ctResetTpl = function(k){ var t=document.getElementById('tp_'+k); if(t && confirm('กลับไปใช้ข้อความเริ่มต้น?')) t.value = DEFAULT_TPL[k]; };
  window.ctSaveTpl = function(){
    var s = settings();
    ['contract','fixed','nda'].forEach(function(k){ var v = document.getElementById('tp_'+k).value; if(v.trim() && v!==DEFAULT_TPL[k]) s[k]=v; else delete s[k]; });
    ['CMN','CIL'].forEach(function(c){ var k = c.toLowerCase(); s.signer[c] = { name:val('st_'+k+'_n'), title:val('st_'+k+'_t'), w1:val('st_'+k+'_w1'), w2:val('st_'+k+'_w2'), regNo:val('st_'+k+'_r'), address:val('st_'+k+'_a') }; });
    saveDB(); closeModal(); toast('บันทึกแม่แบบแล้ว');
  };

  /* ---------- ติดตั้งแท็บย่อยใน "ติดตามการเริ่มงาน" ---------- */
  function install(){
    var ref = document.getElementById('onboardSubBtnCalendar') || document.getElementById('onboardSubBtnNamecard');
    var refView = document.getElementById('onboarding-sub-calendar') || document.getElementById('onboarding-sub-namecard');
    if(!ref || !refView || document.getElementById('onboarding-sub-contracts')) return;
    var btn = document.createElement('button'); btn.className='subnav-btn'; btn.id='onboardSubBtnContracts';
    btn.setAttribute('onclick',"showOnboardingSubtab('contracts')"); btn.textContent='📝 สัญญาจ้าง & NDA';
    ref.insertAdjacentElement('afterend', btn);
    var view = document.createElement('div'); view.className='subview'; view.id='onboarding-sub-contracts'; view.innerHTML='<div id="contractsPanel"></div>';
    refView.insertAdjacentElement('afterend', view);
    var prev = window.showOnboardingSubtab;
    window.showOnboardingSubtab = function(name){
      var on = name==='contracts';
      prev(name);
      view.classList.toggle('active', on); btn.classList.toggle('active', on);
      if(on){
        ['onboarding-sub-calendar'].forEach(function(id){ var e=document.getElementById(id); if(e) e.classList.remove('active'); });
        ['onboardSubBtnCalendar'].forEach(function(id){ var e=document.getElementById(id); if(e) e.classList.remove('active'); });
        refresh();
      }
    };
    showOnboardingSubtab = window.showOnboardingSubtab;
  }
  install();
})();
