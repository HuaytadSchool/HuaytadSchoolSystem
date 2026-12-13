// ===========================================================================
// print.js — Leave form document (แบบใบลาป่วย ลาคลอดบุตร ลากิจส่วนตัว)
// ===========================================================================

const SCHOOL_NAME = 'โรงเรียนบ้านห้วยตาด';
// Populated from DB settings at boot (auth.js routeByRole); shared for all users
let DIRECTOR_NAME  = '';
let PREPARER_NAME  = '';
let PREPARER_POSITION = 'ครูโรงเรียนบ้านห้วยตาด';

function leaveKind(name) {
  const n = String(name || '');
  if (n.includes('ป่วย')) return 'sick';
  if (n.includes('คลอด')) return 'maternity';
  if (n.includes('กิจ')) return 'personal';
  return '';
}

// Build "คำนำหน้า+ชื่อ สกุล" with a single space before the surname, collapsing
// any doubles. Guards the name-sticking bug when name/surname arrive merged or
// when the HR fallback passes a pre-joined teacher_name with no surname field.
function fullName(t) {
  const prefix = String(t.prefix || '').trim();
  const name = String(t.name || '').trim();
  const surname = String(t.surname || '').trim();
  // If name already ends with the surname (pre-joined), don't append it twice.
  const base = surname && !name.endsWith(surname) ? `${name} ${surname}` : name;
  return `${prefix}${base}`.replace(/\s+/g, ' ').trim();
}

window.printLeaveForm = (reqId) => {
  const rec = _teacherData.history.find(r => r.id == reqId);
  if (!rec) { toast('ไม่พบข้อมูลใบลา'); return; }
  openPrint(buildLeaveFormHtml(rec, currentUser, _teacherData.quotas));
};
window.printLeaveFormHr = (reqId) => {
  const rec = _hrData.records.find(r => r.id == reqId);
  if (!rec) { toast('ไม่พบข้อมูลใบลา'); return; }
  const teacher = _hrData.teachers.find(t => t.id == rec.teacher_id) || { name: rec.teacher_name, department: rec.department };
  openPrint(buildLeaveFormHtml(rec, teacher, null));
};

function parseDocDate(rec) {
  const raw = rec.created_at || rec.created_date || rec.submitted_at || rec.timestamp || rec.start_date;
  if (!raw) return new Date();
  if (raw instanceof Date) return raw;
  const str = String(raw).trim();
  const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
  const d = new Date(str);
  return isNaN(d.getTime()) ? new Date() : d;
}

