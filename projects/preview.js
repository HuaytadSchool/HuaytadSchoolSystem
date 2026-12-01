// ============================================================================
// preview.js — A4 Document Preview, Inline Edit, Thai Digits, PDF & Drive Engine
// Ported from HuaytadBudget Preview Engine with direct Google Drive PDF Archive
// ============================================================================

(function (global) {
  'use strict';

  const TH_DIG = '๐๑๒๓๔๕๖๗๘๙';
  const STORAGE_KEY_PREFIX = 'ht_pf_pv_';

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing && existing.getAttribute('data-loaded') === '1') return resolve();
      const sc = existing || document.createElement('script');
      sc.src = src;
      sc.onload = () => { sc.setAttribute('data-loaded', '1'); resolve(); };
      sc.onerror = () => reject(new Error('ไม่สามารถโหลดไลบรารีสร้าง PDF ได้ กรุณาตรวจสอบอินเทอร์เน็ตหรือใช้ปุ่ม "พิมพ์ A4" แล้วเลือกบันทึกเป็น PDF'));
      if (!existing) document.head.appendChild(sc);
    });
  }

  function getSavedPrefs(key) {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY_PREFIX + key) || '{}') || {};
    } catch (e) { return {}; }
  }

  function savePrefs(key, st) {
    try { localStorage.setItem(STORAGE_KEY_PREFIX + key, JSON.stringify(st)); } catch (e) {}
  }

  function toggleThaiDigits(root, toThai) {
    const re = toThai ? /[0-9]/g : /[๐-๙]/g;
    const mapper = toThai
      ? (d) => TH_DIG.charAt(Number(d))
      : (d) => String(TH_DIG.indexOf(d));
    root.querySelectorAll('.sheet').forEach((sh) => {
      const walker = document.createTreeWalker(sh, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        re.lastIndex = 0;
        if (re.test(node.nodeValue)) {
          re.lastIndex = 0;
          node.nodeValue = node.nodeValue.replace(re, mapper);
        }
      }
    });
  }

  function applyLayout(root, st) {
    root.querySelectorAll('.sheet').forEach((sh) => {
      if (!sh.hasAttribute('data-orig-land')) {
        sh.setAttribute('data-orig-land', sh.classList.contains('land') ? '1' : '0');
      }
      const isLand = st.ori === 'l' ? true : (st.ori === 'p' ? false : sh.getAttribute('data-orig-land') === '1');
      sh.classList.toggle('land', isLand);
      sh.classList.toggle('narrow', st.m === 's');
      if (st.fs !== 'fit') {
        const k = Math.max(0.6, Math.min(1.2, (Number(st.fs) || 100) / 100));
        sh.style.setProperty('--k', String(k));
      }
    });
  }

  function sheetOverflows(sh) {
    const ratio = sh.classList.contains('land') ? (210 / 297) : (297 / 210);
    return sh.offsetWidth > 0 && (sh.offsetHeight / sh.offsetWidth) > (ratio + 0.008);
  }

  function fitSheetsToOnePage(root) {
    let stillOverflow = 0;
    root.querySelectorAll('.sheet').forEach((sh) => {
      sh.style.minHeight = '0';
      let k = Number(sh.style.getPropertyValue('--k')) || 1;
      while (sheetOverflows(sh) && k > 0.62) {
        k = Math.round((k - 0.02) * 100) / 100;
        sh.style.setProperty('--k', String(k));
      }
      sh.style.minHeight = '';
      if (sheetOverflows(sh)) stillOverflow++;
    });
    return stillOverflow;
  }

  function setEditable(root, on) {
    root.querySelectorAll('.sheet').forEach((sh) => {
      if (on) {
        sh.setAttribute('contenteditable', 'true');
        sh.classList.add('editing');
      } else {
        sh.removeAttribute('contenteditable');
        sh.classList.remove('editing');
      }
    });
  }

  function captureCleanSheetsHtml(root) {
    const wasEdit = !!root.querySelector('.sheet.editing');
    if (wasEdit) setEditable(root, false);
    const html = Array.prototype.map.call(root.querySelectorAll('.sheet'), (s) => s.outerHTML).join('');
    if (wasEdit) setEditable(root, true);
    return html;
  }

  async function renderPdfObject(root) {
    await Promise.all([
      loadScriptOnce('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'),
      loadScriptOnce('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js')
    ]);

    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:-20000px;top:0;background:#fff;z-index:-1';
    box.innerHTML = captureCleanSheetsHtml(root);
    document.body.appendChild(box);

    try {
      const sheets = Array.prototype.slice.call(box.querySelectorAll('.sheet'));
      let pdf = null;
      for (let i = 0; i < sheets.length; i++) {
        const sh = sheets[i];
        const land = sh.classList.contains('land');
        sh.style.margin = '0';
        sh.style.boxShadow = 'none';
        sh.style.outline = 'none';
        sh.style.minHeight = land ? '210mm' : '297mm';
        const canvas = await window.html2canvas(sh, {
          scale: 2,
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false
        });
        const ori = land ? 'l' : 'p';
        const w = land ? 297 : 210;
        const h = land ? 210 : 297;
        if (!pdf) {
          pdf = new window.jspdf.jsPDF({ orientation: ori, unit: 'mm', format: 'a4' });
        } else {
          pdf.addPage('a4', ori);
        }
        const imgH = Math.min(h, (w * canvas.height) / canvas.width);
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, imgH);
      }
      return pdf;
    } finally {
      box.remove();
    }
  }

  function printA4Sheets(root) {
    setEditable(root, false);
    const sheets = root.querySelectorAll('.sheet');
    const allLand = sheets.length > 0 && Array.prototype.every.call(sheets, (x) => x.classList.contains('land'));
    let stEl = document.getElementById('ht-pv-page-ori');
    if (!stEl) {
      stEl = document.createElement('style');
      stEl.id = 'ht-pv-page-ori';
      document.head.appendChild(stEl);
    }
    stEl.textContent = allLand ? '@page { size: A4 landscape; margin: 0; }' : '@page { size: A4 portrait; margin: 0; }';
    window.print();
  }

  function buildSignSwitcher(toolsEl, root, settings) {
    if (!settings || !settings.sign_alt) return null;
    const alt = settings.sign_alt;
    const roles = [
      { key: 'director', label: 'ผอ.', mainName: settings.director_name, mainPos: settings.director_pos },
      { key: 'finance', label: 'การเงิน', mainName: settings.finance_name, mainPos: settings.finance_pos },
      { key: 'supply', label: 'พัสดุ', mainName: settings.supply_name, mainPos: settings.supply_pos }
    ].filter((r) => Array.isArray(alt[r.key]) && alt[r.key].length && r.mainName && (root.textContent || '').includes(r.mainName));

    if (!roles.length) return null;

    const grp = document.createElement('div');
    grp.className = 'pl-g';
    grp.innerHTML = '<label>ผู้ลงนาม:</label>' + roles.map((r) => (
      '<label>' + escHtml(r.label) + ' <select data-sign-sw="' + r.key + '">' +
        '<option value="-1">' + escHtml(r.mainName) + '</option>' +
        alt[r.key].map((a, idx) => '<option value="' + idx + '">' + escHtml(a.name) + ' (แทน)</option>').join('') +
      '</select></label>'
    )).join('');
    toolsEl.appendChild(grp);

    const cur = {};
    const replaceInDoc = (from, to) => {
      root.querySelectorAll('.sheet').forEach((sh) => {
        const w = document.createTreeWalker(sh, NodeFilter.SHOW_TEXT);
        const nodes = [];
        let n;
        while ((n = w.nextNode())) nodes.push(n);
        nodes.forEach((t) => {
          let v = t.nodeValue;
          if (from.name && to.name && v.includes(from.name)) v = v.split(from.name).join(to.name);
          if (from.pos && to.pos && from.pos !== to.pos && v.includes(from.pos)) v = v.split(from.pos).join(to.pos);
          if (v !== t.nodeValue) t.nodeValue = v;
        });
      });
    };

    grp.querySelectorAll('[data-sign-sw]').forEach((sel) => {
      sel.onchange = () => {
        const key = sel.getAttribute('data-sign-sw');
        const role = roles.find((r) => r.key === key);
        const idx = Number(sel.value);
        const from = cur[key] || { name: role.mainName, pos: role.mainPos };
        const to = idx < 0
          ? { name: role.mainName, pos: role.mainPos }
          : { name: alt[key][idx].name, pos: alt[key][idx].pos || role.mainPos };
        replaceInDoc(from, to);
        cur[key] = to;
      };
    });

    return {
      reset: () => {
        Object.keys(cur).forEach((k) => delete cur[k]);
        grp.querySelectorAll('[data-sign-sw]').forEach((s) => { s.value = '-1'; });
      }
    };
  }

  /**
   * เปิดหน้าต่าง A4 Document Preview Engine
   * @param {string} sheetsHtml HTML ที่มี .sheet หนึ่งหรือหลายแผ่น
   * @param {object} opts { title, docKey, settings, driveMeta, onSaveToDrive, toast }
   */
  function openDocPreview(sheetsHtml, opts) {
    const o = opts || {};
    const title = o.title || 'เอกสารราชการ';
    const docKey = o.docKey || 'default';
    const notify = o.toast || ((msg) => console.log(msg));

    // Close existing preview if any
    document.querySelectorAll('.print-bg').forEach((el) => el.remove());

    const bg = document.createElement('div');
    bg.className = 'print-bg';
    const pageCount = (String(sheetsHtml).match(/class="sheet\b/g) || []).length || 1;

    bg.innerHTML =
      '<div class="print-bar">' +
        '<div class="pv-top">' +
          '<div class="pv-title">' +
            '<span>' + escHtml(title) + '</span>' +
            '<span class="pv-badge" id="pv-pg-badge">' + pageCount + ' หน้า A4</span>' +
          '</div>' +
          (o.onSaveToDrive ? '<button class="pv-btn drv" id="pv-btn-drive">บันทึกลง Google Drive</button>' : '') +
          '<button class="pv-btn" id="pv-btn-pdf">ดาวน์โหลด PDF</button>' +
          '<button class="pv-btn pri" id="pv-btn-print">พิมพ์ A4</button>' +
          '<button class="pv-btn ghost" id="pv-btn-close">ปิด</button>' +
        '</div>' +
        '<div class="pl-tools" id="pv-tools">' +
          '<div class="pl-g">' +
            '<label>แนวกระดาษ <select data-pl="ori"><option value="auto">อัตโนมัติ</option><option value="p">แนวตั้ง</option><option value="l">แนวนอน</option></select></label>' +
            '<label>ขนาด <select data-pl="fs"><option value="110">110%</option><option value="100">100%</option><option value="95">95%</option><option value="90">90%</option><option value="85">85%</option><option value="80">80%</option><option value="75">75%</option><option value="fit">พอดี 1 หน้า</option></select></label>' +
            '<label>ขอบ <select data-pl="m"><option value="n">ปกติ</option><option value="s">แคบ</option></select></label>' +
            '<label>ตัวเลข <select data-pl="dg"><option value="ar">อารบิก (0-9)</option><option value="th">ไทย (๐-๙)</option></select></label>' +
          '</div>' +
          '<div class="pl-g">' +
            '<button type="button" id="pv-btn-fit">ย่อพอดีหน้า</button>' +
            '<button type="button" id="pv-btn-edit">แก้ไขข้อความบนเอกสาร</button>' +
            '<button type="button" id="pv-btn-reset">รีเซ็ต</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="pv-pages" id="pv-pages">' + sheetsHtml + '</div>';

    document.body.appendChild(bg);
    document.body.classList.add('printing');

    const pagesRoot = bg.querySelector('#pv-pages');
    const toolsEl = bg.querySelector('#pv-tools');
    const saved = getSavedPrefs(docKey);
    let st = {
      ori: saved.ori || 'auto',
      fs: saved.fs || 100,
      m: saved.m || 'n',
      dg: saved.dg || 'ar'
    };

    const sel = (k) => toolsEl.querySelector('[data-pl="' + k + '"]');
    sel('ori').value = st.ori;
    sel('fs').value = String(st.fs);
    sel('m').value = st.m;
    sel('dg').value = st.dg;

    const applyAll = (shouldSave) => {
      applyLayout(pagesRoot, st);
      if (st.fs === 'fit') fitSheetsToOnePage(pagesRoot);
      toggleThaiDigits(pagesRoot, st.dg === 'th');
      if (shouldSave) savePrefs(docKey, st);
    };
    applyAll(false);

    ['ori', 'fs', 'm', 'dg'].forEach((k) => {
      sel(k).onchange = () => {
        st[k] = (k === 'fs' && sel(k).value !== 'fit') ? Number(sel(k).value) : sel(k).value;
        applyAll(true);
      };
    });

    const sw = buildSignSwitcher(toolsEl, pagesRoot, o.settings);

    bg.querySelector('#pv-btn-fit').onclick = () => {
      st.fs = 'fit';
      sel('fs').value = 'fit';
      applyLayout(pagesRoot, st);
      const over = fitSheetsToOnePage(pagesRoot);
      savePrefs(docKey, st);
      notify(over ? ('ย่อแล้ว แต่ยังมี ' + over + ' หน้าที่เกินขอบ (ลองเลือกขอบแคบ)') : 'ย่อขนาดให้พอดีหน้า A4 เรียบร้อย');
    };

    const editBtn = bg.querySelector('#pv-btn-edit');
    editBtn.onclick = () => {
      const on = !editBtn.classList.contains('on');
      editBtn.classList.toggle('on', on);
      setEditable(pagesRoot, on);
      if (on) notify('คลิกแก้ไขข้อความบนเอกสารได้โดยตรง (ใช้สำหรับการพิมพ์/PDF ครั้งนี้)');
    };

    bg.querySelector('#pv-btn-reset').onclick = () => {
      pagesRoot.innerHTML = sheetsHtml;
      st = { ori: 'auto', fs: 100, m: 'n', dg: 'ar' };
      sel('ori').value = 'auto';
      sel('fs').value = '100';
      sel('m').value = 'n';
      sel('dg').value = 'ar';
      editBtn.classList.remove('on');
      if (sw) sw.reset();
      applyAll(true);
      notify('คืนค่ารูปแบบเอกสารเริ่มต้นแล้ว');
    };

    bg.querySelector('#pv-btn-close').onclick = () => {
      bg.remove();
      document.body.classList.remove('printing');
    };

    bg.querySelector('#pv-btn-print').onclick = () => {
      editBtn.classList.remove('on');
      printA4Sheets(pagesRoot);
    };

    const dlBtn = bg.querySelector('#pv-btn-pdf');
    dlBtn.onclick = async () => {
      const old = dlBtn.textContent;
      dlBtn.disabled = true;
      dlBtn.textContent = 'กำลังสร้าง PDF...';
      try {
        const pdf = await renderPdfObject(pagesRoot);
        const safeFile = title.replace(/[\\/:*?"<>|]/g, '-') + '.pdf';
        pdf.save(safeFile);
        notify('ดาวน์โหลดไฟล์ ' + safeFile + ' แล้ว');
      } catch (err) {
        notify((err && err.message) || 'สร้าง PDF ไม่สำเร็จ', true);
      } finally {
        dlBtn.disabled = false;
        dlBtn.textContent = old;
      }
    };

    const drvBtn = bg.querySelector('#pv-btn-drive');
    if (drvBtn && o.onSaveToDrive) {
      drvBtn.onclick = async () => {
        const old = drvBtn.textContent;
        drvBtn.disabled = true;
        drvBtn.textContent = 'กำลังอัปโหลดลง Drive...';
        try {
          const pdf = await renderPdfObject(pagesRoot);
          const dataUri = pdf.output('datauristring');
          const safeFile = (o.driveFilename || title).replace(/[\\/:*?"<>|]/g, '-') + '.pdf';
          const res = await o.onSaveToDrive(dataUri, safeFile);
          notify('จัดเก็บ PDF ลง Google Drive เรียบร้อยแล้ว');
          if (res && res.url) {
            drvBtn.textContent = 'บันทึกแล้ว (อัปเดตซ้ำได้)';
          }
        } catch (err) {
          notify((err && err.message) || 'อัปโหลดลง Drive ไม่สำเร็จ', true);
          drvBtn.textContent = old;
        } finally {
          drvBtn.disabled = false;
        }
      };
    }
  }

  global.HTPreview = {
    openDocPreview: openDocPreview,
    toggleThaiDigits: toggleThaiDigits,
    fitSheetsToOnePage: fitSheetsToOnePage,
    printA4Sheets: printA4Sheets
  };
})(window);
