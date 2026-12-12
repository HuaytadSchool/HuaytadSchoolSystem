// ===========================================================================
// modals.js — shared modal infrastructure + leave form modal
// ===========================================================================

function closeModal() { document.getElementById('modal-root').innerHTML = ''; }
window.closeModal = closeModal;
function overlay(inner, align = 'center') {
  const justify = align === 'end' ? 'flex-end' : 'center';
  return `<div onclick="closeModal()" style="position:fixed;inset:0;background:rgba(15,23,42,.5);display:flex;align-items:${justify};justify-content:center;z-index:1000;padding:${align === 'end' ? '0' : '20px'}">
    <div onclick="event.stopPropagation()">${inner}</div></div>`;
}

// ---- Teacher: leave form (editReq set → edit mode for a Pending_HR request) ----
window.openLeaveForm = (editReq) => {
  const editing = !!editReq;
  const avail = availableTypesFor(currentUser.prefix, currentUser.gender);
  const typeOpts = avail.map(lt => `<option value="${esc(lt.id)}" ${editing && editReq.leave_type_id == lt.id ? 'selected' : ''}>${esc(lt.name)}</option>`).join('');
  const inner = `
    <div style="width:100vw;max-width:430px;background:#fff;border-radius:20px 20px 0 0;padding:22px 20px 28px;max-height:88vh;overflow-y:auto;animation:fadeUp .25s ease">
      <div style="width:36px;height:4px;background:#e2e8f0;border-radius:99px;margin:0 auto 16px"></div>
      <div style="font-size:17px;font-weight:800;margin-bottom:16px">${editing ? 'แก้ไขใบลา' : 'ยื่นใบลา'}</div>
      <input type="hidden" id="lf-edit" value="${editing ? esc(editReq.id) : ''}"/>
      <div style="margin-bottom:14px">
        <div class="dc-label">ประเภทการลา</div>
        <select id="lf-type" class="dc-input" onchange="calcLeaveDays()">${typeOpts}</select>
      </div>
      <div id="lf-count-warn" style="margin-bottom:14px"></div>
      <div style="margin-bottom:8px"><div class="dc-label">เลือกช่วงวันลา</div>${rangeCalendar('lf', { onchange: 'calcLeaveDays()' })}</div>
      <div id="lf-half-wrap" style="display:none;margin:4px 0 12px">
        <div style="display:flex;gap:8px;margin-bottom:8px">
          <label class="dc-half-opt" style="flex:1"><input type="radio" name="lf-dur" value="full" checked onchange="calcLeaveDays()"> เต็มวัน</label>
          <label class="dc-half-opt" style="flex:1"><input type="radio" name="lf-dur" value="half" onchange="calcLeaveDays()"> ครึ่งวัน</label>
        </div>
        <div id="lf-period" style="display:none;gap:8px">
          <label class="dc-half-opt" style="flex:1"><input type="radio" name="lf-period" value="morning" checked onchange="calcLeaveDays()"> เช้า</label>
          <label class="dc-half-opt" style="flex:1"><input type="radio" name="lf-period" value="afternoon" onchange="calcLeaveDays()"> บ่าย</label>
        </div>
      </div>
      <div id="lf-days" style="font-size:12px;color:#2563eb;font-weight:600;margin:0 0 12px"></div>
      <div style="margin-bottom:14px">
        <div class="dc-label">เหตุผลการลา</div>
        <textarea id="lf-reason" placeholder="ระบุเหตุผลการลา" class="dc-input" style="min-height:70px;resize:vertical">${editing ? esc(editReq.reason || '') : ''}</textarea>
      </div>
      <div style="margin-bottom:14px">
        <div class="dc-label">ในระหว่างลาติดต่อข้าพเจ้าได้ที่ (ที่อยู่ / เบอร์ติดต่อ)</div>
        <input type="text" id="lf-contact" placeholder="ระบุที่อยู่หรือช่องทางติดต่อระหว่างลา" class="dc-input" value="${editing ? esc(editReq.contact || '') : ''}"/>
      </div>
      <div style="margin-bottom:18px">
        <div class="dc-label">แนบใบรับรองแพทย์ ${editing ? '(แนบใหม่เพื่อแทนที่ไฟล์เดิม)' : '(ถ้ามี)'}</div>
        <input type="file" id="lf-file" class="dc-input" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" style="padding:8px"/>
        <div style="font-size:11px;color:#94a3b8;margin-top:4px">รองรับ PDF, JPG, PNG · ไม่เกิน 5 MB</div>
      </div>
      <button onclick="submitLeaveForm()" class="dc-btn-primary">${editing ? 'บันทึกการแก้ไข' : 'ส่งใบลา'}</button>
    </div>`;
  document.getElementById('modal-root').innerHTML = overlay(inner, 'end');

  if (editing) {
    // Prefill the range calendar + half-day state, then recompute
    const st = _range['lf'];
    st.start = normDate(editReq.start_date);
    st.end = normDate(editReq.end_date);
    const sd = parseISO(st.start);
    st.year = sd.getFullYear(); st.month = sd.getMonth();
    document.getElementById('lf-from').value = st.start;
    document.getElementById('lf-to').value = st.end;
    document.getElementById('lf-cal').innerHTML = renderRangeCal('lf');
    if (editReq.half_day) {
      const durHalf = document.querySelector('input[name="lf-dur"][value="half"]');
      const period = document.querySelector(`input[name="lf-period"][value="${editReq.half_day}"]`);
      if (durHalf) durHalf.checked = true;
      if (period) period.checked = true;
    }
    calcLeaveDays();
  } else {
    updateLeaveCountWarning();
  }
};

