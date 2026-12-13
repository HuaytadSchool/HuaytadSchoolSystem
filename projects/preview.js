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

  function protectThaiPhrases(root) {
    // ป้องกันการตัดคำกลางวลีสั้นๆ เช่น วงเล็บ, วันที่ไทย, ตัวเลข+หน่วย, รหัสเอกสาร, ครั้งที่/เขต, ชื่อบัญชี, ณ/ที่ + ชื่อสถานศึกษา, DOH Travel
    const phraseRe = /(\([^()\n]{1,30}\)|\d{1,2}\s+(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)\s+\d{4}|[\d,]+(?:\.\d+)?\s*(?:บาท|คน|วัน|ชั่วโมง|ชม\.|กม\.|กิโลเมตร|ฉบับ|ชุด|รายการ|ครั้ง|ปี|เดือน|มื้อ|แห่ง|คัน)|(?:พ\.ร\.บ\.|พ\.ศ\.|ศธ\s*[\d./]+|แบบ\s*\d+|บก\.\s*\d+|บค\.\s*[\d./-]+|ว\s*\d+)|(?:ครั้งที่|ฉบับที่|รุ่นที่|งวดที่|ภาคเรียนที่|ปีการศึกษา|หมู่ที่|เขต)\s*[\d./-]+|ในบัญชี\s+\S+(?:\s+\S+)?|(?:ณ|ที่)\s+(?:โรง[ก-ฮะ-์]{2,22}|[อจ]\.[ก-ฮะ-์]{2,18})|DOH\s+Travel)/g;

    root.querySelectorAll('.sheet').forEach((sh) => {
      const walker = document.createTreeWalker(sh, NodeFilter.SHOW_TEXT);
      const targets = [];
      let node;
      while ((node = walker.nextNode())) {
        const val = node.nodeValue;
        if (!val || val.trim().length < 3) continue;
        const p = node.parentElement;
        if (!p || p.closest('.nw, th, script, style, .memo-head')) continue;
        phraseRe.lastIndex = 0;
        if (phraseRe.test(val)) targets.push(node);
      }
      targets.forEach((txtNode) => {
        const val = txtNode.nodeValue;
        phraseRe.lastIndex = 0;
        let lastIdx = 0;
        const frag = document.createDocumentFragment();
        let m;
        while ((m = phraseRe.exec(val)) !== null) {
          if (m[0].length > 34) continue;
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(val.slice(lastIdx, m.index)));
          const sp = document.createElement('span');
          sp.className = 'nw';
          sp.textContent = m[0];
          frag.appendChild(sp);
          lastIdx = m.index + m[0].length;
        }
        if (lastIdx === 0) return;
        if (lastIdx < val.length) frag.appendChild(document.createTextNode(val.slice(lastIdx)));
        txtNode.parentNode.replaceChild(frag, txtNode);
      });
    });
  }

  function syncMemoDotLines(root) {
    root.querySelectorAll('.memo-line .fill').forEach((fill) => {
      fill.querySelectorAll('.memo-dot-rule').forEach((el) => el.remove());
      if (!fill.offsetHeight) return;
      const cs = window.getComputedStyle ? window.getComputedStyle(fill) : null;
      const lh = cs ? (parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) * 1.38)) : 0;
      if (!lh) return;
      const lines = Math.max(1, Math.round(fill.offsetHeight / lh));
      for (let i = 0; i < lines - 1; i++) {
        const rule = document.createElement('span');
        rule.className = 'memo-dot-rule';
        rule.setAttribute('contenteditable', 'false');
        rule.setAttribute('aria-hidden', 'true');
        rule.style.top = Math.round((i + 1) * lh - 2) + 'px';
        fill.appendChild(rule);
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
    syncMemoDotLines(root);
  }

  function sheetOverflows(sh) {
    const ratio = sh.classList.contains('land') ? (210 / 297) : (297 / 210);
    return sh.offsetWidth > 0 && (sh.offsetHeight / sh.offsetWidth) > (ratio + 0.008);
  }

  function syncOverflowIndicators(root, badgeEl) {
    const allSheets = Array.prototype.slice.call(root.querySelectorAll('.sheet'));
    let shown = 0;
    let overflowCount = 0;
    allSheets.forEach((sh) => {
      sh.querySelectorAll(':scope > .pv-a4-guide').forEach((el) => el.remove());
      if (sh.classList.contains('pv-sheet-hidden')) return;
      shown++;
      const isOver = sheetOverflows(sh);
      sh.classList.toggle('pv-overflow', isOver);
      if (isOver) {
        overflowCount++;
        const guide = document.createElement('div');
        guide.className = 'pv-a4-guide';
        guide.setAttribute('contenteditable', 'false');
        guide.setAttribute('aria-hidden', 'true');
        guide.innerHTML = '<span>เกินขอบล่างกระดาษ A4 — กด "ย่อพอดีหน้า" เพื่อไม่ให้ PDF ถูกบีบซ้าย-ขวา</span>';
        sh.appendChild(guide);
      }
    });
    if (badgeEl) {
      const baseText = shown === allSheets.length
        ? (allSheets.length + ' หน้า A4')
        : ('แสดง ' + shown + ' / ' + allSheets.length + ' หน้า A4');
      badgeEl.textContent = overflowCount > 0 ? (baseText + ' · เกินขอบ A4 (' + overflowCount + ' หน้า)') : baseText;
      badgeEl.classList.toggle('warn', overflowCount > 0);
    }
    return overflowCount;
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
    syncMemoDotLines(root);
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

  let _cachedSarabunCss = null;

  async function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }

  async function buildEmbeddedSarabunCss() {
    if (_cachedSarabunCss !== null) return _cachedSarabunCss;
    try {
      const link = document.querySelector('link[href*="preview.css"]');
      const baseHref = (link && link.href) ? link.href : window.location.href;
      const fonts = [
        { url: new URL('../fonts/THSarabunNew.ttf', baseHref).href, weight: 400 },
        { url: new URL('../fonts/THSarabunNew-Bold.ttf', baseHref).href, weight: 700 }
      ];
      const rules = [];
      for (let i = 0; i < fonts.length; i++) {
        const res = await fetch(fonts[i].url);
        if (!res.ok) continue;
        const dataUrl = await blobToDataUrl(await res.blob());
        rules.push(
          "@font-face{font-family:'TH Sarabun New';src:url('" + dataUrl + "') format('truetype');font-weight:" + fonts[i].weight + ';font-style:normal;}'
        );
      }
      _cachedSarabunCss = rules.join('\n');
    } catch (e) {
      _cachedSarabunCss = '';
    }
    return _cachedSarabunCss;
  }

  async function captureSheetWithHtml2Canvas(sh, land) {
    await loadScriptOnce('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:0;top:0;background:#fff;z-index:1998;pointer-events:none;margin:0;padding:0';
    box.innerHTML = sh.outerHTML;
    document.body.appendChild(box);
    try {
      const clone = box.querySelector('.sheet');
      clone.style.margin = '0';
      clone.style.boxShadow = 'none';
      clone.style.outline = 'none';
      clone.style.minHeight = land ? '210mm' : '297mm';
      syncMemoDotLines(clone);
      const shW = clone.offsetWidth || (land ? 1123 : 794);
      const shH = clone.offsetHeight || (land ? 794 : 1123);
      return await window.html2canvas(clone, {
        scale: 3,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        scrollX: 0,
        scrollY: 0,
        x: 0,
        y: 0,
        width: shW,
        height: shH,
        windowWidth: Math.max(document.documentElement.clientWidth || 1200, shW + 40),
        windowHeight: Math.max(document.documentElement.clientHeight || 1200, shH + 40)
      });
    } finally {
      box.remove();
    }
  }

  async function renderPdfObject(root) {
    await Promise.all([
      loadScriptOnce('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'),
      loadScriptOnce('https://cdn.jsdelivr.net/npm/html-to-image@1.11.13/dist/html-to-image.js').catch(() => {})
    ]);
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) {}
    }

    const wasEdit = !!root.querySelector('.sheet.editing');
    if (wasEdit) setEditable(root, false);
    root.classList.add('pv-capturing');
    syncMemoDotLines(root);

    const fontEmbedCSS = window.htmlToImage ? await buildEmbeddedSarabunCss() : '';

    try {
      const sheets = Array.prototype.slice.call(root.querySelectorAll('.sheet:not(.pv-sheet-hidden)'));
      if (!sheets.length) throw new Error('ไม่มีหน้าเอกสารที่เลือกสำหรับสร้าง PDF');
      let pdf = null;
      for (let i = 0; i < sheets.length; i++) {
        const sh = sheets[i];
        const land = sh.classList.contains('land');
        const shW = sh.offsetWidth || (land ? 1123 : 794);
        const shH = sh.offsetHeight || (land ? 794 : 1123);
        let canvas = null;

        // ใช้เอนจินเรนเดอร์ของเบราว์เซอร์โดยตรง (html-to-image / SVG foreignObject) ที่ความละเอียด 3x (~288 DPI) เพื่อให้คมชัดระดับงานพิมพ์และตรงกับหน้าพรีวิว 100%
        if (window.htmlToImage && typeof window.htmlToImage.toCanvas === 'function') {
          try {
            canvas = await window.htmlToImage.toCanvas(sh, {
              pixelRatio: 3,
              backgroundColor: '#ffffff',
              width: shW,
              height: shH,
              cacheBust: false,
              fontEmbedCSS: fontEmbedCSS || undefined,
              style: {
                margin: '0',
                boxShadow: 'none',
                outline: 'none',
                transform: 'none'
              }
            });
          } catch (nativeErr) {
            console.warn('html-to-image fallback to html2canvas:', nativeErr);
            canvas = null;
          }
        }

        if (!canvas) {
          canvas = await captureSheetWithHtml2Canvas(sh, land);
        }

        const ori = land ? 'l' : 'p';
        const w = land ? 297 : 210;
        const h = land ? 210 : 297;
        if (!pdf) {
          pdf = new window.jspdf.jsPDF({ orientation: ori, unit: 'mm', format: 'a4', compress: true });
        } else {
          pdf.addPage('a4', ori);
        }
        // คงขนาดกระดาษและขอบซ้าย-ขวาให้ตรงกับพรีวิว (เผื่อค่าปัดเศษ 2 มม. ไม่ให้หดขอบ) และฝัง JPEG คุณภาพ 0.95 แบบไม่บีบอัดซ้ำ
        const rawH = (w * canvas.height) / canvas.width;
        const overflow = rawH > (h + 2);
        const fitRatio = overflow ? (h / rawH) : 1;
        const drawW = w * fitRatio;
        const drawH = overflow ? h : Math.min(h, rawH);
        const offsetX = (w - drawW) / 2;
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', offsetX, 0, drawW, drawH, undefined, 'NONE');
      }
      return pdf;
    } finally {
      root.classList.remove('pv-capturing');
      if (wasEdit) setEditable(root, true);
    }
  }

  function printA4Sheets(root) {
    setEditable(root, false);
    const sheets = root.querySelectorAll('.sheet:not(.pv-sheet-hidden)');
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

  function buildDocGroupFilter(toolsEl, root, badgeEl) {
    const getSheets = () => Array.prototype.slice.call(root.querySelectorAll('.sheet'));
    const sheets = getSheets();
    const groups = { approval: 0, voucher: 0 };
    const labelOrder = [];
    const labelCounts = {};
    sheets.forEach((sh) => {
      const g = sh.getAttribute('data-doc-group') || '';
      if (g === 'approval') groups.approval++;
      else if (g === 'voucher') groups.voucher++;
      const lbl = sh.getAttribute('data-doc-label') || '';
      if (lbl) {
        if (!labelCounts[lbl]) labelOrder.push(lbl);
        labelCounts[lbl] = (labelCounts[lbl] || 0) + 1;
      }
    });

    const hasBothGroups = groups.approval > 0 && groups.voucher > 0;
    if (!hasBothGroups && labelOrder.length <= 1) return null;

    let activeGroup = 'all';
    let activeLabel = '__all__';

    const grp = document.createElement('div');
    grp.className = 'pl-g pv-doc-filter';
    grp.innerHTML =
      '<label>ชุดเอกสาร:</label>' +
      (hasBothGroups
        ? ('<button type="button" class="on" data-dg="all">ทั้งหมด (' + sheets.length + ')</button>' +
           '<button type="button" data-dg="approval">ชุดขออนุมัติ/ยืม (' + groups.approval + ')</button>' +
           '<button type="button" data-dg="voucher">ใบเซ็นรับ/หลักฐานจ่าย (' + groups.voucher + ')</button>')
        : '') +
      (labelOrder.length > 1
        ? ('<select data-dl="1" title="เลือกดูเฉพาะแบบฟอร์ม">' +
            '<option value="__all__">แสดงทุกแบบฟอร์มในกลุ่ม</option>' +
            labelOrder.map((lbl) => '<option value="' + escHtml(lbl) + '">' + escHtml(lbl) + ' (' + labelCounts[lbl] + ' หน้า)</option>').join('') +
          '</select>')
        : '');
    toolsEl.insertBefore(grp, toolsEl.firstChild);

    const applyFilter = () => {
      const list = getSheets();
      let shown = 0;
      let lastVis = null;
      list.forEach((sh) => {
        const g = sh.getAttribute('data-doc-group') || '';
        const lbl = sh.getAttribute('data-doc-label') || '';
        const matchG = activeGroup === 'all' || g === activeGroup;
        const matchL = activeLabel === '__all__' || lbl === activeLabel;
        const vis = matchG && matchL;
        sh.classList.toggle('pv-sheet-hidden', !vis);
        sh.classList.remove('pv-last-visible');
        if (vis) {
          shown++;
          lastVis = sh;
        }
      });
      if (lastVis) lastVis.classList.add('pv-last-visible');
      if (badgeEl) {
        badgeEl.textContent = shown === list.length
          ? (list.length + ' หน้า A4')
          : ('แสดง ' + shown + ' / ' + list.length + ' หน้า A4');
      }
      syncMemoDotLines(root);
      syncOverflowIndicators(root, badgeEl);
    };

    grp.querySelectorAll('button[data-dg]').forEach((btn) => {
      btn.onclick = () => {
        activeGroup = btn.getAttribute('data-dg') || 'all';
        activeLabel = '__all__';
        const dlSel = grp.querySelector('select[data-dl]');
        if (dlSel) dlSel.value = '__all__';
        grp.querySelectorAll('button[data-dg]').forEach((b) => b.classList.toggle('on', b === btn));
        applyFilter();
      };
    });

    const dlSel = grp.querySelector('select[data-dl]');
    if (dlSel) {
      dlSel.onchange = () => {
        activeLabel = dlSel.value || '__all__';
        if (activeLabel !== '__all__') {
          activeGroup = 'all';
          grp.querySelectorAll('button[data-dg]').forEach((b) => b.classList.toggle('on', b.getAttribute('data-dg') === 'all'));
        }
        applyFilter();
      };
    }

    return {
      reset: () => {
        activeGroup = 'all';
        activeLabel = '__all__';
        grp.querySelectorAll('button[data-dg]').forEach((b) => b.classList.toggle('on', b.getAttribute('data-dg') === 'all'));
        if (dlSel) dlSel.value = '__all__';
        applyFilter();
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
    const badgeEl = bg.querySelector('#pv-pg-badge');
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
      syncMemoDotLines(pagesRoot);
      syncOverflowIndicators(pagesRoot, badgeEl);
      if (shouldSave) savePrefs(docKey, st);
    };
    protectThaiPhrases(pagesRoot);
    applyAll(false);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (document.body.contains(bg)) {
          if (st.fs === 'fit') fitSheetsToOnePage(pagesRoot);
          syncMemoDotLines(pagesRoot);
          syncOverflowIndicators(pagesRoot, badgeEl);
        }
      }).catch(() => {});
    }
    pagesRoot.addEventListener('input', () => {
      syncMemoDotLines(pagesRoot);
      syncOverflowIndicators(pagesRoot, badgeEl);
    });

    ['ori', 'fs', 'm', 'dg'].forEach((k) => {
      sel(k).onchange = () => {
        st[k] = (k === 'fs' && sel(k).value !== 'fit') ? Number(sel(k).value) : sel(k).value;
        applyAll(true);
      };
    });

    const sw = buildSignSwitcher(toolsEl, pagesRoot, o.settings);
    const docFilter = buildDocGroupFilter(toolsEl, pagesRoot, bg.querySelector('#pv-pg-badge'));

    bg.querySelector('#pv-btn-fit').onclick = () => {
      st.fs = 'fit';
      sel('fs').value = 'fit';
      applyLayout(pagesRoot, st);
      const over = fitSheetsToOnePage(pagesRoot);
      syncOverflowIndicators(pagesRoot, badgeEl);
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
      if (docFilter) docFilter.reset();
      protectThaiPhrases(pagesRoot);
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