function fmtThaiFullDate(isoStr) {
  if (!isoStr) return '';
  const d = parseISO(isoStr);
  if (!d) return '';
  return `${d.getDate()} ${THAI_MONTHS_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
}

function buildLeaveFormHtml(rec, teacher, quotas) {
  const box = (on) => `<span style="display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border:1px solid #000;vertical-align:middle;margin:0 4px">${on ? svg('check', 10, 3) : ''}</span>`;
  const parenBox = (on) => `( ${on ? '✓' : '&nbsp;&nbsp;'} )`;
  const fill = (text, min, align = 'left') => `<span style="display:inline-block;border-bottom:1px dotted #000;min-width:${min};text-align:${align};padding:0 6px">${esc(text == null ? '' : text)}</span>`;

  const kind = leaveKind(rec.type_name || typeName(rec.leave_type_id));
  const doc = parseDocDate(rec);
  const docDay = doc.getDate();
  const docMonth = THAI_MONTHS_FULL[doc.getMonth()];
  const docYear = doc.getFullYear() + 543;

  const from = normDate(rec.start_date), to = normDate(rec.end_date);
  const name = fullName(teacher);
  const position = teacher.position || (ROLE_META[teacher.role] ? ROLE_META[teacher.role].label : 'ครู');
  const affiliationStr = `${SCHOOL_NAME} สำนักงานเขตพื้นที่การศึกษาประถมศึกษาเลย เขต 1`;

  // Retrieve prior approved history records for this teacher in current fiscal year
  const historyList = (window._teacherData && Array.isArray(_teacherData.history) && _teacherData.history.length)
    ? _teacherData.history
    : ((window._hrData && Array.isArray(_hrData.records))
      ? _hrData.records.filter(r => String(r.teacher_id) === String(rec.teacher_id || teacher.id))
      : []);

  const fyYear = doc.getMonth() >= 9 ? doc.getFullYear() + 1 : doc.getFullYear();
  const fyStart = `${fyYear - 1}-10-01`;
  const fyEnd = `${fyYear}-09-30`;

  const approvedPriorLeaves = historyList.filter(r => {
    if (r.id == rec.id) return false;
    if (r.status !== 'Approved') return false;
    const sDate = normDate(r.start_date);
    return sDate >= fyStart && sDate <= fyEnd && sDate <= normDate(rec.start_date);
  });

  // Find the last previous leave prior to this request
  const sortedPrior = approvedPriorLeaves.slice().sort((a, b) => normDate(b.start_date).localeCompare(normDate(a.start_date)));
  const lastLeave = sortedPrior[0] || null;
  const lastKind = lastLeave ? leaveKind(lastLeave.type_name || typeName(lastLeave.leave_type_id)) : '';
  const lastFromStr = lastLeave ? fmtThaiFullDate(normDate(lastLeave.start_date)) : '';
  const lastToStr = lastLeave ? fmtThaiFullDate(normDate(lastLeave.end_date)) : '';
  const lastDaysStr = lastLeave ? (lastLeave.half_day ? 'ครึ่ง' : String(lastLeave.total_days || '')) : '';

  // Subject title: "ขออนุญาตลากิจ" / "ขออนุญาตลาป่วย" / "ขออนุญาตลาคลอดบุตร"
  let subjectStr = 'ขออนุญาตลา' + String(rec.type_name || typeName(rec.leave_type_id)).replace(/^ลา/, '');
  if (kind === 'personal') subjectStr = 'ขออนุญาตลากิจ';
  if (kind === 'sick') subjectStr = 'ขออนุญาตลาป่วย';
  if (kind === 'maternity') subjectStr = 'ขออนุญาตลาคลอดบุตร';

  // Table 1: สถิติการลาในปีงบประมาณนี้ (4 flat columns matching real form)
  const statRow1 = (label, matcher) => {
    const prevMatches = approvedPriorLeaves.filter(r => String(r.type_name || typeName(r.leave_type_id)).includes(matcher));
    const prevDays = prevMatches.reduce((sum, r) => sum + (Number(r.total_days) || 0), 0);

    const isThisType = (kind && matcher && String(rec.type_name || typeName(rec.leave_type_id)).includes(matcher));
    const thisDays = isThisType ? (Number(rec.total_days) || 0) : 0;

    let displayPrevDays = prevDays > 0 ? prevDays : '';
    if (historyList.length === 0 && quotas) {
      const q = (quotas || []).find(x => String(x.type_name || '').includes(matcher));
      const used = q ? Number(q.used_days) || 0 : 0;
      if (used > 0) {
        const bDays = isThisType ? Math.max(0, used - thisDays) : used;
        displayPrevDays = bDays > 0 ? bDays : '';
      }
    }

    const totalDaysVal = (displayPrevDays === '' ? 0 : Number(displayPrevDays)) + thisDays;
    const displayTotalDays = totalDaysVal > 0 ? totalDaysVal : '';
    const displayThisDays = isThisType ? (thisDays || '') : '';

    return `<tr>
      <td style="border:1px solid #000;padding:4px 6px;text-align:left">${label}</td>
      <td style="border:1px solid #000;padding:4px 6px;text-align:center">${displayPrevDays}</td>
      <td style="border:1px solid #000;padding:4px 6px;text-align:center">${displayThisDays}</td>
      <td style="border:1px solid #000;padding:4px 6px;text-align:center">${displayTotalDays}</td>
    </tr>`;
  };

  // Table 2: รับทราบผลการพิจารณา... สถิติการลา รวมครั้งนี้ (ครั้ง | วัน)
  const statRow2 = (label, matcher) => {
    const isThis = isThisTypeMatches(matcher);
    const allMatches = approvedPriorLeaves.concat(isThis ? [rec] : []).filter(r => String(r.type_name || typeName(r.leave_type_id)).includes(matcher));
    const totalCount = allMatches.length;
    const totalDays = allMatches.reduce((sum, r) => sum + (Number(r.total_days) || 0), 0);
    return `<tr>
      <td style="border:1px solid #000;padding:4px 6px;text-align:left">${label}</td>
      <td style="border:1px solid #000;padding:4px 6px;text-align:center">${totalCount || ''}</td>
      <td style="border:1px solid #000;padding:4px 6px;text-align:center">${totalDays || ''}</td>
    </tr>`;
  };

  function isThisTypeMatches(matcher) {
    return kind && matcher && String(rec.type_name || typeName(rec.leave_type_id)).includes(matcher);
  }

  const approved = rec.status === 'Approved';
  const line = 'display:inline-block;border-bottom:1px dotted #000;';

  // Lookup HR teacher (Level 1 Inspector)
  let hrName = PREPARER_NAME || '';
  let hrPosition = PREPARER_POSITION || 'ครูโรงเรียนบ้านห้วยตาด';
  if (rec.approver_l1_id) {
    const hrObj = (window._hrData && Array.isArray(_hrData.teachers))
      ? _hrData.teachers.find(t => String(t.id) === String(rec.approver_l1_id))
      : (window._teacherData && String(teacher.id) === String(rec.approver_l1_id) ? teacher : null);
    if (hrObj) {
      hrName = fullName(hrObj);
      hrPosition = hrObj.position || PREPARER_POSITION || 'ครูโรงเรียนบ้านห้วยตาด';
    }
  }

  // HR Approval date
  const hrRaw = rec.l1_approved_at || rec.hr_approved_at;
  const hrDoc = hrRaw ? parseDocDate({ created_at: hrRaw }) : ((rec.status === 'Pending_Director' || approved) ? doc : null);
  const hrDateStr = hrDoc ? `${hrDoc.getDate()} / ${THAI_MONTHS_FULL[hrDoc.getMonth()]} / ${hrDoc.getFullYear() + 543}` : '';
  const hrDateLineHtml = hrDateStr
    ? `<div>วันที่ ${fill(hrDateStr, '150px', 'center')}</div>`
    : `<div>วันที่ <span style="${line}min-width:35px">&nbsp;</span> / <span style="${line}min-width:45px">&nbsp;</span> / <span style="${line}min-width:50px">&nbsp;</span></div>`;

  // Director Approval date
  const dirRaw = rec.approved_at || rec.approved_date || rec.updated_at;
  const dirDoc = dirRaw ? parseDocDate({ created_at: dirRaw }) : (approved ? doc : null);
  const dirDateStr = dirDoc ? `${dirDoc.getDate()} / ${THAI_MONTHS_FULL[dirDoc.getMonth()]} / ${dirDoc.getFullYear() + 543}` : '';
  const dirDateLineHtml = dirDateStr
    ? `<div>วันที่ ${fill(dirDateStr, '150px', 'center')}</div>`
    : `<div>วันที่ <span style="${line}min-width:35px">&nbsp;</span> / <span style="${line}min-width:45px">&nbsp;</span> / <span style="${line}min-width:50px">&nbsp;</span></div>`;

  const contactVal = rec.contact || teacher.address || '';

  return `
  <div class="leave-form-doc" style="max-width:720px;margin:0 auto;padding:0;font-family:'TH Sarabun New','TH SarabunPSK','Sarabun',sans-serif;font-size:15.5px;color:#000;line-height:1.52">
    <div style="text-align:center;font-size:19px;font-weight:700;margin-bottom:10px">แบบใบลาป่วย ลาคลอดบุตร ลากิจส่วนตัว</div>

    <div style="text-align:right;margin-bottom:8px;line-height:1.55">
      <div>เขียนที่ ${fill(SCHOOL_NAME, '220px', 'center')}</div>
      <div>วันที่ ${fill(docDay, '35px', 'center')} เดือน ${fill(docMonth, '110px', 'center')} พ.ศ. ${fill(docYear, '65px', 'center')}</div>
    </div>

    <div>เรื่อง ${fill(subjectStr, '320px', 'left')}</div>
    <div>เรียน ${fill('ผู้อำนวยการ' + SCHOOL_NAME, '480px', 'left')}</div>

    <div style="margin-top:4px">ข้าพเจ้า ${fill(name, '240px', 'left')} ตำแหน่ง ${fill(position, '180px', 'left')}</div>
    <div>สังกัด ${fill(affiliationStr, '520px', 'left')}</div>

    <div style="margin-top:6px;padding-left:36px;line-height:1.5">
      <div>ขอลา</div>
      <div style="padding-left:24px">${parenBox(kind === 'sick')} ป่วย</div>
      <div style="padding-left:24px">${parenBox(kind === 'personal')} กิจส่วนตัว &nbsp;&nbsp; เนื่องจาก ${fill(kind === 'personal' ? rec.reason : (kind === 'sick' ? rec.reason : ''), '380px', 'left')}</div>
      <div style="padding-left:24px">${parenBox(kind === 'maternity')} คลอดบุตร</div>
    </div>

    <div style="margin-top:6px">ตั้งแต่วันที่ ${fill(fmtThaiFullDate(from), '160px', 'center')} ถึงวันที่ ${fill(fmtThaiFullDate(to), '160px', 'center')} มีกำหนด ${fill(rec.total_days, '40px', 'center')} วัน</div>
    <div>ข้าพเจ้าได้ลา ${parenBox(lastKind === 'sick')} ป่วย ${parenBox(lastKind === 'personal')} กิจส่วนตัว ${parenBox(lastKind === 'maternity')} คลอดบุตร ครั้งสุดท้ายตั้งแต่วันที่ ${fill(lastFromStr, '140px', 'center')}</div>
    <div>ถึงวันที่ ${fill(lastToStr, '140px', 'center')} มีกำหนด ${fill(lastDaysStr, '40px', 'center')} วัน ในระหว่างลาจะติดต่อข้าพเจ้าได้ที่</div>
    <div style="display:flex;align-items:baseline;gap:8px;margin-top:2px">
      <span style="flex:1;border-bottom:1px dotted #000;padding:0 4px;min-height:18px">${esc(contactVal)}</span>
      <span style="white-space:nowrap">หมายเลขโทรศัพท์</span>
      <span style="min-width:180px;border-bottom:1px dotted #000;text-align:center;padding:0 4px">${esc(formatPhone(rec.phone || teacher.phone || ''))}</span>
    </div>

    <div style="margin-top:10px;text-align:right;padding-right:20px">
      <div style="display:inline-block;text-align:center;line-height:1.55">
        <div>(ลงชื่อ) <span style="${line}min-width:170px">&nbsp;</span> ผู้ลา</div>
        <div>( ${esc(name)} )</div>
      </div>
    </div>

    <div style="display:flex;gap:18px;margin-top:10px;align-items:flex-start">
      <!-- Left side: Table 1, Inspector, Table 2 -->
      <div style="flex:1.1">
        <div style="font-weight:700;margin-bottom:4px;font-size:14.5px">สถิติการลาในปีงบประมาณนี้</div>
        <table style="border-collapse:collapse;width:100%;font-size:13.5px;line-height:1.25;text-align:center">
          <thead>
            <tr>
              <th style="border:1px solid #000;padding:3px 4px;width:30%">ประเภทลา</th>
              <th style="border:1px solid #000;padding:3px 4px;width:23%">ลามาแล้ว<br>(วันทำการ)</th>
              <th style="border:1px solid #000;padding:3px 4px;width:23%">ลาครั้งนี้<br>(วันทำการ)</th>
              <th style="border:1px solid #000;padding:3px 4px;width:24%">รวมเป็น<br>(วันทำการ)</th>
            </tr>
          </thead>
          <tbody>
            ${statRow1('ป่วย', 'ป่วย')}
            ${statRow1('กิจส่วนตัว', 'กิจ')}
            ${statRow1('คลอดบุตร', 'คลอด')}
          </tbody>
        </table>

        <div style="margin-top:8px;text-align:center;font-size:13.5px;line-height:1.55">
          <div>(ลงชื่อ) <span style="${line}min-width:140px">&nbsp;</span> ผู้ตรวจ</div>
          <div>( ${hrName ? esc(hrName) : '........................................'} )</div>
          <div>ตำแหน่ง ${fill(hrPosition, '160px', 'center')}</div>
          ${hrDateLineHtml}
        </div>

        <div style="margin-top:8px;padding-top:4px;font-size:13px">
          <div style="font-weight:700">รับทราบผลการพิจารณาอนุญาตการลาและสถิติการลา</div>
          <div>- ผลการพิจารณา ${parenBox(approved)} อนุญาต ${parenBox(rec.status === 'Rejected')} ไม่อนุญาต</div>
          <div style="font-weight:700;margin-top:4px">สถิติการลา รวมครั้งนี้</div>
          <table style="border-collapse:collapse;width:100%;font-size:13px;line-height:1.2;text-align:center;margin-top:3px">
            <thead>
              <tr>
                <th rowspan="2" style="border:1px solid #000;padding:3px;width:50%">ประเภทการลา</th>
                <th colspan="2" style="border:1px solid #000;padding:3px">จำนวน</th>
              </tr>
              <tr>
                <th style="border:1px solid #000;padding:3px;width:25%">ครั้ง</th>
                <th style="border:1px solid #000;padding:3px;width:25%">วัน</th>
              </tr>
            </thead>
            <tbody>
              ${statRow2('ป่วย', 'ป่วย')}
              ${statRow2('กิจ', 'กิจ')}
            </tbody>
          </table>
          <div style="margin-top:6px;text-align:center;line-height:1.5">
            <div>(ลงชื่อ) <span style="${line}min-width:150px">&nbsp;</span> ผู้รับทราบ</div>
            <div>( ${esc(name)} )</div>
            <div>ตำแหน่ง ${fill(position, '150px', 'center')}</div>
          </div>
        </div>
      </div>

      <!-- Right side: Manager Opinion & Director Order -->
      <div style="flex:1">
        <div style="font-weight:700;font-size:14.5px">ความคิดเห็นของผู้บังคับบัญชา</div>
        <div style="${line}width:100%;margin-top:14px">&nbsp;</div>
        <div style="${line}width:100%;margin-top:8px">&nbsp;</div>
        <div style="margin-top:8px;text-align:center;font-size:13.5px;line-height:1.55">
          <div>(ลงชื่อ) <span style="${line}min-width:140px">&nbsp;</span></div>
          <div>( ${DIRECTOR_NAME ? esc(DIRECTOR_NAME) : 'ผู้อำนวยการโรงเรียนบ้านห้วยตาด'} )</div>
          <div>ตำแหน่ง ผู้อำนวยการโรงเรียนบ้านห้วยตาด</div>
          ${dirDateLineHtml}
        </div>

        <div style="font-weight:700;margin-top:10px;font-size:14.5px">คำสั่ง</div>
        <div style="margin-top:4px;font-size:13.5px">${parenBox(approved)} อนุญาต &nbsp;&nbsp;&nbsp;&nbsp; ${parenBox(rec.status === 'Rejected')} ไม่อนุญาต</div>
        <div style="${line}width:100%;margin-top:6px;font-size:13.5px">${esc(rec.comments || 'อนุมัติผ่านระบบสารสนเทศการลาอิเล็กทรอนิกส์')}</div>
        <div style="margin-top:8px;text-align:center;font-size:13.5px;line-height:1.55">
          <div>(ลงชื่อ) <span style="${line}min-width:140px">&nbsp;</span></div>
          <div>( ${DIRECTOR_NAME ? esc(DIRECTOR_NAME) : 'ผู้อำนวยการโรงเรียนบ้านห้วยตาด'} )</div>
          <div>ตำแหน่ง ผู้อำนวยการโรงเรียนบ้านห้วยตาด</div>
          ${dirDateLineHtml}
        </div>
      </div>
    </div>
  </div>`;
}

// District summary report: per-teacher leave days by type for a fiscal year (1 Oct – 30 Sep)
window.printDistrictReport = () => {
  const nowBE = new Date().getMonth() >= 9 ? new Date().getFullYear() + 544 : new Date().getFullYear() + 543;
  const ce = nowBE - 543;
  const fyStart = `${ce - 1}-10-01`, fyEnd = `${ce}-09-30`;

  const records = (_hrData.records || []).filter(r =>
    r.status === 'Approved' && normDate(r.start_date) >= fyStart && normDate(r.start_date) <= fyEnd
  );
  if (!records.length) { toast('ไม่มีข้อมูลการลาที่อนุมัติในปีงบประมาณนี้'); return; }

  // Group by teacher → days per leave type
  const byTeacher = {};
  records.forEach(r => {
    const t = byTeacher[r.teacher_id] || (byTeacher[r.teacher_id] = { name: r.teacher_name, dept: r.department, byType: {}, total: 0 });
    const days = Number(r.total_days) || 0;
    t.byType[r.leave_type_id] = (t.byType[r.leave_type_id] || 0) + days;
    t.total += days;
  });
  const teacherObj = (id) => (_hrData.teachers || []).find(x => x.id == id) || {};
  const rows = Object.keys(byTeacher).map(id => ({ id, ...byTeacher[id], position: teacherObj(id).position || 'ครู' }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'th'));

  const types = leaveTypes || [];
  const th = (t, extra) => `<th style="border:1px solid #000;padding:6px 8px;font-size:13px;${extra || ''}">${t}</th>`;
  const td = (t, extra) => `<td style="border:1px solid #000;padding:5px 8px;font-size:13px;${extra || ''}">${t}</td>`;

  const totalsByType = {};
  let grandTotal = 0;
  rows.forEach(r => { types.forEach(ty => { totalsByType[ty.id] = (totalsByType[ty.id] || 0) + (r.byType[ty.id] || 0); }); grandTotal += r.total; });

  const bodyRows = rows.map((r, i) => `<tr>
    ${td(i + 1, 'text-align:center')}
    ${td(esc(r.name))}
    ${td(esc(r.position), 'text-align:center')}
    ${types.map(ty => td(r.byType[ty.id] ? r.byType[ty.id] : '-', 'text-align:center')).join('')}
    ${td(r.total || '-', 'text-align:center;font-weight:700')}
  </tr>`).join('');

  const body = `
  <div style="max-width:1000px;margin:0 auto;padding:24px 32px;font-family:'TH Sarabun New','TH SarabunPSK','Sarabun',sans-serif;color:#000">
    <div style="text-align:center;font-size:18px;font-weight:700">รายงานสรุปสถิติการลาของข้าราชการครูและบุคลากร</div>
    <div style="text-align:center;font-size:15px;margin-top:4px">${esc(SCHOOL_NAME)}</div>
    <div style="text-align:center;font-size:14px;margin:4px 0 14px">ปีงบประมาณ ${nowBE} (1 ตุลาคม ${ce - 1 + 543} – 30 กันยายน ${ce + 543})</div>
    <table style="border-collapse:collapse;width:100%">
      <thead><tr>
        ${th('ที่', 'width:36px')}${th('ชื่อ-สกุล')}${th('ตำแหน่ง')}
        ${types.map(ty => th(esc(ty.name))).join('')}${th('รวม (วัน)')}
      </tr></thead>
      <tbody>${bodyRows}
        <tr style="background:#f1f5f9;font-weight:700">
          ${td('', 'text-align:center')}${td('รวมทั้งสิ้น', 'text-align:center')}${td('')}
          ${types.map(ty => td(totalsByType[ty.id] || '-', 'text-align:center')).join('')}
          ${td(grandTotal || '-', 'text-align:center')}
        </tr>
      </tbody>
    </table>
    <div style="display:flex;justify-content:space-around;margin-top:48px;font-size:15px;text-align:center">
      <div>
        <div>ลงชื่อ ................................................</div>
        <div style="margin-top:4px">( ${PREPARER_NAME ? esc(PREPARER_NAME) : '................................................'} )</div>
        <div style="margin-top:2px">ผู้จัดทำ / ฝ่ายบุคคล</div>
      </div>
      <div>
        <div>ลงชื่อ ................................................</div>
        <div style="margin-top:4px">( ${DIRECTOR_NAME ? esc(DIRECTOR_NAME) : '................................................'} )</div>
        <div style="margin-top:2px">ผู้อำนวยการ${esc(SCHOOL_NAME)}</div>
      </div>
    </div>
  </div>`;
  openPrint(body);
};

// ===========================================================================
// HR Appraisal Memos (บันทึกข้อความรายงานการลาเพื่อประกอบการพิจารณาเลื่อนเงินเดือน)
// 1. บันทึกข้อความรายงานสถิติการลาของครูทั้งหมด + ช่องเซ็นรับทราบ
// 2. บันทึกข้อความรายงานและแจ้งเตือนครูที่ลาเกินเกณฑ์/อาจมีปัญหาช่วงประเมินเงินเดือน + ช่องเซ็นรับทราบ
// ===========================================================================
const APPRAISAL_MAX_COUNT = 6;
const APPRAISAL_MAX_DAYS  = 23;

function getAppraisalPeriodBounds(round, fyBE) {
  const ce = Number(fyBE) - 543;
  if (Number(round) === 1) {
    return {
      round: 1,
      fyBE: Number(fyBE),
      start: `${ce - 1}-10-01`,
      end: `${ce}-03-31`,
      labelThai: `ครั้งที่ 1 (1 ตุลาคม ${fyBE - 1} – 31 มีนาคม ${fyBE})`,
      shortLabel: `รอบที่ 1/${fyBE}`,
      effectiveThai: `1 เมษายน ${fyBE}`
    };
  }
  return {
    round: 2,
    fyBE: Number(fyBE),
    start: `${ce}-04-01`,
    end: `${ce}-09-30`,
    labelThai: `ครั้งที่ 2 (1 เมษายน ${fyBE} – 30 กันยายน ${fyBE})`,
    shortLabel: `รอบที่ 2/${fyBE}`,
    effectiveThai: `1 ตุลาคม ${fyBE}`
  };
}

function fmtThaiFullMemo(iso) {
  if (!iso) return '........................................';
  const d = parseISO(normDate(iso));
  if (isNaN(d.getTime())) return '........................................';
  return `${d.getDate()} ${THAI_MONTHS_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
}

function computeAppraisalMemoData(round, fyBE, includePending) {
  const period = getAppraisalPeriodBounds(round, fyBE);
  const ce = period.fyBE - 543;
  const fyStart = `${ce - 1}-10-01`, fyEnd = `${ce}-09-30`;

  const teachers = (_hrData.teachers || [])
    .filter(t => t && t.status !== 'Deleted' && t.role !== 'Admin')
    .slice()
    .sort((a, b) => fullName(a).localeCompare(fullName(b), 'th'));

  const validStatuses = includePending ? ['Approved', 'Pending_HR', 'Pending_Director'] : ['Approved'];
  const allRecords = (_hrData.records || []).filter(r => r && validStatuses.includes(r.status));

  const typeMap = {};
  (leaveTypes || []).forEach(lt => { typeMap[String(lt.id)] = lt; });

  const resolveTypeName = (r) => {
    const lt = typeMap[String(r.leave_type_id)];
    return r.type_name || r.leave_type_name || (lt ? lt.name : '');
  };

  const rows = teachers.map(t => {
    const tid = String(t.id);
    const myPeriodRecs = allRecords.filter(r => {
      if (String(r.teacher_id) !== tid) return false;
      const sd = normDate(r.start_date);
      return sd >= period.start && sd <= period.end;
    });
    const myFyRecs = allRecords.filter(r => {
      if (String(r.teacher_id) !== tid) return false;
      const sd = normDate(r.start_date);
      return sd >= fyStart && sd <= fyEnd;
    });

    let sickCount = 0, sickDays = 0;
    let personalCount = 0, personalDays = 0;
    let otherCount = 0, otherDays = 0;

    myPeriodRecs.forEach(r => {
      const nm = resolveTypeName(r);
      const d = Number(r.total_days) || 0;
      if (nm.includes('ป่วย')) { sickCount++; sickDays += d; }
      else if (nm.includes('กิจ')) { personalCount++; personalDays += d; }
      else { otherCount++; otherDays += d; }
    });

    sickDays = +sickDays.toFixed(1);
    personalDays = +personalDays.toFixed(1);
    otherDays = +otherDays.toFixed(1);
    const spCount = sickCount + personalCount;
    const spDays = +(sickDays + personalDays).toFixed(1);
    const totalDays = +(spDays + otherDays).toFixed(1);

    // Check annual quota exhaustion/overage per type in fiscal year
    const fyByType = {};
    myFyRecs.forEach(r => {
      const k = String(r.leave_type_id);
      fyByType[k] = (fyByType[k] || 0) + (Number(r.total_days) || 0);
    });
    const overQuotaDetails = [];
    Object.keys(fyByType).forEach(k => {
      const lt = typeMap[k];
      if (!lt) return;
      const q = Number(lt.quota_days ?? lt.max_days) || 0;
      if (q > 0 && fyByType[k] > q) {
        overQuotaDetails.push(`เกินโควตา${lt.name} (${+fyByType[k].toFixed(1)}/${q} วัน)`);
      }
    });

    const reasons = [];
    if (spCount > APPRAISAL_MAX_COUNT) reasons.push(`ลาป่วย+ลากิจเกิน ${APPRAISAL_MAX_COUNT} ครั้ง (${spCount} ครั้ง)`);
    if (spDays > APPRAISAL_MAX_DAYS) reasons.push(`วันลาป่วย+ลากิจเกิน ${APPRAISAL_MAX_DAYS} วันทำการ (${spDays} วัน)`);
    overQuotaDetails.forEach(x => reasons.push(x));

    let riskLevel = 'normal'; // 'exceeded' | 'watch' | 'normal'
    let statusText = 'ปกติ';
    if (reasons.length > 0) {
      riskLevel = 'exceeded';
      statusText = 'เกินเกณฑ์';
    } else if (spCount >= APPRAISAL_MAX_COUNT - 1 || spDays >= APPRAISAL_MAX_DAYS - 3) {
      riskLevel = 'watch';
      if (spCount === APPRAISAL_MAX_COUNT) {
        statusText = 'ครบเกณฑ์ (6 ครั้ง)';
        reasons.push(`ลาป่วย+ลากิจครบเกณฑ์ ${APPRAISAL_MAX_COUNT} ครั้งพอดี (${spCount} ครั้ง / ${spDays} วัน)`);
      } else if (spCount === APPRAISAL_MAX_COUNT - 1) {
        statusText = 'ใกล้ครบเกณฑ์ (5 ครั้ง)';
        reasons.push(`ลาป่วย+ลากิจใกล้ครบเกณฑ์ (${spCount}/${APPRAISAL_MAX_COUNT} ครั้ง · ${spDays} วัน)`);
      } else {
        statusText = 'วันลาใกล้ครบเกณฑ์';
        reasons.push(`วันลาป่วย+ลากิจใกล้ครบเกณฑ์ (${spDays}/${APPRAISAL_MAX_DAYS} วัน)`);
      }
    }

    return {
      id: tid,
      name: fullName(t),
      position: t.position || 'ครู',
      department: t.department || '',
      sickCount, sickDays,
      personalCount, personalDays,
      spCount, spDays,
      otherCount, otherDays,
      totalDays,
      riskLevel,
      statusText,
      reasons
    };
  });

  const exceededRows = rows.filter(r => r.riskLevel === 'exceeded');
  const watchRows    = rows.filter(r => r.riskLevel === 'watch');
  const normalRows   = rows.filter(r => r.riskLevel === 'normal');

  return { period, rows, exceededRows, watchRows, normalRows };
}

function buildAppraisalMemoHeaderHtml(docNo, docDateIso, subject) {
  const garudaUrl = new URL('../img/garuda.png', document.baseURI).href;
  const fullDocNo = docNo ? `ศธ 04136.0411/${esc(docNo)}` : 'ศธ 04136.0411/....................';
  return `
    <div class="memo-head" style="margin-bottom:1.5mm">
      <img class="garuda" src="${garudaUrl}" alt="ตราครุฑ" style="width:14mm" onerror="this.style.display='none'">
      <div class="t" style="padding-right:14mm">บันทึกข้อความ</div>
    </div>
    <div class="memo-line" style="margin-bottom:0.4mm;line-height:1.28">
      <b>ส่วนราชการ</b>
      <span class="fill" style="min-height:1.28em;line-height:1.28">${esc(SCHOOL_NAME)}&nbsp;&nbsp;สำนักงานเขตพื้นที่การศึกษาประถมศึกษาเลย เขต 1</span>
    </div>
    <div class="memo-line" style="margin-bottom:0.4mm;line-height:1.28">
      <b>ที่</b>
      <span class="fill" style="flex:0.95;min-height:1.28em;line-height:1.28">${fullDocNo}</span>
      <b>วันที่</b>
      <span class="fill" style="flex:1.05;min-height:1.28em;line-height:1.28">${esc(fmtThaiFullMemo(docDateIso))}</span>
    </div>
    <div class="memo-line" style="margin-bottom:0.4mm;line-height:1.28">
      <b>เรื่อง</b>
      <span class="fill" style="min-height:1.28em;line-height:1.28">${esc(subject)}</span>
    </div>
    <hr class="memo-hr" style="margin:1.2mm 0 1.8mm">
    <p style="margin-bottom:1mm"><b>เรียน</b>&nbsp;&nbsp;ผู้อำนวยการ${esc(SCHOOL_NAME)}</p>
  `;
}

function buildAppraisalMemoSignaturesHtml(directorOrderText) {
  const hrName = PREPARER_NAME || (currentUser ? fullName(currentUser) : '');
  const hrPos  = PREPARER_POSITION || 'ครู / งานบริหารงานบุคคล';
  const dirName = DIRECTOR_NAME || '........................................';
  return `
    <div class="opinion-grid" style="margin-top:2mm">
      <div class="opinion-cell" style="padding:1.8mm 3mm;line-height:1.22;display:flex;flex-direction:column;justify-content:space-between">
        <div class="b">ผู้รายงาน / งานบริหารงานบุคคล</div>
        <div style="text-align:center;margin-top:3.5mm">
          <div>(ลงชื่อ) <span class="sig-dots" style="min-width:36mm"></span></div>
          <div>( ${hrName ? esc(hrName) : '........................................'} )</div>
          <div>ตำแหน่ง ${esc(hrPos)}</div>
          <div>วันที่ ......... เดือน .................... พ.ศ. .........</div>
        </div>
      </div>
      <div class="opinion-cell" style="padding:1.8mm 3mm;line-height:1.22;display:flex;flex-direction:column;justify-content:space-between">
        <div>
          <div class="b" style="margin-bottom:0.4mm">ความเห็น / คำสั่งผู้อำนวยการสถานศึกษา</div>
          <div>(&nbsp;&nbsp;) ทราบ &nbsp;&nbsp; (&nbsp;&nbsp;) ${esc(directorOrderText)}</div>
          <div style="border-bottom:1px dotted #000;height:3.2mm"></div>
        </div>
        <div style="text-align:center;margin-top:2.5mm">
          <div>(ลงชื่อ) <span class="sig-dots" style="min-width:36mm"></span></div>
          <div>( ${esc(dirName)} )</div>
          <div>ผู้อำนวยการ${esc(SCHOOL_NAME)}</div>
          <div>วันที่ ......... เดือน .................... พ.ศ. .........</div>
        </div>
      </div>
    </div>
  `;
}

// Format status text on 2 crisp lines so narrow table column never stretches horizontally
function formatMemoStatusHtml(r) {
  if (r.riskLevel === 'exceeded') {
    if (r.spCount > APPRAISAL_MAX_COUNT) return `<b>เกินเกณฑ์<br>(${r.spCount} ครั้ง)</b>`;
    if (r.spDays > APPRAISAL_MAX_DAYS)   return `<b>เกินเกณฑ์<br>(${r.spDays} วัน)</b>`;
    return '<b>เกินเกณฑ์</b>';
  }
  if (r.riskLevel === 'watch') {
    if (r.spCount === APPRAISAL_MAX_COUNT)     return `<b>ครบเกณฑ์<br>(${r.spCount} ครั้ง)</b>`;
    if (r.spCount === APPRAISAL_MAX_COUNT - 1) return `ใกล้ครบเกณฑ์<br>(${r.spCount} ครั้ง)`;
    return 'ใกล้ครบเกณฑ์<br>(วันลา)';
  }
  return 'ปกติ';
}

// ฉบับที่ 1: บันทึกข้อความรายงานการลาของครูทั้งหมด + ช่องเซ็นรับทราบ (แบบฟอร์มราชการ 16pt ขาว-ดำ พอดี A4 อัตโนมัติ)
function buildAppraisalMemoAllHtml(data, opts) {
  const { period, rows, exceededRows, watchRows, normalRows } = data;
  const subject = `รายงานสรุปสถิติการลาของข้าราชการครูและบุคลากรทางการศึกษา เพื่อประกอบการพิจารณาเลื่อนเงินเดือน ${period.labelThai}`;
  const fmtNum = (n) => n ? String(n) : '-';
  const thStyle = (w) => `style="background:#fff;padding:0.75mm 0.8mm;vertical-align:middle;${w ? `width:${w};` : ''}"`;
  const tdC = 'style="padding:0.55mm 0.8mm;vertical-align:middle"';

  let sumSickC = 0, sumSickD = 0, sumPersC = 0, sumPersD = 0, sumSpC = 0, sumSpD = 0, sumOthD = 0;
  const rowHtmlList = rows.map((r, i) => {
    sumSickC += r.sickCount; sumSickD += r.sickDays;
    sumPersC += r.personalCount; sumPersD += r.personalDays;
    sumSpC   += r.spCount; sumSpD += r.spDays;
    sumOthD  += r.otherDays;

    const boldSum = r.riskLevel === 'exceeded' ? 'font-weight:700;' : '';
    return `
      <tr>
        <td class="c" ${tdC}>${i + 1}</td>
        <td style="padding:0.55mm 1.6mm;vertical-align:middle">
          <div class="nw" style="font-weight:${r.riskLevel === 'exceeded' ? '700' : '400'};line-height:1.12">${esc(r.name)}</div>
          <div class="nw" style="font-size:0.82em;line-height:1.08">${esc(r.position)}</div>
        </td>
        <td class="c" ${tdC}>${fmtNum(r.sickCount)}</td>
        <td class="c" ${tdC}>${fmtNum(r.sickDays)}</td>
        <td class="c" ${tdC}>${fmtNum(r.personalCount)}</td>
        <td class="c" ${tdC}>${fmtNum(r.personalDays)}</td>
        <td class="c" style="padding:0.55mm 0.8mm;vertical-align:middle;${boldSum}">${fmtNum(r.spCount)}</td>
        <td class="c" style="padding:0.55mm 0.8mm;vertical-align:middle;${boldSum}">${fmtNum(r.spDays)}</td>
        <td class="c" ${tdC}>${fmtNum(r.otherDays)}</td>
        <td class="c" style="padding:0.55mm 0.8mm;vertical-align:middle;font-size:0.86em;line-height:1.1">${formatMemoStatusHtml(r)}</td>
        <td class="c" ${tdC}>&nbsp;</td>
      </tr>`;
  });

  const theadHtml = `
    <thead>
      <tr>
        <th rowspan="2" ${thStyle('7mm')}>ที่</th>
        <th rowspan="2" ${thStyle('48mm')}>ชื่อ - สกุล / ตำแหน่ง</th>
        <th colspan="2" ${thStyle('18mm')}>ลาป่วย</th>
        <th colspan="2" ${thStyle('18mm')}>ลากิจ</th>
        <th colspan="2" ${thStyle('18mm')}>รวมป่วย+กิจ</th>
        <th rowspan="2" ${thStyle('13mm')}>ลาอื่นๆ<br>(วัน)</th>
        <th rowspan="2" ${thStyle('22mm')}>ผลการตรวจ<br>เกณฑ์</th>
        <th rowspan="2" ${thStyle('28mm')}>ลงชื่อรับทราบ</th>
      </tr>
      <tr>
        <th ${thStyle('9mm')}>ครั้ง</th>
        <th ${thStyle('9mm')}>วัน</th>
        <th ${thStyle('9mm')}>ครั้ง</th>
        <th ${thStyle('9mm')}>วัน</th>
        <th ${thStyle('9mm')}>ครั้ง</th>
        <th ${thStyle('9mm')}>วัน</th>
      </tr>
    </thead>`;

  const totalRowHtml = `
    <tr class="tot">
      <td colspan="2" class="c" style="padding:1mm 1mm">รวมทั้งสิ้น (${rows.length} ราย)</td>
      <td class="c" style="padding:1mm 1mm">${fmtNum(sumSickC)}</td>
      <td class="c" style="padding:1mm 1mm">${fmtNum(+sumSickD.toFixed(1))}</td>
      <td class="c" style="padding:1mm 1mm">${fmtNum(sumPersC)}</td>
      <td class="c" style="padding:1mm 1mm">${fmtNum(+sumPersD.toFixed(1))}</td>
      <td class="c" style="padding:1mm 1mm">${fmtNum(sumSpC)}</td>
      <td class="c" style="padding:1mm 1mm">${fmtNum(+sumSpD.toFixed(1))}</td>
      <td class="c" style="padding:1mm 1mm">${fmtNum(+sumOthD.toFixed(1))}</td>
      <td colspan="2" class="c" style="padding:1mm 1mm;font-size:0.88em;font-weight:400">เกินเกณฑ์ ${exceededRows.length} ราย · เฝ้าระวัง ${watchRows.length} ราย</td>
    </tr>`;

  const pendingNote = opts.includePending ? ' (รวมรออนุมัติ)' : ' (เฉพาะที่อนุมัติแล้ว)';
  const introHtml = `
    <p class="indent" style="margin-bottom:1mm;line-height:1.22">
      ด้วยงานบริหารงานบุคคล ${esc(SCHOOL_NAME)} ได้สรุปสถิติการลาบุคลากร ประจำรอบประเมินเลื่อนเงินเดือน ${esc(period.labelThai)}${pendingNote} ตามเกณฑ์ ก.ค.ศ. (ป่วย+กิจไม่เกิน ${APPRAISAL_MAX_COUNT} ครั้ง และไม่เกิน ${APPRAISAL_MAX_DAYS} วันทำการ) จากทั้งหมด <b>${rows.length} ราย</b> ปกติ <b>${normalRows.length} ราย</b> ใกล้/ครบเกณฑ์ <b>${watchRows.length} ราย</b> เกินเกณฑ์ <b>${exceededRows.length} ราย</b> ดังนี้
    </p>`;

  const footerBlockHtml = `
    <p style="font-size:0.84em;margin:1mm 0 0.8mm;line-height:1.18">
      <b>หมายเหตุ</b> เกณฑ์เลื่อนเงินเดือน (ก.ค.ศ.) นับเฉพาะลาป่วย+ลากิจส่วนตัวรวมกันไม่เกิน ${APPRAISAL_MAX_COUNT} ครั้ง และไม่เกิน ${APPRAISAL_MAX_DAYS} วันทำการต่อรอบ ทั้งนี้ให้บุคลากรตรวจสอบและลงลายมือชื่อรับทราบสถิติการลาของตนเอง
    </p>
    <p class="indent" style="margin:0.8mm 0 0;line-height:1.22">จึงเรียนมาเพื่อโปรดทราบและพิจารณาใช้เป็นข้อมูลประกอบการประเมินเลื่อนเงินเดือนต่อไป</p>
    ${buildAppraisalMemoSignaturesHtml('เห็นชอบให้ใช้เป็นข้อมูลประกอบการพิจารณาเลื่อนเงินเดือน')}
  `;

  const sheetStyle = 'padding:10mm 16mm 9mm 20mm;line-height:1.25';

  // Fit on 1 single A4 page when <= 8 teachers; otherwise paginate cleanly into full-size 16pt A4 sheets
  if (rowHtmlList.length <= 8) {
    const bodyContent = rowHtmlList.length ? rowHtmlList.join('') : `<tr><td colspan="11" class="c">ไม่พบข้อมูลบุคลากร</td></tr>`;
    return `
      <div class="sheet memo" style="${sheetStyle}" data-doc-group="memo-all" data-doc-label="ฉบับที่ 1: ครูทั้งหมด">
        ${buildAppraisalMemoHeaderHtml(opts.docNo, opts.docDate, subject)}
        ${introHtml}
        <table class="d" style="font-size:0.8em;line-height:1.18;table-layout:fixed;margin:1.5mm 0 1.5mm">
          ${theadHtml}
          <tbody>
            ${bodyContent}
            ${totalRowHtml}
          </tbody>
        </table>
        ${footerBlockHtml}
      </div>
    `;
  }

  // Multi-page pagination (e.g., 9–30+ teachers): Page 1 holds 14 rows; continuation pages hold up to 18 rows (or 11 rows on final page with signatures)
  const chunks = [];
  const firstCap = 14;
  chunks.push(rowHtmlList.slice(0, firstCap));
  let cursor = firstCap;
  while (cursor < rowHtmlList.length) {
    const remaining = rowHtmlList.length - cursor;
    if (remaining <= 11) {
      chunks.push(rowHtmlList.slice(cursor));
      cursor = rowHtmlList.length;
    } else {
      chunks.push(rowHtmlList.slice(cursor, cursor + 17));
      cursor += 17;
    }
  }
  // If last chunk has > 11 rows, append a clean signature-only final page or move last rows
  if (chunks.length > 1 && chunks[chunks.length - 1].length > 11) {
    const last = chunks.pop();
    chunks.push(last.slice(0, 11));
    chunks.push(last.slice(11));
  }
  const totalPages = chunks.length;

  return chunks.map((chunk, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === totalPages - 1;
    return `
      <div class="sheet memo" style="${sheetStyle}" data-doc-group="memo-all" data-doc-label="ฉบับที่ 1: ครูทั้งหมด">
        ${isFirst
          ? buildAppraisalMemoHeaderHtml(opts.docNo, opts.docDate, subject) + introHtml
          : `<div class="c b" style="margin-bottom:1.5mm">ตารางสรุปสถิติการลาของข้าราชการครูและบุคลากรทางการศึกษา (ต่อ) — ${esc(period.labelThai)}</div>`
        }
        <table class="d" style="font-size:0.8em;line-height:1.18;table-layout:fixed;margin:1.5mm 0 1.5mm">
          ${theadHtml}
          <tbody>
            ${chunk.join('')}
            ${isLast ? totalRowHtml : ''}
          </tbody>
        </table>
        ${isLast ? footerBlockHtml : ''}
        <div class="pg-no">หน้า ${idx + 1} / ${totalPages}</div>
      </div>
    `;
  }).join('');
}

// ฉบับที่ 2: บันทึกข้อความรายงานและแจ้งเตือนครูที่ลาเกินเกณฑ์/อาจมีปัญหาช่วงประเมินเงินเดือน + เซ็นรับทราบ (แบบฟอร์มราชการ 16pt ขาว-ดำ พอดี A4 อัตโนมัติ)
function buildAppraisalMemoRiskHtml(data, opts) {
  const { period, rows, exceededRows, watchRows } = data;
  const targetRows = opts.includeWatch ? [...exceededRows, ...watchRows] : exceededRows;
  const subject = opts.includeWatch
    ? `รายงานและแจ้งรับทราบรายชื่อบุคลากรที่มีสถิติการลาเกินเกณฑ์หรือใกล้ครบเกณฑ์การพิจารณาเลื่อนเงินเดือน ${period.labelThai}`
    : `รายงานและแจ้งรับทราบรายชื่อบุคลากรที่มีสถิติการลาเกินเกณฑ์การพิจารณาเลื่อนเงินเดือน ${period.labelThai}`;
  const fmtNum = (n) => n ? String(n) : '-';
  const thStyle = (w) => `style="background:#fff;padding:0.9mm 1mm;vertical-align:middle;${w ? `width:${w};` : ''}"`;
  const tdC = 'style="padding:1mm 1mm;vertical-align:middle"';
  const pendingNote = opts.includePending ? ' (รวมรายการรออนุมัติ)' : ' (นับเฉพาะรายการที่อนุมัติแล้ว)';

  const rowHtmlList = targetRows.map((r, i) => {
    const isOver = r.riskLevel === 'exceeded';
    const tag = isOver ? '<b>เกินเกณฑ์:</b> ' : '<b>เฝ้าระวัง:</b> ';
    return `
      <tr>
        <td class="c" ${tdC}>${i + 1}</td>
        <td style="padding:1mm 1.8mm;vertical-align:middle">
          <div class="nw" style="font-weight:${isOver ? '700' : '400'};line-height:1.15">${esc(r.name)}</div>
          <div class="nw" style="font-size:0.84em;line-height:1.1">${esc(r.position)}</div>
        </td>
        <td class="c" ${tdC}>${fmtNum(r.sickCount)}</td>
        <td class="c" ${tdC}>${fmtNum(r.sickDays)}</td>
        <td class="c" ${tdC}>${fmtNum(r.personalCount)}</td>
        <td class="c" ${tdC}>${fmtNum(r.personalDays)}</td>
        <td class="c" style="padding:1mm 1mm;vertical-align:middle;font-weight:700">${fmtNum(r.spCount)}</td>
        <td class="c" style="padding:1mm 1mm;vertical-align:middle;font-weight:700">${fmtNum(r.spDays)}</td>
        <td style="padding:1mm 1.8mm;vertical-align:middle;font-size:0.88em;line-height:1.2">${tag}${esc(r.reasons.join(' · '))}</td>
        <td style="padding:1mm 1.8mm;vertical-align:middle;font-size:0.84em;line-height:1.55;white-space:nowrap">
          <div>(ลงชื่อ) ................</div>
          <div>วันที่ ....../....../......</div>
        </td>
      </tr>`;
  });

  const theadHtml = `
    <thead>
      <tr>
        <th rowspan="2" ${thStyle('7mm')}>ที่</th>
        <th rowspan="2" ${thStyle('44mm')}>ชื่อ - สกุล / ตำแหน่ง</th>
        <th colspan="2" ${thStyle('17mm')}>ลาป่วย</th>
        <th colspan="2" ${thStyle('17mm')}>ลากิจ</th>
        <th colspan="2" ${thStyle('17mm')}>รวม</th>
        <th rowspan="2" ${thStyle('40mm')}>สาเหตุที่เข้าข่าย / หมายเหตุ</th>
        <th rowspan="2" ${thStyle('30mm')}>ลงชื่อรับทราบ /<br>วันที่</th>
      </tr>
      <tr>
        <th ${thStyle('8.5mm')}>ครั้ง</th>
        <th ${thStyle('8.5mm')}>วัน</th>
        <th ${thStyle('8.5mm')}>ครั้ง</th>
        <th ${thStyle('8.5mm')}>วัน</th>
        <th ${thStyle('8.5mm')}>ครั้ง</th>
        <th ${thStyle('8.5mm')}>วัน</th>
      </tr>
    </thead>`;

  const leadParagraph = targetRows.length
    ? `จากการตรวจสอบบุคลากรทั้งหมด <b>${rows.length} ราย</b> พบผู้ที่มีสถิติการลา${opts.includeWatch ? 'เกินเกณฑ์หรือใกล้ครบเกณฑ์' : 'เกินเกณฑ์'}ซึ่งอาจมีผลต่อการพิจารณาเลื่อนเงินเดือน จำนวน <b>${targetRows.length} ราย</b> (เกินเกณฑ์ ${exceededRows.length} ราย${opts.includeWatch ? ` · เฝ้าระวัง ${watchRows.length} ราย` : ''}) จึงขอรายงานและแจ้งให้บุคลากรลงลายมือชื่อรับทราบ ดังนี้`
    : `จากการตรวจสอบบุคลากรทั้งหมด <b>${rows.length} ราย</b> ปรากฏว่า <b>ไม่มีบุคลากรรายใดที่มีสถิติการลาเกินเกณฑ์การพิจารณาเลื่อนเงินเดือน</b> ในรอบการประเมินนี้`;

  const introHtml = `
    <p class="indent" style="margin-bottom:1mm;line-height:1.25">
      ด้วยงานบริหารงานบุคคล ${esc(SCHOOL_NAME)} ได้ตรวจสอบสถิติการลาของข้าราชการครูและบุคลากรทางการศึกษา ประจำรอบการประเมินเลื่อนเงินเดือน ${esc(period.labelThai)} (รอบวันที่ ${esc(period.effectiveThai)})${pendingNote} ตามเกณฑ์ ก.ค.ศ. (ลาป่วยและลากิจรวมกันไม่เกิน ${APPRAISAL_MAX_COUNT} ครั้ง และไม่เกิน ${APPRAISAL_MAX_DAYS} วันทำการ และไม่เกินโควตาประจำปี)
    </p>
    <p class="indent" style="margin-bottom:1mm;line-height:1.25">${leadParagraph}</p>
  `;

  const footerBlockHtml = `
    <div style="font-size:0.84em;margin-top:1.8mm;padding:1.8mm 3mm;border:1px solid #000;line-height:1.22">
      <b>คำรับรองการรับทราบข้อมูล:</b> ข้าพเจ้าผู้มีรายชื่อข้างต้นได้ตรวจสอบสถิติการลาประจำรอบการประเมิน ${esc(period.labelThai)} แล้ว และรับทราบว่าสถิติการลาอาจมีผลต่อการพิจารณาเลื่อนเงินเดือนตามหลักเกณฑ์ ก.ค.ศ. หากมีเหตุจำเป็นหรือข้อยกเว้นตามระเบียบ (เช่น ใบรับรองแพทย์/อุบัติเหตุ) ขอให้ยื่นหลักฐานเพิ่มเติมต่อฝ่ายบริหารงานบุคคลก่อนวันประชุมคณะกรรมการ
    </div>
    <p class="indent" style="margin:1.5mm 0 0;line-height:1.25">จึงเรียนมาเพื่อโปรดทราบและพิจารณาดำเนินการในส่วนที่เกี่ยวข้องต่อไป</p>
    ${buildAppraisalMemoSignaturesHtml('ทราบ / มอบหมายคณะกรรมการพิจารณาเลื่อนเงินเดือนดำเนินการตามระเบียบ')}
  `;

  const sheetStyle = 'padding:12mm 17mm 11mm 21mm;line-height:1.28';

  if (rowHtmlList.length <= 4) {
    const bodyRows = rowHtmlList.length
      ? rowHtmlList.join('')
      : `<tr><td colspan="10" class="c" style="padding:4mm;font-weight:700">ไม่พบข้าราชการครูและบุคลากรทางการศึกษาที่มีสถิติการลาเกินเกณฑ์ในรอบการประเมินนี้ (ผ่านเกณฑ์ทั้ง ${rows.length} ราย)</td></tr>`;
    return `
      <div class="sheet memo" style="${sheetStyle}" data-doc-group="memo-risk" data-doc-label="ฉบับที่ 2: ผู้เกินเกณฑ์">
        ${buildAppraisalMemoHeaderHtml(opts.docNoRisk || opts.docNo, opts.docDate, subject)}
        ${introHtml}
        <table class="d" style="font-size:0.8em;line-height:1.18;table-layout:fixed;margin:1.5mm 0 1.5mm">
          ${theadHtml}
          <tbody>${bodyRows}</tbody>
        </table>
        ${footerBlockHtml}
      </div>
    `;
  }

  // Multi-page pagination if >= 5 flagged teachers
  const chunks = [];
  chunks.push(rowHtmlList.slice(0, 8));
  let cursor = 8;
  while (cursor < rowHtmlList.length) {
    chunks.push(rowHtmlList.slice(cursor, cursor + 8));
    cursor += 8;
  }
  const totalPages = chunks.length;

  return chunks.map((chunk, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === totalPages - 1;
    return `
      <div class="sheet memo" style="${sheetStyle}" data-doc-group="memo-risk" data-doc-label="ฉบับที่ 2: ผู้เกินเกณฑ์">
        ${isFirst
          ? buildAppraisalMemoHeaderHtml(opts.docNoRisk || opts.docNo, opts.docDate, subject) + introHtml
          : `<div class="c b" style="margin-bottom:1.5mm">รายชื่อบุคลากรที่มีสถิติการลาเกินเกณฑ์/เฝ้าระวัง (ต่อ) — ${esc(period.labelThai)}</div>`
        }
        <table class="d" style="font-size:0.8em;line-height:1.18;table-layout:fixed;margin:1.5mm 0 1.5mm">
          ${theadHtml}
          <tbody>${chunk.join('')}</tbody>
        </table>
        ${isLast ? footerBlockHtml : ''}
        <div class="pg-no">หน้า ${idx + 1} / ${totalPages}</div>
      </div>
    `;
  }).join('');
}

// Modal ตั้งค่าก่อนพิมพ์บันทึกข้อความประเมินเงินเดือน (HR)
window.openAppraisalMemoModal = () => {
  const now = new Date();
  const defaultRound = (now.getMonth() >= 9 || now.getMonth() <= 2) ? 1 : 2;
  const defaultFy = now.getMonth() >= 9 ? now.getFullYear() + 544 : now.getFullYear() + 543;
  const fyOpts = [defaultFy, defaultFy - 1, defaultFy - 2]
    .map(y => `<option value="${y}" ${y === defaultFy ? 'selected' : ''}>ปีงบประมาณ ${y}</option>`).join('');

  const inner = `
    <div style="width:100vw;max-width:460px;background:#fff;border-radius:20px;padding:22px 20px 24px;max-height:90vh;overflow-y:auto;box-shadow:0 24px 60px rgba(15,23,42,.24);animation:fadeUp .22s ease">
      <div style="display:flex;align-items:center;gap:11px;margin-bottom:14px">
        <div style="width:42px;height:42px;border-radius:12px;background:#eff6ff;color:#2563eb;display:flex;align-items:center;justify-content:center;flex:none">
          ${typeof msvg === 'function' ? msvg('fileText', 21) : svg('list', 21)}
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-size:16.5px;font-weight:800;color:#0f172a">บันทึกข้อความรายงานการลา (ประเมินเงินเดือน)</div>
          <div style="font-size:12px;color:#64748b">ออกเอกสารบันทึกข้อความราชการพร้อมช่องลงลายมือชื่อรับทราบ</div>
        </div>
        <div onclick="closeModal()" style="cursor:pointer;color:#94a3b8;padding:4px">${svg('x', 18)}</div>
      </div>

      <div style="margin-bottom:12px">
        <div class="dc-label">เลือกชุดเอกสารที่ต้องการพิมพ์</div>
        <div style="display:flex;flex-direction:column;gap:7px">
          <label style="display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border:1.5px solid #2563eb;background:#eff6ff;border-radius:11px;cursor:pointer">
            <input type="radio" name="am-doc-mode" value="both" checked onchange="updateAppraisalMemoPreviewStats()" style="margin-top:3px;accent-color:#2563eb">
            <div>
              <div style="font-size:13px;font-weight:800;color:#0f172a">พิมพ์ทั้ง 2 ฉบับ (ชุดสมบูรณ์)</div>
              <div style="font-size:11.5px;color:#475569">ฉบับที่ 1 รายงานครูทั้งหมด + ฉบับที่ 2 เฉพาะผู้เกินเกณฑ์/เฝ้าระวัง</div>
            </div>
          </label>
          <label style="display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border:1px solid #e2e8f0;background:#fff;border-radius:11px;cursor:pointer">
            <input type="radio" name="am-doc-mode" value="all" onchange="updateAppraisalMemoPreviewStats()" style="margin-top:3px;accent-color:#2563eb">
            <div>
              <div style="font-size:13px;font-weight:700;color:#0f172a">ฉบับที่ 1: รายงานการลาของครูทั้งหมด</div>
              <div style="font-size:11.5px;color:#64748b">สรุปสถิติบุคลากรทุกคนในโรงเรียน + ช่องเซ็นรับทราบ</div>
            </div>
          </label>
          <label style="display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border:1px solid #e2e8f0;background:#fff;border-radius:11px;cursor:pointer">
            <input type="radio" name="am-doc-mode" value="risk" onchange="updateAppraisalMemoPreviewStats()" style="margin-top:3px;accent-color:#2563eb">
            <div>
              <div style="font-size:13px;font-weight:700;color:#0f172a">ฉบับที่ 2: เฉพาะครูที่ลาเกินโควตา / อาจมีปัญหาประเมินเงินเดือน</div>
              <div style="font-size:11.5px;color:#64748b">ระบุสาเหตุที่เข้าข่ายชัดเจน + ช่องเซ็นรับทราบและลงวันที่</div>
            </div>
          </label>
        </div>
      </div>

      <div style="display:flex;gap:8px;margin-bottom:12px">
        <div style="flex:1.2">
          <div class="dc-label">รอบการประเมินเลื่อนเงินเดือน</div>
          <select id="am-round" class="dc-input" onchange="updateAppraisalMemoPreviewStats()">
            <option value="1" ${defaultRound === 1 ? 'selected' : ''}>รอบที่ 1 (1 ต.ค. – 31 มี.ค.)</option>
            <option value="2" ${defaultRound === 2 ? 'selected' : ''}>รอบที่ 2 (1 เม.ย. – 30 ก.ย.)</option>
          </select>
        </div>
        <div style="flex:0.8">
          <div class="dc-label">ปีงบประมาณ</div>
          <select id="am-fy" class="dc-input" onchange="updateAppraisalMemoPreviewStats()">${fyOpts}</select>
        </div>
      </div>

      <div style="display:flex;gap:8px;margin-bottom:12px">
        <div style="flex:1">
          <div class="dc-label">เลขที่หนังสือ (ศธ 04136.0411/...)</div>
          <input type="text" id="am-docno" class="dc-input" placeholder="เว้นว่างเพื่อเขียนเองได้"/>
        </div>
        <div style="flex:1">
          <div class="dc-label">วันที่ในบันทึกข้อความ</div>
          <input type="date" id="am-date" class="dc-input" value="${todayISO()}"/>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px">
        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#334155;cursor:pointer">
          <input type="checkbox" id="am-inc-watch" checked onchange="updateAppraisalMemoPreviewStats()" style="accent-color:#2563eb;width:15px;height:15px">
          <span>รวมกลุ่มใกล้/ครบเกณฑ์ (5–6 ครั้ง) ในฉบับที่ 2 ด้วย</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#334155;cursor:pointer">
          <input type="checkbox" id="am-inc-pending" onchange="updateAppraisalMemoPreviewStats()" style="accent-color:#2563eb;width:15px;height:15px">
          <span>นับรวมใบลาที่ยังรออนุมัติ (Pending) ด้วย</span>
        </label>
      </div>

      <div id="am-preview-stats" style="margin-bottom:14px"></div>

      <div style="display:flex;gap:8px">
        <div onclick="closeModal()" class="dc-hover" style="cursor:pointer;flex:0.8;text-align:center;padding:12px;border:1.5px solid #e2e8f0;border-radius:11px;font-size:13.5px;font-weight:700;color:#475569">ยกเลิก</div>
        <button type="button" onclick="generateAppraisalMemo()" class="dc-btn-primary" style="flex:1.4;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:12px">
          ${svg('download', 15)} เปิดดู / พิมพ์บันทึกข้อความ
        </button>
      </div>
    </div>`;

  document.getElementById('modal-root').innerHTML = overlay(inner);
  updateAppraisalMemoPreviewStats();
};

window.updateAppraisalMemoPreviewStats = () => {
  const box = document.getElementById('am-preview-stats');
  if (!box) return;
  const round = parseInt((document.getElementById('am-round') || {}).value || '1', 10);
  const fyBE  = parseInt((document.getElementById('am-fy') || {}).value || '2570', 10);
  const includeWatch   = !!(document.getElementById('am-inc-watch') || {}).checked;
  const includePending = !!(document.getElementById('am-inc-pending') || {}).checked;

  // Highlight selected radio label
  document.querySelectorAll('input[name="am-doc-mode"]').forEach(inp => {
    const lbl = inp.closest('label');
    if (!lbl) return;
    lbl.style.borderColor = inp.checked ? '#2563eb' : '#e2e8f0';
    lbl.style.background  = inp.checked ? '#eff6ff' : '#fff';
  });

  const data = computeAppraisalMemoData(round, fyBE, includePending);
  const riskRows = includeWatch ? [...data.exceededRows, ...data.watchRows] : data.exceededRows;
  const flaggedHtml = riskRows.length
    ? `<div style="margin-top:8px;background:#fff;border:1px solid #e2e8f0;border-radius:9px;padding:7px 10px;text-align:left;font-size:11.5px;line-height:1.5">
        <div style="font-weight:700;color:#334155;margin-bottom:2px">รายชื่อที่จะปรากฏในฉบับที่ 2 (${riskRows.length} ราย):</div>
        ${riskRows.map(r => {
          const isOver = r.riskLevel === 'exceeded';
          return `<div style="display:flex;justify-content:space-between;gap:6px;color:${isOver ? '#b91c1c' : '#b45309'}">
            <span>• <b>${esc(r.name)}</b></span>
            <span style="white-space:nowrap;font-weight:700">${r.spCount} ครั้ง / ${r.spDays} วัน (${isOver ? 'เกินเกณฑ์' : 'เฝ้าระวัง'})</span>
          </div>`;
        }).join('')}
      </div>`
    : `<div style="font-size:11px;color:#15803d;margin-top:6px;text-align:center;font-weight:600">ไม่พบผู้เกินเกณฑ์ใน${data.period.labelThai} (ผ่านเกณฑ์ทุกคน)</div>`;

  box.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center">
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 6px">
        <div style="font-size:17px;font-weight:800;color:#0f172a">${data.rows.length}</div>
        <div style="font-size:10.5px;color:#64748b">บุคลากรทั้งหมด</div>
      </div>
      <div style="background:${data.exceededRows.length ? '#fef2f2' : '#f0fdf4'};border:1px solid ${data.exceededRows.length ? '#fca5a5' : '#bbf7d0'};border-radius:10px;padding:8px 6px">
        <div style="font-size:17px;font-weight:800;color:${data.exceededRows.length ? '#dc2626' : '#16a34a'}">${data.exceededRows.length}</div>
        <div style="font-size:10.5px;color:${data.exceededRows.length ? '#991b1b' : '#166534'}">เกินเกณฑ์ (&gt;6 ครั้ง)</div>
      </div>
      <div style="background:${data.watchRows.length ? '#fffbeb' : '#f8fafc'};border:1px solid ${data.watchRows.length ? '#fcd34d' : '#e2e8f0'};border-radius:10px;padding:8px 6px">
        <div style="font-size:17px;font-weight:800;color:${data.watchRows.length ? '#d97706' : '#64748b'}">${data.watchRows.length}</div>
        <div style="font-size:10.5px;color:${data.watchRows.length ? '#92400e' : '#64748b'}">เฝ้าระวัง (5–6 ครั้ง)</div>
      </div>
    </div>
    ${flaggedHtml}`;
};

window.generateAppraisalMemo = () => {
  const modeEl = document.querySelector('input[name="am-doc-mode"]:checked');
  const mode = modeEl ? modeEl.value : 'both';
  const round = parseInt(document.getElementById('am-round').value, 10);
  const fyBE  = parseInt(document.getElementById('am-fy').value, 10);
  const docNo = (document.getElementById('am-docno').value || '').trim();
  const docDate = document.getElementById('am-date').value || todayISO();
  const includeWatch   = !!document.getElementById('am-inc-watch').checked;
  const includePending = !!document.getElementById('am-inc-pending').checked;

  const data = computeAppraisalMemoData(round, fyBE, includePending);
  const opts = { docNo, docDate, includeWatch, includePending };

  let html = '';
  if (mode === 'all') {
    html = buildAppraisalMemoAllHtml(data, opts);
  } else if (mode === 'risk') {
    html = buildAppraisalMemoRiskHtml(data, opts);
  } else {
    html = buildAppraisalMemoAllHtml(data, opts) + buildAppraisalMemoRiskHtml(data, opts);
  }

  const docTitle = `บันทึกข้อความรายงานการลา_${data.period.shortLabel}_${SCHOOL_NAME}`;
  closeModal();

  if (window.HTPreview && typeof window.HTPreview.openDocPreview === 'function') {
    window.HTPreview.openDocPreview(html, {
      title: docTitle,
      docKey: 'hr_appraisal_memo',
      toast: (msg) => toast(msg)
    });
    return;
  }

  openPrint(html, {
    title: docTitle,
    pageMargin: '14mm 16mm 14mm 20mm',
    autoPrint: false,
    inPagePreview: true
  });
};

function buildPrintDocumentHtml(bodyHtml, opts) {
  const title = opts.title || `ใบลา · ${SCHOOL_NAME}`;
  const pageMargin = opts.pageMargin || '8mm 12mm 6mm 12mm';
  const showInnerBar = !opts.inPagePreview;
  const localRegularFont = new URL('../fonts/THSarabunNew.ttf', document.baseURI).href;
  const localBoldFont    = new URL('../fonts/THSarabunNew-Bold.ttf', document.baseURI).href;

  return `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8">
    <title>${esc(title)}</title>
    <style>
      @font-face {
        font-family: 'TH Sarabun New';
        src: url('${localRegularFont}') format('truetype'),
             url('https://cdn.jsdelivr.net/gh/lazywasabi/thai-web-fonts@v1.0/fonts/THSarabunNew/THSarabunNew.woff2') format('woff2');
        font-weight: normal;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'TH Sarabun New';
        src: url('${localBoldFont}') format('truetype'),
             url('https://cdn.jsdelivr.net/gh/lazywasabi/thai-web-fonts@v1.0/fonts/THSarabunNew/THSarabunNew-Bold.woff2') format('woff2');
        font-weight: bold;
        font-style: normal;
        font-display: swap;
      }
      @page { size: A4 portrait; margin: ${pageMargin}; }
      html, body { margin: 0; padding: 0; background: #fff; }
      body { font-family: 'TH Sarabun New', 'TH SarabunPSK', 'Sarabun', -apple-system, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; color: #000; }
      .leave-form-doc { page-break-inside: avoid; break-inside: avoid; }

      /* Official Thai Government Memo (บันทึกข้อความ) */
      .memo-sheet {
        max-width: 760px;
        margin: 0 auto;
        font-size: 16px;
        line-height: 1.48;
        color: #000;
      }
      .memo-head {
        position: relative;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        min-height: 58px;
        margin-bottom: 8px;
      }
      .memo-garuda {
        position: absolute;
        left: 0;
        bottom: 2px;
        height: 56px;
        width: auto;
      }
      .memo-title {
        font-size: 27px;
        font-weight: 700;
        line-height: 1.1;
        letter-spacing: .5px;
      }
      .memo-line {
        display: flex;
        align-items: baseline;
        gap: 6px;
        margin: 2px 0;
      }
      .memo-line b { white-space: nowrap; }
      .memo-fill {
        flex: 1;
        border-bottom: 1px dotted #000;
        padding: 0 4px 1px;
        min-height: 20px;
      }
      .memo-hr {
        border: none;
        border-top: 1.5px solid #000;
        margin: 8px 0 6px;
      }
      .memo-indent {
        text-indent: 2.2cm;
        text-align: justify;
        margin: 6px 0;
      }
      .memo-table {
        width: 100%;
        border-collapse: collapse;
        margin: 10px 0 6px;
        font-size: 14px;
        line-height: 1.3;
      }
      .memo-table th, .memo-table td {
        border: 1px solid #000;
        padding: 4px 5px;
        vertical-align: middle;
        background: #fff;
        color: #000;
      }
      .memo-table th {
        background: #fff;
        font-weight: 700;
        text-align: center;
      }
      .memo-table td.c { text-align: center; }
      .memo-table tr { page-break-inside: avoid; break-inside: avoid; }
      .memo-sig-block { page-break-inside: avoid; break-inside: avoid; }
      .memo-page-break { page-break-before: always; break-before: page; height: 0; }

      @media print {
        .noprint { display: none !important; }
        body { background: #fff; padding: 0; }
        .leave-form-doc, .memo-sheet { padding: 0; box-shadow: none; margin: 0 auto; max-width: none; }
      }
      @media screen {
        body { background: #e2e8f0; padding: 18px; }
        .leave-form-doc { background: #fff; padding: 20px 32px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border-radius: 4px; }
        .memo-sheet { background: #fff; padding: 38px 46px; box-shadow: 0 6px 24px rgba(15,23,42,0.12); border-radius: 4px; margin-bottom: 22px; }
      }
    </style>
    </head><body>
    ${showInnerBar ? `<div class="noprint" style="max-width:760px;margin:0 auto 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;background:#fff;border-radius:10px;box-shadow:0 2px 8px rgba(15,23,42,.08)">
      <div style="font-size:15px;font-weight:700;color:#334155">${esc(title)}</div>
      <button onclick="window.print()" style="padding:7px 20px;background:#2563eb;color:#fff;border:none;border-radius:8px;font-family:'TH Sarabun New','Sarabun',sans-serif;font-size:16px;font-weight:700;cursor:pointer">🖨️ พิมพ์ / บันทึกเป็น PDF</button>
    </div>` : ''}
    ${bodyHtml}
    </body></html>`;
}

window.closeInPagePrintPreview = () => {
  const el = document.getElementById('dc-print-preview');
  if (el) el.remove();
};

window.printInPageIframe = () => {
  const ifr = document.getElementById('dc-print-iframe');
  if (!ifr || !ifr.contentWindow) return;
  try { ifr.contentWindow.focus(); ifr.contentWindow.print(); }
  catch (e) { toast('ไม่สามารถสั่งพิมพ์จากหน้าต่างนี้ได้'); }
};

function openInPagePrintPreview(docHtml, title, autoPrint) {
  window.closeInPagePrintPreview();
  const wrap = document.createElement('div');
  wrap.id = 'dc-print-preview';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:2500;background:#0f172a;display:flex;flex-direction:column;';
  wrap.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;background:#0f172a;color:#fff;border-bottom:1px solid rgba(255,255,255,.12);flex:none">
      <div style="display:flex;align-items:center;gap:8px;min-width:0">
        <span style="color:#60a5fa;display:flex">${typeof msvg === 'function' ? msvg('fileText', 18) : svg('list', 18)}</span>
        <div style="font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(title)}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex:none">
        <button type="button" onclick="printInPageIframe()" style="display:inline-flex;align-items:center;gap:6px;padding:7px 14px;background:#2563eb;color:#fff;border:none;border-radius:8px;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer">
          ${svg('download', 14)} พิมพ์ / บันทึก PDF
        </button>
        <button type="button" onclick="closeInPagePrintPreview()" style="display:inline-flex;align-items:center;gap:4px;padding:7px 12px;background:rgba(255,255,255,.12);color:#fff;border:none;border-radius:8px;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer">
          ${svg('x', 14)} ปิด
        </button>
      </div>
    </div>
    <iframe id="dc-print-iframe" style="flex:1;width:100%;border:none;background:#e2e8f0"></iframe>`;
  document.body.appendChild(wrap);
  const ifr = document.getElementById('dc-print-iframe');
  ifr.srcdoc = docHtml;
  if (autoPrint) {
    ifr.onload = () => setTimeout(() => window.printInPageIframe(), 400);
  }
}

function openPrint(bodyHtml, opts) {
  opts = opts || {};
  const title = opts.title || `ใบลา · ${SCHOOL_NAME}`;
  const autoPrint = opts.autoPrint !== undefined ? opts.autoPrint : true;

  if (opts.inPagePreview) {
    openInPagePrintPreview(buildPrintDocumentHtml(bodyHtml, opts), title, autoPrint);
    return;
  }

  const docHtml = buildPrintDocumentHtml(bodyHtml, opts);
  const w = window.open('', '_blank', 'width=860,height=1040');
  if (!w) {
    // Fallback cleanly to in-page A4 preview when popup is blocked (e.g., LINE LIFF / WebView)
    openInPagePrintPreview(buildPrintDocumentHtml(bodyHtml, Object.assign({}, opts, { inPagePreview: true })), title, autoPrint);
    return;
  }
  w.document.write(docHtml);
  w.document.close();
  w.focus();
  if (autoPrint) w.onload = () => setTimeout(() => w.print(), 400);
}
