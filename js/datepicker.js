/* ghim. — bộ chọn ngày tự làm, dùng chung:
   createDatePicker(el, { mode: 'single' | 'range', min, value, endValue, onChange, priceLoader, label, placeholder })
   Định dạng hiển thị dd/mm/yyyy tiếng Việt, giá trị nội bộ ISO YYYY-MM-DD. */
(() => {
  'use strict';

  const WD_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const WD_FULL = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const DOW_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  const DOW_FULL = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'];

  const pad = (n) => String(n).padStart(2, '0');
  const dnum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
  const isoFromNum = (n) => {
    const d = new Date(n * 86400000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  };
  const validISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && isoFromNum(dnum(s)) === s;
  const addDays = (s, n) => isoFromNum(dnum(s) + n);
  const todayISO = () => {
    const n = new Date();
    return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
  };
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shiftMonth = (ym, delta) => {
    const y = +ym.slice(0, 4);
    const m = +ym.slice(5, 7) - 1 + delta;
    const d = new Date(Date.UTC(y, m, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
  };
  const addMonthsClamped = (isoStr, delta) => {
    const y = +isoStr.slice(0, 4);
    const m = +isoStr.slice(5, 7) - 1 + delta;
    const day = +isoStr.slice(8, 10);
    const first = new Date(Date.UTC(y, m, 1));
    const ty = first.getUTCFullYear();
    const tm = first.getUTCMonth() + 1;
    const maxD = daysInMonth(ty, tm);
    return `${ty}-${pad(tm)}-${pad(Math.min(day, maxD))}`;
  };
  const dowIndex = (isoStr) => new Date(dnum(isoStr) * 86400000).getUTCDay(); // 0=CN..6=T7
  const monFirstIdx = (isoStr) => (dowIndex(isoStr) + 6) % 7; // 0=T2..6=CN

  const fmtDDMMYYYY = (s) => (validISO(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
  const fmtDDMM = (s) => (validISO(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '');
  const fmtSingleTrigger = (s) => (validISO(s) ? `${WD_SHORT[dowIndex(s)]}, ${fmtDDMMYYYY(s)}` : '');
  const fmtMonthTitle = (ym) => `Tháng ${Number(ym.slice(5, 7))}, ${ym.slice(0, 4)}`;

  const numVi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
  const fmtPriceShort = (p) => {
    if (typeof p !== 'number' || !Number.isFinite(p) || p <= 0) return '';
    if (p >= 1e6) return `${numVi.format(p / 1e6)}tr`;
    return `${Math.round(p / 1000)}k`;
  };
  const fmtPriceAria = (p) => {
    if (typeof p !== 'number' || !Number.isFinite(p) || p <= 0) return '';
    if (p >= 1e6) return `, giá khoảng ${numVi.format(p / 1e6)} triệu`;
    return `, giá khoảng ${Math.round(p / 1000)} nghìn`;
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));

  const icon = (id, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

  function parseSingleDate(raw, refMin) {
    const s = String(raw || '').trim();
    const m = /^(\d{1,2})\s*[\/\-\.]\s*(\d{1,2})(?:\s*[\/\-\.]\s*(\d{2}|\d{4}))?$/.exec(s);
    if (!m) return null;
    const d = Number(m[1]);
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;

    if (m[3] !== undefined) {
      const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      if (y < 1900 || y > 2100) return null;
      if (d > daysInMonth(y, mo)) return null;
      return `${y}-${pad(mo)}-${pad(d)}`;
    }

    // Không có năm: chọn năm gần nhất trong tương lai (>= refMin hoặc hôm nay)
    const floor = validISO(refMin) ? refMin : todayISO();
    const baseYear = Number(floor.slice(0, 4));
    for (let offset = 0; offset <= 4; offset++) {
      const y = baseYear + offset;
      if (d <= daysInMonth(y, mo)) {
        const cand = `${y}-${pad(mo)}-${pad(d)}`;
        if (cand >= floor) return cand;
      }
    }
    return null;
  }

  let uidCounter = 0;
  let activePicker = null;
  const mobileMQ = () => window.matchMedia('(max-width: 600px)').matches;

  function createDatePicker(hostEl, options = {}) {
    if (!hostEl) throw new Error('createDatePicker: thiếu phần tử gốc');
    const uid = ++uidCounter;

    const cfg = {
      mode: options.mode === 'range' ? 'range' : 'single',
      min: validISO(options.min) ? options.min : todayISO(),
      onChange: typeof options.onChange === 'function' ? options.onChange : null,
      priceLoader: typeof options.priceLoader === 'function' ? options.priceLoader : null,
      label: options.label || '',
      placeholder: options.placeholder || 'Chọn ngày',
      triggerId: options.triggerId || `dpTrigger${uid}`,
      describedBy: options.describedBy || ''
    };

    const st = {
      open: false,
      start: validISO(options.value) ? options.value : '',
      end: cfg.mode === 'range' && validISO(options.endValue) ? options.endValue : '',
      awaitingEnd: false,
      hoverDate: '',
      focusDate: '',
      viewMonth: '',
      priceSeq: 0,
      prices: new Map(), // 'YYYY-MM' -> { status: 'loading'|'done', map: Map<iso, number>, min: number|null, note: string }
      hasAnyPrices: false,
      priceNote: ''
    };

    if (st.start && st.end && st.end < st.start) st.end = st.start;

    const initialMonth = () => (st.start || cfg.min || todayISO()).slice(0, 7);
    st.viewMonth = initialMonth();

    // Tạo trigger button bên trong hostEl
    hostEl.classList.add('dp-wrap');
    hostEl.innerHTML = '';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'dp-trigger';
    trigger.id = cfg.triggerId;
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    if (cfg.describedBy) trigger.setAttribute('aria-describedby', cfg.describedBy);
    trigger.innerHTML = `<span class="dp-trigger-text"></span>${icon('i-calendar', 'dp-trigger-icon')}`;
    hostEl.appendChild(trigger);
    const triggerTextEl = trigger.querySelector('.dp-trigger-text');

    // Tạo backdrop và popover trên body
    const backdrop = document.createElement('div');
    backdrop.className = 'dp-backdrop';
    backdrop.hidden = true;

    const pop = document.createElement('div');
    pop.className = 'dp-pop';
    pop.id = `dpPop${uid}`;
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-modal', 'true');
    pop.setAttribute('aria-label', cfg.label || (cfg.mode === 'range' ? 'Chọn ngày đi và ngày về' : 'Chọn ngày'));
    pop.hidden = true;
    trigger.setAttribute('aria-controls', pop.id);

    document.body.appendChild(backdrop);
    document.body.appendChild(pop);

    function formatRangeText(s, e) {
      if (!validISO(s)) return '';
      if (!validISO(e)) return `${fmtSingleTrigger(s)} – Chọn ngày về`;
      const nights = Math.max(0, dnum(e) - dnum(s));
      const sameYear = s.slice(0, 4) === e.slice(0, 4);
      const span = sameYear ? `${fmtDDMM(s)} – ${fmtDDMMYYYY(e)}` : `${fmtDDMMYYYY(s)} – ${fmtDDMMYYYY(e)}`;
      return `${span} · ${nights} đêm`;
    }

    function updateTrigger() {
      let text = '';
      if (cfg.mode === 'range') {
        text = formatRangeText(st.start, st.end);
      } else {
        text = fmtSingleTrigger(st.start);
      }
      if (text) {
        triggerTextEl.textContent = text;
        triggerTextEl.classList.remove('is-placeholder');
      } else {
        triggerTextEl.textContent = cfg.placeholder;
        triggerTextEl.classList.add('is-placeholder');
      }
      const prefix = cfg.label ? `${cfg.label}: ` : '';
      trigger.setAttribute('aria-label', `${prefix}${text || cfg.placeholder}`);
    }

    function emitChange() {
      updateTrigger();
      if (cfg.onChange) cfg.onChange({ start: st.start, end: cfg.mode === 'range' ? st.end : '' });
    }

    function visibleMonths() {
      if (mobileMQ()) return [st.viewMonth];
      return [st.viewMonth, shiftMonth(st.viewMonth, 1)];
    }

    function currentPriceNote() {
      for (const ym of visibleMonths()) {
        const entry = st.prices.get(ym);
        if (entry && entry.note) return entry.note;
      }
      return st.priceNote || 'Giá một chiều tham khảo (Aviasales)';
    }

    function ensurePricesForVisible() {
      if (!cfg.priceLoader) return;
      const months = visibleMonths();
      const mySeq = st.priceSeq;
      for (const ym of months) {
        if (st.prices.has(ym)) continue;
        st.prices.set(ym, { status: 'loading', map: new Map(), min: null, note: '' });
        Promise.resolve(cfg.priceLoader(ym)).then((res) => {
          if (mySeq !== st.priceSeq) return;
          const isEnvelope = Boolean(res && !(res instanceof Map) && typeof res === 'object' && 'map' in res);
          const rawMap = isEnvelope ? res.map : res;
          const note = isEnvelope && typeof res.note === 'string' ? res.note : '';
          const map = new Map();
          if (rawMap instanceof Map) {
            for (const [k, v] of rawMap.entries()) {
              if (validISO(k) && typeof v === 'number' && v > 0) map.set(k, v);
            }
          } else if (rawMap && typeof rawMap === 'object') {
            for (const [k, v] of Object.entries(rawMap)) {
              if (validISO(k) && typeof v === 'number' && v > 0) map.set(k, v);
            }
          }
          let minP = null;
          for (const [k, v] of map.entries()) {
            if (k >= cfg.min && (minP === null || v < minP)) minP = v;
          }
          st.prices.set(ym, { status: 'done', map, min: minP, note });
          if (map.size > 0) {
            st.hasAnyPrices = true;
            if (note) st.priceNote = note;
          }
          if (st.open) patchVisiblePrices();
        }).catch(() => {
          if (mySeq !== st.priceSeq) return;
          st.prices.set(ym, { status: 'done', map: new Map(), min: null, note: '' });
        });
      }
    }

    function dayAriaLabel(isoStr, price, isCheap) {
      const d = +isoStr.slice(8, 10);
      const mo = +isoStr.slice(5, 7);
      const y = +isoStr.slice(0, 4);
      let label = `${WD_FULL[dowIndex(isoStr)]}, ${d} tháng ${mo} năm ${y}`;
      if (price) label += fmtPriceAria(price);
      if (isCheap) label += ', rẻ nhất tháng';
      if (cfg.mode === 'range') {
        if (isoStr === st.start && isoStr === st.end) label += ', ngày đi và ngày về đang chọn';
        else if (isoStr === st.start) label += ', ngày đi đang chọn';
        else if (isoStr === st.end) label += ', ngày về đang chọn';
      } else if (isoStr === st.start) {
        label += ', đang chọn';
      }
      return label;
    }

    function patchVisiblePrices() {
      const noteEl = pop.querySelector('.dp-price-note');
      if (noteEl) {
        noteEl.textContent = currentPriceNote();
        noteEl.hidden = !st.hasAnyPrices;
      }

      for (const btn of pop.querySelectorAll('.dp-day[data-iso]')) {
        const isoStr = btn.dataset.iso;
        const ym = isoStr.slice(0, 7);
        const entry = st.prices.get(ym);
        const disabled = btn.disabled;
        const price = !disabled && entry ? entry.map.get(isoStr) : undefined;
        const isCheap = Boolean(price && entry && entry.min !== null && price === entry.min);
        btn.classList.toggle('is-cheap', isCheap);
        const pEl = btn.querySelector('.dp-day-price');
        if (pEl) pEl.textContent = price ? fmtPriceShort(price) : '';
        btn.setAttribute('aria-label', dayAriaLabel(isoStr, price, isCheap));
      }
    }

    function buildMonthHTML(ym, mIdx) {
      const y = +ym.slice(0, 4);
      const mo = +ym.slice(5, 7);
      const total = daysInMonth(y, mo);
      const offset = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7; // 0=T2..6=CN
      const today = todayISO();
      const entry = st.prices.get(ym);
      const headingId = `dpMonthTitle${uid}-${mIdx}`;

      const previewEnd = (cfg.mode === 'range' && st.awaitingEnd && st.start && st.hoverDate && st.hoverDate >= st.start)
        ? st.hoverDate : '';

      let rowsHTML = '';
      let cell = 0;
      const totalCells = Math.ceil((offset + total) / 7) * 7;
      for (let i = 0; i < totalCells; i++) {
        if (cell % 7 === 0) rowsHTML += '<tr role="row">';
        const dayNum = i - offset + 1;
        if (dayNum < 1 || dayNum > total) {
          rowsHTML += '<td class="dp-cell" role="gridcell" aria-disabled="true"></td>';
        } else {
          const isoStr = `${y}-${pad(mo)}-${pad(dayNum)}`;
          const disabled = isoStr < cfg.min;
          const isToday = isoStr === today;
          const isStart = st.start === isoStr;
          const isEnd = cfg.mode === 'range' && st.end === isoStr;
          const isSingleSel = cfg.mode === 'single' && isStart;
          const isInRange = cfg.mode === 'range' && st.start && st.end && isoStr > st.start && isoStr < st.end;
          const isPreview = Boolean(previewEnd && isoStr > st.start && isoStr <= previewEnd);
          const price = !disabled && entry ? entry.map.get(isoStr) : undefined;
          const isCheap = Boolean(price && entry && entry.min !== null && price === entry.min);

          const cls = ['dp-day'];
          if (isToday) cls.push('is-today');
          if (isCheap) cls.push('is-cheap');
          if (isSingleSel) cls.push('is-selected');
          if (cfg.mode === 'range' && isStart) cls.push('is-start');
          if (isEnd) cls.push('is-end');
          if (isInRange) cls.push('is-in-range');
          if (isPreview) cls.push('is-preview');

          const selectedAttr = (isSingleSel || isStart || isEnd) ? 'true' : 'false';
          const tabIdx = isoStr === st.focusDate ? '0' : '-1';
          const aria = dayAriaLabel(isoStr, price, isCheap);

          rowsHTML += `<td class="dp-cell" role="gridcell">
            <button type="button" class="${cls.join(' ')}" data-iso="${isoStr}" tabindex="${tabIdx}" aria-selected="${selectedAttr}" aria-label="${esc(aria)}"${disabled ? ' disabled' : ''}>
              <span class="dp-day-num">${dayNum}</span>
              <span class="dp-day-price" aria-hidden="true">${price ? esc(fmtPriceShort(price)) : ''}</span>
            </button>
          </td>`;
        }
        cell++;
        if (cell % 7 === 0) rowsHTML += '</tr>';
      }

      const dowRow = DOW_SHORT.map((d, i) => `<th scope="col" class="dp-dow" role="columnheader" aria-label="${DOW_FULL[i]}">${d}</th>`).join('');
      return `<div class="dp-month">
        <table class="dp-grid" role="grid" aria-labelledby="${headingId}">
          <thead><tr role="row">${dowRow}</tr></thead>
          <tbody>${rowsHTML}</tbody>
        </table>
      </div>`;
    }

    function summaryText() {
      if (cfg.mode === 'range') {
        if (st.start && st.end) {
          return { main: formatRangeText(st.start, st.end), sub: 'Bấm một ngày để chọn lại khoảng ngày.' };
        }
        if (st.start) {
          return { main: `Đi: ${fmtSingleTrigger(st.start)}`, sub: 'Chọn ngày về trên lịch.' };
        }
        return { main: 'Chọn ngày đi và ngày về', sub: 'Bấm ngày đi trước, rồi bấm ngày về.' };
      }
      if (st.start) {
        return { main: fmtSingleTrigger(st.start), sub: 'Dùng phím mũi tên hoặc bấm ngày khác để đổi.' };
      }
      return { main: 'Chọn ngày bay', sub: 'Bấm một ngày trên lịch hoặc nhập tay bên dưới.' };
    }

    function ensureValidFocusDate(months) {
      const minM = months[0];
      const maxM = months[months.length - 1];
      const inRange = (d) => validISO(d) && d >= cfg.min && d.slice(0, 7) >= minM && d.slice(0, 7) <= maxM;
      if (inRange(st.focusDate)) return;
      if (inRange(st.start)) { st.focusDate = st.start; return; }
      const today = todayISO();
      if (inRange(today)) { st.focusDate = today; return; }
      const firstDay = `${minM}-01`;
      st.focusDate = firstDay >= cfg.min ? firstDay : cfg.min;
    }

    function updateRangePreviewClasses() {
      if (cfg.mode !== 'range' || !st.awaitingEnd || !st.start) return;
      const pe = st.hoverDate && st.hoverDate >= st.start ? st.hoverDate : '';
      for (const btn of pop.querySelectorAll('.dp-day[data-iso]')) {
        const d = btn.dataset.iso;
        const on = Boolean(pe && d > st.start && d <= pe);
        btn.classList.toggle('is-preview', on);
      }
    }

    function render(preserveManualValue) {
      const months = visibleMonths();
      ensureValidFocusDate(months);
      ensurePricesForVisible();

      const isSingleView = months.length === 1;
      pop.classList.toggle('is-single', isSingleView);

      const minMonth = cfg.min.slice(0, 7);
      const canPrev = st.viewMonth > minMonth;
      const sum = summaryText();
      const prevInput = pop.querySelector('.dp-manual-input');
      const manualVal = preserveManualValue && prevInput ? prevInput.value : '';
      const prevErr = pop.querySelector('.dp-manual-err');
      const errText = preserveManualValue && prevErr ? prevErr.textContent : '';

      const titlesHTML = months.map((ym, i) => `<span class="dp-month-title" id="dpMonthTitle${uid}-${i}">${esc(fmtMonthTitle(ym))}</span>`).join('');
      const monthsHTML = months.map((ym, i) => buildMonthHTML(ym, i)).join('');

      const manualHint = cfg.mode === 'range'
        ? '24/02/2027, 24/2/27 hoặc 24/02 – 03/03/2027'
        : '24/02/2027, 24/2/27, 24-02-2027, 24.02';

      pop.innerHTML = `
        <div class="dp-head">
          <div class="dp-summary">
            <span class="dp-summary-main">${esc(sum.main)}</span>
            <span class="dp-summary-sub">${esc(sum.sub)}</span>
          </div>
          <button type="button" class="icon-btn dp-close" data-dp-close aria-label="Đóng lịch">${icon('i-close')}</button>
        </div>
        <div class="dp-nav">
          <button type="button" class="dp-nav-btn" data-dp-prev aria-label="Tháng trước"${canPrev ? '' : ' disabled'}>${icon('i-prev')}</button>
          <div class="dp-nav-titles">${titlesHTML}</div>
          <button type="button" class="dp-nav-btn" data-dp-next aria-label="Tháng sau">${icon('i-next')}</button>
        </div>
        <div class="dp-months">${monthsHTML}</div>
        <div class="dp-manual">
          <label class="dp-manual-label" for="dpManual${uid}">Nhập ngày</label>
          <div class="dp-manual-row">
            <input type="text" class="dp-manual-input" id="dpManual${uid}" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="${esc(manualHint)}" value="${esc(manualVal)}" aria-describedby="dpManualErr${uid}"${errText ? ' aria-invalid="true"' : ''}>
            <button type="button" class="btn btn-ghost dp-btn" data-dp-apply>Áp dụng</button>
          </div>
          <p class="dp-manual-err" id="dpManualErr${uid}" role="alert">${esc(errText)}</p>
        </div>
        <div class="dp-foot">
          <span class="dp-price-note"${st.hasAnyPrices ? '' : ' hidden'}>${esc(currentPriceNote())}</span>
          <div class="dp-actions">
            <button type="button" class="btn btn-ghost dp-btn" data-dp-today>Hôm nay</button>
            <button type="button" class="btn btn-ghost dp-btn" data-dp-clear>Xoá</button>
            <button type="button" class="btn btn-primary dp-btn" data-dp-done>Xong</button>
          </div>
        </div>
      `;

      positionPopover();
    }

    function positionPopover() {
      if (!st.open) return;
      if (mobileMQ()) {
        pop.style.left = '';
        pop.style.top = '';
        backdrop.hidden = false;
        backdrop.classList.add('is-open');
        return;
      }
      backdrop.classList.remove('is-open');
      backdrop.hidden = true;

      const rect = trigger.getBoundingClientRect();
      const popW = pop.offsetWidth || 620;
      const popH = pop.offsetHeight || 420;
      const padEdge = 12;
      let left = rect.left + window.scrollX;
      const maxLeft = window.scrollX + window.innerWidth - popW - padEdge;
      if (left > maxLeft) left = Math.max(window.scrollX + padEdge, maxLeft);
      if (left < window.scrollX + padEdge) left = window.scrollX + padEdge;

      let top = rect.bottom + window.scrollY + 6;
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < popH + 12 && rect.top > popH + 12) {
        top = rect.top + window.scrollY - popH - 6;
      }
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    }

    function focusDayCell(isoStr) {
      const btn = pop.querySelector(`.dp-day[data-iso="${isoStr}"]`);
      if (btn && !btn.disabled) btn.focus({ preventScroll: true });
    }

    function selectDate(isoStr, { fromKeyboard = false } = {}) {
      if (!validISO(isoStr) || isoStr < cfg.min) return;
      st.focusDate = isoStr;
      st.hoverDate = '';

      if (cfg.mode === 'single') {
        st.start = isoStr;
        st.end = '';
        emitChange();
        render(false);
        if (fromKeyboard) focusDayCell(isoStr);
        return;
      }

      // Khứ hồi (range)
      if (!st.awaitingEnd || !st.start) {
        st.start = isoStr;
        st.end = '';
        st.awaitingEnd = true;
        emitChange();
        render(false);
        focusDayCell(isoStr);
      } else if (isoStr < st.start) {
        // Bấm ngày trước ngày đi -> đặt lại ngày đi
        st.start = isoStr;
        st.end = '';
        st.awaitingEnd = true;
        emitChange();
        render(false);
        focusDayCell(isoStr);
      } else {
        st.end = isoStr;
        st.awaitingEnd = false;
        emitChange();
        render(false);
        focusDayCell(isoStr);
      }
    }

    function applyManualInput() {
      const inp = pop.querySelector('.dp-manual-input');
      const errEl = pop.querySelector('.dp-manual-err');
      if (!inp || !errEl) return;
      const raw = inp.value.trim();
      if (!raw) {
        errEl.textContent = 'Nhập ngày theo dạng dd/mm/yyyy (ví dụ 24/02/2027).';
        inp.setAttribute('aria-invalid', 'true');
        inp.focus();
        return;
      }

      // Cho phép nhập cả khoảng trong chế độ khứ hồi: "24/02/2027 - 03/03/2027"
      if (cfg.mode === 'range' && /\s+[–—-]\s+|[–—]/.test(raw)) {
        const parts = raw.split(/\s+[–—-]\s+|\s*[–—]\s*/).filter(Boolean);
        if (parts.length === 2) {
          const d1 = parseSingleDate(parts[0], cfg.min);
          const d2 = d1 ? parseSingleDate(parts[1], d1) : null;
          if (!d1 || !d2) {
            errEl.textContent = 'Khoảng ngày không hợp lệ. Dùng dạng 24/02/2027 - 03/03/2027.';
            inp.setAttribute('aria-invalid', 'true');
            inp.focus();
            return;
          }
          if (d1 < cfg.min) {
            errEl.textContent = `Ngày đi phải từ ${fmtDDMMYYYY(cfg.min)} trở đi.`;
            inp.setAttribute('aria-invalid', 'true');
            inp.focus();
            return;
          }
          if (d2 < d1) {
            errEl.textContent = 'Ngày về phải cùng hoặc sau ngày đi.';
            inp.setAttribute('aria-invalid', 'true');
            inp.focus();
            return;
          }
          st.start = d1;
          st.end = d2;
          st.awaitingEnd = false;
          st.viewMonth = d1.slice(0, 7);
          st.focusDate = d2;
          emitChange();
          render(false);
          focusDayCell(d2);
          return;
        }
      }

      const parsed = parseSingleDate(raw, cfg.min);
      if (!parsed) {
        errEl.textContent = 'Ngày không hợp lệ. Dùng dạng dd/mm/yyyy (ví dụ 24/02/2027 hoặc 24/2/27).';
        inp.setAttribute('aria-invalid', 'true');
        inp.focus();
        return;
      }
      if (parsed < cfg.min) {
        errEl.textContent = `Ngày đã qua hoặc trước mốc cho phép (từ ${fmtDDMMYYYY(cfg.min)}).`;
        inp.setAttribute('aria-invalid', 'true');
        inp.focus();
        return;
      }

      st.viewMonth = parsed.slice(0, 7);
      selectDate(parsed, { fromKeyboard: true });
    }

    function stepMonth(delta) {
      const next = shiftMonth(st.viewMonth, delta);
      const minM = cfg.min.slice(0, 7);
      if (next < minM) return;
      st.viewMonth = next;
      render(true);
    }

    function moveFocusTo(targetISO) {
      const clamped = targetISO < cfg.min ? cfg.min : targetISO;
      st.focusDate = clamped;
      const ym = clamped.slice(0, 7);
      const months = visibleMonths();
      if (ym < months[0]) {
        st.viewMonth = ym;
      } else if (ym > months[months.length - 1]) {
        st.viewMonth = months.length === 2 ? shiftMonth(ym, -1) : ym;
      }
      if (cfg.mode === 'range' && st.awaitingEnd && st.start) {
        st.hoverDate = clamped >= st.start ? clamped : '';
      }
      render(true);
      focusDayCell(clamped);
    }

    /* ---------- sự kiện bên trong popover ---------- */
    pop.addEventListener('click', (e) => {
      const dayBtn = e.target.closest('.dp-day[data-iso]');
      if (dayBtn && !dayBtn.disabled) {
        selectDate(dayBtn.dataset.iso);
        return;
      }
      if (e.target.closest('[data-dp-prev]')) { stepMonth(-1); return; }
      if (e.target.closest('[data-dp-next]')) { stepMonth(1); return; }
      if (e.target.closest('[data-dp-apply]')) { applyManualInput(); return; }
      if (e.target.closest('[data-dp-today]')) {
        const target = todayISO() >= cfg.min ? todayISO() : cfg.min;
        st.viewMonth = target.slice(0, 7);
        selectDate(target, { fromKeyboard: true });
        return;
      }
      if (e.target.closest('[data-dp-clear]')) {
        st.start = '';
        st.end = '';
        st.awaitingEnd = false;
        st.hoverDate = '';
        emitChange();
        render(false);
        return;
      }
      if (e.target.closest('[data-dp-done]') || e.target.closest('[data-dp-close]')) {
        close(true);
      }
    });

    pop.addEventListener('pointerover', (e) => {
      if (cfg.mode !== 'range' || !st.awaitingEnd || !st.start) return;
      const dayBtn = e.target.closest('.dp-day[data-iso]');
      if (!dayBtn || dayBtn.disabled) return;
      const isoStr = dayBtn.dataset.iso;
      if (isoStr === st.hoverDate) return;
      st.hoverDate = isoStr;
      updateRangePreviewClasses();
    });

    pop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
        return;
      }
      if (e.target.classList.contains('dp-manual-input')) {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyManualInput();
        }
        return;
      }
      const dayBtn = e.target.closest('.dp-day[data-iso]');
      if (!dayBtn) return;
      const cur = dayBtn.dataset.iso;
      if (e.key === 'ArrowLeft') { e.preventDefault(); moveFocusTo(addDays(cur, -1)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); moveFocusTo(addDays(cur, 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveFocusTo(addDays(cur, -7)); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); moveFocusTo(addDays(cur, 7)); }
      else if (e.key === 'Home') { e.preventDefault(); moveFocusTo(addDays(cur, -monFirstIdx(cur))); }
      else if (e.key === 'End') { e.preventDefault(); moveFocusTo(addDays(cur, 6 - monFirstIdx(cur))); }
      else if (e.key === 'PageUp') { e.preventDefault(); moveFocusTo(addMonthsClamped(cur, -1)); }
      else if (e.key === 'PageDown') { e.preventDefault(); moveFocusTo(addMonthsClamped(cur, 1)); }
      else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!dayBtn.disabled) selectDate(cur, { fromKeyboard: true });
      }
    });

    pop.addEventListener('input', (e) => {
      if (!e.target.classList.contains('dp-manual-input')) return;
      e.target.removeAttribute('aria-invalid');
      const errEl = pop.querySelector('.dp-manual-err');
      if (errEl) errEl.textContent = '';
    });

    // Vuốt ngang đổi tháng trên điện thoại
    let touchX = null;
    let touchY = null;
    pop.addEventListener('touchstart', (e) => {
      if (!mobileMQ() || e.touches.length !== 1) return;
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    }, { passive: true });
    pop.addEventListener('touchend', (e) => {
      if (touchX === null || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchX;
      const dy = e.changedTouches[0].clientY - touchY;
      touchX = null;
      touchY = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        stepMonth(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    /* ---------- mở / đóng ---------- */
    const onDocPointerDown = (e) => {
      if (!st.open) return;
      if (pop.contains(e.target) || trigger.contains(e.target)) return;
      const interactive = e.target.closest && e.target.closest('a, button, input, select, textarea, [tabindex]');
      close(!interactive);
    };
    const onWinResize = () => {
      if (!st.open) return;
      render(true);
    };
    const onBackdropClick = () => close(true);
    backdrop.addEventListener('click', onBackdropClick);

    function open() {
      if (st.open) return;
      if (activePicker && activePicker !== api) activePicker.close(false);
      activePicker = api;
      st.open = true;
      st.awaitingEnd = Boolean(cfg.mode === 'range' && st.start && !st.end);
      st.hoverDate = '';
      st.viewMonth = (st.start && st.start >= cfg.min ? st.start : cfg.min).slice(0, 7);
      st.focusDate = (st.start && st.start >= cfg.min) ? st.start : (todayISO() >= cfg.min ? todayISO() : cfg.min);

      trigger.setAttribute('aria-expanded', 'true');
      pop.hidden = false;
      render(false);
      focusDayCell(st.focusDate);

      document.addEventListener('pointerdown', onDocPointerDown, true);
      window.addEventListener('resize', onWinResize);
    }

    function close(restoreFocus = false) {
      if (!st.open) return;
      st.open = false;
      st.hoverDate = '';
      if (activePicker === api) activePicker = null;
      trigger.setAttribute('aria-expanded', 'false');
      pop.hidden = true;
      backdrop.classList.remove('is-open');
      backdrop.hidden = true;
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      window.removeEventListener('resize', onWinResize);
      if (restoreFocus) trigger.focus({ preventScroll: true });
    }

    trigger.addEventListener('click', () => {
      if (st.open) close(true);
      else open();
    });

    const api = {
      getValue() {
        return { start: st.start, end: cfg.mode === 'range' ? st.end : '' };
      },
      setValue(start, end, { silent = false } = {}) {
        st.start = validISO(start) ? start : '';
        st.end = cfg.mode === 'range' && validISO(end) ? end : '';
        if (st.start && st.end && st.end < st.start) st.end = st.start;
        st.awaitingEnd = false;
        if (st.start && st.start >= cfg.min) st.viewMonth = st.start.slice(0, 7);
        updateTrigger();
        if (st.open) render(false);
        if (!silent && cfg.onChange) cfg.onChange({ start: st.start, end: cfg.mode === 'range' ? st.end : '' });
      },
      setMin(minISO) {
        if (!validISO(minISO)) return;
        cfg.min = minISO;
        if (st.viewMonth < cfg.min.slice(0, 7)) st.viewMonth = cfg.min.slice(0, 7);
        if (st.open) render(true);
      },
      setMode(mode, { label } = {}) {
        const next = mode === 'range' ? 'range' : 'single';
        cfg.mode = next;
        if (label !== undefined) cfg.label = label;
        if (next === 'single') {
          st.end = '';
          st.awaitingEnd = false;
        }
        pop.setAttribute('aria-label', cfg.label || (next === 'range' ? 'Chọn ngày đi và ngày về' : 'Chọn ngày'));
        updateTrigger();
        if (st.open) render(false);
      },
      setInvalid(flag) {
        if (flag) trigger.setAttribute('aria-invalid', 'true');
        else trigger.removeAttribute('aria-invalid');
      },
      refreshPrices() {
        st.priceSeq++;
        st.prices.clear();
        st.hasAnyPrices = false;
        st.priceNote = '';
        if (st.open) render(true);
      },
      open,
      close,
      focus() {
        trigger.focus();
      },
      destroy() {
        close(false);
        backdrop.removeEventListener('click', onBackdropClick);
        backdrop.remove();
        pop.remove();
        hostEl.innerHTML = '';
        hostEl.classList.remove('dp-wrap');
      }
    };

    updateTrigger();
    return api;
  }

  window.createDatePicker = createDatePicker;
})();