// ---- 6-times appraisal-period leave warning (เกณฑ์ ก.ค.ศ. 6 ครั้ง / 23 วันทำการ ต่อรอบ 6 เดือน) ----
const APPRAISAL_LEAVE_COUNT_LIMIT = 6;
const APPRAISAL_LEAVE_DAYS_LIMIT = 23;

function getAppraisalPeriod(isoDate) {
  const d = parseISO(isoDate || todayISO());
  const y = d.getFullYear(), m = d.getMonth(); // 0=Jan ... 9=Oct
  if (m >= 9 || m <= 2) {
    const startY = m >= 9 ? y : y - 1;
    const endY = m >= 9 ? y + 1 : y;
    const fy = endY + 543;
    return {
      round: 1,
      fiscalYear: fy,
      start: `${startY}-10-01`,
      end: `${endY}-03-31`,
      label: `รอบที่ 1/${fy} (1 ต.ค. – 31 มี.ค.)`
    };
  }
  const fy = y + 543;
  return {
    round: 2,
    fiscalYear: fy,
    start: `${y}-04-01`,
    end: `${y}-09-30`,
    label: `รอบที่ 2/${fy} (1 เม.ย. – 30 ก.ย.)`
  };
}

function isSickOrPersonalLeave(typeObjOrName) {
  const nm = typeof typeObjOrName === 'string'
    ? typeObjOrName
    : (typeObjOrName ? (typeObjOrName.name || typeObjOrName.type_name || typeObjOrName.leave_type_name || '') : '');
  return /ป่วย|กิจ/.test(nm);
}

function getUserLeaveHistoryForWarning() {
  if (typeof _teacherData !== 'undefined' && Array.isArray(_teacherData.history) && _teacherData.history.length) {
    return _teacherData.history;
  }
  if (typeof _hrData !== 'undefined' && Array.isArray(_hrData.records) && currentUser) {
    return _hrData.records.filter(r => String(r.teacher_id) === String(currentUser.id));
  }
  return (typeof _teacherData !== 'undefined' && Array.isArray(_teacherData.history)) ? _teacherData.history : [];
}

function getLeaveCountWarningInfo(typeObj, refDateIso, currentDays, excludeReqId) {
  if (!isSickOrPersonalLeave(typeObj)) return null;
  const period = getAppraisalPeriod(refDateIso || todayISO());
  const history = getUserLeaveHistoryForWarning();
  let priorCount = 0;
  let priorDays = 0;
  for (const r of history) {
    if (!r || r.status === 'Cancelled' || r.status === 'Rejected') continue;
    if (excludeReqId && String(r.id) === String(excludeReqId)) continue;
    const nm = r.type_name || r.leave_type_name || (typeof typeName === 'function' ? typeName(r.leave_type_id) : '');
    if (!isSickOrPersonalLeave(nm)) continue;
    const sd = normDate(r.start_date);
    if (sd >= period.start && sd <= period.end) {
      priorCount += 1;
      priorDays += Number(r.total_days) || 0;
    }
  }
  priorDays = +priorDays.toFixed(1);
  const nextCount = priorCount + 1;
  const addDays = Number(currentDays) || 0;
  const nextDays = +(priorDays + addDays).toFixed(1);

  if (nextCount > APPRAISAL_LEAVE_COUNT_LIMIT || nextDays > APPRAISAL_LEAVE_DAYS_LIMIT) {
    const overCount = nextCount > APPRAISAL_LEAVE_COUNT_LIMIT;
    const overDays = nextDays > APPRAISAL_LEAVE_DAYS_LIMIT;
    const title = overCount
      ? `แจ้งเตือน: เกินเกณฑ์ลา ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้ง (ครั้งที่ ${nextCount}/${APPRAISAL_LEAVE_COUNT_LIMIT})`
      : `แจ้งเตือน: วันลาสะสมเกิน ${APPRAISAL_LEAVE_DAYS_LIMIT} วันทำการ (${nextDays}/${APPRAISAL_LEAVE_DAYS_LIMIT} วัน)`;
    const reasonParts = [];
    if (overCount) reasonParts.push(`รวมครั้งนี้เป็น <b>ครั้งที่ ${nextCount}</b> (เกิน ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้ง/รอบ)`);
    if (overDays) reasonParts.push(`รวมวันลา <b>${nextDays} วัน</b> (เกิน ${APPRAISAL_LEAVE_DAYS_LIMIT} วันทำการ/รอบ)`);
    return {
      level: 'danger',
      period, priorCount, priorDays, nextCount, nextDays,
      title,
      body: `${period.label} คุณลาป่วย/ลากิจส่วนตัวไปแล้ว <b>${priorCount} ครั้ง</b> (${priorDays} วัน) · ${reasonParts.join(' และ ')} อาจมีผลต่อการพิจารณาเลื่อนเงินเดือน`,
      note: 'หมายเหตุ: คุณยังคงยื่นลาได้ตามสิทธิ์ปกติ'
    };
  }
  if (nextCount >= APPRAISAL_LEAVE_COUNT_LIMIT - 1) {
    const isExactLimit = nextCount === APPRAISAL_LEAVE_COUNT_LIMIT;
    return {
      level: 'warn',
      period, priorCount, priorDays, nextCount, nextDays,
      title: isExactLimit
        ? `แจ้งเตือน: ครั้งนี้จะครบเกณฑ์ ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้งพอดี (${nextCount}/${APPRAISAL_LEAVE_COUNT_LIMIT})`
        : `แจ้งเตือน: ใกล้ครบเกณฑ์ลา ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้ง (ครั้งที่ ${nextCount}/${APPRAISAL_LEAVE_COUNT_LIMIT})`,
      body: isExactLimit
        ? `${period.label} คุณลาป่วย/ลากิจส่วนตัวไปแล้ว <b>${priorCount} ครั้ง</b> (${priorDays} วัน) · ครั้งนี้เป็นครั้งที่ ${APPRAISAL_LEAVE_COUNT_LIMIT} หากลาเพิ่มอีกจะเกินเกณฑ์พิจารณาเลื่อนเงินเดือน`
        : `${period.label} คุณลาป่วย/ลากิจส่วนตัวไปแล้ว <b>${priorCount} ครั้ง</b> (${priorDays} วัน) · หากส่งครั้งนี้จะเหลืออีก 1 ครั้งก่อนครบเกณฑ์ ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้ง/รอบ`,
      note: 'หมายเหตุ: คุณยังคงยื่นลาได้ตามสิทธิ์ปกติ'
    };
  }
  return {
    level: 'info',
    period, priorCount, priorDays, nextCount, nextDays,
    title: '',
    body: `สถิติลาป่วย/ลากิจ ${period.label}: ใช้แล้ว <b>${priorCount} / ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้ง</b> (${priorDays} วัน)`,
    note: ''
  };
}

