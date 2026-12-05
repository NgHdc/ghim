/* ghim. — Theo dõi và so sánh giá (#so-sanh-gia).
   Biểu đồ SVG tự vẽ (không thư viện), hỗ trợ máy chủ (API) và chế độ ngoại tuyến (localStorage). */
(() => {
  'use strict';

  const LS_MANUAL_RECORDS = 'ghim.price-tracker.manual.v1';
  const DEFAULT_ORIGIN = 'HAN';
  const DEFAULT_DEST = 'TPE';
  const DEFAULT_DEPART = '2027-02-24';
  const DEFAULT_RETURN = '2027-03-03';
  const DEFAULT_MONTH = '2027-02';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Màu cố định theo nguồn (khớp token :root trong css/app.css)
  const SERIES = [
    { key: 'google', label: 'Google Flights', color: 'var(--series-1)' },
    { key: 'traveloka', label: 'Traveloka', color: 'var(--series-2)' },
    { key: 'aviasales', label: 'Aviasales', color: 'var(--series-3)' },
    { key: 'other', label: 'Hãng / Khác', color: 'var(--series-4)' }
  ];

  const SOURCE_NAMES = {
    google: 'Google Flights',
    traveloka: 'Traveloka',
    aviasales: 'Aviasales',
    tripcom: 'Trip.com',
    vietjet: 'Vietjet',
    vna: 'Vietnam Airlines',
    other: 'Khác'
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const section = $('#so-sanh-gia');
  if (!section) return;

  const el = {
    routeLabel: $('#ptRouteLabel'),
    trackBtn: $('#ptTrackBtn'),
    lastChecked: $('#ptLastChecked'),
    checkLabel: $('#ptCheckLabel'),
    linkTraveloka: $('#ptLinkTraveloka'),
    linkTrip: $('#ptLinkTrip'),
    linkVietjet: $('#ptLinkVietjet'),
    linkVna: $('#ptLinkVna'),
    linkGoogle: $('#ptLinkGoogle'),
    linkSky: $('#ptLinkSky'),
    tripBtns: $$('[data-pt-trip]', section),
    monthSel: $('#ptMonth'),
    toggleTable1: $('#ptToggleTable1'),
    legend1: $('#ptLegend1'),
    chart1Stage: $('#ptChart1Stage'),
    chart1Host: $('#ptChart1Host'),
    tip1: $('#ptTip1'),
    chart1Empty: $('#ptChart1Empty'),
    table1Wrap: $('#ptTable1Wrap'),
    table1Body: $('#ptTable1Body'),
    focusDayLabel: $('#ptFocusDayLabel'),
    chart2Controls: $('#ptChart2Controls'),
    toggleTable2: $('#ptToggleTable2'),
    chart2Empty: $('#ptChart2Empty'),
    chart2Body: $('#ptChart2Body'),
    legend2: $('#ptLegend2'),
    chart2Stage: $('#ptChart2Stage'),
    chart2Host: $('#ptChart2Host'),
    tip2: $('#ptTip2'),
    table2Wrap: $('#ptTable2Wrap'),
    table2Body: $('#ptTable2Body'),
    form: $('#ptManualForm'),
    openBulkPaste: $('#ptOpenBulkPaste'),
    source: $('#ptSource'),
    price: $('#ptPrice'),
    depart: $('#ptDepart'),
    ret: $('#ptReturn'),
    airline: $('#ptAirline'),
    link: $('#ptLink'),
    note: $('#ptNote'),
    submitBtn: $('#ptSubmitBtn'),
    formMsg: $('#ptFormMsg'),
    manualCount: $('#ptManualCount'),
    storageMode: $('#ptStorageMode'),
    manualList: $('#ptManualList'),
    manualEmpty: $('#ptManualEmpty')
  };

  /* ---------- định dạng ---------- */
  const intFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
  const decFmt = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtVnd = (n) => `${intFmt.format(Math.round(n))} đ`;
  const fmtAxis = (n) => {
    if (n === 0) return '0';
    if (n >= 1e6) return `${decFmt.format(n / 1e6)} tr`;
    return `${Math.round(n / 1000)}k`;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const ddmmyyyy = (iso) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
  const yymmdd = (iso) => iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10);
  const daysInMonth = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
  const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

  function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }
  function fmtShortStamp(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function seriesKeyOf(source) {
    const s = String(source || '').toLowerCase();
    if (s === 'google') return 'google';
    if (s === 'traveloka') return 'traveloka';
    if (s === 'aviasales') return 'aviasales';
    return 'other';
  }
  function seriesColorOf(source) {
    const key = seriesKeyOf(source);
    const found = SERIES.find((s) => s.key === key);
    return found ? found.color : 'var(--series-4)';
  }

  /* ---------- trạng thái ---------- */
  const state = {
    origin: DEFAULT_ORIGIN,
    destination: DEFAULT_DEST,
    departRef: DEFAULT_DEPART,
    returnRef: DEFAULT_RETURN,
    trip: 'roundtrip', // 'roundtrip' | 'oneway'
    month: DEFAULT_MONTH,
    focusDay: DEFAULT_DEPART,
    hasServer: false,
    isMock: false,
    serverRecords: [],
    lastChecked: null,
    activeDayIdx: -1,
    activeHistIdx: -1
  };

  /* ---------- kho localStorage (khi mở file:// hoặc không có server) ---------- */
  function loadLocalRecords() {
    try {
      const raw = localStorage.getItem(LS_MANUAL_RECORDS);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveLocalRecords(list) {
    try { localStorage.setItem(LS_MANUAL_RECORDS, JSON.stringify(list.slice(-300))); } catch { /* bỏ qua */ }
  }

  function allRecords() {
    const local = loadLocalRecords().filter((r) => r && r.origin === state.origin && r.destination === state.destination);
    if (!state.hasServer) return [...state.serverRecords, ...local];
    // Gộp bản ghi máy chủ và local (bỏ trùng id)
    const ids = new Set(state.serverRecords.map((r) => r.id));
    return [...state.serverRecords, ...local.filter((r) => !ids.has(r.id))];
  }

  /* ---------- đồng bộ liên kết kiểm tra ở trang khác ---------- */
  function updateExternalLinks() {
    const o = state.origin;
    const d = state.destination;
    const dep = validDay(state.departRef) ? state.departRef : DEFAULT_DEPART;
    const ret = validDay(state.returnRef) ? state.returnRef : DEFAULT_RETURN;
    if (el.routeLabel) el.routeLabel.textContent = `${o} → ${d}`;
    if (el.checkLabel) el.checkLabel.textContent = `Kiểm tra ở trang khác (${o} → ${d}, ${dm(dep)} – ${dm(ret)}/${ret.slice(0, 4)})`;
    if (el.linkTraveloka) {
      el.linkTraveloka.href = `https://www.traveloka.com/vi-vn/flight/fullsearch?ap=${o}.${d}&dt=${ddmmyyyy(dep)}.${ddmmyyyy(ret)}&ps=1.0.0&sc=ECONOMY`;
    }
    if (el.linkTrip) el.linkTrip.href = 'https://vn.trip.com/flights/';
    if (el.linkVietjet) el.linkVietjet.href = 'https://www.vietjetair.com/vi';
    if (el.linkVna) el.linkVna.href = 'https://www.vietnamairlines.com/vn/vi/home';
    if (el.linkGoogle) {
      const gq = `Flights from ${o} to ${d} on ${dep} through ${ret}`;
      el.linkGoogle.href = `https://www.google.com/travel/flights?q=${encodeURIComponent(gq)}&hl=vi&curr=VND`;
    }
    if (el.linkSky) {
      el.linkSky.href = `https://www.skyscanner.com.vn/transport/flights/${o.toLowerCase()}/${d.toLowerCase()}/${yymmdd(dep)}/${yymmdd(ret)}/`;
    }
  }

  /* ---------- tải dữ liệu từ server ---------- */
  async function loadHistory() {
    if (!(await window.GhimApi.detect()) || window.GhimApi.mode === 'cloud') {
      state.hasServer = false;
      const doc = await window.GhimApi.publicPrices();
      const route = doc?.routes?.find(r => r.origin === state.origin && r.destination === state.destination);
      const records = [];
      if (route) {
        for (const [key, trip] of [['oneway', 'oneway'], ['roundtrip', 'roundtrip']]) {
          for (const [date, price] of Object.entries(route.calendar?.[key] || {})) records.push({ id: `public-${key}-${date}`, checked_at: doc.updated_at, source: 'google', origin: route.origin, destination: route.destination, depart_date: date, return_date: trip === 'roundtrip' ? route.return : null, trip, price });
        }
        for (const h of doc.history || []) if (h.route_id === route.id) {
          for (const [source, price] of Object.entries(h.by_source || {})) records.push({ id: `public-history-${h.checked_at}-${source}`, checked_at: h.checked_at, source, origin: route.origin, destination: route.destination, depart_date: route.depart, return_date: route.return, trip: route.return ? 'roundtrip' : 'oneway', price });
        }
      }
      state.serverRecords = records;
      state.lastChecked = doc?.updated_at || null;
      renderAll();
      return;
    }
    try {
      const qs = new URLSearchParams({ origin: state.origin, destination: state.destination });
      const res = await fetch(window.GhimApi.url(`api/prices/history?${qs}`), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) throw new Error('http');
      const body = await res.json();
      if (!body || !Array.isArray(body.records)) throw new Error('bad');
      state.hasServer = true;
      state.isMock = Boolean(body.mock);
      state.serverRecords = body.records;
      state.lastChecked = body.last_checked || null;
    } catch {
      state.hasServer = false;
      state.serverRecords = [];
    }
    renderAll();
  }

  /* ---------- tiện ích SVG ---------- */
  function svgEl(tag, attrs = {}, text = '') {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
    if (text) node.textContent = text;
    return node;
  }

  function niceMaxY(maxVal) {
    if (!maxVal || maxVal <= 0) return 5_000_000;
    const raw = maxVal * 1.15;
    const step = raw <= 2_000_000 ? 500_000 : raw <= 8_000_000 ? 1_000_000 : raw <= 20_000_000 ? 2_000_000 : 5_000_000;
    return Math.ceil(raw / step) * step;
  }

  function renderLegend(container, activeKeys) {
    if (!container) return;
    if (activeKeys.length < 2) {
      container.innerHTML = '';
      return;
    }
    container.innerHTML = SERIES
      .filter((s) => activeKeys.includes(s.key))
      .map((s) => `<span class="pt-leg-item"><span class="pt-leg-swatch" style="background:${s.color}" aria-hidden="true"></span><span>${esc(s.label)}</span></span>`)
      .join('');
  }

  function positionTooltip(stage, tip, xRatio) {
    if (!stage || !tip) return;
    tip.hidden = false;
    const w = stage.clientWidth || 600;
    const tw = tip.offsetWidth || 220;
    const px = xRatio * w;
    const left = px + 14 + tw > w ? Math.max(8, px - tw - 14) : Math.max(8, px + 14);
    tip.style.left = `${Math.round(left)}px`;
  }

  /* ---------- Biểu đồ 1: Giá theo ngày đi ---------- */
  function buildMonthOptions(records) {
    const months = new Set([DEFAULT_MONTH]);
    if (validDay(state.departRef)) months.add(state.departRef.slice(0, 7));
    for (const r of records) {
      if (r && r.trip === state.trip && validDay(r.depart_date)) {
        months.add(r.depart_date.slice(0, 7));
      }
    }
    const sorted = [...months].sort();
    if (!sorted.includes(state.month)) state.month = sorted[0];
    el.monthSel.innerHTML = sorted
      .map((m) => `<option value="${esc(m)}"${m === state.month ? ' selected' : ''}>Tháng ${Number(m.slice(5, 7))}/${m.slice(0, 4)}</option>`)
      .join('');
  }

  function renderChart1(records) {
    const filtered = records.filter((r) => r && r.trip === state.trip && validDay(r.depart_date) && r.depart_date.startsWith(state.month));
    const nDays = daysInMonth(state.month);
    const days = Array.from({ length: nDays }, (_, i) => `${state.month}-${pad(i + 1)}`);

    // Với mỗi nguồn & mỗi ngày: lấy bản ghi có checked_at mới nhất (cùng thời điểm thì lấy rẻ nhất)
    const bySeries = {};
    for (const s of SERIES) bySeries[s.key] = new Map();

    for (const r of filtered) {
      const sk = seriesKeyOf(r.source);
      const prev = bySeries[sk].get(r.depart_date);
      if (!prev) {
        bySeries[sk].set(r.depart_date, r);
      } else {
        const cmp = String(r.checked_at || '').localeCompare(String(prev.checked_at || ''));
        if (cmp > 0 || (cmp === 0 && r.price < prev.price)) {
          bySeries[sk].set(r.depart_date, r);
        }
      }
    }

    const activeSeries = SERIES.filter((s) => bySeries[s.key].size > 0);
    renderLegend(el.legend1, activeSeries.map((s) => s.key));

    // Luôn cập nhật bảng số liệu
    el.table1Body.innerHTML = days
      .filter((d) => activeSeries.some((s) => bySeries[s.key].has(d)))
      .map((d) => {
        const isFocus = d === state.focusDay;
        const cells = SERIES.map((s) => {
          const rec = bySeries[s.key].get(d);
          return `<td class="num">${rec ? esc(fmtVnd(rec.price)) : '—'}</td>`;
        }).join('');
        return `<tr${isFocus ? ' class="is-focus-row"' : ''}><td class="num">${esc(dm(d))}${d === state.departRef ? ' (ngày bạn đi)' : ''}</td>${cells}</tr>`;
      }).join('') || '<tr><td colspan="5">Chưa có dữ liệu trong tháng này.</td></tr>';

    el.tip1.hidden = true;
    el.chart1Host.innerHTML = '';

    if (!activeSeries.length) {
      el.chart1Stage.hidden = true;
      el.chart1Empty.hidden = false;
      el.chart1Empty.textContent = `Chưa có dữ liệu ${state.trip === 'roundtrip' ? 'khứ hồi' : 'một chiều'} cho tháng ${Number(state.month.slice(5, 7))}/${state.month.slice(0, 4)}. Bấm “Cập nhật giá Aviasales” hoặc thêm giá bạn thấy bên dưới.`;
      return;
    }

    el.chart1Stage.hidden = false;
    el.chart1Empty.hidden = true;

    const hostW = Math.max(320, Math.round(el.chart1Host.clientWidth || 760));
    const narrow = hostW < 520;
    const W = hostW;
    const H = narrow ? 250 : 300;
    const padL = narrow ? 46 : 54;
    const padR = narrow ? 16 : 92; // chừa chỗ cho nhãn cuối đường trên màn rộng
    const padT = 26;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let maxPrice = 0;
    for (const s of activeSeries) {
      for (const rec of bySeries[s.key].values()) {
        if (rec.price > maxPrice) maxPrice = rec.price;
      }
    }
    const maxY = niceMaxY(maxPrice);
    const xAt = (idx) => padL + (nDays === 1 ? plotW / 2 : (idx / (nDays - 1)) * plotW);
    const yAt = (val) => padT + plotH - (val / maxY) * plotH;

    const svg = svgEl('svg', {
      class: 'pt-svg',
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': `Biểu đồ giá ${state.trip === 'roundtrip' ? 'khứ hồi' : 'một chiều'} tháng ${Number(state.month.slice(5, 7))}/${state.month.slice(0, 4)}`
    });

    // Lưới ngang + trục Y (bắt đầu từ 0)
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const val = (maxY / ticks) * i;
      const y = yAt(val);
      svg.appendChild(svgEl('line', {
        class: i === 0 ? 'pt-axis-line' : 'pt-grid-line',
        x1: padL, y1: y, x2: W - padR, y2: y
      }));
      svg.appendChild(svgEl('text', {
        class: 'pt-axis-text',
        x: padL - 8, y: y + 4,
        'text-anchor': 'end'
      }, fmtAxis(val)));
    }

    // Nhãn trục X (giảm mật độ trên màn hình 390px, chống đè chữ)
    const xStep = narrow ? 6 : 3;
    const minLabelGap = narrow ? 46 : 40;
    const departIdx = days.indexOf(state.departRef);
    const placedX = [];
    const tryPlaceX = (idx, text, anchor = 'middle') => {
      const x = xAt(idx);
      if (placedX.some((px) => Math.abs(px - x) < minLabelGap)) return;
      placedX.push(x);
      svg.appendChild(svgEl('text', {
        class: 'pt-axis-text',
        x, y: H - 10,
        'text-anchor': anchor
      }, text));
    };
    tryPlaceX(0, `01/${state.month.slice(5, 7)}`, 'start');
    tryPlaceX(nDays - 1, `${pad(nDays)}/${state.month.slice(5, 7)}`, 'end');
    if (departIdx >= 0) tryPlaceX(departIdx, `${pad(departIdx + 1)}/${state.month.slice(5, 7)}`);
    for (let i = 1; i < nDays - 1; i++) {
      const dayNumInMonth = i + 1;
      if (dayNumInMonth % xStep === 0) {
        tryPlaceX(i, `${pad(dayNumInMonth)}/${state.month.slice(5, 7)}`);
      }
    }

    // Đánh dấu ngày bạn đi (24/02)
    if (departIdx >= 0) {
      const dx = xAt(departIdx);
      svg.appendChild(svgEl('line', {
        class: 'pt-depart-line',
        x1: dx, y1: padT - 4, x2: dx, y2: padT + plotH
      }));
      svg.appendChild(svgEl('text', {
        class: 'pt-depart-label',
        x: Math.min(W - padR - 4, Math.max(padL + 4, dx)),
        y: padT - 10,
        'text-anchor': dx > W - padR - 50 ? 'end' : 'middle'
      }, 'ngày bạn đi'));
    }

    // Đường dọc hover/focus
    const crosshair = svgEl('line', {
      class: 'pt-crosshair',
      x1: padL, y1: padT, x2: padL, y2: padT + plotH,
      visibility: 'hidden'
    });
    svg.appendChild(crosshair);

    // Vẽ từng nguồn (đứt đường khi thiếu ngày, không nội suy)
    const pointNodesByDay = Array.from({ length: nDays }, () => []);
    const endLabels = [];

    for (const s of activeSeries) {
      const map = bySeries[s.key];
      let dPath = '';
      let penDown = false;
      let minRec = null;
      let minIdx = -1;
      let lastIdx = -1;
      let lastPrice = 0;

      for (let i = 0; i < nDays; i++) {
        const rec = map.get(days[i]);
        if (!rec) {
          penDown = false;
          continue;
        }
        const x = xAt(i);
        const y = yAt(rec.price);
        dPath += `${penDown ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
        penDown = true;
        lastIdx = i;
        lastPrice = rec.price;
        if (!minRec || rec.price < minRec.price) {
          minRec = rec;
          minIdx = i;
        }
      }

      if (dPath.trim()) {
        svg.appendChild(svgEl('path', {
          class: 'pt-line',
          d: dPath.trim(),
          stroke: s.color
        }));
      }

      // Điểm >= 8px (r = 4.5 -> 9px) có viền 2px màu nền
      for (let i = 0; i < nDays; i++) {
        const rec = map.get(days[i]);
        if (!rec) continue;
        const pt = svgEl('circle', {
          class: 'pt-point',
          cx: xAt(i).toFixed(1),
          cy: yAt(rec.price).toFixed(1),
          r: '4.5',
          fill: s.color
        });
        svg.appendChild(pt);
        pointNodesByDay[i].push(pt);
      }

      // Nhãn giá trực tiếp CHỈ ở điểm rẻ nhất của mỗi nguồn
      if (minRec && minIdx >= 0) {
        const mx = xAt(minIdx);
        const my = yAt(minRec.price);
        const anchor = mx < padL + 36 ? 'start' : mx > W - padR - 36 ? 'end' : 'middle';
        svg.appendChild(svgEl('text', {
          class: 'pt-min-label',
          x: mx.toFixed(1),
          y: Math.max(padT + 12, my - 9).toFixed(1),
          'text-anchor': anchor
        }, fmtAxis(minRec.price)));
      }

      if (!narrow && lastIdx >= 0 && activeSeries.length <= 4) {
        endLabels.push({ y: yAt(lastPrice), label: s.label, x: W - padR + 8 });
      }
    }

    // Chống đè nhãn cuối đường trên màn rộng
    endLabels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < endLabels.length; i++) {
      if (endLabels[i].y - endLabels[i - 1].y < 14) {
        endLabels[i].y = endLabels[i - 1].y + 14;
      }
    }
    for (const lb of endLabels) {
      svg.appendChild(svgEl('text', {
        class: 'pt-end-label',
        x: lb.x.toFixed(1),
        y: Math.min(padT + plotH, lb.y + 4).toFixed(1)
      }, lb.label));
    }

    // Vùng bấm / hover lớn hơn điểm (trải toàn bộ chiều cao cột ngày)
    const slotW = nDays > 1 ? plotW / (nDays - 1) : plotW;
    const activateDay = (idx, selectForHistory = false) => {
      if (idx < 0 || idx >= nDays) return;
      state.activeDayIdx = idx;
      const day = days[idx];
      const cx = xAt(idx);
      crosshair.setAttribute('x1', cx.toFixed(1));
      crosshair.setAttribute('x2', cx.toFixed(1));
      crosshair.setAttribute('visibility', 'visible');

      for (let i = 0; i < nDays; i++) {
        for (const pt of pointNodesByDay[i]) {
          pt.classList.toggle('is-active', i === idx);
          pt.setAttribute('r', i === idx ? '6' : '4.5');
        }
      }

      const rows = activeSeries
        .map((s) => ({ s, rec: bySeries[s.key].get(day) }))
        .filter((x) => x.rec);

      if (!rows.length) {
        el.tip1.innerHTML = `<div class="pt-tip-title">${esc(dmy(day))}${day === state.departRef ? ' · ngày bạn đi' : ''}</div><p class="fine">Chưa có dữ liệu ngày này.</p>`;
      } else {
        el.tip1.innerHTML = `<div class="pt-tip-title">${esc(dmy(day))}${day === state.departRef ? ' · ngày bạn đi' : ''}</div>
          <div class="pt-tip-list">${rows.map(({ s, rec }) => `<div class="pt-tip-row">
            <span class="pt-tip-src"><span class="pt-tip-dot" style="background:${s.color}"></span><span>${esc(s.label)}</span></span>
            <span class="pt-tip-val">${esc(fmtVnd(rec.price))}</span>
          </div>`).join('')}</div>
          <p class="pt-tip-hint">Bấm để xem lịch sử giá ngày ${esc(dm(day))}</p>`;
      }
      positionTooltip(el.chart1Stage, el.tip1, cx / W);

      if (selectForHistory) {
        state.focusDay = day;
        renderChart2(allRecords());
        // Cập nhật đánh dấu hàng trong bảng 1
        for (const tr of $$('tr', el.table1Body)) {
          tr.classList.toggle('is-focus-row', tr.textContent.startsWith(dm(day)));
        }
      }
    };

    for (let i = 0; i < nDays; i++) {
      const rx = Math.max(padL, xAt(i) - slotW / 2);
      const rw = Math.min(W - padR - rx, i === 0 || i === nDays - 1 ? slotW / 2 : slotW);
      const hit = svgEl('rect', {
        class: 'pt-hit-col',
        x: rx.toFixed(1),
        y: padT,
        width: Math.max(8, rw).toFixed(1),
        height: plotH
      });
      hit.addEventListener('pointerenter', () => activateDay(i, false));
      hit.addEventListener('click', () => activateDay(i, true));
      svg.appendChild(hit);
    }

    svg.addEventListener('pointerleave', () => {
      crosshair.setAttribute('visibility', 'hidden');
      el.tip1.hidden = true;
      for (const list of pointNodesByDay) {
        for (const pt of list) {
          pt.classList.remove('is-active');
          pt.setAttribute('r', '4.5');
        }
      }
    });

    el.chart1Host.appendChild(svg);

    // Điều khiển bàn phím mũi tên trái/phải + Enter
    el.chart1Host.onkeydown = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = state.activeDayIdx >= 0 ? state.activeDayIdx : (departIdx >= 0 ? departIdx : 0);
        const next = e.key === 'ArrowRight' ? Math.min(nDays - 1, cur + 1) : Math.max(0, cur - 1);
        activateDay(next, false);
      } else if ((e.key === 'Enter' || e.key === ' ') && state.activeDayIdx >= 0) {
        e.preventDefault();
        activateDay(state.activeDayIdx, true);
      }
    };
  }

  /* ---------- Biểu đồ 2: Giá thay đổi theo thời gian ---------- */
  function renderChart2(records) {
    const day = validDay(state.focusDay) ? state.focusDay : state.departRef;
    el.focusDayLabel.textContent = `${dmy(day)} (${state.trip === 'roundtrip' ? 'Khứ hồi' : 'Một chiều'})`;

    const matching = records.filter((r) => r && r.trip === state.trip && r.depart_date === day && r.checked_at);

    // Gom theo lượt kiểm tra (làm tròn đến phút để gộp cùng 1 lượt chụp)
    const bucketKey = (iso) => String(iso).slice(0, 16);
    const bucketsMap = new Map();
    for (const r of matching) {
      const bk = bucketKey(r.checked_at);
      if (!bucketsMap.has(bk)) bucketsMap.set(bk, { key: bk, iso: r.checked_at, bySeries: {} });
      const b = bucketsMap.get(bk);
      const sk = seriesKeyOf(r.source);
      if (!b.bySeries[sk] || r.price < b.bySeries[sk].price) {
        b.bySeries[sk] = r;
      }
    }
    const buckets = [...bucketsMap.values()].sort((a, b) => a.key.localeCompare(b.key));

    el.tip2.hidden = true;
    el.chart2Host.innerHTML = '';

    // Chỉ hiện biểu đồ khi có >= 2 lượt kiểm tra; không vẽ khung rỗng
    if (buckets.length < 2) {
      el.chart2Body.hidden = true;
      el.chart2Controls.hidden = true;
      el.chart2Empty.hidden = false;
      el.chart2Empty.textContent = `Chưa đủ dữ liệu lịch sử cho ngày ${dm(day)} (mới có ${buckets.length} lượt kiểm tra; cần ít nhất 2 lượt để vẽ biểu đồ biến động theo thời gian).`;
      return;
    }

    el.chart2Empty.hidden = true;
    el.chart2Body.hidden = false;
    el.chart2Controls.hidden = false;

    const activeSeries = SERIES.filter((s) => buckets.some((b) => b.bySeries[s.key]));
    renderLegend(el.legend2, activeSeries.map((s) => s.key));

    // Bảng số liệu lịch sử
    el.table2Body.innerHTML = buckets.map((b) => {
      const cells = SERIES.map((s) => {
        const rec = b.bySeries[s.key];
        return `<td class="num">${rec ? esc(fmtVnd(rec.price)) : '—'}</td>`;
      }).join('');
      return `<tr><td class="num">${esc(fmtDateTime(b.iso))}</td>${cells}</tr>`;
    }).join('');

    const hostW = Math.max(320, Math.round(el.chart2Host.clientWidth || 760));
    const narrow = hostW < 520;
    const W = hostW;
    const H = narrow ? 230 : 265;
    const padL = narrow ? 46 : 54;
    const padR = narrow ? 18 : 92;
    const padT = 22;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let maxPrice = 0;
    for (const b of buckets) {
      for (const s of activeSeries) {
        const rec = b.bySeries[s.key];
        if (rec && rec.price > maxPrice) maxPrice = rec.price;
      }
    }
    const maxY = niceMaxY(maxPrice);
    const n = buckets.length;
    const xAt = (idx) => padL + (n === 1 ? plotW / 2 : (idx / (n - 1)) * plotW);
    const yAt = (val) => padT + plotH - (val / maxY) * plotH;

    const svg = svgEl('svg', {
      class: 'pt-svg',
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': `Biểu đồ biến động giá theo thời gian cho ngày đi ${dmy(day)}`
    });

    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const val = (maxY / ticks) * i;
      const y = yAt(val);
      svg.appendChild(svgEl('line', {
        class: i === 0 ? 'pt-axis-line' : 'pt-grid-line',
        x1: padL, y1: y, x2: W - padR, y2: y
      }));
      svg.appendChild(svgEl('text', {
        class: 'pt-axis-text',
        x: padL - 8, y: y + 4,
        'text-anchor': 'end'
      }, fmtAxis(val)));
    }

    const xStep = Math.max(1, Math.ceil(n / (narrow ? 3 : 6)));
    const minHistGap = narrow ? 80 : 88;
    const placedHX = [];
    const tryPlaceHX = (idx, anchor) => {
      const x = xAt(idx);
      if (placedHX.some((px) => Math.abs(px - x) < minHistGap)) return;
      placedHX.push(x);
      svg.appendChild(svgEl('text', {
        class: 'pt-axis-text',
        x, y: H - 10,
        'text-anchor': anchor
      }, fmtShortStamp(buckets[idx].iso)));
    };
    tryPlaceHX(0, 'start');
    if (n > 1) tryPlaceHX(n - 1, 'end');
    for (let i = 1; i < n - 1; i++) {
      if (i % xStep === 0) tryPlaceHX(i, 'middle');
    }

    const crosshair = svgEl('line', {
      class: 'pt-crosshair',
      x1: padL, y1: padT, x2: padL, y2: padT + plotH,
      visibility: 'hidden'
    });
    svg.appendChild(crosshair);

    const pointNodesByIdx = Array.from({ length: n }, () => []);
    const endLabels = [];

    for (const s of activeSeries) {
      let dPath = '';
      let penDown = false;
      let minRec = null;
      let minIdx = -1;
      let lastPrice = 0;
      let hasAny = false;

      for (let i = 0; i < n; i++) {
        const rec = buckets[i].bySeries[s.key];
        if (!rec) {
          penDown = false;
          continue;
        }
        const x = xAt(i);
        const y = yAt(rec.price);
        dPath += `${penDown ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
        penDown = true;
        hasAny = true;
        lastPrice = rec.price;
        if (!minRec || rec.price < minRec.price) {
          minRec = rec;
          minIdx = i;
        }
      }

      if (dPath.trim()) {
        svg.appendChild(svgEl('path', {
          class: 'pt-line',
          d: dPath.trim(),
          stroke: s.color
        }));
      }

      for (let i = 0; i < n; i++) {
        const rec = buckets[i].bySeries[s.key];
        if (!rec) continue;
        const pt = svgEl('circle', {
          class: 'pt-point',
          cx: xAt(i).toFixed(1),
          cy: yAt(rec.price).toFixed(1),
          r: '4.5',
          fill: s.color
        });
        svg.appendChild(pt);
        pointNodesByIdx[i].push(pt);
      }

      if (minRec && minIdx >= 0) {
        const mx = xAt(minIdx);
        const my = yAt(minRec.price);
        svg.appendChild(svgEl('text', {
          class: 'pt-min-label',
          x: mx.toFixed(1),
          y: Math.max(padT + 12, my - 9).toFixed(1),
          'text-anchor': mx < padL + 36 ? 'start' : mx > W - padR - 36 ? 'end' : 'middle'
        }, fmtAxis(minRec.price)));
      }

      if (!narrow && hasAny && activeSeries.length <= 4) {
        endLabels.push({ y: yAt(lastPrice), label: s.label, x: W - padR + 8 });
      }
    }

    endLabels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < endLabels.length; i++) {
      if (endLabels[i].y - endLabels[i - 1].y < 14) endLabels[i].y = endLabels[i - 1].y + 14;
    }
    for (const lb of endLabels) {
      svg.appendChild(svgEl('text', {
        class: 'pt-end-label',
        x: lb.x.toFixed(1),
        y: Math.min(padT + plotH, lb.y + 4).toFixed(1)
      }, lb.label));
    }

    const slotW = n > 1 ? plotW / (n - 1) : plotW;
    const activateIdx = (idx) => {
      if (idx < 0 || idx >= n) return;
      state.activeHistIdx = idx;
      const b = buckets[idx];
      const cx = xAt(idx);
      crosshair.setAttribute('x1', cx.toFixed(1));
      crosshair.setAttribute('x2', cx.toFixed(1));
      crosshair.setAttribute('visibility', 'visible');

      for (let i = 0; i < n; i++) {
        for (const pt of pointNodesByIdx[i]) {
          pt.classList.toggle('is-active', i === idx);
          pt.setAttribute('r', i === idx ? '6' : '4.5');
        }
      }

      const rows = activeSeries
        .map((s) => ({ s, rec: b.bySeries[s.key] }))
        .filter((x) => x.rec);

      el.tip2.innerHTML = `<div class="pt-tip-title">${esc(fmtDateTime(b.iso))}</div>
        <div class="pt-tip-list">${rows.map(({ s, rec }) => `<div class="pt-tip-row">
          <span class="pt-tip-src"><span class="pt-tip-dot" style="background:${s.color}"></span><span>${esc(s.label)}</span></span>
          <span class="pt-tip-val">${esc(fmtVnd(rec.price))}</span>
        </div>`).join('')}</div>`;
      positionTooltip(el.chart2Stage, el.tip2, cx / W);
    };

    for (let i = 0; i < n; i++) {
      const rx = Math.max(padL, xAt(i) - slotW / 2);
      const rw = Math.min(W - padR - rx, i === 0 || i === n - 1 ? slotW / 2 : slotW);
      const hit = svgEl('rect', {
        class: 'pt-hit-col',
        x: rx.toFixed(1),
        y: padT,
        width: Math.max(12, rw).toFixed(1),
        height: plotH
      });
      hit.addEventListener('pointerenter', () => activateIdx(i));
      hit.addEventListener('click', () => activateIdx(i));
      svg.appendChild(hit);
    }

    svg.addEventListener('pointerleave', () => {
      crosshair.setAttribute('visibility', 'hidden');
      el.tip2.hidden = true;
      for (const list of pointNodesByIdx) {
        for (const pt of list) {
          pt.classList.remove('is-active');
          pt.setAttribute('r', '4.5');
        }
      }
    });

    el.chart2Host.appendChild(svg);

    el.chart2Host.onkeydown = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = state.activeHistIdx >= 0 ? state.activeHistIdx : n - 1;
        const next = e.key === 'ArrowRight' ? Math.min(n - 1, cur + 1) : Math.max(0, cur - 1);
        activateIdx(next);
      }
    };
  }

  /* ---------- danh sách giá người dùng đã nhập ---------- */
  function renderManualList(records) {
    const manual = records
      .filter((r) => r && r.manual)
      .sort((a, b) => String(b.checked_at || '').localeCompare(String(a.checked_at || '')));

    el.manualCount.textContent = `${manual.length} mục`;
    el.storageMode.textContent = state.hasServer
      ? (state.isMock ? 'Đang chạy chế độ dữ liệu mẫu (lưu ở data/price-history.mock.json).' : 'Đang lưu trên máy chủ cục bộ (data/price-history.json).')
      : 'Chế độ ngoại tuyến: đang lưu trên trình duyệt (localStorage).';

    if (!manual.length) {
      el.manualList.innerHTML = '';
      el.manualEmpty.hidden = false;
      return;
    }
    el.manualEmpty.hidden = true;
    el.manualList.innerHTML = manual.slice(0, 40).map((r) => {
      const srcName = SOURCE_NAMES[r.source] || r.source;
      const color = seriesColorOf(r.source);
      const dateText = r.trip === 'roundtrip' && r.return_date
        ? `Khứ hồi ${dm(r.depart_date)} – ${dm(r.return_date)}`
        : `Một chiều ${dm(r.depart_date)}`;
      const meta = [dateText, r.airline, r.note, fmtShortStamp(r.checked_at)].filter(Boolean).join(' · ');
      const canDelete = !r.from_entry;
      const linkBtn = r.link
        ? `<a class="btn btn-ghost btn-sm" href="${esc(r.link)}" target="_blank" rel="noopener" aria-label="Mở trang ${esc(srcName)}">Mở</a>`
        : '';
      const rmBtn = canDelete
        ? `<button class="icon-btn pt-mi-rm" type="button" data-pt-del="${esc(r.id)}" aria-label="Xoá giá ${esc(srcName)} ${esc(fmtVnd(r.price))}"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>`
        : '';
      return `<li class="pt-manual-item">
        <div class="pt-mi-main">
          <div class="pt-mi-top">
            <span class="pt-mi-price num">${esc(fmtVnd(r.price))}</span>
            <span class="pt-mi-badge"><span class="pt-tip-dot" style="background:${color}"></span>${esc(srcName)}</span>
          </div>
          <p class="pt-mi-meta">${esc(meta)}</p>
        </div>
        <div class="pt-mi-actions">${linkBtn}${rmBtn}</div>
      </li>`;
    }).join('');
  }

  function renderAll() {
    updateExternalLinks();
    const records = allRecords();
    const last = state.lastChecked || (records.length ? records[records.length - 1].checked_at : null);
    el.lastChecked.textContent = last ? `Kiểm tra gần nhất: ${fmtDateTime(last)}` : 'Chưa có lượt kiểm tra nào';
    el.trackBtn.hidden = !state.hasServer;
    el.trackBtn.disabled = !state.hasServer;
    el.trackBtn.title = state.hasServer ? '' : 'Cần chạy node server.mjs để cập nhật giá từ Aviasales';
    buildMonthOptions(records);
    renderChart1(records);
    renderChart2(records);
    renderManualList(records);
  }

  /* ---------- sự kiện ---------- */
  async function handleTrackClick() {
    if (!state.hasServer) return;
    el.trackBtn.disabled = true;
    el.lastChecked.textContent = 'Đang cập nhật giá Aviasales…';
    try {
      const res = await fetch(window.GhimApi.url('api/prices/track'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          origin: state.origin,
          destination: state.destination,
          month: state.month,
          depart: state.departRef,
          return: state.returnRef
        }),
        signal: AbortSignal.timeout(30_000)
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.error) {
        el.lastChecked.textContent = body.message || 'Không cập nhật được giá Aviasales.';
      } else {
        await loadHistory();
        el.lastChecked.textContent = `Đã cập nhật lúc ${fmtDateTime(body.checked_at)} (+${body.added || 0} bản ghi mới${body.skipped ? `, bỏ qua ${body.skipped} trùng` : ''}).`;
      }
    } catch {
      el.lastChecked.textContent = 'Lỗi kết nối khi cập nhật giá Aviasales.';
    } finally {
      el.trackBtn.disabled = !state.hasServer;
    }
  }

  async function handleManualSubmit(e) {
    e.preventDefault();
    el.formMsg.classList.remove('is-err');
    el.formMsg.textContent = '';

    const source = el.source.value;
    const depart_date = el.depart.value.trim();
    const return_date = el.ret.value.trim();
    const price = Math.round(Number(el.price.value));
    const airline = el.airline.value.trim().slice(0, 80);
    const link = el.link.value.trim();
    const note = el.note.value.trim();

    if (!validDay(depart_date)) {
      el.formMsg.classList.add('is-err');
      el.formMsg.textContent = 'Chọn ngày đi hợp lệ.';
      el.depart.focus();
      return;
    }
    if (return_date && (!validDay(return_date) || return_date < depart_date)) {
      el.formMsg.classList.add('is-err');
      el.formMsg.textContent = 'Ngày về phải cùng hoặc sau ngày đi.';
      el.ret.focus();
      return;
    }
    if (!Number.isFinite(price) || price < 100_000 || price > 100_000_000) {
      el.formMsg.classList.add('is-err');
      el.formMsg.textContent = 'Giá phải từ 100.000 đến 100.000.000 VND.';
      el.price.focus();
      return;
    }
    if (note.length > 120) {
      el.formMsg.classList.add('is-err');
      el.formMsg.textContent = 'Ghi chú tối đa 120 ký tự.';
      el.note.focus();
      return;
    }
    if (link && !/^https?:\/\/[^\s]{4,1000}$/i.test(link)) {
      el.formMsg.classList.add('is-err');
      el.formMsg.textContent = 'Liên kết chỉ chấp nhận http:// hoặc https://.';
      el.link.focus();
      return;
    }

    const payload = {
      source,
      origin: state.origin,
      destination: state.destination,
      depart_date,
      return_date: return_date || null,
      price,
      airline,
      link,
      note
    };

    el.submitBtn.disabled = true;
    try {
      if (state.hasServer) {
        const res = await fetch(window.GhimApi.url('api/prices/manual'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(8000)
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body.error) {
          el.formMsg.classList.add('is-err');
          el.formMsg.textContent = body.message || 'Không lưu được giá.';
          return;
        }
        await loadHistory();
      } else {
        const list = loadLocalRecords();
        list.push({
          id: `lm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          checked_at: new Date().toISOString(),
          ...payload,
          trip: return_date ? 'roundtrip' : 'oneway',
          manual: true
        });
        saveLocalRecords(list);
        renderAll();
      }
      el.price.value = '';
      el.note.value = '';
      el.formMsg.textContent = `Đã lưu ${fmtVnd(price)} (${SOURCE_NAMES[source] || source}).`;
    } catch {
      el.formMsg.classList.add('is-err');
      el.formMsg.textContent = 'Không kết nối được máy chủ; thử lại sau.';
    } finally {
      el.submitBtn.disabled = false;
    }
  }

  async function handleDeleteManual(id) {
    if (!id) return;
    // Xoá ở localStorage trước nếu là bản ghi cục bộ
    const local = loadLocalRecords();
    if (local.some((r) => r.id === id)) {
      saveLocalRecords(local.filter((r) => r.id !== id));
      renderAll();
      return;
    }
    if (!state.hasServer) return;
    try {
      const res = await fetch(window.GhimApi.url(`api/prices/manual/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) await loadHistory();
    } catch { /* bỏ qua */ }
  }

  function wire() {
    el.trackBtn.addEventListener('click', handleTrackClick);
    el.form.addEventListener('submit', handleManualSubmit);

    if (el.openBulkPaste) {
      el.openBulkPaste.addEventListener('click', () => {
        if (window.GhimFlights && typeof window.GhimFlights.openPaste === 'function') {
          window.GhimFlights.openPaste();
        }
      });
    }

    for (const btn of el.tripBtns) {
      btn.addEventListener('click', () => {
        const next = btn.dataset.ptTrip;
        if (next !== 'roundtrip' && next !== 'oneway') return;
        state.trip = next;
        for (const b of el.tripBtns) b.setAttribute('aria-pressed', String(b.dataset.ptTrip === next));
        renderAll();
      });
    }

    el.monthSel.addEventListener('change', () => {
      state.month = el.monthSel.value || DEFAULT_MONTH;
      renderAll();
    });

    el.toggleTable1.addEventListener('click', () => {
      const open = el.table1Wrap.hidden;
      el.table1Wrap.hidden = !open;
      el.toggleTable1.setAttribute('aria-expanded', String(open));
      el.toggleTable1.textContent = open ? 'Ẩn bảng' : 'Xem dạng bảng';
    });

    el.toggleTable2.addEventListener('click', () => {
      const open = el.table2Wrap.hidden;
      el.table2Wrap.hidden = !open;
      el.toggleTable2.setAttribute('aria-expanded', String(open));
      el.toggleTable2.textContent = open ? 'Ẩn bảng' : 'Xem dạng bảng';
    });

    el.manualList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pt-del]');
      if (btn) handleDeleteManual(btn.dataset.ptDel);
    });

    window.addEventListener('ghim:prices-updated', () => { loadHistory(); });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const records = allRecords();
        renderChart1(records);
        renderChart2(records);
      }, 160);
    });
  }

  wire();
  loadHistory();
})();
