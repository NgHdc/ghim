/* ghim. — vé máy bay (tra tự do + khứ hồi / một chiều / nhiều chặng).
   Đọc window.WORLD (ngày chuyến đi mặc định) và window.PLACES_VI (bí danh tiếng Việt),
   gọi /api/places và /api/flights/* của server.mjs.
   Token Travelpayouts chỉ nằm ở máy chủ; trang này không bao giờ thấy nó.
   Mở bằng file:// hoặc máy chủ chưa có token: hiện hướng dẫn, các nút so sánh vẫn dùng được. */
(() => {
  'use strict';

  const W = window.WORLD || { countries: [] };
  const PV = window.PLACES_VI || {
    strip: (s) => String(s || '').toLowerCase().trim(),
    countryVi: (s) => s || '',
    byCode: () => null,
    format: (p) => (p ? `${p.name || p.code} (${p.code})` : ''),
    search: () => []
  };

  const LS_STATE = 'ghim.flights.state.v2';
  const LS_MANUAL = 'ghim.flights.manual.v1';
  const LS_COUNTRY = 'ghim.country.v1';
  const LS_AUTO_TRAVELOKA = 'ghim.flights.autoTraveloka.v1';
  const LS_AUTO_VIETJET = 'ghim.flights.autoVietjet.v1';
  const FLEX = 3;
  const MIN_LEGS = 2;
  const MAX_LEGS = 5;
  const maxLegs = () => window.GhimApi.mode === 'cloud' ? 3 : MAX_LEGS;
  const IATA = /^[A-Z]{3}$/;

  const AIRLINES = {
    VJ: 'VietJet Air', VN: 'Vietnam Airlines', QH: 'Bamboo Airways', VU: 'Vietravel Airlines', BL: 'Pacific Airlines',
    BR: 'EVA Air', CI: 'China Airlines', JX: 'Starlux', IT: 'Tigerair Taiwan', AE: 'Mandarin Airlines', B7: 'Uni Air',
    CX: 'Cathay Pacific', UO: 'HK Express', HX: 'Hong Kong Airlines', TR: 'Scoot', SQ: 'Singapore Airlines',
    MH: 'Malaysia Airlines', AK: 'AirAsia', FD: 'Thai AirAsia', D7: 'AirAsia X', OD: 'Batik Air Malaysia',
    PR: 'Philippine Airlines', '5J': 'Cebu Pacific', Z2: 'AirAsia Philippines', TG: 'Thai Airways', VZ: 'Thai Vietjet',
    KE: 'Korean Air', OZ: 'Asiana Airlines', '7C': 'Jeju Air', TW: "T'way Air", JL: 'Japan Airlines', NH: 'ANA',
    MM: 'Peach', ZG: 'ZIPAIR', CZ: 'China Southern', MU: 'China Eastern', CA: 'Air China', ZH: 'Shenzhen Airlines',
    MF: 'Xiamen Air', EK: 'Emirates', QR: 'Qatar Airways', AF: 'Air France', BA: 'British Airways', LH: 'Lufthansa',
    QF: 'Qantas', JQ: 'Jetstar'
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const icon = (id, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

  /* ---------- định dạng ---------- */
  const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
  const million = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const intFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
  const usdFmt = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtPrice = (n) => vnd.format(n);
  const fmtTokens = (n) => intFmt.format(Math.round(Number(n) || 0));
  const fmtUsd = (n) => `$${usdFmt.format(Number(n) || 0)}`;
  const fmtHM = (isoStr) => {
    const d = isoStr ? new Date(isoStr) : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const shortPrice = (n) => (n >= 1e6 ? `${million.format(n / 1e6)} tr` : `${Math.round(n / 1000)}k`);
  const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const pad = (n) => String(n).padStart(2, '0');
  const dnum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
  const iso = (n) => { const d = new Date(n * 86400000); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  const addDays = (s, n) => iso(dnum(s) + n);
  const dm = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
  const wd = (s) => WEEKDAY[new Date(dnum(s) * 86400000).getUTCDay()];
  const todayISO = () => { const n = new Date(); return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`; };
  const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && iso(dnum(s)) === s;
  const hm = (s) => { const m = /T(\d{2}):(\d{2})/.exec(s || ''); return m ? `${m[1]}:${m[2]}` : ''; };
  const hmToMin = (s) => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(s || '').trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const ddmmyyyy = (s) => (validDay(s) ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '');
  const fmtPastedAt = (isoStr) => {
    const d = isoStr ? new Date(isoStr) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  };
  const calcLayoverMin = (arrIso, depIso) => {
    const a = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(arrIso || '');
    const b = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(depIso || '');
    if (!a || !b) return 0;
    const t1 = Date.UTC(+a[1], +a[2] - 1, +a[3], +a[4], +a[5]);
    const t2 = Date.UTC(+b[1], +b[2] - 1, +b[3], +b[4], +b[5]);
    const diff = Math.round((t2 - t1) / 60000);
    return diff > 0 ? diff : 0;
  };
  const dur = (min) => {
    if (!min) return '';
    const h = Math.floor(min / 60);
    const m = min % 60;
    return h ? `${h} giờ${m ? ` ${m} phút` : ''}` : `${m} phút`;
  };
  const stopsText = (n) => (n === null || n === undefined ? '' : n === 0 ? 'bay thẳng' : `${n} điểm dừng`);
  const airlineName = (code) => AIRLINES[code] || code || 'Hãng chưa rõ';
  const flightNo = (t) => (t.flight_number ? `${t.airline} ${t.flight_number}` : t.airline);
  const yymmdd = (s) => s.slice(2, 4) + s.slice(5, 7) + s.slice(8, 10);
  const oneDiff = (d) => (d === 0 ? 'đúng ngày' : d < 0 ? `sớm ${Math.abs(d)} ngày` : `muộn ${d} ngày`);
  const diffLabel = (goDiff, backDiff) => {
    if (backDiff === null || backDiff === undefined) {
      return goDiff === 0 ? 'Đúng ngày bạn chọn' : `Lệch ${Math.abs(goDiff)} ngày (${oneDiff(goDiff)})`;
    }
    if (goDiff === 0 && backDiff === 0) return 'Đúng ngày bạn chọn';
    const total = Math.abs(goDiff) + Math.abs(backDiff);
    return `Lệch ${total} ngày: đi ${oneDiff(goDiff)}, về ${oneDiff(backDiff)}`;
  };

  function placeLabel(code, fallbackLabel) {
    const c = String(code || '').toUpperCase();
    const known = PV.byCode(c);
    if (known) return PV.format(known);
    return fallbackLabel || c;
  }

  function resolvePlace(input) {
    if (!input) return { code: '', label: '' };
    const raw = input.value.trim();
    const storedCode = (input.dataset.code || '').toUpperCase();
    const storedLabel = input.dataset.label || '';
    if (IATA.test(storedCode) && raw === storedLabel) {
      return { code: storedCode, label: storedLabel };
    }
    const paren = /\(([A-Za-z]{3})\)/.exec(raw);
    if (paren) {
      const code = paren[1].toUpperCase();
      return { code, label: raw };
    }
    if (/^[A-Za-z]{3}$/.test(raw)) {
      const code = raw.toUpperCase();
      return { code, label: placeLabel(code, code) };
    }
    if (raw.length >= 2) {
      const hit = PV.search(raw, 1)[0];
      if (hit) return { code: hit.code, label: PV.format(hit) };
    }
    return { code: '', label: raw };
  }

  function setInputPlace(input, code, label) {
    const c = String(code || '').toUpperCase();
    if (!IATA.test(c)) {
      input.value = '';
      input.dataset.code = '';
      input.dataset.label = '';
      return;
    }
    const text = label || placeLabel(c, c);
    input.value = text;
    input.dataset.code = c;
    input.dataset.label = text;
  }

  /* ---------- phần tử ---------- */
  const el = {
    section: $('#ve-may-bay'), sub: $('#flSub'), mock: $('#flMock'),
    form: $('#flForm'), compare: $('.fl-compare'),
    modeBtns: $$('[data-trip-mode]'),
    single: $('#flSingle'), origin: $('#flOrigin'), originList: $('#flOriginList'),
    swap: $('#flSwap'), dest: $('#flDest'), destList: $('#flDestList'),
    datePair: $('#flDatePair'), dateLabel: $('#flDateLabel'), datePickerHost: $('#flDatePicker'),
    depart: $('#flDepart'), ret: $('#flReturn'),
    multi: $('#flMulti'), legsForm: $('#flLegsForm'), addLeg: $('#flAddLeg'), legCount: $('#flLegCount'),
    direct: $('#flDirect'), flexWrap: $('#flFlexWrap'), flex: $('#flFlex'),
    autoTravelokaWrap: $('#flAutoTravelokaWrap'), autoTraveloka: $('#flAutoTraveloka'),
    autoVietjetWrap: $('#flAutoVietjetWrap'), autoVietjet: $('#flAutoVietjet'),
    submit: $('#flSubmit'), formMsg: $('#flFormMsg'),
    google: $('#flGoogle'), traveloka: $('#flTraveloka'), vietjet: $('#flVietjet'), sky: $('#flSky'), kayak: $('#flKayak'),
    openPaste: $('#flOpenPaste'),
    filterBar: $('#flFilterBar'), filterReset: $('#flFilterReset'),
    depSlotBtns: $$('[data-dep-slot]'), maxDurBtns: $$('[data-max-dur]'), sortBtns: $$('[data-sort]'),
    pasteDialog: $('#flPasteDialog'), pasteSource: $('#flPasteSource'),
    pasteOpenLink: $('#flPasteOpenLink'), pasteOpenLabel: $('#flPasteOpenLabel'),
    bookmarklet: $('#flBookmarklet'), copyBookmarklet: $('#flCopyBookmarklet'),
    pasteInput: $('#flPasteInput'), pasteParse: $('#flPasteParse'), pasteStatus: $('#flPasteStatus'),
    pastePreviewWrap: $('#flPastePreviewWrap'), pasteTableBody: $('#flPasteTableBody'), pasteSave: $('#flPasteSave'),
    guide: $('#flGuide'), guideWhy: $('#flGuideWhy'), staticNote: $('#flStaticNote'),
    results: $('#flResults'), status: $('#flStatus'), liveStatus: $('#flLiveStatus'),
    agentStatus: $('#flAgentStatus'), agentCost: $('#flAgentCost'),
    grid: $('#flGrid'), best: $('#flBest'),
    calWrap: $('.fl-cal-wrap'), cal: $('#flCal'), calNote: $('#flCalNote'), calTitle: $('#flCalTitle'),
    listWrap: $('.fl-list-wrap'), listTitle: $('#flListTitle'), list: $('#flList'),
    multiRes: $('#flMultiRes'), note: $('#flNote')
  };
  if (!el.section || !el.form) return;

  const state = {
    country: null,
    mode: 'unknown', // file | noserver | notoken | live | mock
    hasAviasales: false,
    liveEnabled: false,
    liveAvailable: false,
    agentEnabled: false,
    agentEngine: 'agy',
    agentMock: false,
    agentTtl: { traveloka: 60, vietjet: 60 },
    agentPollTimer: null,
    tripMode: 'round', // round | oneway | multi
    legs: [], // [{ origin, originLabel, dest, destLabel, depart }]
    seq: 0,
    searched: false,
    focusDay: null,
    filters: { depSlots: new Set(), maxDur: 0, sort: 'price' },
    lastSingle: null,
    agentItems: []
  };

  /* ---------- bộ chọn ngày & đệm lịch giá ---------- */
  let mainPicker = null;
  let legPickers = [];
  const dpPriceCache = new Map(); // `${origin}|${dest}|${month}|${round}|${duration}|${direct}` -> { map, byDay, source, note, exactLength, isMock }
  const dpPriceInflight = new Map();

  function monthDateBounds(ym) {
    const y = Number(ym.slice(0, 4));
    const m = Number(ym.slice(5, 7));
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      from: `${ym}-01`,
      to: `${ym}-${String(lastDay).padStart(2, '0')}`
    };
  }

  function getSelectedRoundDuration() {
    if (validDay(el.depart.value) && validDay(el.ret.value) && el.ret.value > el.depart.value) {
      return Math.max(1, Math.min(60, dnum(el.ret.value) - dnum(el.depart.value)));
    }
    return 7;
  }

  async function loadCalendarPrices(origin, dest, month, opts = {}) {
    if (state.mode === 'static') {
      const doc = state.publicDoc || await window.GhimApi.publicPrices();
      const route = doc?.routes?.find(r => r.origin === origin && r.destination === dest && Object.keys(r.calendar?.[opts.round ? 'roundtrip' : 'oneway'] || {}).some(d => d.startsWith(month)));
      const prices = route?.calendar?.[opts.round ? 'roundtrip' : 'oneway'] || {};
      const map = new Map(Object.entries(prices).filter(([d]) => d.startsWith(month)));
      return { map, byDay: new Map([...map].map(([date, price]) => [date, { date, price, source: 'google' }])), source: 'google', note: 'Giá cập nhật bởi bộ cập nhật ghim.', exactLength: true, isMock: false };
    }
    if (location.protocol === 'file:' || (!state.liveEnabled && !state.hasAviasales)) return null;
    const o = String(origin || '').toUpperCase();
    const d = String(dest || '').toUpperCase();
    if (!IATA.test(o) || !IATA.test(d) || o === d || !/^\d{4}-\d{2}$/.test(month || '')) return null;
    const isRound = Boolean(opts.round);
    const dur = isRound ? Math.max(1, Math.min(60, Number(opts.duration) || 7)) : 0;
    const direct = Boolean(opts.direct);
    const key = `${o}|${d}|${month}|${isRound ? 1 : 0}|${dur}|${direct ? 1 : 0}`;
    if (dpPriceCache.has(key)) return dpPriceCache.get(key);
    if (dpPriceInflight.has(key)) return dpPriceInflight.get(key);

    const task = (async () => {
      try {
        const bounds = monthDateBounds(month);
        const today = todayISO();
        if (bounds.to < today) {
          const empty = { map: new Map(), byDay: new Map(), source: null, note: '', exactLength: true, isMock: false };
          dpPriceCache.set(key, empty);
          return empty;
        }
        const fromDay = bounds.from < today ? today : bounds.from;

        // Ưu tiên /api/live/dates (Google Flights qua fli — đủ ngày trong tháng)
        if (state.liveEnabled) {
          try {
            const params = {
              origin: o,
              destination: d,
              from: fromDay,
              to: bounds.to,
              round: isRound ? '1' : '0'
            };
            if (isRound) params.duration = String(dur);
            if (direct) params.stops = '0';
            const res = await getJSON('api/live/dates', params, 62000);
            const days = Array.isArray(res && res.days) ? res.days : [];
            if (days.length > 0 || !state.hasAviasales) {
              const map = new Map();
              const byDay = new Map();
              for (const item of days) {
                const day = item && item.date;
                if (validDay(day) && typeof item.price === 'number' && item.price > 0) {
                  if (!map.has(day) || item.price < map.get(day)) {
                    map.set(day, item.price);
                    byDay.set(day, {
                      date: day,
                      return_at: item.return_date || '',
                      price: item.price,
                      link: item.booking_url || el.google.href,
                      source: 'google',
                      engine: (res && res.engine) || 'fli'
                    });
                  }
                }
              }
              const note = isRound
                ? `Giá khứ hồi rẻ nhất, ở ${dur} đêm (Google Flights)`
                : 'Giá một chiều rẻ nhất mỗi ngày (Google Flights)';
              if (window.GhimApi.mode === 'cloud') {
                const route = state.publicDoc?.routes?.find(r => r.origin === o && r.destination === d);
                for (const [date, price] of Object.entries(route?.calendar?.[isRound ? 'roundtrip' : 'oneway'] || {})) {
                  if (date.startsWith(month) && !map.has(date)) {
                    map.set(date, price);
                    byDay.set(date, { date, price, source: 'google' });
                  }
                }
              }
              const entry = { map, byDay, source: 'google', note, exactLength: true, isMock: false };
              dpPriceCache.set(key, entry);
              return entry;
            }
          } catch {
            // Rơi về Aviasales nếu live/dates lỗi hoặc chưa chạy
          }
        }

        // Dự phòng: Aviasales /api/flights/calendar
        if (state.hasAviasales) {
          const avParams = { origin: o, destination: d, month };
          if (direct) avParams.direct = 'true';
          if (isRound && dur >= 1) avParams.nights = String(dur);
          const res = await getJSON('api/flights/calendar', avParams, 10000);
          const map = new Map();
          const byDay = new Map();
          for (const t of (res && res.data) || []) {
            const day = (t && (t.date || (t.departure_at || '').slice(0, 10))) || '';
            if (validDay(day) && typeof t.price === 'number' && t.price > 0) {
              if (!map.has(day) || t.price < map.get(day)) {
                map.set(day, t.price);
                byDay.set(day, { ...t, date: day, source: 'aviasales' });
              }
            }
          }
          const note = isRound ? 'Giá khứ hồi tham khảo (Aviasales)' : 'Giá một chiều tham khảo (Aviasales)';
          const entry = {
            map,
            byDay,
            source: 'aviasales',
            note,
            exactLength: res ? res.exact_length !== false : true,
            isMock: Boolean(res && res.mock)
          };
          dpPriceCache.set(key, entry);
          return entry;
        }

        return null;
      } catch {
        return null;
      } finally {
        dpPriceInflight.delete(key);
      }
    })();
    dpPriceInflight.set(key, task);
    return task;
  }

  function refreshAllPickerPrices() {
    if (mainPicker) mainPicker.refreshPrices();
    for (const p of legPickers) if (p) p.refreshPrices();
  }

  function syncMainPicker() {
    if (!mainPicker) return;
    mainPicker.setMin(todayISO());
    mainPicker.setValue(el.depart.value, state.tripMode === 'round' ? el.ret.value : '', { silent: true });
  }

  function syncLegMins() {
    const today = todayISO();
    let floor = today;
    for (let i = 0; i < state.legs.length; i++) {
      const p = legPickers[i];
      if (p) p.setMin(floor);
      const dep = state.legs[i] && state.legs[i].depart;
      if (validDay(dep) && dep > floor) floor = dep;
    }
  }

  /* ---------- combobox gợi ý địa điểm ---------- */
  const placesMem = new Map();
  async function fetchPlaces(term) {
    const clean = term.trim();
    if (clean.length < 2) return [];
    const key = clean.toLowerCase();
    if (placesMem.has(key)) return placesMem.get(key);
    if (state.mode === 'static' || location.protocol === 'file:') return PV.search(clean, 8);
    try {
      const qs = new URLSearchParams({ term: clean });
      const res = await fetch(window.GhimApi.url(`api/places?${qs}`), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) return PV.search(clean, 8);
      const arr = await res.json();
      if (!Array.isArray(arr)) return [];
      placesMem.set(key, arr);
      return arr;
    } catch {
      return PV.search(clean, 8);
    }
  }

  function mergePlaces(local, remote) {
    const out = [];
    const seen = new Set();
    for (const p of local) {
      if (!p || !IATA.test(p.code) || seen.has(p.code)) continue;
      seen.add(p.code);
      out.push(p);
    }
    for (const p of remote) {
      if (!p || !IATA.test(p.code) || seen.has(p.code)) continue;
      seen.add(p.code);
      const known = PV.byCode(p.code);
      out.push(known && p.type === 'city' ? {
        code: known.code, type: known.type, name: known.name, city_name: known.city_name, country_name: known.country_name
      } : p);
      if (out.length >= 8) break;
    }
    return out.slice(0, 8);
  }

  function wireCombo(input, listEl, onPick) {
    let items = [];
    let active = -1;
    let timer = null;
    let reqId = 0;

    const close = () => {
      listEl.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
    };

    const highlight = (idx) => {
      const opts = $$('[role="option"]', listEl);
      if (!opts.length) { active = -1; input.removeAttribute('aria-activedescendant'); return; }
      active = ((idx % opts.length) + opts.length) % opts.length;
      opts.forEach((o, i) => {
        const on = i === active;
        o.classList.toggle('is-active', on);
        o.setAttribute('aria-selected', String(on));
        if (on) {
          input.setAttribute('aria-activedescendant', o.id);
          o.scrollIntoView({ block: 'nearest' });
        }
      });
    };

    const pick = (place) => {
      const text = PV.format(place);
      setInputPlace(input, place.code, text);
      input.removeAttribute('aria-invalid');
      close();
      if (onPick) onPick(place);
    };

    const renderList = (list, emptyText) => {
      items = list;
      active = -1;
      input.removeAttribute('aria-activedescendant');
      if (!list.length) {
        if (!emptyText) { close(); return; }
        listEl.innerHTML = `<li class="fl-opt-empty" role="presentation">${esc(emptyText)}</li>`;
        listEl.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        return;
      }
      const baseId = listEl.id || 'flOpt';
      listEl.innerHTML = list.map((p, i) => {
        const text = PV.format(p);
        return `<li class="fl-opt" id="${esc(baseId)}-${i}" role="option" aria-selected="false" data-idx="${i}">
          <span class="fl-opt-main">${esc(text)}</span>
          <span class="fl-opt-code">${esc(p.code)}</span>
        </li>`;
      }).join('');
      listEl.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    };

    const query = async (raw) => {
      const term = raw.trim();
      const myReq = ++reqId;
      if (!term) {
        renderList(PV.list.slice(0, 8));
        return;
      }
      const local = PV.search(term, 8);
      if (local.length) renderList(local);

      const asciiTerm = PV.strip(term);
      const apiTerm = asciiTerm || term;
      if (apiTerm.length >= 2) {
        const remote = await fetchPlaces(apiTerm);
        if (myReq !== reqId || document.activeElement !== input) return;
        const merged = mergePlaces(local, remote);
        if (merged.length) renderList(merged);
        else if (/^[A-Za-z]{3}$/.test(term)) {
          const code = term.toUpperCase();
          renderList([{ code, type: 'airport', name: `Mã IATA ${code}`, city_name: '', country_name: '' }]);
        } else {
          renderList([], 'Không tìm thấy sân bay hoặc thành phố phù hợp.');
        }
      } else if (!local.length) {
        close();
      }
    };

    input.addEventListener('input', () => {
      input.dataset.code = '';
      input.dataset.label = '';
      clearTimeout(timer);
      const val = input.value;
      const local = val.trim() ? PV.search(val, 8) : PV.list.slice(0, 8);
      if (local.length) renderList(local);
      timer = setTimeout(() => query(val), 250);
    });

    input.addEventListener('focus', () => {
      input.select();
      const val = input.value.trim();
      if (!val || (input.dataset.code && val === input.dataset.label)) {
        renderList(PV.list.slice(0, 8));
      } else {
        query(val);
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (listEl.hidden) { query(input.value); return; }
        highlight(active + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (listEl.hidden) { query(input.value); return; }
        highlight(active <= 0 ? items.length - 1 : active - 1);
      } else if (e.key === 'Enter') {
        if (!listEl.hidden && active >= 0 && items[active]) {
          e.preventDefault();
          pick(items[active]);
        } else if (!listEl.hidden && items.length === 1) {
          e.preventDefault();
          pick(items[0]);
        }
      } else if (e.key === 'Escape') {
        if (!listEl.hidden) { e.preventDefault(); close(); }
      }
    });

    listEl.addEventListener('mousedown', (e) => {
      e.preventDefault(); // giữ focus để click chọn không bị blur đóng trước
      const opt = e.target.closest('[data-idx]');
      if (!opt) return;
      const p = items[Number(opt.dataset.idx)];
      if (p) pick(p);
    });

    input.addEventListener('blur', () => {
      clearTimeout(timer);
      close();
      const resolved = resolvePlace(input);
      if (IATA.test(resolved.code)) {
        setInputPlace(input, resolved.code, resolved.label);
        if (onPick) onPick({ code: resolved.code, label: resolved.label });
      }
    });
  }

  /* ---------- lưu trạng thái ---------- */
  function loadSaved() {
    try {
      const raw = localStorage.getItem(LS_STATE);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function saveState() {
    try {
      const o = resolvePlace(el.origin);
      const d = resolvePlace(el.dest);
      const payload = {
        tripMode: state.tripMode,
        origin: o.code ? o : null,
        dest: d.code ? d : null,
        depart: el.depart.value || '',
        ret: el.ret.value || '',
        direct: el.direct.checked,
        flex: el.flex.checked,
        legs: state.legs
      };
      localStorage.setItem(LS_STATE, JSON.stringify(payload));
    } catch { /* bỏ qua */ }
  }

  /* ---------- quốc gia và ngày mặc định ---------- */
  function currentCountryId() {
    const pressed = document.querySelector('#countries [data-country][aria-pressed="true"]');
    if (pressed) return pressed.dataset.country;
    try { return localStorage.getItem(LS_COUNTRY) || ''; } catch { return ''; }
  }

  function pickCountry() {
    const list = W.countries || [];
    const id = currentCountryId();
    return list.find((c) => c.id === id) || list[0] || null;
  }

  function defaultDates(c) {
    const today = todayISO();
    const trip = (c && c.trip) || {};
    let from = validDay(trip.from) ? trip.from : addDays(today, 30);
    let to = validDay(trip.to) ? trip.to : addDays(from, 7);
    if (from < today) {
      const len = Math.max(1, dnum(to) - dnum(from));
      from = today;
      to = addDays(from, len);
    }
    return { from, to };
  }

  function defaultDestCode(c) {
    if (c && Array.isArray(c.airports) && c.airports[0] && IATA.test(c.airports[0].code)) {
      return c.airports[0].code;
    }
    return 'TPE';
  }

  function applyCountryDefaults(c, forceOverwrite) {
    state.country = c;
    const { from, to } = defaultDates(c);
    const destCode = defaultDestCode(c);
    if (forceOverwrite || !resolvePlace(el.origin).code) {
      if (!resolvePlace(el.origin).code) setInputPlace(el.origin, 'HAN');
    }
    if (forceOverwrite || !resolvePlace(el.dest).code) {
      setInputPlace(el.dest, destCode);
    }
    if (forceOverwrite || !validDay(el.depart.value) || el.depart.value < todayISO()) {
      el.depart.value = from;
    }
    if (forceOverwrite || !validDay(el.ret.value) || el.ret.value < el.depart.value) {
      el.ret.value = to >= el.depart.value ? to : addDays(el.depart.value, 7);
    }
    if (!state.legs.length) {
      const o = resolvePlace(el.origin).code || 'HAN';
      const d = resolvePlace(el.dest).code || destCode;
      state.legs = [
        { origin: o, originLabel: placeLabel(o), dest: d, destLabel: placeLabel(d), depart: el.depart.value },
        { origin: d, originLabel: placeLabel(d), dest: o, destLabel: placeLabel(o), depart: el.ret.value }
      ];
    }
    syncMins();
    syncMainPicker();
    if (mainPicker) mainPicker.refreshPrices();
    updateCompare();
  }

  function syncMins() {
    const today = todayISO();
    if (mainPicker) mainPicker.setMin(today);
  }

  /* ---------- kiểu chuyến & nhiều chặng ---------- */
  function setTripMode(mode) {
    if (mode !== 'round' && mode !== 'oneway' && mode !== 'multi') mode = 'round';
    state.tripMode = mode;
    for (const b of el.modeBtns) {
      b.setAttribute('aria-pressed', String(b.dataset.tripMode === mode));
    }
    el.single.hidden = mode === 'multi';
    el.multi.hidden = mode !== 'multi';
    const dateLabelText = mode === 'round' ? 'Ngày đi – Ngày về' : 'Ngày đi';
    if (el.dateLabel) el.dateLabel.textContent = dateLabelText;
    if (mode === 'round' && validDay(el.depart.value) && (!validDay(el.ret.value) || el.ret.value < el.depart.value)) {
      el.ret.value = addDays(el.depart.value, 7);
    }
    if (mainPicker) {
      mainPicker.setMode(mode === 'round' ? 'range' : 'single', { label: dateLabelText });
      mainPicker.setValue(el.depart.value, mode === 'round' ? el.ret.value : '', { silent: true });
      mainPicker.refreshPrices();
    }
    const guide = state.mode === 'file' || state.mode === 'noserver' || state.mode === 'notoken';
    el.flexWrap.hidden = guide || state.mode === 'static' || mode === 'multi';
    el.formMsg.textContent = '';

    if (mode === 'multi') {
      if (el.filterBar) el.filterBar.hidden = true;
      if (state.legs.length < MIN_LEGS) {
        const o = resolvePlace(el.origin).code || 'HAN';
        const d = resolvePlace(el.dest).code || 'TPE';
        const dep = validDay(el.depart.value) ? el.depart.value : addDays(todayISO(), 30);
        const ret = validDay(el.ret.value) && el.ret.value >= dep ? el.ret.value : addDays(dep, 7);
        state.legs = [
          { origin: o, originLabel: placeLabel(o), dest: d, destLabel: placeLabel(d), depart: dep },
          { origin: d, originLabel: placeLabel(d), dest: o, destLabel: placeLabel(o), depart: ret }
        ];
      }
      renderLegsForm();
    }
    updateCompare();
    saveState();
  }

  function renderLegsForm() {
    for (const p of legPickers) if (p) p.destroy();
    legPickers = [];
    const today = todayISO();
    el.legsForm.innerHTML = state.legs.map((leg, idx) => {
      const canRm = state.legs.length > MIN_LEGS;
      return `<div class="fl-leg-row" data-leg="${idx}">
        <div class="fl-leg-head">
          <span class="fl-leg-num">Chặng ${idx + 1}</span>
          ${canRm ? `<button class="icon-btn fl-leg-rm" type="button" data-rm-leg="${idx}" aria-label="Xoá chặng ${idx + 1}">${icon('i-close')}</button>` : ''}
        </div>
        <div class="fl-leg-fields">
          <div class="fl-field fl-combo">
            <label class="fl-label" for="flLegO${idx}">Điểm đi</label>
            <input type="text" id="flLegO${idx}" data-leg-field="origin" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="flLegOList${idx}" autocomplete="off" spellcheck="false" placeholder="Thành phố hoặc mã IATA">
            <ul class="fl-suggest" id="flLegOList${idx}" role="listbox" aria-label="Gợi ý điểm đi chặng ${idx + 1}" hidden></ul>
          </div>
          <div class="fl-field fl-combo">
            <label class="fl-label" for="flLegD${idx}">Điểm đến</label>
            <input type="text" id="flLegD${idx}" data-leg-field="dest" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="flLegDList${idx}" autocomplete="off" spellcheck="false" placeholder="Thành phố hoặc mã IATA">
            <ul class="fl-suggest" id="flLegDList${idx}" role="listbox" aria-label="Gợi ý điểm đến chặng ${idx + 1}" hidden></ul>
          </div>
          <div class="fl-field">
            <span class="fl-label">Ngày bay</span>
            <div id="flLegPicker${idx}"></div>
            <input type="hidden" id="flLegDate${idx}" data-leg-field="depart" value="${esc(leg.depart || '')}">
          </div>
        </div>
      </div>`;
    }).join('');

    let floor = today;
    state.legs.forEach((leg, idx) => {
      const oIn = $(`#flLegO${idx}`, el.legsForm);
      const oList = $(`#flLegOList${idx}`, el.legsForm);
      const dIn = $(`#flLegD${idx}`, el.legsForm);
      const dList = $(`#flLegDList${idx}`, el.legsForm);
      const dateIn = $(`#flLegDate${idx}`, el.legsForm);
      const pickerHost = $(`#flLegPicker${idx}`, el.legsForm);

      if (leg.origin) setInputPlace(oIn, leg.origin, leg.originLabel);
      if (leg.dest) setInputPlace(dIn, leg.dest, leg.destLabel);

      const picker = window.createDatePicker(pickerHost, {
        mode: 'single',
        min: floor,
        value: leg.depart || '',
        label: `Ngày bay chặng ${idx + 1}`,
        placeholder: 'Chọn ngày bay',
        triggerId: `flLegDateBtn${idx}`,
        priceLoader: (month) => loadCalendarPrices(state.legs[idx].origin, state.legs[idx].dest, month),
        onChange: ({ start }) => {
          dateIn.value = start || '';
          state.legs[idx].depart = start || '';
          picker.setInvalid(false);
          el.formMsg.textContent = '';
          syncLegMins();
          updateCompare();
          saveState();
        }
      });
      legPickers[idx] = picker;
      if (validDay(leg.depart) && leg.depart > floor) floor = leg.depart;

      wireCombo(oIn, oList, () => {
        const p = resolvePlace(oIn);
        state.legs[idx].origin = p.code;
        state.legs[idx].originLabel = p.label;
        picker.refreshPrices();
        updateCompare();
        saveState();
      });
      wireCombo(dIn, dList, () => {
        const p = resolvePlace(dIn);
        state.legs[idx].dest = p.code;
        state.legs[idx].destLabel = p.label;
        picker.refreshPrices();
        updateCompare();
        saveState();
      });
    });

    el.addLeg.disabled = state.legs.length >= maxLegs();
    el.legCount.textContent = `${state.legs.length}/${maxLegs()} chặng`;
  }

  function addLeg() {
    if (state.legs.length >= maxLegs()) return;
    const prev = state.legs[state.legs.length - 1];
    const nextOrigin = prev && IATA.test(prev.dest) ? prev.dest : '';
    const nextOriginLabel = nextOrigin ? (prev.destLabel || placeLabel(nextOrigin)) : '';
    const nextDate = prev && validDay(prev.depart) ? addDays(prev.depart, 4) : addDays(todayISO(), 30);
    state.legs.push({
      origin: nextOrigin,
      originLabel: nextOriginLabel,
      dest: '',
      destLabel: '',
      depart: nextDate
    });
    renderLegsForm();
    updateCompare();
    saveState();
    const lastIdx = state.legs.length - 1;
    const focusTarget = nextOrigin ? $(`#flLegD${lastIdx}`, el.legsForm) : $(`#flLegO${lastIdx}`, el.legsForm);
    if (focusTarget) focusTarget.focus();
  }

  function removeLeg(idx) {
    if (state.legs.length <= MIN_LEGS) return;
    state.legs.splice(idx, 1);
    renderLegsForm();
    updateCompare();
    saveState();
  }

  /* ---------- đọc & kiểm tra form ---------- */
  function readSingleForm() {
    const o = resolvePlace(el.origin);
    const d = resolvePlace(el.dest);
    return {
      tripMode: state.tripMode,
      origin: o.code,
      originLabel: o.label,
      dest: d.code,
      destLabel: d.label,
      depart: el.depart.value,
      ret: state.tripMode === 'round' ? el.ret.value : '',
      direct: el.direct.checked,
      flex: el.flex.checked
    };
  }

  function validateSingle(q) {
    if (!IATA.test(q.origin)) return { msg: 'Chọn điểm đi từ gợi ý hoặc nhập mã IATA 3 chữ (ví dụ HAN).', field: el.origin };
    if (!IATA.test(q.dest)) return { msg: 'Chọn điểm đến từ gợi ý hoặc nhập mã IATA 3 chữ (ví dụ TPE).', field: el.dest };
    if (q.origin === q.dest) return { msg: 'Điểm đi và điểm đến không được trùng nhau.', field: el.dest };
    if (!validDay(q.depart)) return { msg: 'Chọn ngày đi.', field: mainPicker || el.depart };
    if (q.depart < todayISO()) return { msg: 'Ngày đi đã qua. Chọn một ngày từ hôm nay.', field: mainPicker || el.depart };
    if (q.tripMode === 'round') {
      if (!validDay(q.ret)) return { msg: 'Chọn ngày về.', field: mainPicker || el.ret };
      if (q.ret < q.depart) return { msg: 'Ngày về phải cùng hoặc sau ngày đi.', field: mainPicker || el.ret };
    }
    return null;
  }

  function readMultiForm() {
    const legs = state.legs.map((_, idx) => {
      const oIn = $(`#flLegO${idx}`, el.legsForm);
      const dIn = $(`#flLegD${idx}`, el.legsForm);
      const dateIn = $(`#flLegDate${idx}`, el.legsForm);
      const o = resolvePlace(oIn);
      const d = resolvePlace(dIn);
      return {
        idx,
        origin: o.code,
        originLabel: o.label,
        dest: d.code,
        destLabel: d.label,
        depart: dateIn ? dateIn.value : '',
        oIn, dIn, dateIn
      };
    });
    state.legs = legs.map(({ origin, originLabel, dest, destLabel, depart }) => ({ origin, originLabel, dest, destLabel, depart }));
    return { legs, direct: el.direct.checked };
  }

  function validateMulti(m) {
    const today = todayISO();
    if (m.legs.length < MIN_LEGS || m.legs.length > maxLegs()) {
      return { msg: `Nhiều chặng cần từ ${MIN_LEGS} đến ${maxLegs()} chặng.`, field: el.addLeg };
    }
    for (let i = 0; i < m.legs.length; i++) {
      const l = m.legs[i];
      if (!IATA.test(l.origin)) return { msg: `Chặng ${i + 1}: chọn điểm đi hoặc nhập mã IATA 3 chữ.`, field: l.oIn };
      if (!IATA.test(l.dest)) return { msg: `Chặng ${i + 1}: chọn điểm đến hoặc nhập mã IATA 3 chữ.`, field: l.dIn };
      if (l.origin === l.dest) return { msg: `Chặng ${i + 1}: điểm đi và điểm đến không được trùng nhau.`, field: l.dIn };
      if (!validDay(l.depart)) return { msg: `Chặng ${i + 1}: chọn ngày bay.`, field: legPickers[i] || l.dateIn };
      if (l.depart < today) return { msg: `Chặng ${i + 1}: ngày bay đã qua.`, field: legPickers[i] || l.dateIn };
      if (i > 0 && validDay(m.legs[i - 1].depart) && l.depart < m.legs[i - 1].depart) {
        return { msg: `Chặng ${i + 1}: ngày bay phải cùng hoặc sau chặng ${i}.`, field: legPickers[i] || l.dateIn };
      }
    }
    return null;
  }

  /* ---------- nút so sánh (không cần token) ---------- */
  function legCompareUrls(o, d, dep, ret, direct) {
    const isRT = Boolean(ret && validDay(ret));
    const gq = isRT
      ? `Flights from ${o} to ${d} on ${dep} through ${ret}${direct ? ' nonstop' : ''}`
      : `Flights from ${o} to ${d} on ${dep} one way${direct ? ' nonstop' : ''}`;
    const tvDt = isRT ? `${ddmmyyyy(dep)}.${ddmmyyyy(ret)}` : `${ddmmyyyy(dep)}.NA`;
    return {
      google: `https://www.google.com/travel/flights?q=${encodeURIComponent(gq)}&hl=vi&curr=VND`,
      traveloka: `https://www.traveloka.com/vi-vn/flight/fullsearch?ap=${o}.${d}&dt=${tvDt}&ps=1.0.0&sc=ECONOMY`,
      vietjet: 'https://www.vietjetair.com/vi',
      sky: isRT
        ? `https://www.skyscanner.com.vn/transport/flights/${o.toLowerCase()}/${d.toLowerCase()}/${yymmdd(dep)}/${yymmdd(ret)}/${direct ? '?preferdirects=true' : ''}`
        : `https://www.skyscanner.com.vn/transport/flights/${o.toLowerCase()}/${d.toLowerCase()}/${yymmdd(dep)}/${direct ? '?preferdirects=true' : ''}`,
      kayak: isRT
        ? `https://www.kayak.com/flights/${o}-${d}/${dep}/${ret}${direct ? '?fs=stops=0' : ''}`
        : `https://www.kayak.com/flights/${o}-${d}/${dep}${direct ? '?fs=stops=0' : ''}`
    };
  }

  function sourceSearchUrl(source, q) {
    const o = q && IATA.test(q.origin) ? q.origin : 'HAN';
    const d = q && IATA.test(q.dest) ? q.dest : 'TPE';
    const dep = q && validDay(q.depart) ? q.depart : addDays(todayISO(), 30);
    const ret = q && q.tripMode === 'round' && validDay(q.ret) ? q.ret : '';
    const urls = legCompareUrls(o, d, dep, ret, Boolean(q && q.direct));
    if (source === 'Traveloka') return urls.traveloka;
    if (source === 'Vietjet') return urls.vietjet;
    if (source === 'Vietnam Airlines') return 'https://www.vietnamairlines.com/vn/vi/home';
    if (source === 'Trip.com') return 'https://vn.trip.com/flights/';
    return urls.google;
  }

  function updateCompare() {
    if (state.tripMode === 'multi') {
      const validLegs = state.legs.filter((l) => IATA.test(l.origin) && IATA.test(l.dest) && validDay(l.depart));
      if (!validLegs.length) return;
      const direct = el.direct.checked;
      const gq = `Flights ${validLegs.map((l) => `from ${l.origin} to ${l.dest} on ${l.depart}`).join(', ')}${direct ? ' nonstop' : ''}`;
      const firstUrls = legCompareUrls(validLegs[0].origin, validLegs[0].dest, validLegs[0].depart, '', direct);
      el.google.href = `https://www.google.com/travel/flights?q=${encodeURIComponent(gq)}&hl=vi&curr=VND`;
      if (el.traveloka) el.traveloka.href = firstUrls.traveloka;
      if (el.vietjet) el.vietjet.href = firstUrls.vietjet;
      el.sky.href = `https://www.skyscanner.com.vn/transport/d/${validLegs.map((l) => `${l.origin.toLowerCase()}/${l.depart}/${l.dest.toLowerCase()}`).join('/')}/${direct ? '?preferdirects=true' : ''}`;
      el.kayak.href = `https://www.kayak.com/flights/${validLegs.map((l) => `${l.origin}-${l.dest}/${l.depart}`).join('/')}${direct ? '?fs=stops=0' : ''}`;
      const route = validLegs.map((l) => `${l.origin}→${l.dest} (${dm(l.depart)})`).join(', ');
      for (const [a, name] of [[el.google, 'Google Flights'], [el.traveloka, 'Traveloka'], [el.vietjet, 'Vietjet'], [el.sky, 'Skyscanner'], [el.kayak, 'Kayak']]) {
        if (a) a.setAttribute('aria-label', `${name}: ${route}, mở tab mới`);
      }
      return;
    }

    const q = readSingleForm();
    if (!IATA.test(q.origin) || !IATA.test(q.dest) || !validDay(q.depart)) return;
    if (q.tripMode === 'round' && !validDay(q.ret)) return;
    const urls = legCompareUrls(q.origin, q.dest, q.depart, q.ret, q.direct);
    el.google.href = urls.google;
    if (el.traveloka) el.traveloka.href = urls.traveloka;
    if (el.vietjet) el.vietjet.href = urls.vietjet;
    el.sky.href = urls.sky;
    el.kayak.href = urls.kayak;
    const route = q.ret
      ? `${q.origin} → ${q.dest}, ${dm(q.depart)} – ${dm(q.ret)}`
      : `${q.origin} → ${q.dest}, một chiều ${dm(q.depart)}`;
    for (const [a, name] of [[el.google, 'Google Flights'], [el.traveloka, 'Traveloka'], [el.vietjet, 'Vietjet'], [el.sky, 'Skyscanner'], [el.kayak, 'Kayak']]) {
      if (a) a.setAttribute('aria-label', `${name}: ${route}, mở tab mới`);
    }
  }

  /* ---------- chế độ: hướng dẫn hay tra giá ---------- */
  const GUIDE_WHY = {
    file: 'Bạn đang mở trang trực tiếp từ tệp, nên chưa tra giá được. Chạy máy chủ nhỏ đi kèm theo các bước dưới. Các nút so sánh bên trên vẫn dùng được ngay.',
    noserver: 'Không thấy máy chủ vé ở địa chỉ này. Chạy server.mjs theo các bước dưới. Các nút so sánh bên trên vẫn dùng được ngay.',
    notoken: 'Máy chủ đang chạy nhưng chưa có API token Travelpayouts. Thêm token theo các bước dưới rồi chạy lại máy chủ. Các nút so sánh bên trên vẫn dùng được ngay.'
  };
  function setMode(mode) {
    state.mode = mode;
    const guide = mode === 'notoken';
    el.guide.hidden = !guide;
    if (el.staticNote) el.staticNote.hidden = mode !== 'static';
    el.note.hidden = mode === 'static';
    if (guide) {
      el.guideWhy.textContent = GUIDE_WHY[mode];
      el.results.hidden = true;
    }
    el.submit.hidden = guide;
    el.flexWrap.hidden = guide || mode === 'static' || state.tripMode === 'multi';
    el.mock.hidden = mode !== 'mock';
  }

  async function detectMode() {
    const body = await window.GhimApi.detect();
    if (!body) {
      setMode('static');
      state.publicDoc = await window.GhimApi.publicPrices();
      mainPicker?.refreshPrices();
      return;
    }
    const workerControls = document.querySelector('#flWorkerControls');
    const workerButton = document.querySelector('#flWorkerRun');
    const workerLast = document.querySelector('#flWorkerLast');
    if (workerControls && window.GhimApi.mode === 'local') {
      workerControls.hidden = false;
      const refresh = async () => {
        try {
          const data = await fetch(window.GhimApi.url('api/worker/runs')).then(r => r.json());
          const last = data.runs?.filter(r => r.deploy === 'ok').at(-1);
          workerLast.textContent = `Lần đăng lên web gần nhất: ${last ? new Date(last.at).toLocaleString('vi-VN') : 'chưa có'}`;
          workerButton.disabled = Boolean(data.running);
        } catch { workerLast.textContent = 'Chưa đọc được nhật ký cập nhật.'; }
      };
      workerButton.addEventListener('click', async () => {
        workerButton.disabled = true;
        try {
          const response = await fetch(window.GhimApi.url('api/worker/run'), { method: 'POST' });
          workerLast.textContent = response.ok ? 'Đang cập nhật giá và đăng lên web…' : 'Worker đang chạy.';
        } catch { workerLast.textContent = 'Không khởi động được bộ cập nhật.'; }
        setTimeout(refresh, 5000);
      });
      refresh();
    }
    if (window.GhimApi.mode === 'cloud') {
      state.publicDoc = await window.GhimApi.publicPrices();
      if (el.staticNote) { el.staticNote.textContent = 'Tìm trực tiếp qua máy chủ ghim. (Vercel)'; el.staticNote.hidden = false; }
      state.hasAviasales = Boolean(body.token);
      if (!body.token && el.staticNote) {
        let tokenNote = document.querySelector('#flAviaTokenNote');
        if (!tokenNote) { tokenNote = document.createElement('p'); tokenNote.id = 'flAviaTokenNote'; tokenNote.className = 'fine'; el.staticNote.after(tokenNote); }
        tokenNote.textContent = 'Aviasales: chưa có token.';
      }
      state.liveEnabled = true;
      state.liveAvailable = true;
      state.agentEnabled = false;
      if (state.legs.length > 3) state.legs = state.legs.slice(0, 3);
      renderLegsForm();
      if (el.autoTravelokaWrap) el.autoTravelokaWrap.hidden = true;
      if (el.autoVietjetWrap) el.autoVietjetWrap.hidden = true;
      setMode('live');
      if (el.staticNote) el.staticNote.hidden = false;
      return;
    }
    try {
      const liveRes = await fetch(window.GhimApi.url('api/live/status'), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(3500) }).then(value => ({ status: 'fulfilled', value })).catch(() => ({ status: 'rejected' }));
      let liveBody = null;
      if (liveRes.status === 'fulfilled' && liveRes.value.ok) {
        try { liveBody = await liveRes.value.json(); } catch { /* bỏ qua */ }
      }
      state.hasAviasales = Boolean(body.mock || body.token);
      state.liveEnabled = Boolean(liveBody && liveBody.enabled);
      state.liveAvailable = Boolean(liveBody && liveBody.available);
      state.agentEnabled = Boolean(body.agent && body.agent.enabled);
      state.agentEngine = body.agent?.engine || 'agy';
      state.agentMock = Boolean(body.agent && body.agent.mock);
      if (body.agent && body.agent.ttl_min) {
        state.agentTtl = {
          traveloka: Number(body.agent.ttl_min.traveloka) || 60,
          vietjet: Number(body.agent.ttl_min.vietjet) || 60
        };
      }
      if (el.autoTravelokaWrap) el.autoTravelokaWrap.hidden = !state.agentEnabled;
      if (el.autoVietjetWrap) el.autoVietjetWrap.hidden = !state.agentEnabled;
      if (state.agentEnabled) loadAgentRunsSummary();
      if (body.mock) setMode('mock');
      else if (body.token || state.liveAvailable || state.liveEnabled || state.agentEnabled) setMode('live');
      else setMode('notoken');
    } catch {
      setMode('noserver');
    }
  }

  /* ---------- gọi API ---------- */
  class ApiError extends Error {
    constructor(kind, status, body) { super(kind); this.kind = kind; this.status = status; this.body = body || {}; }
  }
  async function getJSON(path, params, timeoutMs = 15000) {
    const qs = new URLSearchParams(params);
    let res;
    try {
      res = await fetch(window.GhimApi.url(`${path}?${qs}`), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      throw new ApiError(e && e.name === 'TimeoutError' ? 'timeout' : 'network', 0);
    }
    let body = null;
    try { body = await res.json(); } catch { /* không phải JSON */ }
    if (!res.ok || !body || body.error) throw new ApiError((body && body.error) || 'http', res.status, body);
    return body;
  }

  function setLiveStatus(kind, text) {
    if (!el.liveStatus) return;
    if (kind === 'hide' || !text) {
      el.liveStatus.hidden = true;
      el.liveStatus.textContent = '';
      el.liveStatus.className = 'fl-live-status';
      return;
    }
    el.liveStatus.hidden = false;
    el.liveStatus.textContent = text;
    el.liveStatus.className = `fl-live-status${kind === 'loading' ? ' is-loading' : kind === 'err' ? ' is-err' : ''}`;
  }

  function sourceName(srcOrTicket) {
    if (srcOrTicket && typeof srcOrTicket === 'object') {
      if (srcOrTicket.source === 'manual') return srcOrTicket.manualSource || 'Tự dán';
      return srcOrTicket.source === 'google' ? 'Google Flights' : 'Aviasales';
    }
    return srcOrTicket === 'google' ? 'Google Flights' : srcOrTicket === 'manual' ? 'Tự dán' : 'Aviasales';
  }

  function sourceBadge(srcOrTicket) {
    if (srcOrTicket && typeof srcOrTicket === 'object' && srcOrTicket.source === 'manual') {
      const srcLabel = srcOrTicket.manualSource || 'Tự dán';
      if (srcOrTicket.queueAgent) return '<span class="fl-src fl-src-manual">Traveloka · agent</span>';
      if (srcOrTicket.agent || (srcOrTicket.fromServer && (srcLabel === 'Traveloka' || srcLabel === 'Vietjet'))) {
        const hhmm = fmtHM(srcOrTicket.pastedAt);
        const label = hhmm ? `${srcLabel} · ${hhmm}` : srcLabel;
        return `<span class="fl-src fl-src-manual">${esc(label)}</span>`;
      }
      const verb = srcOrTicket.fromServer ? 'lưu lúc' : 'bạn dán lúc';
      const label = `${srcLabel} · ${verb} ${fmtPastedAt(srcOrTicket.pastedAt)}`;
      return `<span class="fl-src fl-src-manual">${esc(label)}</span>`;
    }
    const isObj = srcOrTicket && typeof srcOrTicket === 'object';
    const src = isObj ? srcOrTicket.source : srcOrTicket;
    const isG = src === 'google';
    const isFallback = isG && isObj && srcOrTicket.engine === 'fast-flights';
    const label = isG ? (isFallback ? 'Google Flights · dự phòng' : 'Google Flights') : 'Aviasales';
    return `<span class="fl-src ${isG ? 'fl-src-google' : 'fl-src-aviasales'}${isFallback ? ' fl-src-fallback' : ''}">${label}</span>`;
  }

  function ticketAirline(t) {
    if (t.source === 'manual') return t.airline || 'Hãng chưa rõ';
    if (t.source === 'google') {
      if (Array.isArray(t.airlines) && t.airlines.length) return t.airlines.join(', ');
      return airlineName(t.carrier);
    }
    return airlineName(t.airline);
  }

  function normalizeLiveTicket(r, fallbackEngine) {
    return {
      source: 'google',
      engine: r.engine || fallbackEngine || 'fli',
      price: typeof r.price === 'number' ? r.price : null,
      currency: r.currency || 'VND',
      airlines: Array.isArray(r.airlines) ? r.airlines : [],
      carrier: r.carrier || '',
      stops: typeof r.stops === 'number' ? r.stops : null,
      legs: Array.isArray(r.legs) ? r.legs : [],
      total_duration: typeof r.total_duration === 'number' ? r.total_duration : 0,
      link: r.google_url || r.booking_url || el.google.href
    };
  }

  function formatGoogleLeg(leg, fallbackDur) {
    const segs = (leg && Array.isArray(leg.segments)) ? leg.segments : [];
    if (!segs.length) return null;
    const first = segs[0];
    const last = segs[segs.length - 1];
    const depDay = (first.dep || '').slice(0, 10);
    const arrDay = (last.arr || '').slice(0, 10);
    const depTime = hm(first.dep);
    const arrTime = hm(last.arr);
    const dayOffset = validDay(depDay) && validDay(arrDay) ? dnum(arrDay) - dnum(depDay) : 0;
    const plusHTML = dayOffset > 0 ? `<sup class="fl-day-plus">+${dayOffset}</sup>` : '';
    const timeHTML = depTime && arrTime ? `${depTime} – ${arrTime}${plusHTML}` : (depTime || arrTime || '');

    const rawLayovers = Array.isArray(leg.layovers) && leg.layovers.length === Math.max(0, segs.length - 1)
      ? leg.layovers
      : segs.slice(0, -1).map((s, i) => ({
        airport: s.to || (segs[i + 1] && segs[i + 1].from) || '',
        duration: calcLayoverMin(s.arr, segs[i + 1] && segs[i + 1].dep)
      }));

    const layoverNotes = rawLayovers.map((l) => {
      if (l.duration > 0 && l.airport) return `chờ ${dur(l.duration)} ở ${l.airport}`;
      if (l.duration > 0) return `chờ ${dur(l.duration)}`;
      return l.airport || '';
    }).filter(Boolean);

    const stopLabel = segs.length <= 1
      ? 'bay thẳng'
      : `${segs.length - 1} điểm dừng${layoverNotes.length ? ` (${layoverNotes.join(', ')})` : ''}`;

    const segDurSum = segs.reduce((acc, s) => acc + (typeof s.duration === 'number' ? s.duration : 0), 0);
    const layDurSum = rawLayovers.reduce((acc, l) => acc + (typeof l.duration === 'number' ? l.duration : 0), 0);
    const durMin = (typeof leg.duration === 'number' && leg.duration > 0)
      ? leg.duration
      : (segDurSum + layDurSum) || fallbackDur || 0;
    const meta = [dur(durMin), stopLabel].filter(Boolean).join(' · ');
    const route = first.from && last.to ? `${first.from}–${last.to}` : '';
    return { depDay, depTime, arrTime, depMin: hmToMin(depTime), durMin, stops: Math.max(0, segs.length - 1), timeHTML, meta, route };
  }

  /* ---------- kho lưu vé tự dán (localStorage) ---------- */
  function manualRouteKey(q) {
    if (!q || !IATA.test(q.origin) || !IATA.test(q.dest) || !validDay(q.depart)) return '';
    const retPart = q.tripMode === 'round' && validDay(q.ret) ? q.ret : 'oneway';
    return `${q.origin}-${q.dest}-${q.depart}-${retPart}`;
  }

  function loadManualStore() {
    try {
      const raw = localStorage.getItem(LS_MANUAL);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  }

  function saveManualStore(store) {
    try { localStorage.setItem(LS_MANUAL, JSON.stringify(store)); } catch { /* bỏ qua */ }
  }

  const serverManualCache = new Map();

  function mapServerManualItem(it, key, q) {
    return {
      id: it.id || `srv_${Math.random().toString(36).slice(2, 8)}`,
      source: 'manual',
      manualSource: it.source || 'Tự dán',
      sourceCode: it.source_code || '',
      label: it.label || '',
      agent: Boolean(it.agent),
      before_tax: Boolean(it.before_tax),
      baggage: it.baggage || '',
      self_transfer: Boolean(it.self_transfer),
      pastedAt: it.saved_at || '',
      fromServer: true,
      routeKey: key,
      airline: it.airline || 'Hãng chưa rõ',
      dep_time: it.dep_time || '',
      arr_time: it.arr_time || '',
      day_offset: Number(it.day_offset) || 0,
      duration: typeof it.duration === 'number' && it.duration > 0 ? it.duration : null,
      stops: typeof it.stops === 'number' ? it.stops : null,
      price: Math.round(Number(it.price)),
      link: it.link || sourceSearchUrl(it.source || 'Traveloka', q)
    };
  }

  function pairOneWayLegsToRoundTrip(outItems, retItems, key, q) {
    const outBySrc = new Map();
    const retBySrc = new Map();
    for (const it of outItems) {
      const sc = it.sourceCode || String(it.manualSource || '').toLowerCase();
      if (!outBySrc.has(sc)) outBySrc.set(sc, []);
      outBySrc.get(sc).push(it);
    }
    for (const it of retItems) {
      const sc = it.sourceCode || String(it.manualSource || '').toLowerCase();
      if (!retBySrc.has(sc)) retBySrc.set(sc, []);
      retBySrc.get(sc).push(it);
    }
    const paired = [];
    for (const [sc, outs] of outBySrc) {
      const rets = retBySrc.get(sc);
      if (!rets || !rets.length) continue;
      const bestRet = [...rets].sort((a, b) => a.price - b.price)[0];
      for (const o of outs.slice(0, 20)) {
        paired.push({
          ...o,
          id: `rt_${o.id}_${bestRet.id}`,
          routeKey: key,
          price: o.price + bestRet.price,
          before_tax: Boolean(o.before_tax || bestRet.before_tax),
          pastedAt: o.pastedAt >= bestRet.pastedAt ? o.pastedAt : bestRet.pastedAt,
          returnLeg: {
            airline: bestRet.airline,
            dep_time: bestRet.dep_time,
            arr_time: bestRet.arr_time,
            day_offset: bestRet.day_offset,
            duration: bestRet.duration,
            stops: bestRet.stops,
            price: bestRet.price
          },
          link: sourceSearchUrl(o.manualSource || 'Traveloka', q)
        });
      }
    }
    return paired;
  }

  async function fetchServerManualFor(q) {
    if (location.protocol === 'file:' || state.mode === 'noserver' || window.GhimApi.mode === 'cloud') return [];
    const key = manualRouteKey(q);
    if (!key) return [];
    const isRT = q.tripMode === 'round' && validDay(q.ret);
    try {
      if (!isRT) {
        const res = await getJSON('api/prices/manual', {
          origin: q.origin,
          destination: q.dest,
          depart: q.depart,
          oneway: '1'
        }, 8000);
        const list = Array.isArray(res && res.items) ? res.items : [];
        const mapped = list
          .filter((it) => it && typeof it.price === 'number' && it.price > 0)
          .map((it) => mapServerManualItem(it, key, q));
        serverManualCache.set(key, mapped);
        return mapped;
      }

      const [rtRes, outRes, retRes] = await Promise.allSettled([
        getJSON('api/prices/manual', { origin: q.origin, destination: q.dest, depart: q.depart, return: q.ret }, 8000),
        getJSON('api/prices/manual', { origin: q.origin, destination: q.dest, depart: q.depart, oneway: '1' }, 8000),
        getJSON('api/prices/manual', { origin: q.dest, destination: q.origin, depart: q.ret, oneway: '1' }, 8000)
      ]);
      const directRT = rtRes.status === 'fulfilled' && Array.isArray(rtRes.value && rtRes.value.items)
        ? rtRes.value.items.filter((it) => it && typeof it.price === 'number' && it.price > 0).map((it) => mapServerManualItem(it, key, q))
        : [];
      const outItems = outRes.status === 'fulfilled' && Array.isArray(outRes.value && outRes.value.items)
        ? outRes.value.items.filter((it) => it && typeof it.price === 'number' && it.price > 0).map((it) => mapServerManualItem(it, key, q))
        : [];
      const retItems = retRes.status === 'fulfilled' && Array.isArray(retRes.value && retRes.value.items)
        ? retRes.value.items.filter((it) => it && typeof it.price === 'number' && it.price > 0).map((it) => mapServerManualItem(it, key, q))
        : [];
      const paired = pairOneWayLegsToRoundTrip(outItems, retItems, key, q);
      const merged = [...paired, ...directRT];
      serverManualCache.set(key, merged);
      return merged;
    } catch {
      return serverManualCache.get(key) || [];
    }
  }

  function mergeManualTickets(q) {
    const key = manualRouteKey(q);
    const localList = getManualTicketsFor(q);
    const serverList = key ? (serverManualCache.get(key) || []) : [];
    const out = [];
    const seen = new Set();
    const sig = (t) => [
      String(t.manualSource || '').toLowerCase(),
      String(t.airline || '').toLowerCase().trim(),
      t.dep_time || '',
      t.arr_time || '',
      Math.round(Number(t.price) || 0)
    ].join('|');
    // Ưu tiên bản ghi từ máy chủ (có nhãn "lưu lúc ..."), sau đó gộp localStorage chưa có trên máy chủ
    for (const t of [...state.agentItems, ...serverList, ...localList]) {
      const s = sig(t);
      if (seen.has(s)) continue;
      seen.add(s);
      out.push(t);
    }
    return out;
  }

  function getManualTicketsFor(q) {
    const key = manualRouteKey(q);
    if (!key) return [];
    const store = loadManualStore();
    const list = Array.isArray(store[key]) ? store[key] : [];
    return list.filter((t) => t && typeof t.price === 'number' && t.price > 0).map((t) => ({
      ...t,
      source: 'manual',
      routeKey: key
    }));
  }

  function addManualTicketsFor(q, source, link, items) {
    const key = manualRouteKey(q);
    if (!key || !items.length) return [];
    const store = loadManualStore();
    const existing = Array.isArray(store[key]) ? store[key] : [];
    const pastedAt = new Date().toISOString();
    const added = items.map((it, idx) => ({
      id: `m_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      source: 'manual',
      manualSource: source,
      pastedAt,
      routeKey: key,
      airline: it.airline || 'Hãng chưa rõ',
      dep_time: it.dep_time || '',
      arr_time: it.arr_time || '',
      day_offset: Number(it.day_offset) || 0,
      duration: typeof it.duration === 'number' && it.duration > 0 ? it.duration : null,
      stops: typeof it.stops === 'number' ? it.stops : null,
      price: Math.round(Number(it.price)),
      link: link || sourceSearchUrl(source, q)
    }));
    store[key] = [...added, ...existing].slice(0, 60);
    saveManualStore(store);
    return added;
  }

  function removeManualTicket(key, id) {
    if (!key || !id) return;
    const store = loadManualStore();
    if (!Array.isArray(store[key])) return;
    store[key] = store[key].filter((t) => t.id !== id);
    if (!store[key].length) delete store[key];
    saveManualStore(store);
  }

  /* ---------- lọc & sắp xếp phía trình duyệt ---------- */
  function depSlotOf(min) {
    if (min === null || min === undefined) return '';
    if (min < 300) return 'night';
    if (min < 720) return 'morning';
    if (min < 1080) return 'afternoon';
    return 'evening';
  }

  function ticketDepMin(t) {
    if (t.source === 'manual') return hmToMin(t.dep_time);
    if (t.source === 'google') {
      const seg = t.legs && t.legs[0] && t.legs[0].segments && t.legs[0].segments[0];
      return seg ? hmToMin(hm(seg.dep)) : null;
    }
    return hmToMin(hm(t.departure_at));
  }

  function ticketDurMin(t) {
    if (t.source === 'manual') return typeof t.duration === 'number' && t.duration > 0 ? t.duration : null;
    if (t.source === 'google') {
      const info = t.legs && t.legs[0] ? formatGoogleLeg(t.legs[0], t.total_duration) : null;
      return info && info.durMin > 0 ? info.durMin : (t.total_duration || null);
    }
    return t.duration_to || t.duration || null;
  }

  function ticketStops(t) {
    if (t.source === 'manual') return typeof t.stops === 'number' ? t.stops : null;
    if (t.source === 'google') return typeof t.stops === 'number' ? t.stops : null;
    return typeof t.transfers === 'number' ? t.transfers : null;
  }

  function hasActiveFilters() {
    return state.filters.depSlots.size > 0 || state.filters.maxDur > 0 || state.filters.sort !== 'price';
  }

  function syncFilterUI() {
    for (const btn of el.depSlotBtns) {
      btn.setAttribute('aria-pressed', String(state.filters.depSlots.has(btn.dataset.depSlot)));
    }
    for (const btn of el.maxDurBtns) {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.maxDur) === state.filters.maxDur));
    }
    for (const btn of el.sortBtns) {
      btn.setAttribute('aria-pressed', String(btn.dataset.sort === state.filters.sort));
    }
    if (el.filterReset) el.filterReset.hidden = !hasActiveFilters();
  }

  function applyFiltersAndSort(tickets, directOnly) {
    const out = tickets.filter((t) => {
      if (directOnly) {
        const st = ticketStops(t);
        if (st !== null && st > 0) return false;
      }
      if (state.filters.depSlots.size > 0) {
        const dmVal = ticketDepMin(t);
        if (dmVal === null || !state.filters.depSlots.has(depSlotOf(dmVal))) return false;
      }
      if (state.filters.maxDur > 0) {
        const durVal = ticketDurMin(t);
        if (durVal === null || durVal > state.filters.maxDur) return false;
      }
      return true;
    });
    const mode = state.filters.sort;
    out.sort((a, b) => {
      if (mode === 'duration') {
        const da = ticketDurMin(a) ?? 1e9;
        const db = ticketDurMin(b) ?? 1e9;
        return da - db || a.price - b.price;
      }
      if (mode === 'depart') {
        const ta = ticketDepMin(a) ?? 1e9;
        const tb = ticketDepMin(b) ?? 1e9;
        return ta - tb || a.price - b.price;
      }
      return a.price - b.price;
    });
    return out;
  }

  function liveErrorLine(err) {
    if (!err) return '';
    if (err.status === 429) return 'Bạn đã tìm quá nhiều lần. Thử lại sau ít phút hoặc mở liên kết tìm kiếm đã điền sẵn.';
    if (err.kind === 'timeout' || err.status === 504) return 'Máy chủ phản hồi quá lâu. Thử lại sau hoặc mở liên kết tìm kiếm đã điền sẵn.';
    if (err.kind === 'unavailable' || err.kind === 'disabled') {
      return 'Nguồn Google Flights trực tiếp chưa chạy — đang hiển thị kết quả Aviasales.';
    }
    if (err.kind === 'timeout') {
      return 'Google Flights phản hồi quá lâu — đang hiển thị kết quả Aviasales.';
    }
    return 'Không lấy được giá trực tiếp từ Google Flights lúc này — đang hiển thị kết quả Aviasales.';
  }

  async function mapPool(items, concurrency, fn) {
    const out = new Array(items.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    });
    await Promise.all(workers);
    return out;
  }

  /* ---------- trạng thái hiển thị ---------- */
  function setBusy(on) {
    el.results.setAttribute('aria-busy', String(on));
    el.submit.disabled = on;
  }

  function renderLoadingSingle(q) {
    el.results.hidden = false;
    el.grid.hidden = false;
    el.multiRes.hidden = true;
    el.calWrap.hidden = false;
    el.listWrap.hidden = false;
    el.status.textContent = q.ret
      ? `Đang tìm vé ${q.origin} → ${q.dest}, ${dm(q.depart)} – ${dm(q.ret)}…`
      : `Đang tìm vé một chiều ${q.origin} → ${q.dest}, ngày ${dm(q.depart)}…`;
    el.best.innerHTML = '<div class="fl-skel fl-skel-best" aria-hidden="true"></div>';
    const n = q.flex ? FLEX * 2 + 1 : 7;
    el.cal.innerHTML = Array.from({ length: n }, () => '<li aria-hidden="true"><span class="fl-skel fl-skel-day"></span></li>').join('');
    el.calNote.textContent = '';
    el.list.innerHTML = Array.from({ length: 3 }, () => '<li aria-hidden="true"><span class="fl-skel fl-skel-row"></span></li>').join('');
  }

  function renderLoadingMulti(legs) {
    el.results.hidden = false;
    el.grid.hidden = true;
    el.multiRes.hidden = false;
    if (el.filterBar) el.filterBar.hidden = true;
    el.status.textContent = `Đang tìm giá cho ${legs.length} chặng bay…`;
    el.multiRes.innerHTML = `<div class="fl-skel fl-skel-best" aria-hidden="true"></div>
      <div class="fl-multi-legs">${legs.map(() => '<div class="fl-skel fl-skel-row" aria-hidden="true"></div>').join('')}</div>`;
  }

  function renderMessage(kind, text, retry) {
    el.results.hidden = false;
    el.grid.hidden = false;
    el.multiRes.hidden = true;
    el.calWrap.hidden = true;
    el.listWrap.hidden = true;
    el.status.textContent = text;
    el.best.innerHTML = `<div class="fl-msg fl-msg-${kind}">
        <p>${esc(text)}</p>
        ${retry ? '<button class="btn btn-ghost btn-sm" type="button" data-retry>Thử lại</button>' : ''}
      </div>`;
  }

  function errorText(err) {
    if (err.kind === 'network') return 'Không kết nối được máy chủ vé. Kiểm tra server.mjs còn chạy và mạng của bạn, rồi thử lại.';
    if (err.kind === 'timeout') return 'Máy chủ vé phản hồi quá lâu. Thử lại sau ít phút.';
    if (err.kind === 'upstream') return `Travelpayouts đang báo lỗi${err.body.status ? ` (mã ${err.body.status})` : ''}. Thử lại sau ít phút, hoặc dùng các nút so sánh bên trên.`;
    if (err.kind === 'bad_request') return err.body.message || 'Thông tin tìm kiếm chưa hợp lệ.';
    return 'Có lỗi khi tra giá. Thử lại sau ít phút.';
  }

  function loadBoolPref(key, fallback = true) {
    try {
      const v = localStorage.getItem(key);
      if (v === null) return fallback;
      return v === '1' || v === 'true';
    } catch { return fallback; }
  }

  function saveBoolPref(key, val) {
    try { localStorage.setItem(key, val ? '1' : '0'); } catch { /* bỏ qua */ }
  }

  /* ---------- tự cập nhật Traveloka & Vietjet qua Chrome ---------- */
  const AGENT_SRC_LABEL = { traveloka: 'Traveloka', vietjet: 'Vietjet' };

  function stopAgentPoll() {
    if (state.agentPollTimer) {
      clearTimeout(state.agentPollTimer);
      state.agentPollTimer = null;
    }
  }

  function renderAgentStatusLines(lines) {
    if (!el.agentStatus) return;
    if (!lines || !lines.length) {
      el.agentStatus.hidden = true;
      el.agentStatus.innerHTML = '';
      return;
    }
    el.agentStatus.hidden = false;
    el.agentStatus.innerHTML = lines.map((l) =>
      `<p class="fl-agent-line${l.kind ? ` is-${l.kind}` : ''}">${esc(l.text)}</p>`
    ).join('');
  }

  function formatAgentSourceStatus(source, jobs) {
    const label = AGENT_SRC_LABEL[source] || source;
    const ttl = state.agentTtl[source] || 60;
    const total = jobs.length;
    if (!total) return null;

    const runningIdx = jobs.findIndex((j) => j.status === 'running');
    const queuedIdx = jobs.findIndex((j) => j.status === 'queued');
    if (runningIdx !== -1 || queuedIdx !== -1) {
      const activeIdx = runningIdx !== -1 ? runningIdx : queuedIdx;
      const legNote = total > 1 ? `, chặng ${activeIdx + 1}/${total}` : '';
      return {
        kind: 'loading',
        text: `Đang cập nhật giá ${label} qua trình duyệt của bạn (${state.agentEngine === 'agy' ? 'Agy · Gemini' : 'Claude'}, khoảng 1–2 phút${legNote})…`
      };
    }

    const blocked = jobs.find((j) => j.status === 'blocked');
    if (blocked) {
      return { kind: 'warn', text: `${label} chặn truy cập — dùng nút dán giá` };
    }

    const allCached = jobs.every((j) => j.status === 'cached');
    if (allCached) {
      const latestAt = jobs.map((j) => j.updated_at).filter(Boolean).sort().pop() || '';
      const hhmm = fmtHM(latestAt) || 'gần đây';
      return {
        kind: 'ok',
        text: `Đã có giá ${label} cập nhật lúc ${hhmm} (dùng lại, chưa quá ${ttl} phút)`
      };
    }

    const doneJobs = jobs.filter((j) => j.status === 'done');
    if (doneJobs.length) {
      const latestAt = doneJobs.map((j) => j.updated_at).filter(Boolean).sort().pop() || '';
      const hhmm = fmtHM(latestAt) || fmtHM(new Date().toISOString());
      const count = doneJobs.reduce((acc, j) => acc + (Number(j.count) || 0), 0);
      const tokens = doneJobs.reduce((acc, j) => acc + (Number(j.tokens) || 0), 0);
      const cost = doneJobs.reduce((acc, j) => acc + (Number(j.cost_usd) || 0), 0);
      const unit = source === 'vietjet' ? 'hạng vé (chưa gồm thuế phí)' : 'chuyến';
      return {
        kind: 'ok',
        text: `${label}: cập nhật ${hhmm}, ${count} ${unit}, ${fmtTokens(tokens)} token${doneJobs.some((j) => j.engine === 'agy') ? '' : ` (~${fmtUsd(cost)})`}`
      };
    }

    const queueFull = jobs.find((j) => j.status === 'queue_full');
    if (queueFull) {
      return { kind: 'warn', text: `${label}: hàng đợi đang đầy, thử lại sau ít phút.` };
    }

    return { kind: 'err', text: `${label}: không cập nhật được lúc này — dùng nút dán giá` };
  }

  async function loadAgentRunsSummary() {
    if (!el.agentCost || !state.agentEnabled || location.protocol === 'file:' || state.mode === 'noserver') return;
    try {
      const res = await getJSON('api/traveloka/runs', {}, 6000);
      const t = res && res.today;
      if (!t || !t.runs) {
        el.agentCost.hidden = true;
        el.agentCost.textContent = '';
        return;
      }
      const parts = [];
      const tv = t.by_source && t.by_source.traveloka;
      const vj = t.by_source && t.by_source.vietjet;
      if (tv && tv.runs) parts.push(`${tv.runs} lượt Traveloka`);
      if (vj && vj.runs) parts.push(`${vj.runs} lượt Vietjet`);
      const label = parts.length ? parts.join(', ') : `${t.runs} lượt`;
      el.agentCost.textContent = `Hôm nay: ${label}, ${fmtTokens(t.tokens)} token${res.engine === 'agy' ? '' : `, ~${fmtUsd(t.cost_usd)}`}`;
      el.agentCost.hidden = false;
    } catch { /* bỏ qua */ }
  }

  async function triggerAgentRefresh({ trip, legs, seq, onUpdate }) {
    stopAgentPoll();
    if (!state.agentEnabled || location.protocol === 'file:' || state.mode === 'noserver') {
      renderAgentStatusLines([]);
      return;
    }
    const sources = [];
    if (el.autoTraveloka && el.autoTraveloka.checked) sources.push('traveloka');
    if (el.autoVietjet && el.autoVietjet.checked) sources.push('vietjet');
    if (!sources.length) {
      renderAgentStatusLines([]);
      return;
    }
    const cleanLegs = (legs || [])
      .filter((l) => l && IATA.test(l.origin) && IATA.test(l.destination) && validDay(l.date))
      .slice(0, 3);
    if (!cleanLegs.length) return;

    const initialLines = sources.map((s) => formatAgentSourceStatus(s, cleanLegs.map(() => ({ status: 'queued' }))));
    renderAgentStatusLines(initialLines.filter(Boolean));

    let res;
    try {
      const r = await fetch(window.GhimApi.url('api/traveloka/refresh'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ trip, legs: cleanLegs, sources }),
        signal: AbortSignal.timeout(10000)
      });
      res = await r.json();
      if (!r.ok || !res || !Array.isArray(res.jobs)) {
        renderAgentStatusLines([{ kind: 'err', text: (res && res.message) || 'Không khởi chạy được cập nhật qua Chrome.' }]);
        return;
      }
    } catch {
      renderAgentStatusLines([]);
      return;
    }

    if (seq !== state.seq) return;

    const jobMap = new Map();
    const orderIds = [];
    for (const j of res.jobs) {
      if (j.id) {
        jobMap.set(j.id, j);
        orderIds.push(j.id);
      } else {
        const fakeId = `na_${Math.random().toString(36).slice(2, 7)}`;
        jobMap.set(fakeId, j);
        orderIds.push(fakeId);
      }
    }

    const doneSeen = new Set();

    const paintJobs = () => {
      const list = orderIds.map((id) => jobMap.get(id)).filter(Boolean);
      const lines = [];
      for (const s of sources) {
        const sub = list.filter((j) => j.source === s);
        const line = formatAgentSourceStatus(s, sub);
        if (line) lines.push(line);
      }
      renderAgentStatusLines(lines);
    };

    paintJobs();

    const pendingIds = () => orderIds.filter((id) => {
      const j = jobMap.get(id);
      return j && j.id && (j.status === 'queued' || j.status === 'running');
    });

    const handleNewlyDone = async () => {
      let hadNewDone = false;
      for (const id of orderIds) {
        const j = jobMap.get(id);
        if (j && (j.status === 'done' || j.status === 'cached') && !doneSeen.has(id)) {
          doneSeen.add(id);
          if (j.status === 'done') hadNewDone = true;
        }
      }
      if (hadNewDone) {
        if (onUpdate) await onUpdate();
        window.dispatchEvent(new CustomEvent('ghim:prices-updated'));
        loadAgentRunsSummary();
      }
    };

    if (!pendingIds().length) {
      loadAgentRunsSummary();
      return;
    }

    const poll = async () => {
      if (seq !== state.seq) { stopAgentPoll(); return; }
      const ids = pendingIds();
      if (!ids.length) { stopAgentPoll(); return; }
      try {
        const st = await getJSON('api/traveloka/status', { ids: ids.join(',') }, 8000);
        if (seq !== state.seq) { stopAgentPoll(); return; }
        for (const j of (st && st.jobs) || []) {
          if (j && j.id && jobMap.has(j.id)) jobMap.set(j.id, j);
        }
        paintJobs();
        await handleNewlyDone();
      } catch { /* thử lại ở lượt sau */ }
      if (seq === state.seq && pendingIds().length) {
        state.agentPollTimer = setTimeout(poll, 5000);
      } else {
        stopAgentPoll();
      }
    };

    state.agentPollTimer = setTimeout(poll, 5000);
  }

  /* ---------- tìm kiếm khứ hồi / một chiều ---------- */
  async function searchSingle(opts = {}) {
    const q = readSingleForm();
    const bad = validateSingle(q);
    el.formMsg.textContent = bad ? bad.msg : '';
    if (bad) {
      if (bad.field.setInvalid) bad.field.setInvalid(true);
      else bad.field.setAttribute('aria-invalid', 'true');
      bad.field.focus();
      return;
    }
    for (const f of [el.origin, el.dest]) f.removeAttribute('aria-invalid');
    if (mainPicker) mainPicker.setInvalid(false);
    setInputPlace(el.origin, q.origin, q.originLabel);
    setInputPlace(el.dest, q.dest, q.destLabel);
    updateCompare();
    saveState();

    state.searched = true;
    state.agentItems = [];
    window.dispatchEvent(new CustomEvent('ghim:flight-search', { detail: {
      trip: q.tripMode === 'round' ? 'roundtrip' : 'oneway',
      legs: q.tripMode === 'round'
        ? [{ origin: q.origin, destination: q.dest, date: q.depart }, { origin: q.dest, destination: q.origin, date: q.ret }]
        : [{ origin: q.origin, destination: q.dest, date: q.depart }]
    } }));
    const isRT = q.tripMode === 'round';
    const nights = isRT ? dnum(q.ret) - dnum(q.depart) : 0;
    const range = q.flex
      ? Array.from({ length: FLEX * 2 + 1 }, (_, i) => addDays(q.depart, i - FLEX))
      : Array.from({ length: 31 }, (_, i) => addDays(q.depart.slice(0, 8) + '01', i)).filter((d) => d.slice(0, 7) === q.depart.slice(0, 7));
    const months = [...new Set(range.map((d) => d.slice(0, 7)))];
    const direct = String(q.direct);
    const seq = ++state.seq;
    setBusy(true);
    renderLoadingSingle(q);
    if (window.GhimApi.mode === 'cloud') {
      state.publicDoc ||= await window.GhimApi.publicPrices();
      const route = state.publicDoc?.routes?.find(r => r.origin === q.origin && r.destination === q.dest && r.depart === q.depart && (q.tripMode !== 'round' || r.return === q.ret));
      const groups = q.tripMode === 'round' ? ['outbound', 'inbound', 'roundtrip'] : ['outbound'];
      const published = groups.flatMap(k => route?.flights?.[k] || []).filter(f => /^(Traveloka|Vietjet)$/i.test(f.source || ''));
      let box = document.querySelector('#flPublishedCloud');
      if (!box) { box = document.createElement('div'); box.id = 'flPublishedCloud'; el.results.append(box); }
      box.hidden = !published.length;
      box.innerHTML = published.length ? `<h3>Giá đã đăng trên web</h3>${published.map(f => `<p>${esc(f.source)} · ${Number(f.price_vnd).toLocaleString('vi-VN')} đ${f.link ? ` · <a href="${esc(f.link)}" target="_blank" rel="noopener">Xem vé ↗</a>` : ''}</p>`).join('')}` : '';
    }
    setLiveStatus('hide');
    stopAgentPoll();
    if (!opts.userTriggered) renderAgentStatusLines([]);

    const avState = {
      done: !state.hasAviasales,
      exactTickets: [],
      info: { isMock: false, nearby: [] },
      error: null
    };
    const calState = {
      done: !(state.liveEnabled || state.hasAviasales),
      byDay: new Map(),
      source: null,
      calFailed: false,
      exactLength: true,
      isMock: false
    };
    const liveState = {
      done: !state.liveEnabled,
      tickets: [],
      returnOptions: [],
      error: null
    };

    const reconcile = () => {
      if (seq !== state.seq) return;
      // Khi chỉ có Aviasales và Aviasales lỗi, báo lỗi
      if (!state.liveEnabled && avState.done && avState.error) {
        renderMessage('error', errorText(avState.error), true);
        return;
      }
      // Khi cả hai nguồn đều xong và đều lỗi
      if (avState.done && liveState.done && avState.error && liveState.error) {
        renderMessage('error', errorText(avState.error), true);
        return;
      }
      const hasCalendar = calState.byDay.size > 0 || state.liveEnabled || (state.hasAviasales && !avState.error);
      renderSingle(q, nights, avState.exactTickets, liveState.tickets, calState.byDay, range, {
        ...avState.info,
        isMock: Boolean(avState.info.isMock || calState.isMock),
        calFailed: calState.calFailed,
        calSource: calState.source,
        calLoading: !calState.done,
        exactLength: calState.exactLength,
        hasCalendar,
        returnOptions: liveState.returnOptions,
        liveLoading: !liveState.done,
        liveError: liveState.error,
        hasAviasales: state.hasAviasales && !avState.error
      });
    };

    const tasks = [];

    // Luồng 0: đọc giá tự dán / nhập tay đã lưu trên máy chủ (data/price-history.json)
    tasks.push((async () => {
      await fetchServerManualFor(q);
      if (seq !== state.seq) return;
      reconcile();
    })());

    // Luồng lịch giá theo ngày: ưu tiên Google Flights (/api/live/dates), rơi về Aviasales
    if (state.liveEnabled || state.hasAviasales) {
      tasks.push((async () => {
        const calResults = await Promise.allSettled(
          months.map((month) => loadCalendarPrices(q.origin, q.dest, month, {
            round: isRT,
            duration: isRT ? nights : 0,
            direct: q.direct
          }))
        );
        if (seq !== state.seq) return;
        const okEntries = calResults
          .filter((r) => r.status === 'fulfilled' && r.value)
          .map((r) => r.value);
        const byDay = new Map();
        let exactLength = true;
        let isMock = false;
        let calSource = null;
        for (const entry of okEntries) {
          if (entry.exactLength === false) exactLength = false;
          if (entry.isMock) isMock = true;
          if (entry.source === 'google') calSource = 'google';
          else if (!calSource && entry.source) calSource = entry.source;
          if (entry.byDay instanceof Map) {
            for (const [day, item] of entry.byDay.entries()) {
              byDay.set(day, item);
            }
          }
        }
        calState.done = true;
        calState.byDay = byDay;
        calState.source = calSource;
        calState.exactLength = exactLength;
        calState.isMock = isMock;
        calState.calFailed = months.length > 0 && !okEntries.length;
        if (isMock) el.mock.hidden = false;
        reconcile();
      })());
    }

    // Luồng 1: Aviasales (gợi ý ngày gần nhất + đối chiếu giá)
    if (state.hasAviasales) {
      tasks.push((async () => {
        const dateParams = isRT
          ? { origin: q.origin, destination: q.dest, depart: q.depart, return: q.ret, direct }
          : { origin: q.origin, destination: q.dest, depart: q.depart, direct, oneway: '1' };

        let dates;
        try {
          dates = await getJSON('api/flights/dates', dateParams);
        } catch (err) {
          if (seq !== state.seq) return;
          if (err && err.kind === 'no_token') {
            state.hasAviasales = false;
            avState.done = true;
            if (!state.liveEnabled) { setBusy(false); setMode('notoken'); return; }
            reconcile();
            return;
          }
          avState.done = true;
          avState.error = err;
          setBusy(false);
          reconcile();
          return;
        }
        if (seq !== state.seq) return;

        const exactTickets = (dates.data || [])
          .filter((t) => typeof t.price === 'number')
          .map((t) => ({ ...t, source: 'aviasales' }));
        let nearby = [];
        if (!exactTickets.length) {
          try {
            const monthParams = isRT
              ? { origin: q.origin, destination: q.dest, depart: q.depart.slice(0, 7), return: q.ret.slice(0, 7), direct }
              : { origin: q.origin, destination: q.dest, depart: q.depart.slice(0, 7), direct, oneway: '1' };
            const monthRes = await getJSON('api/flights/dates', monthParams);
            if (seq !== state.seq) return;
            const today = todayISO();
            nearby = (monthRes.data || [])
              .filter((t) => {
                if (typeof t.price !== 'number') return false;
                const go = (t.departure_at || '').slice(0, 10);
                if (!validDay(go) || go < today) return false;
                if (isRT) {
                  const back = (t.return_at || '').slice(0, 10);
                  return validDay(back) && back >= go;
                }
                return true;
              })
              .map((t) => {
                const _go = t.departure_at.slice(0, 10);
                const _back = isRT ? t.return_at.slice(0, 10) : '';
                const _goDiff = dnum(_go) - dnum(q.depart);
                const _backDiff = isRT ? dnum(_back) - dnum(q.ret) : null;
                return {
                  ...t,
                  source: 'aviasales',
                  _go,
                  _back,
                  _goDiff,
                  _backDiff,
                  _diff: isRT ? Math.abs(_goDiff) + Math.abs(_backDiff) : Math.abs(_goDiff),
                  _diffLabel: diffLabel(_goDiff, _backDiff)
                };
              })
              .sort((a, b) => a._diff - b._diff || a.price - b.price);
          } catch (err) {
            if (seq !== state.seq) return;
            if (err && err.kind === 'no_token') { state.hasAviasales = false; }
          }
        }

        const isMock = Boolean(dates.mock);
        el.mock.hidden = !isMock && !calState.isMock;

        avState.done = true;
        avState.exactTickets = exactTickets;
        avState.info = { isMock, nearby };
        setBusy(false);
        reconcile();
      })());
    }

    // Luồng 2: Google Flights trực tiếp (không chặn hiển thị Aviasales)
    if (state.liveEnabled) {
      setLiveStatus('loading', 'Đang tìm giá trực tiếp trên Google Flights (có thể mất 5–15 giây)…');
      tasks.push((async () => {
        const legsParam = isRT
          ? `${q.origin}-${q.dest}-${q.depart},${q.dest}-${q.origin}-${q.ret}`
          : `${q.origin}-${q.dest}-${q.depart}`;
        try {
          const res = await getJSON('api/live/search', {
            trip: isRT ? 'round-trip' : 'one-way',
            legs: legsParam,
            direct: q.direct ? '1' : '0'
          }, 68000);
          if (seq !== state.seq) return;
          state.liveAvailable = true;
          const eng = res.engine || 'fli';
          liveState.tickets = (res.results || []).map((r) => normalizeLiveTicket(r, eng)).filter((t) => typeof t.price === 'number');
          liveState.returnOptions = (res.return_options || []).map((r) => normalizeLiveTicket(r, eng)).filter((t) => typeof t.price === 'number');
          liveState.done = true;
          const fbNote = eng === 'fast-flights' ? ' (dự phòng)' : '';
          setLiveStatus(
            'ok',
            liveState.tickets.length
              ? `Google Flights trực tiếp${fbNote}: ${liveState.tickets.length} vé đúng ngày${res.cached ? ' (đã lưu đệm)' : ''}.`
              : `Google Flights trực tiếp${fbNote} không có chuyến phù hợp cho đúng ngày này.`
          );
          setBusy(false);
          reconcile();
        } catch (err) {
          if (seq !== state.seq) return;
          liveState.done = true;
          liveState.error = err;
          setLiveStatus('err', liveErrorLine(err));
          if (!state.hasAviasales) setBusy(false);
          reconcile();
        }
      })());
    }

    // Luồng 3: Tự cập nhật Traveloka / Vietjet qua Chrome (chỉ khi người dùng bấm tìm hoặc đổi ngày)
    if (opts.userTriggered && state.agentEnabled) {
      const agentLegs = isRT
        ? [
          { origin: q.origin, destination: q.dest, date: q.depart },
          { origin: q.dest, destination: q.origin, date: q.ret }
        ]
        : [{ origin: q.origin, destination: q.dest, date: q.depart }];
      triggerAgentRefresh({
        trip: isRT ? 'roundtrip' : 'oneway',
        legs: agentLegs,
        seq,
        onUpdate: async () => {
          await fetchServerManualFor(q);
          if (seq === state.seq) reconcile();
        }
      });
    }

    await Promise.allSettled(tasks);
    if (seq === state.seq) setBusy(false);
  }

  /* ---------- tìm kiếm nhiều chặng ---------- */
  async function searchMulti(opts = {}) {
    const m = readMultiForm();
    const bad = validateMulti(m);
    el.formMsg.textContent = bad ? bad.msg : '';
    if (bad) {
      if (bad.field.setInvalid) bad.field.setInvalid(true);
      else bad.field.setAttribute('aria-invalid', 'true');
      bad.field.focus();
      return;
    }
    for (const l of m.legs) {
      l.oIn.removeAttribute('aria-invalid');
      l.dIn.removeAttribute('aria-invalid');
      if (legPickers[l.idx]) legPickers[l.idx].setInvalid(false);
      setInputPlace(l.oIn, l.origin, l.originLabel);
      setInputPlace(l.dIn, l.dest, l.destLabel);
    }
    updateCompare();
    saveState();

    state.searched = true;
    state.agentItems = [];
    state.lastSingle = null;
    window.dispatchEvent(new CustomEvent('ghim:flight-search', { detail: {
      trip: 'multicity', legs: m.legs.map((leg) => ({ origin: leg.origin, destination: leg.dest, date: leg.depart }))
    } }));
    const seq = ++state.seq;
    const direct = String(m.direct);
    const today = todayISO();
    setBusy(true);
    renderLoadingMulti(m.legs);
    setLiveStatus('hide');
    stopAgentPoll();
    if (!opts.userTriggered) renderAgentStatusLines([]);

    let avDone = !state.hasAviasales;
    let isMock = false;
    let avResults = m.legs.map((leg) => ({ leg, ticket: null, nearby: false, diff: 0, error: null }));
    const liveMulti = { done: !state.liveEnabled, tickets: [], error: null };

    const reconcile = () => {
      if (seq !== state.seq) return;
      renderMulti(avResults, liveMulti, m, isMock, !avDone);
    };

    const tasks = [];

    if (state.hasAviasales) {
      tasks.push((async () => {
        let noToken = false;
        const results = await mapPool(m.legs, 2, async (leg) => {
          try {
            const res = await getJSON('api/flights/dates', {
              origin: leg.origin,
              destination: leg.dest,
              depart: leg.depart,
              direct,
              oneway: '1'
            });
            if (res.mock) isMock = true;
            const exact = (res.data || [])
              .filter((t) => typeof t.price === 'number')
              .map((t) => ({ ...t, source: 'aviasales' }))
              .sort((a, b) => a.price - b.price);
            if (exact.length) return { leg, ticket: exact[0], nearby: false, diff: 0, error: null };

            const mRes = await getJSON('api/flights/dates', {
              origin: leg.origin,
              destination: leg.dest,
              depart: leg.depart.slice(0, 7),
              direct,
              oneway: '1'
            });
            if (mRes.mock) isMock = true;
            const candidates = (mRes.data || [])
              .filter((t) => {
                if (typeof t.price !== 'number') return false;
                const go = (t.departure_at || '').slice(0, 10);
                return validDay(go) && go >= today;
              })
              .map((t) => {
                const _go = t.departure_at.slice(0, 10);
                const _goDiff = dnum(_go) - dnum(leg.depart);
                return { ...t, source: 'aviasales', _go, _goDiff, _abs: Math.abs(_goDiff) };
              })
              .sort((a, b) => a._abs - b._abs || a.price - b.price);

            if (candidates.length) {
              return { leg, ticket: candidates[0], nearby: true, diff: candidates[0]._goDiff, error: null };
            }
            return { leg, ticket: null, nearby: false, diff: 0, error: null };
          } catch (err) {
            if (err && err.kind === 'no_token') noToken = true;
            return { leg, ticket: null, nearby: false, diff: 0, error: err };
          }
        });

        if (seq !== state.seq) return;
        avDone = true;
        if (noToken) {
          state.hasAviasales = false;
          if (!state.liveEnabled) { setBusy(false); setMode('notoken'); return; }
        }
        avResults = results;
        el.mock.hidden = !isMock;
        setBusy(false);
        reconcile();
      })());
    }

    if (state.liveEnabled) {
      setLiveStatus('loading', 'Đang tìm vé nhiều chặng trực tiếp trên Google Flights (có thể mất 5–15 giây)…');
      tasks.push((async () => {
        const legsParam = m.legs.map((l) => `${l.origin}-${l.dest}-${l.depart}`).join(',');
        try {
          const res = await getJSON('api/live/search', {
            trip: 'multi-city',
            legs: legsParam,
            direct: m.direct ? '1' : '0'
          }, 42000);
          if (seq !== state.seq) return;
          state.liveAvailable = true;
          const eng = res.engine || 'fli';
          liveMulti.tickets = (res.results || []).map((r) => normalizeLiveTicket(r, eng)).filter((t) => typeof t.price === 'number');
          liveMulti.done = true;
          const fbNote = eng === 'fast-flights' ? ' · dự phòng' : '';
          setLiveStatus(
            'ok',
            liveMulti.tickets.length
              ? `Google Flights (nhiều chặng${fbNote}): tìm thấy ${liveMulti.tickets.length} lựa chọn${res.cached ? ' (đã lưu đệm)' : ''}.`
              : `Google Flights${fbNote} không trả về vé nhiều chặng cho hành trình này.`
          );
          setBusy(false);
          reconcile();
        } catch (err) {
          if (seq !== state.seq) return;
          liveMulti.done = true;
          liveMulti.error = err;
          setLiveStatus('err', liveErrorLine(err));
          if (!state.hasAviasales) setBusy(false);
          reconcile();
        }
      })());
    }

    if (opts.userTriggered && state.agentEnabled) {
      const agentLegs = m.legs.slice(0, 3).map((l) => ({
        origin: l.origin,
        destination: l.dest,
        date: l.depart
      }));
      triggerAgentRefresh({
        trip: 'multi',
        legs: agentLegs,
        seq
      });
    }

    await Promise.allSettled(tasks);
    if (seq === state.seq) setBusy(false);
  }

  function renderMulti(results, liveMulti, m, isMock, avLoading) {
    el.results.hidden = false;
    el.grid.hidden = true;
    el.multiRes.hidden = false;
    if (el.filterBar) el.filterBar.hidden = true;

    const direct = m.direct;
    const priced = results.filter((r) => r.ticket && typeof r.ticket.price === 'number');
    const avTotal = priced.reduce((sum, r) => sum + r.ticket.price, 0);
    const hasNearby = priced.some((r) => r.nearby);
    const missing = results.length - priced.length;
    const avComplete = priced.length === results.length && results.length > 0;

    const liveTickets = (liveMulti && liveMulti.tickets) || [];
    const liveBest = liveTickets[0] || null;

    // Xác định phương án rẻ nhất để hiển thị trên thẻ chính
    const useGoogleBest = Boolean(liveBest && (!avComplete || liveBest.price <= avTotal));

    if (liveBest && avComplete) {
      const winner = liveBest.price <= avTotal ? `Google Flights (${fmtPrice(liveBest.price)})` : `tổng vé một chiều Aviasales (${fmtPrice(avTotal)})`;
      el.status.textContent = `Đã đối chiếu ${results.length} chặng: rẻ nhất là ${winner}.`;
    } else if (liveBest) {
      el.status.textContent = `Google Flights tìm thấy vé nhiều chặng từ ${fmtPrice(liveBest.price)} cho ${results.length} chặng.`;
    } else if (priced.length) {
      el.status.textContent = `Tìm thấy giá một chiều cho ${priced.length}/${results.length} chặng, tổng rẻ nhất ${fmtPrice(avTotal)}.`;
    } else if (avLoading || (liveMulti && !liveMulti.done)) {
      el.status.textContent = `Đang tìm giá cho ${results.length} chặng bay…`;
    } else {
      el.status.textContent = `Chưa tìm thấy dữ liệu giá cho ${results.length} chặng này.`;
    }

    let summaryHTML = '';
    if (useGoogleBest) {
      const gLeg = formatGoogleLeg(liveBest.legs[0], liveBest.total_duration);
      const cmpNote = avComplete
        ? `So sánh: tổng ${results.length} chặng một chiều (Aviasales) là ${fmtPrice(avTotal)} (${liveBest.price < avTotal ? `đắt hơn ${fmtPrice(avTotal - liveBest.price)}` : 'bằng giá'}).`
        : priced.length
          ? `Tham khảo: tổng ${priced.length}/${results.length} chặng một chiều (Aviasales) đang là ${fmtPrice(avTotal)}.`
          : '';
      summaryHTML = `<article class="fl-best-card" aria-labelledby="flMultiSumLabel">
        <p class="fl-best-label" id="flMultiSumLabel">Rẻ nhất tìm thấy ${sourceBadge('google')}</p>
        <p class="fl-price num">${esc(fmtPrice(liveBest.price))}</p>
        <p class="fl-price-note">Vé nhiều chặng mua chung (${results.length} chặng), 1 người lớn</p>
        <p class="fl-airline">${icon('i-plane')}<span>${esc(ticketAirline(liveBest))}</span></p>
        ${gLeg ? `<dl class="fl-legs"><div class="fl-leg"><dt>Chặng 1 (${esc(gLeg.route || `${m.legs[0].origin}–${m.legs[0].dest}`)})</dt><dd><strong class="num">${gLeg.timeHTML}</strong>${gLeg.meta ? `<span>${esc(gLeg.meta)}</span>` : ''}</dd></div></dl>` : ''}
        ${cmpNote ? `<p class="fl-multi-compare">${esc(cmpNote)}</p>` : ''}
        <div class="fl-best-actions">
          <a class="btn btn-primary" href="${esc(liveBest.link)}" target="_blank" rel="noopener">${icon('i-external')}<span>Xem và đặt</span></a>
        </div>
      </article>`;
    } else {
      const cmpNote = liveBest
        ? `So sánh: vé nhiều chặng mua chung (Google Flights) từ ${fmtPrice(liveBest.price)} (${liveBest.price > avTotal ? `đắt hơn ${fmtPrice(liveBest.price - avTotal)}` : 'bằng giá'}).`
        : '';
      summaryHTML = `<article class="fl-best-card" aria-labelledby="flMultiSumLabel">
        <p class="fl-best-label" id="flMultiSumLabel">${avComplete ? 'Rẻ nhất tìm thấy' : `Tổng các chặng một chiều (${priced.length}/${results.length} chặng)`} ${priced.length ? sourceBadge('aviasales') : ''}${isMock ? ' <span class="fl-badge">dữ liệu mẫu</span>' : ''}</p>
        <p class="fl-price num">${priced.length ? esc(fmtPrice(avTotal)) : '—'}</p>
        <p class="fl-price-note">Tổng các vé một chiều riêng lẻ, có thể khác giá vé nhiều chặng mua chung.</p>
        ${cmpNote ? `<p class="fl-multi-compare">${esc(cmpNote)}</p>` : ''}
        ${liveBest ? `<div class="fl-best-actions"><a class="btn btn-ghost" href="${esc(liveBest.link)}" target="_blank" rel="noopener">${icon('i-external')}<span>Xem vé gộp trên Google Flights</span></a></div>` : ''}
        ${missing && !avLoading ? `<p class="fl-alt">${icon('i-pin')}<span>Còn ${missing} chặng chưa có giá trên Aviasales; thử kiểm tra trực tiếp trên Google Flights, Skyscanner hoặc Kayak ở từng chặng.</span></p>` : ''}
        ${hasNearby ? `<p class="fl-alt">${icon('i-pin')}<span>Có chặng dùng ngày gần nhất có dữ liệu giá trong cùng tháng.</span></p>` : ''}
      </article>`;
    }

    const googleListHTML = liveTickets.length > 1
      ? `<div class="fl-multi-group">
          <h3 class="fl-h3">Các lựa chọn nhiều chặng khác (Google Flights)</h3>
          <ol class="fl-list">${liveTickets.slice(1, 6).map(itemHTML).join('')}</ol>
        </div>`
      : '';

    const legsHTML = results.map((r, i) => {
      const { leg, ticket, nearby, diff, error } = r;
      const cmp = legCompareUrls(leg.origin, leg.dest, leg.depart, '', direct);
      let bodyHTML = '';
      if (avLoading) {
        bodyHTML = '<div class="fl-skel fl-skel-row" aria-hidden="true"></div>';
      } else if (error) {
        bodyHTML = `<p class="fl-mleg-miss">${esc(errorText(error))}</p>`;
      } else if (!ticket) {
        bodyHTML = `<p class="fl-mleg-miss">Chưa có giá một chiều trên Aviasales trong tháng ${Number(leg.depart.slice(5, 7))}/${leg.depart.slice(0, 4)}.</p>`;
      } else {
        const go = (ticket.departure_at || '').slice(0, 10);
        const meta = [hm(ticket.departure_at), dur(ticket.duration_to || ticket.duration), stopsText(ticket.transfers)].filter(Boolean).join(' · ');
        bodyHTML = `<div class="fl-mleg-body">
          <div class="fl-mleg-meta">
            <div class="fl-item-head">
              <p class="fl-mleg-price num">${esc(fmtPrice(ticket.price))}</p>
              ${sourceBadge(ticket.source || 'aviasales')}
            </div>
            <p>${esc(airlineName(ticket.airline))}${ticket.flight_number ? ` <span class="num fl-mleg-sub">${esc(flightNo(ticket))}</span>` : ''}</p>
            ${meta ? `<p class="fl-mleg-sub num">${esc(meta)}</p>` : ''}
            ${nearby ? `<p class="fl-mleg-near">Chưa có vé ngày ${dm(leg.depart)} · Gần nhất: ${wd(go)} ${dm(go)} (${esc(oneDiff(diff))})</p>` : ''}
          </div>
          <a class="btn btn-primary btn-sm" href="${esc(ticket.link)}" target="_blank" rel="noopener">${icon('i-external')}<span>Xem và đặt</span></a>
        </div>`;
      }

      return `<article class="fl-mleg">
        <div class="fl-mleg-head">
          <h3 class="fl-mleg-route">Chặng ${i + 1}: ${esc(leg.origin)} → ${esc(leg.dest)}</h3>
          <span class="fl-mleg-date num">${wd(leg.depart)}, ${dm(leg.depart)}/${leg.depart.slice(0, 4)}</span>
        </div>
        <p class="fl-mleg-sub">${esc(leg.originLabel)} → ${esc(leg.destLabel)}</p>
        ${bodyHTML}
        <div class="fl-mleg-foot">
          <span class="fl-mleg-cmp-label">So sánh chặng ${i + 1}:</span>
          <div class="fl-mleg-cmp">
            <a href="${esc(cmp.google)}" target="_blank" rel="noopener">Google Flights</a>
            <a href="${esc(cmp.sky)}" target="_blank" rel="noopener">Skyscanner</a>
            <a href="${esc(cmp.kayak)}" target="_blank" rel="noopener">Kayak</a>
          </div>
        </div>
      </article>`;
    }).join('');

    el.multiRes.innerHTML = `${summaryHTML}<div class="fl-multi-legs">${googleListHTML}${legsHTML}</div>`;
  }

  /* ---------- hiển thị kết quả khứ hồi / một chiều ---------- */
  function rerenderLastSingle() {
    if (!state.lastSingle) return;
    const s = state.lastSingle;
    renderSingle(
      { ...s.q, direct: el.direct.checked },
      s.nights,
      s.avTickets,
      s.liveTickets,
      s.byDay,
      s.range,
      s.info
    );
  }

  function renderSingle(q, nights, avTickets, liveTickets, byDay, range, info) {
    state.lastSingle = { q, nights, avTickets, liveTickets, byDay, range, info };
    const isRT = q.tripMode === 'round';
    const avSorted = (avTickets || []).filter((t) => typeof t.price === 'number').sort((a, b) => a.price - b.price);
    const liveSorted = (liveTickets || []).filter((t) => typeof t.price === 'number').sort((a, b) => a.price - b.price);
    const manualTickets = mergeManualTickets(q);
    const allExact = [...liveSorted, ...avSorted, ...manualTickets];
    const combined = applyFiltersAndSort(allExact, Boolean(q.direct));
    const nearby = info.nearby || [];
    const returnOptions = info.returnOptions || [];

    el.results.hidden = false;
    el.grid.hidden = false;
    el.multiRes.hidden = true;
    if (el.filterBar) el.filterBar.hidden = !allExact.length;
    syncFilterUI();

    const otherMin = (winner) => {
      if (!winner) return null;
      const others = combined.filter((t) => sourceName(t) !== sourceName(winner)).sort((a, b) => a.price - b.price);
      if (!others.length) return null;
      return { source: sourceName(others[0]), price: others[0].price };
    };

    if (!allExact.length && nearby.length) {
      const top = nearby[0];
      const rest = nearby.slice(1, 10);
      el.best.innerHTML = bestHTML(top, q, null, info.isMock, true, null, returnOptions);
      el.listTitle.textContent = isRT ? 'Các vé khứ hồi gần ngày chọn (Aviasales)' : 'Các vé một chiều gần ngày chọn (Aviasales)';
      el.listWrap.hidden = false;
      el.list.innerHTML = rest.length
        ? rest.map(itemHTML).join('')
        : '<li class="fl-empty">Không có vé nào khác trong tháng này.</li>';
      el.status.textContent = isRT
        ? `Chưa có vé đúng ngày ${dm(q.depart)} – ${dm(q.ret)}. Gần nhất (Aviasales): ${dm(top._go)} – ${dm(top._back)}, ${fmtPrice(top.price)} (${top._diffLabel.toLowerCase()}).`
        : `Chưa có vé đúng ngày ${dm(q.depart)}. Gần nhất (Aviasales): ${dm(top._go)}, ${fmtPrice(top.price)} (${top._diffLabel.toLowerCase()}).`;
      el.calWrap.hidden = !info.hasCalendar;
      if (info.hasCalendar) renderCalendar(q, nights, byDay, range, info);
      return;
    }

    if (allExact.length && !combined.length) {
      el.listWrap.hidden = true;
      el.calWrap.hidden = !info.hasCalendar;
      el.status.textContent = `Không có chuyến nào trong ${allExact.length} vé khớp bộ lọc hiện tại.`;
      el.best.innerHTML = `<div class="fl-msg fl-msg-empty">
        <p><strong>Không có chuyến nào khớp bộ lọc hiện tại.</strong></p>
        <p>Đang có ${allExact.length} vé cho tuyến này. Thử nới lỏng giờ cất cánh, thời gian bay hoặc bỏ “Chỉ bay thẳng”.</p>
        <button class="btn btn-ghost btn-sm" type="button" data-clear-filters>Xoá bộ lọc</button>
      </div>`;
      if (info.hasCalendar) renderCalendar(q, nights, byDay, range, info);
      return;
    }

    el.listTitle.textContent = 'Các vé khác';
    // Thẻ "Rẻ nhất tìm thấy" ưu tiên vé đã gồm thuế phí để không để giá chưa thuế (Vietjet) gây hiểu lầm
    const taxInclusive = combined.filter((t) => !t.before_tax);
    const beforeTaxList = combined.filter((t) => t.before_tax).sort((a, b) => a.price - b.price);
    const cheapestFiltered = taxInclusive.length
      ? [...taxInclusive].sort((a, b) => a.price - b.price)[0]
      : (beforeTaxList[0] || null);
    const vjBeforeTaxBest = taxInclusive.length && beforeTaxList.length ? beforeTaxList[0] : null;
    let alt = null;
    if (q.flex && info.hasCalendar && !hasActiveFilters()) {
      for (const d of range) {
        const t = byDay.get(d);
        if (!t || d === q.depart || d < todayISO()) continue;
        if ((!cheapestFiltered || t.price < cheapestFiltered.price) && (!alt || t.price < alt.price)) alt = t;
      }
    }
    const top = alt || cheapestFiltered;

    if (!top) {
      el.calWrap.hidden = !info.hasCalendar;
      el.listWrap.hidden = true;
      const dateSpan = isRT ? `${dm(q.depart)} – ${dm(q.ret)}` : dm(q.depart);
      if (info.liveLoading) {
        el.status.textContent = `Aviasales chưa có vé ngày ${dateSpan}; đang chờ Google Flights trực tiếp…`;
        el.best.innerHTML = '<div class="fl-skel fl-skel-best" aria-hidden="true"></div>';
      } else {
        const msg = `Chưa có giá cho ${q.origin} → ${q.dest} ngày ${dateSpan}.`;
        const tips = [q.direct ? 'bỏ “chỉ bay thẳng”' : '', q.flex ? '' : 'bật “linh hoạt ±3 ngày”', info.hasCalendar ? 'chọn ngày khác trong lịch giá' : '', 'dùng các nút so sánh hoặc dán giá từ Traveloka/Vietjet'].filter(Boolean);
        el.status.textContent = msg;
        el.best.innerHTML = `<div class="fl-msg fl-msg-empty"><p><strong>${esc(msg)}</strong></p><p>Thử ${esc(tips.join(', '))}.</p></div>`;
      }
    } else {
      el.best.innerHTML = bestHTML(top, q, alt, info.isMock, false, alt ? null : otherMin(top), returnOptions, vjBeforeTaxBest);
      const rest = combined.filter((t) => t !== top);
      el.listWrap.hidden = false;
      el.list.innerHTML = rest.length
        ? rest.map(itemHTML).join('')
        : '<li class="fl-empty">Không có vé nào khác khớp điều kiện hiện tại.</li>';
      const dateSpan = isRT ? `${dm(q.depart)} – ${dm(q.ret)}` : dm(q.depart);
      const filterNote = combined.length !== allExact.length ? ` (đang lọc ${combined.length}/${allExact.length})` : '';
      const altSrc = alt && alt.source === 'google' ? 'Google Flights' : 'Aviasales';
      el.status.textContent = combined.length
        ? `Tìm thấy ${combined.length} vé${filterNote} cho ${q.origin} → ${q.dest} ngày ${dateSpan}, rẻ nhất ${fmtPrice(cheapestFiltered.price)} (${sourceName(cheapestFiltered)}).${alt ? ` Đi ngày ${dm(alt.date)} rẻ hơn: ${fmtPrice(alt.price)}.` : ''}`
        : `Chưa có vé đúng ngày ${dm(q.depart)}. Ngày ${dm(alt.date)} có giá ${fmtPrice(alt.price)} (${altSrc}).`;
      el.calWrap.hidden = !info.hasCalendar;
    }
    if (info.hasCalendar) renderCalendar(q, nights, byDay, range, info);
  }

  function legHTML(label, at, durMin, stops) {
    const day = (at || '').slice(0, 10);
    if (!validDay(day)) return '';
    const meta = [dur(durMin), stopsText(stops)].filter(Boolean).join(' · ');
    return `<div class="fl-leg"><dt>${label}</dt><dd><strong class="num">${wd(day)}, ${dm(day)}${hm(at) ? ` · ${hm(at)}` : ''}</strong>${meta ? `<span>${esc(meta)}</span>` : ''}</dd></div>`;
  }

  function manualLegsHTML(t, q) {
    const plusHTML = t.day_offset > 0 ? `<sup class="fl-day-plus">+${t.day_offset}</sup>` : '';
    const timeStr = t.dep_time && t.arr_time ? `${t.dep_time} – ${t.arr_time}${plusHTML}` : (t.dep_time || '');
    const dayPrefix = validDay(q.depart) ? `${wd(q.depart)}, ${dm(q.depart)}${timeStr ? ' · ' : ''}` : '';
    const meta = [dur(t.duration), stopsText(t.stops)].filter(Boolean).join(' · ');
    const parts = [
      `<div class="fl-leg"><dt>Chiều đi (${esc(q.origin)}–${esc(q.dest)})</dt><dd><strong class="num">${dayPrefix}${timeStr}</strong>${meta ? `<span>${esc(meta)}</span>` : ''}</dd></div>`
    ];
    if (q.tripMode === 'round' && validDay(q.ret)) {
      if (t.returnLeg) {
        const rl = t.returnLeg;
        const rPlus = rl.day_offset > 0 ? `<sup class="fl-day-plus">+${rl.day_offset}</sup>` : '';
        const rTime = rl.dep_time && rl.arr_time ? `${rl.dep_time} – ${rl.arr_time}${rPlus}` : (rl.dep_time || '');
        const rMeta = [dur(rl.duration), stopsText(rl.stops)].filter(Boolean).join(' · ');
        parts.push(`<div class="fl-leg"><dt>Chiều về (${esc(q.dest)}–${esc(q.origin)})</dt><dd><strong class="num">${wd(q.ret)}, ${dm(q.ret)}${rTime ? ` · ${rTime}` : ''}</strong>${rMeta ? `<span>${esc(rMeta)}</span>` : ''}</dd></div>`);
      } else {
        parts.push(`<div class="fl-leg"><dt>Chiều về</dt><dd><strong class="num">${wd(q.ret)}, ${dm(q.ret)}</strong><span>Kiểm tra giờ về trên ${esc(t.manualSource || 'trang đặt vé')}</span></dd></div>`);
      }
    }
    return parts.join('');
  }

  function returnOptionsHTML(returnOptions, q) {
    const opts = (returnOptions || []).slice(0, 3);
    if (!opts.length) return '';
    const items = opts.map((r) => {
      const info = r.legs && r.legs[0] ? formatGoogleLeg(r.legs[0], r.total_duration) : null;
      const timeStr = info ? info.timeHTML : '';
      const meta = [ticketAirline(r), info ? info.meta : [dur(r.total_duration), stopsText(r.stops)].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
      return `<li class="fl-ret-item">
        <div class="fl-ret-item-main">
          <span class="fl-ret-item-time num">${timeStr || `${wd(q.ret)}, ${dm(q.ret)}`}</span>
          <span class="fl-ret-item-meta">${esc(meta)}</span>
        </div>
        <span class="fl-ret-item-price num">${esc(shortPrice(r.price))}/chiều</span>
      </li>`;
    }).join('');
    return `<div class="fl-ret-box">
      <p class="fl-ret-title">Chiều về gợi ý (${wd(q.ret)}, ${dm(q.ret)} · ${esc(q.dest)}–${esc(q.origin)})</p>
      <ul class="fl-ret-list">${items}</ul>
      <p class="fl-ret-caveat">Giá một chiều tham khảo — giá khứ hồi thật có thể khác khi chọn giờ về trên Google Flights.</p>
    </div>`;
  }

  function googleLegsHTML(t, q, returnOptions) {
    const isRT = q.tripMode === 'round';
    const parts = [];
    const legs = Array.isArray(t.legs) ? t.legs : [];
    legs.forEach((leg, idx) => {
      const info = formatGoogleLeg(leg, idx === 0 ? t.total_duration : 0);
      if (!info) return;
      const dtLabel = idx === 0 ? 'Chiều đi' : idx === 1 && isRT ? 'Chiều về' : `Chặng ${idx + 1}`;
      const dayPrefix = validDay(info.depDay) ? `${wd(info.depDay)}, ${dm(info.depDay)} · ` : '';
      parts.push(`<div class="fl-leg"><dt>${dtLabel}${info.route ? ` (${esc(info.route)})` : ''}</dt><dd><strong class="num">${dayPrefix}${info.timeHTML}</strong>${info.meta ? `<span>${esc(info.meta)}</span>` : ''}</dd></div>`);
    });
    if (isRT && legs.length < 2 && validDay(q.ret) && !(returnOptions && returnOptions.length)) {
      parts.push(`<div class="fl-leg"><dt>Chiều về</dt><dd><strong class="num">${wd(q.ret)}, ${dm(q.ret)}</strong><span>Chọn giờ về trên Google Flights</span></dd></div>`);
    }
    return parts.join('');
  }

  function bestHTML(t, q, alt, isMock, isNearby, otherSource, returnOptions, vjBeforeTaxBest) {
    const isGoogle = t.source === 'google';
    const isManual = t.source === 'manual';
    const isRT = isGoogle || isManual ? q.tripMode === 'round' : validDay((t.return_at || '').slice(0, 10));
    const shift = alt ? dnum(alt.date) - dnum(q.depart) : 0;
    const reqSpan = q.ret ? `${dm(q.depart)} – ${dm(q.ret)}` : dm(q.depart);
    const altNote = isNearby
      ? `<p class="fl-alt">${icon('i-pin')}<span>Chưa có vé đúng ngày ${reqSpan}. ${esc(t._diffLabel)}.</span></p>`
      : alt
        ? `<p class="fl-alt">${icon('i-pin')}<span>Đi ${wd(alt.date)} ${dm(alt.date)} (${shift > 0 ? 'muộn' : 'sớm'} ${Math.abs(shift)} ngày) rẻ hơn ngày bạn chọn.</span></p>`
        : otherSource
          ? `<p class="fl-alt">${icon('i-pin')}<span>Rẻ nhất trên ${esc(sourceName(t))} · ${esc(otherSource.source)} từ ${esc(fmtPrice(otherSource.price))}.</span></p>`
          : '';
    const pickBtn = isNearby
      ? (t._back
        ? `<button class="btn btn-ghost" type="button" data-date="${esc(t._go)}" data-return="${esc(t._back)}">Chọn ngày ${esc(dm(t._go))} – ${esc(dm(t._back))}</button>`
        : `<button class="btn btn-ghost" type="button" data-date="${esc(t._go)}">Chọn ngày ${esc(dm(t._go))}</button>`)
      : alt
        ? `<button class="btn btn-ghost" type="button" data-date="${esc(alt.date)}">Chọn ngày ${esc(dm(alt.date))}</button>`
        : '';
    const label = isNearby ? 'Gần ngày bạn chọn nhất' : 'Rẻ nhất tìm thấy';
    const legsMarkup = isGoogle
      ? googleLegsHTML(t, q, returnOptions)
      : isManual
        ? manualLegsHTML(t, q)
        : `${legHTML('Chiều đi', t.departure_at, t.duration_to || t.duration, t.transfers)}${legHTML('Chiều về', t.return_at, t.duration_back, t.return_transfers)}`;
    const retBox = isGoogle && isRT && (!t.legs || t.legs.length < 2) && validDay(q.ret)
      ? returnOptionsHTML(returnOptions, q)
      : '';
    const taxTag = t.before_tax ? ' <span class="fl-tax-tag">chưa gồm thuế phí</span>' : '';
    const vjLine = vjBeforeTaxBest
      ? `<p class="fl-vj-note">Vietjet${/eco/i.test(vjBeforeTaxBest.airline || '') ? ' Eco' : ''} từ <strong class="num">${esc(fmtPrice(vjBeforeTaxBest.price))}</strong> + thuế phí</p>`
      : '';
    return `<article class="fl-best-card" aria-labelledby="flBestLabel">
        <p class="fl-best-label" id="flBestLabel">${label} ${sourceBadge(t)}${taxTag}${!isGoogle && !isManual && isMock ? ' <span class="fl-badge">dữ liệu mẫu</span>' : ''}</p>
        <p class="fl-price num">${esc(fmtPrice(t.price))}</p>
        <p class="fl-price-note">${esc(q.origin)} → ${esc(q.dest)} · ${isRT ? 'Khứ hồi' : 'Một chiều'}, 1 người lớn${t.before_tax ? ' (chưa gồm thuế phí)' : ''}</p>
        <p class="fl-airline">${icon('i-plane')}<span>${esc(ticketAirline(t))}</span>${!isGoogle && !isManual && t.flight_number ? `<span class="fl-fno num">${esc(flightNo(t))}</span>` : ''}</p>
        <dl class="fl-legs">${legsMarkup}</dl>
        ${retBox}
        ${vjLine}
        ${altNote}
        <div class="fl-best-actions">
          <a class="btn btn-primary" href="${esc(t.link)}" target="_blank" rel="noopener">${icon('i-external')}<span>Xem và đặt</span></a>
          ${pickBtn}
        </div>
      </article>`;
  }

  function itemHTML(t) {
    const isGoogle = t.source === 'google';
    const isManual = t.source === 'manual';
    const name = ticketAirline(t);
    let legs = '';
    if (isGoogle) {
      const gl = Array.isArray(t.legs) ? t.legs : [];
      legs = gl.map((leg, idx) => {
        const info = formatGoogleLeg(leg, idx === 0 ? t.total_duration : 0);
        if (!info) return '';
        const prefix = gl.length > 1 ? `Chặng ${idx + 1} ` : (validDay(info.depDay) ? `${dm(info.depDay)} ` : '');
        return `<span>${prefix}${info.timeHTML}${info.meta ? ` · ${esc(info.meta)}` : ''}</span>`;
      }).filter(Boolean).join('');
    } else if (isManual) {
      const plusHTML = t.day_offset > 0 ? `<sup class="fl-day-plus">+${t.day_offset}</sup>` : '';
      const timeHTML = t.dep_time && t.arr_time ? `${t.dep_time} – ${t.arr_time}${plusHTML}` : (t.dep_time || '');
      const meta = [dur(t.duration), stopsText(t.stops), t.baggage || '', t.self_transfer ? 'tự trung chuyển' : ''].filter(Boolean).join(' · ');
      const goLine = `<span>${t.returnLeg ? 'Đi ' : ''}${timeHTML}${meta ? `${timeHTML ? ' · ' : ''}${esc(meta)}` : ''}</span>`;
      let backLine = '';
      if (t.returnLeg) {
        const rl = t.returnLeg;
        const rPlus = rl.day_offset > 0 ? `<sup class="fl-day-plus">+${rl.day_offset}</sup>` : '';
        const rTime = rl.dep_time && rl.arr_time ? `${rl.dep_time} – ${rl.arr_time}${rPlus}` : (rl.dep_time || '');
        const rMeta = [dur(rl.duration), stopsText(rl.stops)].filter(Boolean).join(' · ');
        backLine = `<span>Về ${rTime}${rMeta ? `${rTime ? ' · ' : ''}${esc(rMeta)}` : ''}</span>`;
      }
      legs = goLine + backLine;
    } else {
      const go = (t.departure_at || '').slice(0, 10);
      const back = (t.return_at || '').slice(0, 10);
      legs = [
        validDay(go) ? `<span>Đi ${dm(go)} ${hm(t.departure_at)}${dur(t.duration_to || t.duration) ? ` · ${dur(t.duration_to || t.duration)}` : ''}${stopsText(t.transfers) ? ` · ${stopsText(t.transfers)}` : ''}</span>` : '',
        validDay(back) ? `<span>Về ${dm(back)} ${hm(t.return_at)}${dur(t.duration_back) ? ` · ${dur(t.duration_back)}` : ''}${stopsText(t.return_transfers) ? ` · ${stopsText(t.return_transfers)}` : ''}</span>` : '',
        t._diffLabel ? `<span class="fl-item-diff">${esc(t._diffLabel)}</span>` : ''
      ].join('');
    }
    const rmBtn = isManual && !t.fromServer
      ? `<button class="icon-btn fl-item-rm" type="button" data-rm-manual="${esc(t.id)}" data-route-key="${esc(t.routeKey || '')}" aria-label="Xoá vé tự dán ${esc(name)}">${icon('i-trash')}</button>`
      : '';
    return `<li class="fl-item">
        <div class="fl-item-main">
          <div class="fl-item-head">
            <p class="fl-item-price num">${esc(fmtPrice(t.price))}</p>
            ${t.before_tax ? '<span class="fl-tax-tag">chưa gồm thuế phí</span>' : ''}
            ${sourceBadge(t)}
          </div>
          <p class="fl-item-air">${esc(name)}${!isGoogle && !isManual && t.flight_number ? ` <span class="num">${esc(flightNo(t))}</span>` : ''}</p>
        </div>
        <p class="fl-item-legs num">${legs}</p>
        <div class="fl-item-actions">
          ${rmBtn}
          <a class="btn btn-ghost btn-sm fl-item-go" href="${esc(t.link)}" target="_blank" rel="noopener" aria-label="Xem và đặt vé ${esc(name)} (${esc(sourceName(t))}), ${esc(fmtPrice(t.price))}, mở tab mới"><span>Xem và đặt</span>${icon('i-external')}</a>
        </div>
      </li>`;
  }

  function renderCalendar(q, nights, byDay, range, info) {
    const isRT = q.tripMode === 'round';
    const today = todayISO();
    const priced = range.filter((d) => byDay.has(d) && d >= today);
    const min = priced.length ? Math.min(...priced.map((d) => byDay.get(d).price)) : null;
    const rtCount = priced.filter((d) => {
      const t = byDay.get(d);
      return t && validDay((t.return_at || '').slice(0, 10));
    }).length;
    el.calTitle.textContent = q.flex
      ? `Lịch giá ±${FLEX} ngày (${q.origin} → ${q.dest})`
      : `Lịch giá tháng ${Number(q.depart.slice(5, 7))}/${q.depart.slice(0, 4)} (${q.origin} → ${q.dest})`;
    if (info.calLoading && !priced.length) {
      el.calNote.textContent = 'Đang tải lịch giá theo ngày (Google Flights)…';
    } else if (info.calFailed) {
      el.calNote.textContent = 'Không tải được lịch giá lúc này.';
    } else if (!priced.length) {
      el.calNote.textContent = 'Chưa có giá theo ngày trong khoảng này.';
    } else if (info.calSource === 'google') {
      el.calNote.textContent = isRT
        ? `Giá khứ hồi rẻ nhất, ở ${nights} đêm (Google Flights). Bấm một ô để tìm lại.`
        : 'Giá một chiều rẻ nhất mỗi ngày (Google Flights). Bấm một ô để tìm lại ngày đó.';
    } else if (!isRT) {
      el.calNote.textContent = 'Giá một chiều rẻ nhất mỗi ngày (Aviasales). Bấm một ô để tìm lại ngày đó.';
    } else if (rtCount === 0) {
      el.calNote.textContent = 'Giá một chiều rẻ nhất theo ngày đi (chưa gồm chiều về, Aviasales). Bấm một ô để tìm vé khứ hồi ngày đó.';
    } else if (rtCount < priced.length) {
      el.calNote.textContent = 'Giá rẻ nhất mỗi ngày đi (có ngày là giá một chiều, Aviasales). Bấm một ô để tìm vé khứ hồi ngày đó.';
    } else {
      el.calNote.textContent = info.exactLength
        ? `Giá khứ hồi rẻ nhất, ở ${nights} đêm (Aviasales). Bấm một ô để tìm lại.`
        : 'Giá khứ hồi rẻ nhất mỗi ngày đi (Aviasales), độ dài chuyến có thể khác. Bấm một ô để tìm lại.';
    }
    el.cal.innerHTML = range.map((d) => {
      const t = byDay.get(d);
      const past = d < today;
      const cheap = t && !past && t.price === min;
      const on = d === q.depart;
      const label = `${wd(d)} ${dm(d)}, ${t && !past ? fmtPrice(t.price) : past ? 'đã qua' : 'chưa có giá'}${cheap ? ', rẻ nhất trong dải' : ''}${on ? ', ngày đi đang chọn' : ''}`;
      return `<li><button class="fl-day${cheap ? ' is-cheap' : ''}" type="button" data-date="${d}" aria-pressed="${on}" aria-label="${esc(label)}"${past ? ' disabled' : ''}>
          <span class="fl-day-wd">${wd(d)}</span>
          <span class="fl-day-dm num">${dm(d)}</span>
          <span class="fl-day-price num">${t && !past ? shortPrice(t.price) : '—'}</span>
          ${cheap ? '<span class="fl-day-tag">rẻ nhất</span>' : ''}
        </button></li>`;
    }).join('');
    const sel = el.cal.querySelector('[aria-pressed="true"]');
    if (sel && el.cal.scrollWidth > el.cal.clientWidth) {
      const left = sel.parentElement.offsetLeft - (el.cal.clientWidth - sel.parentElement.offsetWidth) / 2;
      el.cal.scrollTo({ left: Math.max(0, left), behavior: 'auto' });
    }
    if (state.focusDay) {
      const f = el.cal.querySelector(`[data-date="${state.focusDay}"]`);
      if (f) f.focus({ preventScroll: true });
      state.focusDay = null;
    }
  }

  function chooseDay(date, fromCalendar, retDate) {
    if (!validDay(date)) return;
    if (state.tripMode === 'round') {
      const nights = Math.max(0, dnum(el.ret.value) - dnum(el.depart.value)) || 7;
      el.depart.value = date;
      el.ret.value = validDay(retDate) && retDate >= date ? retDate : addDays(date, nights);
    } else {
      el.depart.value = date;
    }
    syncMins();
    syncMainPicker();
    state.focusDay = fromCalendar ? date : null;
    search({ userTriggered: true });
  }

  function search(opts = {}) {
    if (state.mode === 'static') return searchStatic();
    if (state.mode !== 'live' && state.mode !== 'mock') { updateCompare(); return; }
    if (state.tripMode === 'multi') return searchMulti(opts);
    return searchSingle(opts);
  }

  async function searchStatic() {
    const multi = state.tripMode === 'multi';
    const q = multi ? readMultiForm() : readSingleForm();
    const invalid = multi ? validateMulti(q) : validateSingle(q);
    el.formMsg.textContent = invalid ? invalid.msg : '';
    if (invalid) { invalid.field.focus?.(); return; }
    updateCompare();
    saveState();
    state.searched = true;
    el.results.hidden = false;
    el.grid.hidden = true;
    el.multiRes.hidden = false;
    el.filterBar.hidden = true;
    el.status.textContent = multi
      ? `Mở tìm kiếm cho ${q.legs.length} chặng bay trên các trang bên dưới.`
      : `Mở tìm kiếm ${q.origin} → ${q.dest}, ngày ${dm(q.depart)} trên các trang bên dưới.`;
    const vietjetSearch = (o, d, dep, ret) => {
      const query = `Vietjet flights from ${o} to ${d} on ${dep}${ret ? ` through ${ret}` : ' one way'}`;
      return `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}&hl=vi&curr=VND`;
    };
    const links = multi
      ? q.legs.flatMap((leg, i) => {
          const urls = legCompareUrls(leg.origin, leg.dest, leg.depart, '', q.direct);
          return [[`Chặng ${i + 1} · Google Flights`, urls.google], [`Chặng ${i + 1} · Skyscanner`, urls.sky], [`Chặng ${i + 1} · Traveloka`, urls.traveloka], [`Chặng ${i + 1} · Vietjet qua Google`, vietjetSearch(leg.origin, leg.dest, leg.depart, '')]];
        })
      : (() => {
          const urls = legCompareUrls(q.origin, q.dest, q.depart, q.ret, q.direct);
          return [['Google Flights', urls.google], ['Skyscanner', urls.sky], ['Traveloka', urls.traveloka], ['Vietjet qua Google', vietjetSearch(q.origin, q.dest, q.depart, q.ret)]];
        })();
    el.multiRes.innerHTML = `<div class="fl-static-links">${links.map(([name, url]) =>
      `<a class="btn btn-ghost btn-sm" href="${esc(url)}" target="_blank" rel="noopener">${esc(name)} ↗</a>`
    ).join('')}</div><p class="fine">Giá bạn dán được lưu trên trình duyệt và hiện trong biểu đồ so sánh giá.</p>`;
    if (multi) return;
    const doc = state.publicDoc || await window.GhimApi.publicPrices();
    const route = doc?.routes?.find(r => r.origin === q.origin && r.destination === q.dest && r.depart === q.depart && (q.tripMode !== 'round' || r.return === q.ret));
    if (!route) {
      const watched = (doc?.routes || []).map(r => `${r.origin} → ${r.destination} ${dm(r.depart)}`).join('; ');
      if (watched) el.multiRes.insertAdjacentHTML('beforeend', `<p class="fine">Tuyến đang theo dõi: ${esc(watched)}.</p>`);
      return;
    }
    const stamp = new Date(doc.updated_at);
    const updated = Number.isNaN(stamp.getTime()) ? '' : `${String(stamp.getHours()).padStart(2, '0')}:${String(stamp.getMinutes()).padStart(2, '0')} ${String(stamp.getDate()).padStart(2, '0')}/${String(stamp.getMonth() + 1).padStart(2, '0')}/${stamp.getFullYear()}`;
    const stale = Date.now() - stamp.getTime() > 36 * 3600_000;
    const groups = [['outbound', 'Chiều đi'], ['inbound', 'Chiều về'], ['roundtrip', 'Khứ hồi']];
    const format = f => {
      const dep = String(f.dep || '').match(/\d\d:\d\d/)?.[0] || '—';
      const arr = String(f.arr || '').match(/\d\d:\d\d/)?.[0] || '—';
      const duration = f.duration_min ? `${Math.floor(f.duration_min / 60)}g ${f.duration_min % 60}p` : '';
      const layovers = (f.layovers || []).map(l => `chờ ${Math.floor(l.duration_min / 60)}g ${l.duration_min % 60}p ở ${l.airport}`).join(', ');
      return `<article class="fl-public-card"><strong>${esc(dep)} – ${esc(arr)}${f.day_offset ? ` +${f.day_offset}` : ''}</strong> · ${esc(duration)} · ${f.stops ? `${f.stops} điểm dừng` : 'Bay thẳng'}${layovers ? ` (${esc(layovers)})` : ''}<br>${esc((f.airlines || []).join(', '))} ${esc((f.flight_numbers || []).join(', '))}<br><strong>${Number(f.price_vnd).toLocaleString('vi-VN')} đ</strong> · ${esc(f.source)}${f.before_tax ? ' · chưa gồm thuế phí' : ''} ${f.link ? `<a class="btn btn-primary btn-sm" href="${esc(f.link)}" target="_blank" rel="noopener">Xem và đặt ↗</a>` : ''}</article>`;
    };
    el.multiRes.insertAdjacentHTML('afterbegin', `<p class="fine">Giá cập nhật lúc ${esc(updated)} bởi bộ cập nhật ghim.${stale ? ' Giá có thể đã cũ.' : ''}</p>${route.cheapest ? `<p class="fl-public-best">Rẻ nhất: <strong>${Number(route.cheapest.price_vnd).toLocaleString('vi-VN')} đ</strong> · ${esc(route.cheapest.source)}</p>` : ''}${groups.map(([key, title]) => route.flights?.[key]?.length ? `<h3>${title}</h3>${route.flights[key].map(format).join('')}` : '').join('')}`);
  }

  /* ---------- hộp thoại dán giá từ trang khác ---------- */
  function updatePasteSourceLink() {
    if (!el.pasteSource || !el.pasteOpenLink) return;
    const src = el.pasteSource.value || 'Traveloka';
    const q = readSingleForm();
    const url = sourceSearchUrl(src, q);
    el.pasteOpenLink.href = url;
    if (el.pasteOpenLabel) {
      el.pasteOpenLabel.textContent = src === 'Khác' ? 'Mở Google Flights tham khảo' : `Mở ${src}`;
    }
  }

  function renderPastePreview(rows) {
    if (!el.pasteTableBody || !el.pastePreviewWrap || !el.pasteSave) return;
    if (!rows.length) {
      el.pastePreviewWrap.hidden = true;
      el.pasteTableBody.innerHTML = '';
      el.pasteSave.disabled = true;
      return;
    }
    el.pastePreviewWrap.hidden = false;
    el.pasteSave.disabled = false;
    el.pasteTableBody.innerHTML = rows.map((r, i) => `<tr data-prow="${i}">
      <td><input type="checkbox" data-pf="keep" checked aria-label="Chọn chuyến ${i + 1}"></td>
      <td><input type="text" class="fl-pt-airline" data-pf="airline" value="${esc(r.airline || '')}" aria-label="Hãng bay chuyến ${i + 1}"></td>
      <td><input type="text" class="fl-pt-time" data-pf="dep_time" value="${esc(r.dep_time || '')}" placeholder="07:30" aria-label="Giờ đi chuyến ${i + 1}"></td>
      <td><input type="text" class="fl-pt-time" data-pf="arr_time" value="${esc(r.arr_time || '')}" placeholder="11:05" aria-label="Giờ đến chuyến ${i + 1}"></td>
      <td><input type="number" class="fl-pt-num" data-pf="day_offset" min="0" max="2" value="${esc(r.day_offset ?? 0)}" aria-label="Cộng ngày chuyến ${i + 1}"></td>
      <td><input type="number" class="fl-pt-num" data-pf="duration" min="0" max="6000" value="${r.duration !== null && r.duration !== undefined ? esc(r.duration) : ''}" placeholder="155" aria-label="Thời lượng phút chuyến ${i + 1}"></td>
      <td><input type="number" class="fl-pt-num" data-pf="stops" min="0" max="5" value="${r.stops !== null && r.stops !== undefined ? esc(r.stops) : ''}" placeholder="0" aria-label="Số điểm dừng chuyến ${i + 1}"></td>
      <td><input type="number" class="fl-pt-price" data-pf="price" min="100000" step="1000" value="${esc(r.price || '')}" aria-label="Giá VND chuyến ${i + 1}"></td>
    </tr>`).join('');
  }

  function runPasteParse() {
    if (!el.pasteInput || !el.pasteStatus) return;
    const parser = window.PasteParser;
    if (!parser || typeof parser.parsePastedFlights !== 'function') {
      el.pasteStatus.textContent = 'Không tải được bộ phân tích văn bản.';
      return;
    }
    const raw = el.pasteInput.value.trim();
    if (!raw) {
      el.pasteStatus.textContent = 'Hãy dán văn bản đã sao chép từ trang đặt vé trước.';
      renderPastePreview([]);
      return;
    }
    const src = el.pasteSource ? el.pasteSource.value : '';
    const defaultAirline = src === 'Vietjet' ? 'VietJet Air' : src === 'Vietnam Airlines' ? 'Vietnam Airlines' : '';
    const rows = parser.parsePastedFlights(raw, { defaultAirline });
    if (!rows.length) {
      el.pasteStatus.textContent = 'Không nhận diện được chuyến bay nào (cần có cặp giờ HH:MM và giá VND). Kiểm tra lại đoạn đã dán.';
      renderPastePreview([]);
      return;
    }
    el.pasteStatus.textContent = `Nhận diện được ${rows.length} chuyến. Kiểm tra hoặc sửa lại từng ô rồi bấm “Thêm vào so sánh”.`;
    renderPastePreview(rows);
  }

  async function savePastedFlights() {
    if (!el.pasteTableBody || !el.pasteStatus) return;
    const q = readSingleForm();
    if (!IATA.test(q.origin) || !IATA.test(q.dest) || !validDay(q.depart)) {
      el.pasteStatus.textContent = 'Hãy chọn điểm đi, điểm đến và ngày bay hợp lệ trên form trước khi thêm.';
      return;
    }
    const trs = $$('tr[data-prow]', el.pasteTableBody);
    const picked = [];
    for (const tr of trs) {
      const keep = tr.querySelector('[data-pf="keep"]');
      if (!keep || !keep.checked) continue;
      const val = (f) => {
        const inp = tr.querySelector(`[data-pf="${f}"]`);
        return inp ? inp.value.trim() : '';
      };
      const price = Math.round(Number(val('price').replace(/[^\d]/g, '')));
      if (!Number.isFinite(price) || price < 100_000) continue;
      const dep_time = /^\d{2}:\d{2}$/.test(val('dep_time')) ? val('dep_time') : '';
      const arr_time = /^\d{2}:\d{2}$/.test(val('arr_time')) ? val('arr_time') : '';
      const day_offset = Math.max(0, Math.min(2, Number(val('day_offset')) || 0));
      const durRaw = val('duration');
      const duration = durRaw === '' ? null : Math.max(0, Math.round(Number(durRaw)));
      const stopsRaw = val('stops');
      const stops = stopsRaw === '' ? null : Math.max(0, Math.min(5, Math.round(Number(stopsRaw))));
      picked.push({
        airline: val('airline') || 'Hãng chưa rõ',
        dep_time,
        arr_time,
        day_offset,
        duration: Number.isFinite(duration) ? duration : null,
        stops: Number.isFinite(stops) ? stops : null,
        price
      });
    }
    if (!picked.length) {
      el.pasteStatus.textContent = 'Chưa có dòng hợp lệ nào được chọn (giá phải từ 100.000 VND).';
      return;
    }

    const source = el.pasteSource ? el.pasteSource.value : 'Traveloka';
    const link = sourceSearchUrl(source, q);
    addManualTicketsFor(q, source, link, picked);

    // Gửi lưu lịch sử lên máy chủ nếu có (không chặn giao diện nếu thất bại)
    if (location.protocol !== 'file:' && state.mode !== 'noserver' && window.GhimApi.mode === 'local') {
      fetch(window.GhimApi.url('api/prices/manual'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          origin: q.origin,
          destination: q.dest,
          depart: q.depart,
          return: q.tripMode === 'round' && validDay(q.ret) ? q.ret : null,
          source,
          link,
          items: picked
        }),
        signal: AbortSignal.timeout(8000)
      }).then(() => {
        window.dispatchEvent(new CustomEvent('ghim:prices-updated'));
      }).catch(() => { /* đã lưu trong localStorage */ });
    } else {
      window.dispatchEvent(new CustomEvent('ghim:prices-updated'));
    }

    if (el.pasteDialog && el.pasteDialog.open) el.pasteDialog.close();

    // Cập nhật hiển thị ngay lập tức
    if (state.lastSingle && manualRouteKey(state.lastSingle.q) === manualRouteKey(q)) {
      rerenderLastSingle();
    } else if (state.tripMode !== 'multi') {
      const nights = q.tripMode === 'round' && validDay(q.ret) ? dnum(q.ret) - dnum(q.depart) : 0;
      renderSingle(q, nights, [], [], new Map(), [], {
        isMock: false, calFailed: false, exactLength: true, nearby: [], returnOptions: [],
        liveLoading: false, liveError: null, hasAviasales: false
      });
    }
  }

  function openPasteDialog() {
    if (!el.pasteDialog) return;
    updatePasteSourceLink();
    if (el.pasteStatus) el.pasteStatus.textContent = '';
    el.pasteDialog.showModal();
    if (el.pasteInput) el.pasteInput.focus();
  }

  function resetFilters() {
    state.filters.depSlots.clear();
    state.filters.maxDur = 0;
    state.filters.sort = 'price';
    syncFilterUI();
    rerenderLastSingle();
  }

  /* ---------- gắn sự kiện ---------- */
  function wire() {
    mainPicker = window.createDatePicker(el.datePickerHost, {
      mode: state.tripMode === 'round' ? 'range' : 'single',
      min: todayISO(),
      value: el.depart.value,
      endValue: el.ret.value,
      label: state.tripMode === 'round' ? 'Ngày đi – Ngày về' : 'Ngày đi',
      placeholder: 'Chọn ngày',
      triggerId: 'flDateBtn',
      describedBy: 'flFormMsg',
      priceLoader: (month) => {
        const o = resolvePlace(el.origin).code;
        const d = resolvePlace(el.dest).code;
        const isRound = state.tripMode === 'round';
        return loadCalendarPrices(o, d, month, {
          round: isRound,
          duration: isRound ? getSelectedRoundDuration() : 0,
          direct: Boolean(el.direct && el.direct.checked)
        });
      },
      onChange: ({ start, end }) => {
        const prevDur = state.tripMode === 'round' ? getSelectedRoundDuration() : 0;
        el.depart.value = start || '';
        el.ret.value = state.tripMode === 'round' ? (end || '') : '';
        if (state.tripMode === 'round' && start && end) {
          const nextDur = getSelectedRoundDuration();
          if (nextDur !== prevDur) mainPicker.refreshPrices();
        }
        mainPicker.setInvalid(false);
        el.formMsg.textContent = '';
        updateCompare();
        saveState();
      }
    });

    wireCombo(el.origin, el.originList, () => { mainPicker.refreshPrices(); updateCompare(); saveState(); });
    wireCombo(el.dest, el.destList, () => { mainPicker.refreshPrices(); updateCompare(); saveState(); });

    el.swap.addEventListener('click', () => {
      const o = resolvePlace(el.origin);
      const d = resolvePlace(el.dest);
      setInputPlace(el.origin, d.code, d.label);
      setInputPlace(el.dest, o.code, o.label);
      mainPicker.refreshPrices();
      updateCompare();
      saveState();
    });

    for (const btn of el.modeBtns) {
      btn.addEventListener('click', () => setTripMode(btn.dataset.tripMode));
    }

    el.addLeg.addEventListener('click', addLeg);
    el.legsForm.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm-leg]');
      if (rm) removeLeg(Number(rm.dataset.rmLeg));
    });

    el.form.addEventListener('submit', (e) => { e.preventDefault(); search({ userTriggered: true }); });
    if (el.autoTraveloka) {
      el.autoTraveloka.addEventListener('change', () => saveBoolPref(LS_AUTO_TRAVELOKA, el.autoTraveloka.checked));
    }
    if (el.autoVietjet) {
      el.autoVietjet.addEventListener('change', () => saveBoolPref(LS_AUTO_VIETJET, el.autoVietjet.checked));
    }
    el.form.addEventListener('change', (e) => {
      if (e.target.getAttribute('aria-invalid')) { e.target.removeAttribute('aria-invalid'); el.formMsg.textContent = ''; }
      updateCompare();
      saveState();
      if (e.target === el.direct) {
        if (mainPicker) mainPicker.refreshPrices();
        if (state.lastSingle && state.tripMode !== 'multi') rerenderLastSingle();
      }
    });
    el.cal.addEventListener('click', (e) => {
      const b = e.target.closest('[data-date]');
      if (b && !b.disabled) chooseDay(b.dataset.date, true);
    });
    el.best.addEventListener('click', (e) => {
      if (e.target.closest('[data-retry]')) { search({ userTriggered: true }); return; }
      if (e.target.closest('[data-clear-filters]')) {
        el.direct.checked = false;
        resetFilters();
        return;
      }
      const b = e.target.closest('[data-date]');
      if (b) chooseDay(b.dataset.date, false, b.dataset.return);
    });
    el.list.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm-manual]');
      if (!rm) return;
      removeManualTicket(rm.dataset.routeKey, rm.dataset.rmManual);
      rerenderLastSingle();
    });

    // Bộ lọc & sắp xếp phía trình duyệt
    for (const btn of el.depSlotBtns) {
      btn.addEventListener('click', () => {
        const slot = btn.dataset.depSlot;
        if (state.filters.depSlots.has(slot)) state.filters.depSlots.delete(slot);
        else state.filters.depSlots.add(slot);
        syncFilterUI();
        rerenderLastSingle();
      });
    }
    for (const btn of el.maxDurBtns) {
      btn.addEventListener('click', () => {
        state.filters.maxDur = Number(btn.dataset.maxDur) || 0;
        syncFilterUI();
        rerenderLastSingle();
      });
    }
    for (const btn of el.sortBtns) {
      btn.addEventListener('click', () => {
        state.filters.sort = btn.dataset.sort || 'price';
        syncFilterUI();
        rerenderLastSingle();
      });
    }
    if (el.filterReset) el.filterReset.addEventListener('click', resetFilters);

    // Hộp thoại dán kết quả từ trang khác
    if (el.openPaste) el.openPaste.addEventListener('click', openPasteDialog);
    if (el.pasteSource) el.pasteSource.addEventListener('change', updatePasteSourceLink);
    if (el.pasteParse) el.pasteParse.addEventListener('click', runPasteParse);
    if (el.pasteInput) {
      el.pasteInput.addEventListener('paste', () => setTimeout(runPasteParse, 30));
    }
    if (el.pasteSave) el.pasteSave.addEventListener('click', savePastedFlights);
    if (el.copyBookmarklet && el.bookmarklet) {
      el.copyBookmarklet.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(el.bookmarklet.getAttribute('href') || '');
          el.copyBookmarklet.textContent = 'Đã sao chép';
          setTimeout(() => { el.copyBookmarklet.textContent = 'Sao chép mã'; }, 1800);
        } catch {
          if (el.pasteStatus) el.pasteStatus.textContent = 'Không sao chép tự động được — hãy kéo nút lên thanh dấu trang.';
        }
      });
    }
    if (el.pasteDialog) {
      el.pasteDialog.addEventListener('click', (e) => {
        if (e.target === el.pasteDialog || e.target.closest('[data-close]')) {
          el.pasteDialog.close();
        }
      });
    }

    const countries = $('#countries');
    if (countries) countries.addEventListener('click', () => setTimeout(() => {
      const c = pickCountry();
      if (c === state.country) return;
      applyCountryDefaults(c, true);
      saveState();
      if (state.searched && state.tripMode !== 'multi') search();
    }, 0));
  }

  async function init() {
    const saved = loadSaved();
    if (saved) {
      if (saved.origin && IATA.test(saved.origin.code)) setInputPlace(el.origin, saved.origin.code, saved.origin.label);
      if (saved.dest && IATA.test(saved.dest.code)) setInputPlace(el.dest, saved.dest.code, saved.dest.label);
      if (validDay(saved.depart)) el.depart.value = saved.depart;
      if (validDay(saved.ret)) el.ret.value = saved.ret;
      if (typeof saved.direct === 'boolean') el.direct.checked = saved.direct;
      if (typeof saved.flex === 'boolean') el.flex.checked = saved.flex;
      if (Array.isArray(saved.legs) && saved.legs.length >= MIN_LEGS && saved.legs.length <= MAX_LEGS) {
        state.legs = saved.legs;
      }
    }
    if (el.autoTraveloka) el.autoTraveloka.checked = loadBoolPref(LS_AUTO_TRAVELOKA, true);
    if (el.autoVietjet) el.autoVietjet.checked = loadBoolPref(LS_AUTO_VIETJET, false);
    applyCountryDefaults(pickCountry(), false);
    wire();
    setTripMode(saved && saved.tripMode ? saved.tripMode : 'round');
    await detectMode();
    refreshAllPickerPrices();
    if (state.mode !== 'live' && state.mode !== 'mock') return;
    if (!('IntersectionObserver' in window)) { search(); return; }
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting)) return;
      io.disconnect();
      if (!state.searched) search();
    }, { rootMargin: '200px 0px' });
    io.observe(el.section);
  }

  window.GhimFlights = {
    openPaste: openPasteDialog,
    getRoute: () => readSingleForm(),
    addAgentResults: (items) => {
      if (state.tripMode === 'multi' || !state.lastSingle || !Array.isArray(items)) return false;
      const q = state.lastSingle.q;
      const key = manualRouteKey(q);
      const mapped = items.filter((it) => it.source === 'traveloka' && Number.isFinite(Number(it.price_vnd ?? it.price))
        && Number(it.price_vnd ?? it.price) >= 100000 && Number(it.price_vnd ?? it.price) <= 100000000)
        .map((it, index) => {
          // Agent data comes from a third-party page: keep only plain fields; times are rendered unescaped below.
          const hm = (v) => (/^\d{2}:\d{2}$/.test(String(v || '')) ? v : '');
          const safe = { airline: String(it.airline || '').slice(0, 80), dep_time: hm(it.dep_time), arr_time: hm(it.arr_time),
            day_offset: Math.min(2, Math.max(0, Number(it.day_offset) || 0)), duration: Number(it.duration_min ?? it.duration) || undefined,
            stops: Number.isInteger(it.stops) ? it.stops : undefined, baggage: String(it.baggage || '').slice(0, 80) };
          return { ...mapServerManualItem({ ...safe, id: `agent_${index}`, source: 'Traveloka',
            price: Number(it.price_vnd ?? it.price), agent: true }, key, q), queueAgent: true, agentDate: it.date };
        });
      if (q.tripMode === 'round') {
        const outbound = mapped.filter((it) => it.agentDate === q.depart);
        const inbound = mapped.filter((it) => it.agentDate === q.ret);
        state.agentItems = pairOneWayLegsToRoundTrip(outbound, inbound, key, q).map((it) => ({ ...it, queueAgent: true }));
      } else state.agentItems = mapped.filter((it) => it.agentDate === q.depart);
      rerenderLastSingle();
      return true;
    }
  };

  init();
})();