const MODAL_SVG = {
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  medical: '<rect x="3" y="3" width="18" height="18" rx="4"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  shieldCheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>'
};
function msvg(name, size = 16, width = 2) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex:none">${MODAL_SVG[name] || ''}</svg>`;
}

function renderLeaveCountWarningHtml(info, compact) {
  if (!info) return '';
  if (info.level === 'info') {
    if (compact) {
      return `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 12px;font-size:12px;color:#475569;display:flex;align-items:center;gap:7px;text-align:left">
        <span style="color:#64748b;display:flex">${msvg('info', 14)}</span>
        <span>${info.body}</span>
      </div>`;
    }
    return `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 12px;font-size:12px;color:#475569;display:flex;align-items:center;gap:7px">
      <span style="color:#64748b;display:flex">${msvg('info', 14)}</span>
      <span>${info.body}</span>
    </div>`;
  }
  const isDanger = info.level === 'danger';
  const bg = isDanger ? '#fef2f2' : '#fffbeb';
  const bd = isDanger ? '#fca5a5' : '#fcd34d';
  const tc = isDanger ? '#b91c1c' : '#b45309';
  const bc = isDanger ? '#7f1d1d' : '#78350f';
  const ic = isDanger ? '#dc2626' : '#d97706';
  const badgeBg = isDanger ? '#fee2e2' : '#fef3c7';
  return `<div style="background:${bg};border:1.5px solid ${bd};border-radius:14px;padding:${compact ? '11px 13px' : '11px 13px'};text-align:left">
    <div style="display:flex;align-items:flex-start;gap:10px">
      <div style="width:28px;height:28px;border-radius:9px;background:${badgeBg};color:${ic};display:flex;align-items:center;justify-content:center;flex:none;margin-top:1px">${svg('alert', 16)}</div>
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
          <div style="font-size:12.5px;font-weight:800;color:${tc};line-height:1.3">${esc(info.title)}</div>
          <span style="font-size:10.5px;font-weight:800;color:${tc};background:${badgeBg};padding:2px 7px;border-radius:999px;white-space:nowrap">ครั้งที่ ${info.nextCount}/${APPRAISAL_LEAVE_COUNT_LIMIT}</span>
        </div>
        <div style="font-size:11.5px;color:${bc};line-height:1.5;margin-top:4px">${info.body}</div>
        ${info.note ? `<div style="display:flex;align-items:center;gap:5px;font-size:11px;color:${tc};font-weight:700;margin-top:6px;padding-top:6px;border-top:1px dashed ${bd}">${svg('checkCircle', 13)}<span>${esc(info.note)}</span></div>` : ''}
      </div>
    </div>
  </div>`;
}

window.updateLeaveCountWarning = () => {
  const box = document.getElementById('lf-count-warn');
  if (!box) return;
  const typeEl = document.getElementById('lf-type');
  const typeObj = typeEl ? leaveTypes.find(t => t.id == typeEl.value) : null;
  const from = (document.getElementById('lf-from') || {}).value || '';
  const days = Number((document.getElementById('lf-days') || {}).dataset?.days || 0);
  const editId = (document.getElementById('lf-edit') || {}).value || '';
  const info = getLeaveCountWarningInfo(typeObj, from, days, editId);
  box.innerHTML = renderLeaveCountWarningHtml(info, false);
  box.style.display = box.innerHTML ? 'block' : 'none';
};

// ---- Approver (HR / Director) quota & 6-times alert helper ----
function getFiscalYearRangeClient(isoDate) {
  const d = parseISO(isoDate || todayISO());
  const y = d.getFullYear(), m = d.getMonth();
  const startY = m >= 9 ? y : y - 1;
  return { start: `${startY}-10-01`, end: `${startY + 1}-09-30`, fy: startY + 1 + 543 };
}

function getTeacherQuotaStatusForApprover(req, allRecords) {
  const records = Array.isArray(allRecords) ? allRecords : [];
  const tid = String(req.teacher_id);
  const reqTypeName = req.type_name || req.leave_type_name || (typeof typeName === 'function' ? typeName(req.leave_type_id) : '');
  const isSP = isSickOrPersonalLeave(reqTypeName);
  const reqStart = normDate(req.start_date) || todayISO();
  const period = getAppraisalPeriod(reqStart);
  const fyRange = getFiscalYearRangeClient(reqStart);

  // Active (non-cancelled, non-rejected) leaves of this teacher
  const activeMine = records.filter(x =>
    x && String(x.teacher_id) === tid && x.status !== 'Cancelled' && x.status !== 'Rejected'
  );
  // Ensure req itself is represented even if not yet inside allRecords
  const hasSelf = activeMine.some(x => String(x.id) === String(req.id));
  const pool = hasSelf ? activeMine : [...activeMine, req];

  // Chronological rank within appraisal period for sick/personal leaves
  const spInPeriod = pool
    .filter(x => {
      const nm = x.type_name || x.leave_type_name || (typeof typeName === 'function' ? typeName(x.leave_type_id) : '');
      if (!isSickOrPersonalLeave(nm)) return false;
      const sd = normDate(x.start_date);
      return sd >= period.start && sd <= period.end;
    })
    .sort((a, b) => {
      const da = normDate(a.start_date).localeCompare(normDate(b.start_date));
      if (da !== 0) return da;
      const ca = String(a.created_at || '').localeCompare(String(b.created_at || ''));
      if (ca !== 0) return ca;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

  let countUpToThis = 0;
  let daysUpToThis = 0;
  if (isSP) {
    for (const x of spInPeriod) {
      countUpToThis += 1;
      daysUpToThis += Number(x.total_days) || 0;
      if (String(x.id) === String(req.id)) break;
    }
  } else {
    countUpToThis = spInPeriod.length;
    daysUpToThis = spInPeriod.reduce((s, x) => s + (Number(x.total_days) || 0), 0);
  }
  daysUpToThis = +daysUpToThis.toFixed(1);

  // Annual quota for this leave type in the fiscal year
  const typeObj = (leaveTypes || []).find(t => String(t.id) === String(req.leave_type_id));
  const annualQuota = typeObj ? (Number(typeObj.quota_days ?? typeObj.max_days) || 0) : 0;
  const usedThisTypeFY = pool
    .filter(x => {
      if (String(x.leave_type_id) !== String(req.leave_type_id)) return false;
      const sd = normDate(x.start_date);
      return sd >= fyRange.start && sd <= fyRange.end;
    })
    .reduce((s, x) => s + (Number(x.total_days) || 0), 0);
  const annualRemaining = +(annualQuota - usedThisTypeFY).toFixed(1);

  const overCount = isSP && countUpToThis > APPRAISAL_LEAVE_COUNT_LIMIT;
  const atLimitCount = isSP && countUpToThis === APPRAISAL_LEAVE_COUNT_LIMIT;
  const nearLimitCount = isSP && countUpToThis === APPRAISAL_LEAVE_COUNT_LIMIT - 1;
  const overDays = isSP && daysUpToThis > APPRAISAL_LEAVE_DAYS_LIMIT;
  const overAnnual = annualQuota > 0 && annualRemaining < 0;
  const exhaustedAnnual = annualQuota > 0 && annualRemaining === 0;
  const lowAnnual = annualQuota > 0 && annualRemaining > 0 && annualRemaining <= Math.max(3, Math.ceil(annualQuota * 0.1));

  let level = 'info';
  let title = '';
  let badge = '';
  if (overCount || overDays || overAnnual) {
    level = 'danger';
    if (overAnnual) {
      title = `เกินโควตา${reqTypeName}ประจำปี (เกิน ${Math.abs(annualRemaining)} วัน)`;
      badge = `เกินโควตา`;
    } else if (overCount) {
      title = `กำลังลาเกินเกณฑ์ ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้งในรอบประเมิน`;
      badge = `ครั้งที่ ${countUpToThis}/${APPRAISAL_LEAVE_COUNT_LIMIT}`;
    } else {
      title = `วันลาสะสมเกิน ${APPRAISAL_LEAVE_DAYS_LIMIT} วันทำการในรอบประเมิน`;
      badge = `${daysUpToThis}/${APPRAISAL_LEAVE_DAYS_LIMIT} วัน`;
    }
  } else if (atLimitCount || nearLimitCount || exhaustedAnnual || lowAnnual) {
    level = 'warn';
    if (exhaustedAnnual) {
      title = `ใช้โควตา${reqTypeName}ครบพอดี (คงเหลือ 0 วัน)`;
      badge = `ครบโควตา`;
    } else if (atLimitCount) {
      title = `กำลังลาครบเกณฑ์ ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้งพอดีในรอบประเมิน`;
      badge = `ครั้งที่ ${countUpToThis}/${APPRAISAL_LEAVE_COUNT_LIMIT}`;
    } else if (nearLimitCount) {
      title = `ใกล้ครบเกณฑ์ลา ${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้งในรอบประเมิน`;
      badge = `ครั้งที่ ${countUpToThis}/${APPRAISAL_LEAVE_COUNT_LIMIT}`;
    } else {
      title = `โควตา${reqTypeName}ใกล้หมด (คงเหลือ ${annualRemaining} วัน)`;
      badge = `เหลือ ${annualRemaining} วัน`;
    }
  }

  return {
    level, title, badge, isSP, period, reqTypeName,
    countUpToThis, daysUpToThis,
    annualQuota, usedThisTypeFY: +usedThisTypeFY.toFixed(1), annualRemaining
  };
}

function renderApproverQuotaAlert(req, allRecords, compact) {
  const st = getTeacherQuotaStatusForApprover(req, allRecords);
  const quotaText = st.annualQuota > 0
    ? `โควตา${st.reqTypeName} ใช้ ${st.usedThisTypeFY}/${st.annualQuota} วัน (เหลือ ${st.annualRemaining} วัน)`
    : '';
  if (st.level === 'info') {
    const shortRound = `รอบที่ ${st.period.round}/${st.period.fiscalYear}`;
    const summary = st.isSP
      ? `${shortRound} · ลาป่วย/ลากิจสะสมรวมใบนี้ <b>${st.countUpToThis}/${APPRAISAL_LEAVE_COUNT_LIMIT} ครั้ง</b> (${st.daysUpToThis} วัน)` + (quotaText ? ` · เหลือ ${st.annualRemaining}/${st.annualQuota} วัน` : '')
      : (quotaText || 'อยู่ในเกณฑ์ปกติ');
    return `<div style="display:flex;align-items:center;gap:6px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:9px;padding:${compact ? '6px 9px' : '7px 10px'};margin-bottom:${compact ? '8px' : '10px'};font-size:${compact ? '10.5px' : '11.5px'};color:#475569">
      <span style="color:#64748b;display:flex;flex:none">${msvg('info', compact ? 13 : 14)}</span>
      <span style="line-height:1.35">${summary}</span>
    </div>`;
  }

  const isDanger = st.level === 'danger';
  const bg = isDanger ? '#fef2f2' : '#fffbeb';
  const bd = isDanger ? '#fca5a5' : '#fcd34d';
  const tc = isDanger ? '#b91c1c' : '#b45309';
  const bc = isDanger ? '#7f1d1d' : '#78350f';
  const ic = isDanger ? '#dc2626' : '#d97706';
  const badgeBg = isDanger ? '#fee2e2' : '#fef3c7';

  const detailLine = st.isSP
    ? `${st.period.label} · สะสมรวมใบนี้ <b>${st.countUpToThis} ครั้ง</b> (${st.daysUpToThis} วัน)` + (st.annualQuota > 0 ? ` · ${quotaText}` : '')
    : quotaText;

  return `<div style="background:${bg};border:1.5px solid ${bd};border-radius:11px;padding:${compact ? '8px 10px' : '9px 11px'};margin-bottom:${compact ? '9px' : '11px'}">
    <div style="display:flex;align-items:flex-start;gap:8px">
      <div style="width:${compact ? '22px' : '24px'};height:${compact ? '22px' : '24px'};border-radius:7px;background:${badgeBg};color:${ic};display:flex;align-items:center;justify-content:center;flex:none;margin-top:1px">${svg('alert', compact ? 13 : 14)}</div>
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
          <div style="font-size:${compact ? '11.5px' : '12px'};font-weight:800;color:${tc};line-height:1.3">${esc(st.title)}</div>
          ${st.badge ? `<span style="font-size:10px;font-weight:800;color:${tc};background:${badgeBg};padding:2px 7px;border-radius:999px;white-space:nowrap">${esc(st.badge)}</span>` : ''}
        </div>
        <div style="font-size:${compact ? '10.5px' : '11px'};color:${bc};line-height:1.45;margin-top:2px">${detailLine}</div>
      </div>
    </div>
  </div>`;
}
window.renderApproverQuotaAlert = renderApproverQuotaAlert;

// Attachment validation (mirrors server uploadFileToDrive)
const ATTACH_ALLOWED = ['application/pdf', 'image/jpeg', 'image/png'];
const ATTACH_MAX_BYTES = 5 * 1024 * 1024;
function attachmentError(file) {
  if (!ATTACH_ALLOWED.includes(file.type)) return 'รองรับเฉพาะไฟล์ PDF, JPG, PNG';
  if (file.size > ATTACH_MAX_BYTES) return 'ไฟล์แนบต้องมีขนาดไม่เกิน 5 MB';
  return '';
}
function countDaysClient(from, to, mode) {
  if (mode === 'continuous') return daysBetween(from, to);
  const hol = (_holidays || []).map(h => normDate(h.date));
  let c = 0; const cur = parseISO(from), end = parseISO(to);
  while (cur <= end) {
    const d = cur.getDay();
    const iso = toISO(cur.getFullYear(), cur.getMonth(), cur.getDate());
    if (d !== 0 && d !== 6 && !hol.includes(iso)) c++;
    cur.setDate(cur.getDate() + 1);
  }
  return c;
}
// Allowed leave window (mirrors server submitLeaveRequest): back ≤30 days, forward ≤30 days
const LEAVE_BACK_DAYS = 30, LEAVE_FWD_DAYS = 30;
function leaveDateError(from) {
  if (!from) return '';
  const diff = Math.round((parseISO(from) - parseISO(todayISO())) / 86400000);
  if (diff < -LEAVE_BACK_DAYS) return `ยื่นลาย้อนหลังได้ไม่เกิน ${LEAVE_BACK_DAYS} วัน`;
  if (diff > LEAVE_FWD_DAYS) return `ยื่นลาล่วงหน้าได้ไม่เกิน ${LEAVE_FWD_DAYS} วัน`;
  return '';
}
window.calcLeaveDays = () => {
  const from = document.getElementById('lf-from').value, to = document.getElementById('lf-to').value;
  const el = document.getElementById('lf-days');
  const halfWrap = document.getElementById('lf-half-wrap');
  const periodWrap = document.getElementById('lf-period');
  if (!from || !to) { el.innerHTML = ''; el.dataset.days = 0; if (halfWrap) halfWrap.style.display = 'none'; updateLeaveCountWarning(); return; }
  if (parseISO(to) < parseISO(from)) { el.innerHTML = '<span style="color:#dc2626">วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มลา</span>'; el.dataset.days = 0; if (halfWrap) halfWrap.style.display = 'none'; updateLeaveCountWarning(); return; }
  const dErr = leaveDateError(from);
  if (dErr) { el.innerHTML = `<span style="color:#dc2626">${dErr}</span>`; el.dataset.days = 0; if (halfWrap) halfWrap.style.display = 'none'; updateLeaveCountWarning(); return; }

  // Half-day option only for a single-day leave
  const singleDay = from === to;
  if (halfWrap) halfWrap.style.display = singleDay ? 'block' : 'none';
  const durEl = document.querySelector('input[name="lf-dur"]:checked');
  const isHalf = singleDay && durEl && durEl.value === 'half';
  if (periodWrap) periodWrap.style.display = isHalf ? 'flex' : 'none';

  const type = leaveTypes.find(t => t.id == document.getElementById('lf-type').value);
  const mode = type ? type.count_mode : 'working';
  const days = isHalf ? 0.5 : countDaysClient(from, to, mode);
  el.dataset.days = days;
  let msg = isHalf
    ? 'ลาครึ่งวัน (0.5 วัน)'
    : `จำนวนวันลา ${days} วัน` + (mode === 'continuous' ? ' (นับต่อเนื่องรวมวันหยุด)' : ' (นับเฉพาะวันทำการ)');
  let color = '#2563eb';
  const certDays = type ? Number(type.needs_cert_days) || 0 : 0;
  if (!isHalf && certDays > 0 && daysBetween(from, to) >= certDays) {
    msg += ` · ต้องแนบใบรับรองแพทย์ (ลาป่วยตั้งแต่ ${certDays} วัน)`;
    color = '#b45309';
  }
  el.innerHTML = `<span style="color:${color}">${esc(msg)}</span>`;
  updateLeaveCountWarning();
};
window.submitLeaveForm = async () => {
  const type = document.getElementById('lf-type').value;
  const from = document.getElementById('lf-from').value;
  const to = document.getElementById('lf-to').value;
  const reason = document.getElementById('lf-reason').value.trim();
  const contact = (document.getElementById('lf-contact') || {}).value ? document.getElementById('lf-contact').value.trim() : '';
  const days = Number(document.getElementById('lf-days').dataset.days || 0);
  if (!from || !to || parseISO(to) < parseISO(from)) { toast('กรุณาระบุวันที่ให้ถูกต้อง'); return; }
  const dErr = leaveDateError(from);
  if (dErr) { toast(dErr); return; }
  if (!reason) { toast('กรุณาระบุเหตุผลการลา'); return; }
  if (days <= 0) { toast('จำนวนวันลาต้องมากกว่า 0'); return; }
  const fileEl = document.getElementById('lf-file');
  const file = fileEl.files[0];
  if (file) {
    // Images are normalized to JPEG + downscaled below (handles large / empty-MIME
    // camera captures — Samsung camera returns empty file.type). Only PDFs are
    // validated up front; the rest is enforced after re-encoding / on the server.
    const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
    if (!isImg) {
      const fErr = attachmentError(file);
      if (fErr) { toast(fErr); return; }
    }
  }
  const typeObj = leaveTypes.find(t => t.id == type);
  const certDays = typeObj ? Number(typeObj.needs_cert_days) || 0 : 0;
  if (certDays > 0 && daysBetween(from, to) >= certDays && !fileEl.files.length) {
    toast(`ลาป่วยตั้งแต่ ${certDays} วัน ต้องแนบใบรับรองแพทย์`); return;
  }
  const typeNameStr = typeObj ? typeObj.name : type;
  const durEl = document.querySelector('input[name="lf-dur"]:checked');
  const isHalf = from === to && durEl && durEl.value === 'half';
  const periodEl = document.querySelector('input[name="lf-period"]:checked');
  const half_day = isHalf ? (periodEl ? periodEl.value : 'morning') : '';
  const editId = (document.getElementById('lf-edit') || {}).value || '';
  const dateRange = (from === to ? fmtThai(from) : `${fmtThai(from)} – ${fmtThai(to)}`) + (half_day ? ` (${halfDayLabel(half_day)})` : '');
  const warnInfo = getLeaveCountWarningInfo(typeObj, from, days, editId);
  const confirmWarnHtml = warnInfo ? `<div style="margin:12px 20px 0">${renderLeaveCountWarningHtml(warnInfo, true)}</div>` : '';
  const isDangerWarn = warnInfo && warnInfo.level === 'danger';
  const isAmberWarn = warnInfo && warnInfo.level === 'warn';
  const tColor = (typeObj && (typeObj.color_code || typeObj.color)) || '#2563eb';
  const typeIcon = /ป่วย/.test(typeNameStr) ? msvg('medical', 18) : /กิจ/.test(typeNameStr) ? msvg('briefcase', 18) : svg('calendar', 18);

  const heroGrad = isDangerWarn
    ? 'linear-gradient(180deg,#fef2f2 0%,#ffffff 100%)'
    : isAmberWarn
      ? 'linear-gradient(180deg,#fffbeb 0%,#ffffff 100%)'
      : 'linear-gradient(180deg,#eff6ff 0%,#ffffff 100%)';
  const heroRingBg = isDangerWarn ? '#fee2e2' : isAmberWarn ? '#fef3c7' : '#dbeafe';
  const heroIconColor = isDangerWarn ? '#dc2626' : isAmberWarn ? '#d97706' : '#2563eb';
  const heroSvg = isDangerWarn || isAmberWarn ? svg('alert', 26, 2.2) : msvg('send', 24, 2.2);

  const detailRow = (iconHtml, iconColor, label, val) => `
    <div style="display:flex;align-items:flex-start;gap:10px;padding:7px 0">
      <div style="width:28px;height:28px;border-radius:8px;background:#fff;border:1px solid #e2e8f0;color:${iconColor};display:flex;align-items:center;justify-content:center;flex:none;margin-top:1px">${iconHtml}</div>
      <div style="flex:1;min-width:0;text-align:left">
        <div style="font-size:11px;color:#64748b;font-weight:600;line-height:1.2">${label}</div>
        <div style="font-size:13.5px;color:#0f172a;font-weight:700;line-height:1.4;word-break:break-word;margin-top:1px">${val}</div>
      </div>
    </div>`;

  const okBg = isDangerWarn
    ? 'linear-gradient(135deg,#f59e0b 0%,#d97706 100%)'
    : 'linear-gradient(135deg,#2563eb 0%,#1d4ed8 100%)';
  const okShadow = isDangerWarn
    ? '0 8px 18px rgba(217,119,6,.32)'
    : '0 8px 18px rgba(37,99,235,.32)';
  const okLabel = isDangerWarn ? 'รับทราบและส่งใบลา' : (editId ? 'บันทึกการแก้ไข' : 'ยืนยันส่งใบลา');

  let confirmed = false;
  await Swal.fire({
    width: 'min(92vw, 412px)',
    showConfirmButton: false,
    showCancelButton: false,
    customClass: { popup: 'dc-confirm-popup' },
    html: `
      <div style="font-family:'TH Sarabun New','TH SarabunPSK','Sarabun',system-ui,sans-serif">
        <!-- Header -->
        <div style="background:${heroGrad};padding:22px 20px 14px;text-align:center">
          <div style="width:54px;height:54px;border-radius:16px;background:${heroRingBg};color:${heroIconColor};display:inline-flex;align-items:center;justify-content:center;margin-bottom:10px;box-shadow:0 4px 12px rgba(15,23,42,.06)">
            ${heroSvg}
          </div>
          <div style="font-size:19px;font-weight:800;color:#0f172a;line-height:1.25">${editId ? 'ยืนยันการแก้ไขใบลา' : 'ยืนยันการส่งใบลา'}</div>
          <div style="font-size:12.5px;color:#64748b;margin-top:3px">กรุณาตรวจสอบรายละเอียดก่อนส่งให้ผู้บังคับบัญชาพิจารณา</div>
        </div>

        <!-- Leave Summary Card -->
        <div style="margin:2px 20px 0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;margin-bottom:4px;border-bottom:1px solid #e2e8f0">
            <div style="display:flex;align-items:center;gap:9px;min-width:0">
              <div style="width:34px;height:34px;border-radius:10px;background:${tColor}1a;color:${tColor};display:flex;align-items:center;justify-content:center;flex:none">${typeIcon}</div>
              <div style="text-align:left;min-width:0">
                <div style="font-size:10.5px;color:#64748b;font-weight:600;line-height:1.1">ประเภทการลา</div>
                <div style="font-size:14.5px;font-weight:800;color:#0f172a;line-height:1.25">${esc(typeNameStr)}</div>
              </div>
            </div>
            <div style="display:inline-flex;align-items:center;gap:4px;background:${tColor}16;color:${tColor};border:1px solid ${tColor}35;padding:4px 10px;border-radius:999px;font-size:12.5px;font-weight:800;white-space:nowrap;flex:none">
              ${msvg('clock', 13, 2.2)}
              <span>${days} วัน</span>
            </div>
          </div>

          ${detailRow(svg('calendar', 15), '#2563eb', 'วันที่ลา', esc(dateRange))}
          ${detailRow(msvg('fileText', 15), '#475569', 'เหตุผลการลา', esc(reason))}
          ${contact ? detailRow(msvg('phone', 15), '#0891b2', 'ติดต่อระหว่างลา', esc(contact)) : ''}
          ${file ? detailRow(svg('paperclip', 15), '#7c3aed', 'ไฟล์แนบ', esc(file.name)) : ''}
        </div>

        ${confirmWarnHtml}

        <!-- Actions -->
        <div style="display:flex;gap:10px;padding:16px 20px 20px">
          <button type="button" id="dc-cfm-cancel" class="dc-cfm-btn" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:12px 10px;border-radius:12px;border:1.5px solid #e2e8f0;background:#fff;color:#475569;font-family:inherit;font-size:13.5px;font-weight:700;cursor:pointer">
            ${msvg('edit', 15)}
            <span>ตรวจสอบอีกครั้ง</span>
          </button>
          <button type="button" id="dc-cfm-ok" class="dc-cfm-btn" style="flex:1.25;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:12px 14px;border-radius:12px;border:none;background:${okBg};color:#fff;font-family:inherit;font-size:13.5px;font-weight:700;cursor:pointer;box-shadow:${okShadow}">
            ${msvg('send', 15, 2.2)}
            <span>${okLabel}</span>
          </button>
        </div>
      </div>`,
    didOpen: () => {
      const okBtn = document.getElementById('dc-cfm-ok');
      const cancelBtn = document.getElementById('dc-cfm-cancel');
      if (okBtn) okBtn.onclick = () => { confirmed = true; Swal.close(); };
      if (cancelBtn) cancelBtn.onclick = () => { confirmed = false; Swal.close(); };
    }
  });
  if (!confirmed) return;
  showLoader(true);
  try {
    let fileBase64 = null, fileName = null;
    if (file) { const att = await processAttachment(file); fileName = att.name; fileBase64 = att.base64; }
    const payload = {
      teacher_id: currentUser.id, leave_type_id: type, start_date: from, end_date: to,
      total_days: days, reason, contact, half_day, fileBase64, fileName,
      photo_url: currentLineProfile ? currentLineProfile.pictureUrl : ''
    };
    if (editId) await api.editLeaveRequest(editId, payload);
    else await api.submitLeaveRequest(payload);
    closeModal();
    toast(editId ? 'แก้ไขใบลาสำเร็จ' : 'ส่งใบลาสำเร็จ รอการอนุมัติ');
    await reloadPortal();
  } catch (err) { swalError(err.message); } finally { showLoader(false); }
};
window.editRequest = (reqId) => {
  const r = (_teacherData.history || []).find(x => x.id == reqId);
  if (!r) { toast('ไม่พบข้อมูลใบลา'); return; }
  openLeaveForm(r);
};
window.cancelRequest = async (reqId) => {
  const c = await Swal.fire({ title: 'ยกเลิกคำขอนี้?', text: 'โควตาการลาจะถูกคืนเข้าระบบ', icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc2626', confirmButtonText: 'ยกเลิกคำขอ', cancelButtonText: 'ย้อนกลับ' });
  if (!c.isConfirmed) return;
  showLoader(true);
  try { await api.cancelLeaveRequest(reqId); toast('ยกเลิกคำขอแล้ว'); await loadTeacher(); }
  catch (err) { swalError(err.message); } finally { showLoader(false); }
};

const toBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.readAsDataURL(file);
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
});
// Normalize an attachment for upload. Images are decoded, downscaled to
// IMG_MAX_DIM, and re-encoded as JPEG so oversized / empty-MIME camera captures
// upload reliably; PDFs pass through untouched. Returns { base64, name }.
const IMG_MAX_DIM = 1600;
const processAttachment = (file) => {
  const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
  if (!isImg) return toBase64(file).then(base64 => ({ base64, name: file.name }));
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, IMG_MAX_DIM / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
      resolve({ base64: cv.toDataURL('image/jpeg', 0.85), name });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('ไม่สามารถอ่านไฟล์รูปได้')); };
    img.src = url;
  });
};
