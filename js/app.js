/* ghim. — sổ tay du lịch có bản đồ.
   Tĩnh, không build step: đọc window.WORLD (data/world.js) và window.CREDITS (data/credits.js).
   Thêm quốc gia mới chỉ cần thêm dữ liệu vào WORLD.countries. */
(() => {
  'use strict';

  const W = window.WORLD || { countries: [], categories: {} };
  const CREDITS = window.CREDITS || [];
  const IMG = 'assets/img/';
  // Ảnh hero theo quốc gia, dùng khi dữ liệu chưa có trường `hero`. Không có thì lấy ảnh đầu tiên.
  const HERO_FALLBACK = { tw: 'jiufen-1.jpg' };
  const LS_SAVED = 'ghim.saved.v1';
  const LS_SAVED_OLD = 'taipei-gallery-v1'; // bản cũ taipei-gallery.html dùng cùng id địa điểm
  const LS_COUNTRY = 'ghim.country.v1';
  const NOTE_MAX = 80;
  const PHOTO_MAX = 1280;
  const My = window.GhimMyPlaces;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const icon = (id, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
  const creditOf = new Map(CREDITS.map((c) => [c.file, c]));
  const localName = (s) => String(s || '').split(' · ').join(' ');
  const mapsURL = (p) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.map || `${p.name} ${p.local || ''}`);

  const state = {
    country: null,
    filter: 'all',
    query: '',
    saved: new Set(),
    myPlaces: [],
    day: null,
    moments: [],
    urls: new Map(),
    memOnly: false,
    compose: null, // { blob, w, h, url, ll, acc }
    viewer: null // { list, index }
  };

  /* ---------- ngày tháng ---------- */
  const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const pad = (n) => String(n).padStart(2, '0');
  const parseDay = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
  const startOfToday = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const dayDiff = (a, b) => Math.round((b - a) / 86400000);
  const fmtDM = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  const fmtTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function fmtWhen(ts) {
    const d = new Date(ts);
    const diff = dayDiff(new Date(d.getFullYear(), d.getMonth(), d.getDate()), startOfToday());
    if (diff === 0) return `Hôm nay ${fmtTime(d)}`;
    if (diff === 1) return `Hôm qua ${fmtTime(d)}`;
    return `${fmtDM(d)} ${fmtTime(d)}`;
  }
  const fmtFull = (ts) => { const d = new Date(ts); return `${WEEKDAY[d.getDay()]}, ${fmtDM(d)}/${d.getFullYear()} lúc ${fmtTime(d)}`; };

  /* ---------- dữ liệu ---------- */
  const isOpen = (c) => c && c.status !== 'dream' && Array.isArray(c.places) && c.places.length > 0;
  const placeById = (id, c = state.country) => (c && c.places || []).find((p) => p.id === id) || state.myPlaces.find((p) => p.id === id);
  const cityName = (p) => ((state.country.cities || []).find((c) => c.id === p.city) || {}).name || '';
  const catName = (k) => (W.categories || {})[k] || k;
  const myCatName = (k) => ({ sight: 'Điểm tham quan', food: 'Quán ăn', bubbletea: 'Trà sữa', cafe: 'Cà phê', temple: 'Chùa, miếu', market: 'Chợ', museum: 'Bảo tàng', park: 'Công viên', books: 'Hiệu sách', music: 'Đĩa nhạc', view: 'Ngắm cảnh' })[k] || catName(k);
  const firstPhoto = (c) => { for (const p of c.places || []) if (p.photos && p.photos.length) return p.photos[0]; return ''; };
  const glyph = (p) => Array.from(localName(p.local) || p.name)[0] || '';

  function loadSaved() {
    try {
      let raw = localStorage.getItem(LS_SAVED);
      if (raw === null) raw = localStorage.getItem(LS_SAVED_OLD);
      state.saved = new Set(JSON.parse(raw || '[]'));
    } catch { state.saved = new Set(); }
  }
  function storeSaved() {
    try { localStorage.setItem(LS_SAVED, JSON.stringify([...state.saved])); } catch { /* bộ nhớ đầy hoặc bị chặn */ }
  }

  /* ---------- thông báo ---------- */
  let toastTimer = 0;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
  }

  /* ---------- hero ---------- */
  function renderHero() {
    const c = state.country;
    const file = c.hero || HERO_FALLBACK[c.id] || firstPhoto(c);
    const img = $('#heroImg');
    if (file && !img.src.endsWith(IMG + file)) img.src = IMG + file;
    const owner = (c.places || []).find((p) => (p.photos || []).includes(file));
    img.alt = owner ? `${owner.name}, ${c.name}: ${owner.desc}` : c.name;
    $('#heroTitle').textContent = `${c.name}, từng khoảnh khắc.`;
    $('#heroCount').innerHTML = countdownHTML(c.trip);
    document.title = `ghim. Sổ tay du lịch ${c.name}`;
  }
  function countdownHTML(trip) {
    if (!trip || !trip.from) return esc(state.country.name);
    const today = startOfToday();
    const from = parseDay(trip.from);
    const to = parseDay(trip.to || trip.from);
    const range = `${fmtDM(from)} – ${fmtDM(to)}/${to.getFullYear()}`;
    const left = dayDiff(today, from);
    if (left > 1) return `<strong>Còn ${left} ngày</strong> tới chuyến đi, ${range}`;
    if (left === 1) return `<strong>Ngày mai</strong> lên đường, ${range}`;
    if (today <= to) return `<strong>Ngày ${1 - left}/${dayDiff(from, to) + 1}</strong> của chuyến đi, ${range}`;
    return `Chuyến đi đã qua, ${range}`;
  }

  /* ---------- quốc gia ---------- */
  function renderCountries() {
    const el = $('#countries');
    el.innerHTML = (W.countries || []).map((c) => {
      const label = `${esc(c.name)}${c.local ? ` <span class="country-local" lang="zh-Hant">${esc(c.local)}</span>` : ''}`;
      if (!isOpen(c)) return `<button class="country" type="button" disabled>${label} <span class="country-soon">sắp tới</span></button>`;
      const on = state.country && state.country.id === c.id;
      return `<button class="country" type="button" data-country="${esc(c.id)}" aria-pressed="${on}">${label}</button>`;
    }).join('');
  }
  function setCountry(id) {
    const c = (W.countries || []).find((x) => x.id === id && isOpen(x));
    if (!c || c === state.country) return;
    state.country = c;
    state.day = null;
    state.filter = 'all';
    try { localStorage.setItem(LS_COUNTRY, c.id); } catch { /* bỏ qua */ }
    renderAll();
    fitAll(false);
  }

  /* ---------- bản đồ ---------- */
  let map = null;
  let explore = null;
  let placeLayer, routeLayer, momentLayer, myLayer;
  const markers = new Map();

  function initMap() {
    if (!window.L) { $('#mapFallback').hidden = false; return; }
    map = L.map('map', { scrollWheelZoom: false, zoomSnap: 0.5, worldCopyJump: true, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'map-tiles',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    placeLayer = L.layerGroup().addTo(map);
    routeLayer = L.layerGroup().addTo(map);
    momentLayer = L.layerGroup().addTo(map);
    myLayer = L.layerGroup().addTo(map);
    // Cuộn trang không bị bản đồ "nuốt": chỉ zoom bằng con lăn sau khi bấm vào bản đồ.
    map.on('click focus', () => map.scrollWheelZoom.enable());
    map.getContainer().addEventListener('mouseleave', () => map.scrollWheelZoom.disable());
    map.on('contextmenu', (e) => openMyForm({ ll: [e.latlng.lat, e.latlng.lng], source: 'pin' }));
    let hold = 0; let start = null;
    const container = map.getContainer();
    container.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      const point = map.mouseEventToContainerPoint(e.touches[0]);
      hold = setTimeout(() => { hold = 0; const ll = map.containerPointToLatLng(point); openMyForm({ ll: [ll.lat, ll.lng], source: 'pin' }); }, 650);
    }, { passive: true });
    container.addEventListener('touchmove', (e) => { if (start && e.touches[0] && Math.hypot(e.touches[0].clientX - start.x, e.touches[0].clientY - start.y) > 12) { clearTimeout(hold); hold = 0; } }, { passive: true });
    for (const event of ['touchend', 'touchcancel']) container.addEventListener(event, () => { clearTimeout(hold); hold = 0; start = null; }, { passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(() => map.invalidateSize()).observe($('#map'));
  }

  function placeIcon(p, step) {
    const photo = (p.photos || [])[0];
    // Ảnh remote (không phải giấy phép mở) không dùng làm ghim: ghim chữ thay thế, nguồn hiện trong thẻ chi tiết.
    const inner = photo ? `<img src="${IMG}${esc(photo)}" alt="" decoding="async">` : `<span class="pin-glyph" lang="zh-Hant">${esc(glyph(p))}</span>`;
    const html = `<div class="pin-wrap"><div class="pin${step ? ' is-day' : ''}">${inner}</div>${step ? `<span class="pin-step">${step}</span>` : ''}</div>`;
    return L.divIcon({ className: 'pin-icon', html, iconSize: [44, 44], iconAnchor: [22, 22], tooltipAnchor: [0, -24] });
  }

  function renderPlaceMarkers() {
    if (!map) return;
    placeLayer.clearLayers();
    markers.clear();
    for (const p of state.country.places) {
      if (!Array.isArray(p.ll)) continue;
      const m = L.marker(p.ll, { icon: placeIcon(p, 0), title: p.name, keyboard: true, riseOnHover: true })
        .on('click', () => openPlace(p.id))
        .bindTooltip(p.name, { direction: 'top', className: 'pin-tip' });
      m.addTo(placeLayer);
      const el = m.getElement();
      if (el) { el.setAttribute('role', 'button'); el.setAttribute('aria-label', `${p.name}, mở thẻ chi tiết`); }
      markers.set(p.id, m);
    }
    renderMyMarkers();
  }

  function renderMyMarkers() {
    if (!map) return;
    myLayer.clearLayers();
    for (const p of state.myPlaces) {
      const html = `<span class="my-marker-dot" aria-hidden="true">★</span>`;
      const m = L.marker(p.ll, { icon: L.divIcon({ className: 'my-marker', html, iconSize: [36, 36], iconAnchor: [18, 18] }), title: p.name, keyboard: true })
        .on('click', () => openPlace(p.id)).bindTooltip(p.name, { direction: 'top' }).addTo(myLayer);
      markers.set(p.id, m);
    }
  }

  function placeBounds(list) {
    const lls = list.filter((p) => Array.isArray(p.ll)).map((p) => p.ll);
    return lls.length ? L.latLngBounds(lls) : null;
  }
  const mapPadding = () => (window.innerWidth < 640 ? [36, 36] : [64, 64]);

  function fitAll(animate = true) {
    if (!map) return;
    const b = placeBounds([...state.country.places, ...state.myPlaces]);
    if (b) map.flyToBounds(b, { padding: mapPadding(), maxZoom: 14, animate: animate && !reducedMotion(), duration: 1 });
    else map.setView(state.country.center || [20, 100], state.country.zoom || 4);
  }

  /* ---------- lịch trình ---------- */
  function renderDays() {
    const c = state.country;
    const days = c.days || [];
    const today = startOfToday();
    $('#mapTitle').textContent = days.length ? `${days.length} ngày, không vội.` : 'Bản đồ';
    $('#tripNote').textContent = days.length ? 'Bấm một ngày để xem đường đi trên bản đồ.' : (c.trip && c.trip.note) || '';
    const all = `<li><button class="day day-all" type="button" data-day="all" aria-pressed="${state.day === null}">
        <span class="day-when"><strong>Toàn cảnh</strong></span>
        <span class="day-title">Tất cả địa điểm</span>
        <span class="day-stops">${c.places.length} nơi${c.trip && c.trip.note ? `, ${esc(c.trip.note)}` : ''}</span>
      </button></li>`;
    $('#days').innerHTML = all + days.map(([date, title, ids], i) => {
      const d = parseDay(date);
      const names = (ids || []).map((id) => placeById(id)).filter(Boolean).map((p) => p.name);
      const isToday = dayDiff(d, today) === 0;
      return `<li><button class="day" type="button" data-day="${i}" aria-pressed="${state.day === i}">
          <span class="day-when"><strong>Ngày ${i + 1}</strong><span>${WEEKDAY[d.getDay()]}, ${fmtDM(d)}</span>${isToday ? '<span>hôm nay</span>' : ''}</span>
          <span class="day-title">${esc(title)}</span>
          <span class="day-stops">${names.length ? esc(names.join(', ')) : 'Chưa có điểm ghé'}</span>
        </button></li>`;
    }).join('');
  }

  function selectDay(i) {
    state.day = i;
    $$('#days .day').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.day === (i === null ? 'all' : String(i)))));
    const status = $('#dayStatus');
    if (!map) { status.textContent = 'Bản đồ chưa tải được.'; return; }
    routeLayer.clearLayers();
    const day = i === null ? null : state.country.days[i];
    const stops = day ? (day[2] || []).map((id) => placeById(id)).filter((p) => p && Array.isArray(p.ll)) : [];
    const stepOf = new Map(stops.map((p, n) => [p.id, n + 1]));
    for (const [id, m] of markers) {
      if (!id.startsWith('u_')) m.setIcon(placeIcon(placeById(id), stepOf.get(id) || 0));
      m.setZIndexOffset(stepOf.has(id) ? 400 : 0);
      const el = m.getElement();
      if (el) { el.setAttribute('role', 'button'); el.setAttribute('aria-label', `${placeById(id).name}, mở thẻ chi tiết`); }
    }
    const animate = !reducedMotion();
    if (!day) { status.textContent = ''; fitAll(); return; }
    if (stops.length >= 2) {
      const lls = stops.map((p) => p.ll);
      L.polyline(lls, { color: token('--paper'), weight: 7, opacity: 0.9, interactive: false }).addTo(routeLayer);
      L.polyline(lls, { color: token('--accent'), weight: 3, dashArray: '1 9', lineCap: 'round', interactive: false }).addTo(routeLayer);
    }
    if (stops.length === 1) map.flyTo(stops[0].ll, 14, { animate, duration: 1 });
    else if (stops.length) map.flyToBounds(placeBounds(stops), { padding: mapPadding(), maxZoom: 15, animate, duration: 1.1 });
    else fitAll();
    status.textContent = stops.length
      ? `Ngày ${i + 1}: ${stops.map((p) => p.name).join(', ')}.`
      : `Ngày ${i + 1} chưa có điểm ghé trong lịch.`;
    const frame = $('.map-frame').getBoundingClientRect();
    const head = $('.topbar').offsetHeight;
    if (frame.top < head || frame.bottom > window.innerHeight) {
      $('.map-frame').scrollIntoView({ block: 'nearest', behavior: animate ? 'smooth' : 'auto' });
    }
  }

  function showOnMap(ll, zoom = 15, placeId = null) {
    $('#ban-do').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
    if (!map) return;
    map.flyTo(ll, zoom, { animate: !reducedMotion(), duration: 1 });
    const m = placeId && markers.get(placeId);
    if (m) setTimeout(() => { m.openTooltip(); const el = m.getElement(); if (el) el.focus({ preventScroll: true }); }, reducedMotion() ? 0 : 900);
  }

  /* ---------- gallery địa điểm ---------- */
  function renderFilters() {
    const used = new Set(state.country.places.map((p) => p.cat));
    const cats = Object.keys(W.categories || {}).filter((k) => used.has(k));
    const items = [['all', 'Tất cả', '']].concat(cats.map((k) => [k, catName(k), '']));
    items.splice(1, 0, ['mine', `Của tôi <span class="num">${state.myPlaces.length}</span>`, icon('i-pin')]);
    items.push(['saved', `Đã lưu <span class="num">${countSaved()}</span>`, icon('i-heart')]);
    $('#filters').innerHTML = items.map(([k, label, ic]) =>
      `<button class="chip" type="button" data-filter="${esc(k)}" aria-pressed="${state.filter === k}">${ic}${k === 'saved' || k === 'mine' ? label : esc(label)}</button>`).join('');
  }
  const countSaved = () => state.country.places.filter((p) => state.saved.has(p.id)).length;

  function matches(p, q) {
    if (!q) return true;
    return fold([p.name, p.local, p.area, p.desc, p.tip, catName(p.cat), cityName(p), p.map].join(' ')).includes(q);
  }

  function renderGrid() {
    const q = fold(state.query.trim());
    const all = [...state.country.places, ...state.myPlaces];
    const list = all.filter((p) => (state.filter === 'all' || (state.filter === 'saved' ? state.saved.has(p.id) : state.filter === 'mine' ? p.id.startsWith('u_') : p.cat === state.filter)) && matches(p, q));
    $('#placesCount').textContent = `${list.length}/${all.length} địa điểm`;
    if (!list.length) {
      const msg = state.filter === 'mine' && !q ? 'Chưa có nơi muốn đi của bạn. Thêm từ tìm kiếm hoặc bản đồ.' : state.filter === 'saved' && !q
        ? 'Chưa lưu nơi nào. Bấm hình trái tim trên một địa điểm để lưu.'
        : 'Không có địa điểm phù hợp. Thử từ khoá hoặc bộ lọc khác.';
      $('#grid').innerHTML = `<li class="empty">${msg}</li>`;
      return;
    }
    $('#grid').innerHTML = list.map(cardHTML).join('');
  }

  function cardHTML(p) {
    if (p.id.startsWith('u_')) { const ownPhoto = state.moments.find((m) => m.place === p.id); return `<li class="card my-card"><div class="card-photo"><span class="photo-fallback" aria-hidden="true">★</span>${ownPhoto ? `<img src="${urlOf(ownPhoto)}" alt="" loading="lazy">` : p.photo ? `<img src="${esc(p.photo.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="card-tag">Của tôi</span></div><div class="card-meta"><span>${esc(myCatName(p.cat))}</span></div><h3 class="card-title"><button class="card-open" type="button" data-open="${esc(p.id)}">${esc(p.name)}</button></h3><p class="card-desc">${esc(p.note)}</p></li>`; }
    const saved = state.saved.has(p.id);
    const photo = (p.photos || [])[0];
    const remote = !photo && p.remote && p.remote.img ? p.remote : null;
    const img = photo
      ? `<img src="${IMG}${esc(photo)}" alt="" loading="lazy" decoding="async">`
      : remote ? `<img src="${esc(remote.img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '';
    return `<li class="card">
      <div class="card-photo">
        <span class="photo-fallback" aria-hidden="true" lang="zh-Hant">${esc(glyph(p))}</span>
        ${img}
        <span class="card-tag">${esc(catName(p.cat))}</span>
        <button class="card-save" type="button" data-save="${esc(p.id)}" aria-pressed="${saved}" aria-label="Lưu ${esc(p.name)}">${icon(saved ? 'i-heart-fill' : 'i-heart')}</button>
        ${remote ? `<a class="card-source" href="${esc(remote.source)}" target="_blank" rel="noopener">Nguồn ảnh</a>` : ''}
      </div>
      <div class="card-meta"><span>${esc(p.area)}</span><span>${esc(p.time)}</span>${p.approx ? '<span>Vị trí gần đúng</span>' : ''}</div>
      <h3 class="card-title"><button class="card-open" type="button" data-open="${esc(p.id)}">${esc(p.name)}</button></h3>
      <p class="card-local" lang="zh-Hant">${esc(localName(p.local))}</p>
      <p class="card-desc">${esc(p.desc)}</p>
    </li>`;
  }

  function toggleSaved(id) {
    state.saved.has(id) ? state.saved.delete(id) : state.saved.add(id);
    storeSaved();
    renderSavedCount();
    renderFilters();
    renderGrid();
    const btn = $('#pdSave');
    if (btn && btn.dataset.save === id) setSaveButton(btn, state.saved.has(id));
  }
  function renderSavedCount() {
    const n = countSaved();
    $('#savedNum').textContent = n;
    $('#savedTop use').setAttribute('href', n ? '#i-heart-fill' : '#i-heart');
    $('#savedTop').setAttribute('aria-pressed', String(state.filter === 'saved'));
  }
  function setSaveButton(btn, on) {
    btn.setAttribute('aria-pressed', String(on));
    btn.innerHTML = `${icon(on ? 'i-heart-fill' : 'i-heart')}<span>${on ? 'Đã lưu' : 'Lưu'}</span>`;
  }

  /* ---------- dialog chung ---------- */
  const returnFocus = new WeakMap();
  function openDialog(d) {
    if (!d.open) { returnFocus.set(d, document.activeElement); d.showModal(); }
  }
  function wireDialog(d, onClose) {
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-close]')) d.close();
    });
    d.addEventListener('close', () => {
      if (onClose) onClose();
      const back = returnFocus.get(d);
      if (back && back.isConnected && typeof back.focus === 'function') back.focus({ preventScroll: true });
    });
  }

  /* ---------- thẻ chi tiết địa điểm ---------- */
  function openPlace(id) {
    const p = placeById(id);
    if (!p) return;
    if (id.startsWith('u_')) { openMyPlace(p); return; }
    const photos = p.photos || [];
    const remote = !photos.length && p.remote && p.remote.img ? p.remote : null;
    const slides = photos.length
      ? photos.map((f, i) => `<div class="car-slide" role="group" aria-roledescription="ảnh" aria-label="${i + 1}/${photos.length}">
            <span class="photo-fallback" aria-hidden="true" lang="zh-Hant">${esc(glyph(p))}</span>
            <img src="${IMG}${esc(f)}" alt="${esc(p.name)}, ảnh ${i + 1}/${photos.length}" ${i ? 'loading="lazy"' : ''} decoding="async"></div>`).join('')
      : `<div class="car-slide"><span class="photo-fallback" aria-hidden="true" lang="zh-Hant">${esc(glyph(p))}</span>${remote ? `<img src="${esc(remote.img)}" alt="${esc(p.name)}, ảnh tham chiếu" referrerpolicy="no-referrer">` : ''}</div>`;
    const multi = photos.length > 1;
    const saved = state.saved.has(p.id);
    $('#placeBody').innerHTML = `
      <button class="icon-btn sheet-close" type="button" data-close aria-label="Đóng">${icon('i-close')}</button>
      <div class="carousel" role="region" aria-roledescription="băng ảnh" aria-label="Ảnh ${esc(p.name)}">
        <div class="car-track" id="carTrack" ${multi ? 'tabindex="0" aria-label="Vuốt hoặc dùng phím mũi tên để xem ảnh"' : ''}>${slides}</div>
        ${multi ? `<div class="car-nav">
          <button class="icon-btn" type="button" id="carPrev" aria-label="Ảnh trước">${icon('i-prev')}</button>
          <span class="car-count" id="carCount" aria-live="polite">1/${photos.length}</span>
          <button class="icon-btn" type="button" id="carNext" aria-label="Ảnh sau">${icon('i-next')}</button>
        </div>` : ''}
      </div>
      <div class="sheet-pad">
        <div class="pd-head">
          <div class="pd-meta"><span>${esc(catName(p.cat))}</span><span>${esc(p.area)}</span><span>${esc(p.time)}</span></div>
          <h2 class="sheet-title" id="pdTitle">${esc(p.name)}</h2>
          <p class="pd-local" lang="zh-Hant">${esc(localName(p.local))}</p>
        </div>
        ${p.approx ? `<p class="approx">${icon('i-pin')}<span>Vị trí gần đúng: ghim trên bản đồ chỉ khoanh vùng. Mở Google Maps để có địa chỉ chính xác.</span></p>` : ''}
        <p class="pd-desc">${esc(p.desc)}</p>
        <div class="pd-tip"><h3>Đi lại và lưu ý</h3><p>${esc(p.tip)}</p></div>
        <div class="sheet-actions" style="padding-inline:0">
          <a class="btn btn-primary" href="${mapsURL(p)}" target="_blank" rel="noopener">${icon('i-external')}<span>Google Maps</span></a>
          <button class="btn btn-ghost" type="button" id="pdSave" data-save="${esc(p.id)}"></button>
          <label class="btn btn-ghost file-btn">${icon('i-camera')}<span>Chụp ở đây</span>
            <input type="file" accept="image/*" capture="environment" class="visually-hidden" data-capture="${esc(p.id)}"></label>
          ${map && Array.isArray(p.ll) ? `<button class="btn btn-ghost" type="button" id="pdMap">${icon('i-pin')}<span>Xem trên bản đồ</span></button>` : ''}
        </div>
        <p class="credit" id="pdCredit"></p>
        ${explore ? explore.nearbyFoodHTML(p) : ''}
      </div>`;
    setSaveButton($('#pdSave'), saved);
    const credit = (i) => {
      const el = $('#pdCredit');
      if (remote) { el.innerHTML = `Ảnh tham chiếu thuộc <a href="${esc(remote.source)}" target="_blank" rel="noopener">trang gốc</a>, không theo giấy phép mở.`; return; }
      const c = creditOf.get(photos[i]);
      el.innerHTML = c ? `Ảnh: <a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(shortBy(c.by))}</a>, ${esc(c.licence)}, Wikimedia Commons.` : '';
    };
    credit(0);
    if (multi) wireCarousel(photos.length, credit);
    const mapBtn = $('#pdMap');
    if (mapBtn) mapBtn.addEventListener('click', () => { $('#placeDialog').close(); showOnMap(p.ll, 15, p.id); });
    $('#placeBody').querySelectorAll('img').forEach((img) => img.addEventListener('error', () => { img.hidden = true; }, { once: true }));
    openDialog($('#placeDialog'));
    $('#placeDialog').scrollTop = 0;
  }
  // Một số trường "by" trên Commons là cả câu mô tả; rút gọn cho dòng ghi công.
  const shortBy = (by) => { const s = String(by || '').replace(/^This Photo was taken by\s*/i, '').split(/[.,]/)[0].trim(); return s || 'Wikimedia Commons'; };

  /* ---------- nơi muốn đi trên thiết bị ---------- */
  let myDraft = null;
  let undoMy = null;
  let undoTimer = 0;
  function refreshMy() {
    renderPlaceMarkers(); renderFilters(); renderGrid();
    if (state.moments.length) renderMoments();
  }
  function persistMy(next) {
    try { state.myPlaces = My.save(next); refreshMy(); return true; }
    catch { toast('Không lưu được địa điểm. Bộ nhớ trình duyệt có thể đã đầy.'); return false; }
  }
  function openMyForm(draft = {}) {
    myDraft = draft;
    const editing = Boolean(draft.id);
    $('#myTitle').textContent = editing ? 'Sửa nơi muốn đi' : draft.ll ? 'Thêm điểm ở đây' : 'Thêm nơi muốn đi';
    $('#myName').value = draft.name || '';
    $('#myLink').value = '';
    $('#myCat').value = draft.cat || 'sight';
    $('#myNote').value = draft.note || '';
    $('#myPhoto').value = '';
    $('#myPhotoWrap').hidden = !editing;
    $('#myCoords').textContent = draft.ll ? `Tọa độ: ${draft.ll[0].toFixed(5)}, ${draft.ll[1].toFixed(5)}` : 'Dán đường dẫn Google Maps có tọa độ để đặt ghim.';
    $('#myError').textContent = '';
    openDialog($('#myDialog'));
    $('#myName').focus();
  }
  function openMyPlace(p) {
    const ownPhoto = state.moments.find((m) => m.place === p.id);
    $('#placeBody').innerHTML = `<button class="icon-btn sheet-close" type="button" data-close aria-label="Đóng">${icon('i-close')}</button>
      <div class="sheet-pad my-detail">${ownPhoto ? `<img class="my-detail-photo" src="${urlOf(ownPhoto)}" alt="Ảnh của ${esc(p.name)}">` : p.photo ? `<img class="my-detail-photo" src="${esc(p.photo.thumb)}" alt="" referrerpolicy="no-referrer">` : ''}
        <p class="pd-meta">Của tôi · ${esc(myCatName(p.cat))}</p><h2 class="sheet-title" id="pdTitle">${esc(p.name)}</h2><p>${esc(p.note)}</p>
        ${p.photo ? `<p class="credit"><a href="${esc(p.photo.page)}" target="_blank" rel="noopener noreferrer">Ảnh: ${esc(p.photo.by)}, ${esc(p.photo.licence)}</a></p>` : ''}
        <div class="sheet-actions" style="padding-inline:0"><a class="btn btn-primary" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(p.ll.join(','))}" target="_blank" rel="noopener noreferrer">Google Maps</a>
          <button class="btn btn-ghost" type="button" data-my-edit="${esc(p.id)}">Sửa</button><button class="btn btn-ghost btn-danger" type="button" data-my-delete="${esc(p.id)}">Xoá</button></div></div>`;
    openDialog($('#placeDialog'));
  }
  async function saveMyForm(event) {
    event.preventDefault();
    const name = $('#myName').value.trim();
    const link = $('#myLink').value.trim();
    const ll = link ? My.parseMapsLink(link) : myDraft.ll;
    if (!name || !ll) { $('#myError').textContent = !name ? 'Hãy nhập tên địa điểm.' : 'Đường dẫn Google Maps cần có tọa độ @lat,lon hoặc ?q=lat,lon.'; return; }
    if (!myDraft.id && state.myPlaces.length >= My.MAX) { $('#myError').textContent = 'Đã đủ 300 địa điểm.'; return; }
    const values = { name, ll, cat: $('#myCat').value, note: $('#myNote').value.trim(), source: link ? 'gmaps' : myDraft.source || 'pin' };
    const row = myDraft.id ? My.validate({ ...myDraft, ...values }) : My.make({ ...values, photo: myDraft.photo });
    if (!row) { $('#myError').textContent = 'Địa điểm chưa hợp lệ. Kiểm tra tên và ghi chú.'; return; }
    const next = myDraft.id ? state.myPlaces.map((p) => p.id === row.id ? row : p) : [...state.myPlaces, row];
    if (!persistMy(next)) return;
    const file = $('#myPhoto').files[0];
    if (file) {
      try {
        const shot = await resizeImage(file, 0.8);
        const moment = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), v: 1, ts: Date.now(), country: state.country.id, place: row.id, ll: null, note: '', w: shot.w, h: shot.h, blob: shot.blob };
        if (!state.memOnly) await dbPut(moment);
        state.moments.unshift(moment); renderMoments(); renderGrid();
      } catch { toast('Đã lưu địa điểm nhưng chưa lưu được ảnh.'); }
    }
    $('#myDialog').close();
    state.filter = 'mine'; renderFilters(); renderGrid();
    toast(myDraft.id ? 'Đã sửa địa điểm.' : 'Đã thêm nơi muốn đi.');
  }
  function deleteMy(id) {
    const row = state.myPlaces.find((p) => p.id === id);
    if (!row || !persistMy(state.myPlaces.filter((p) => p.id !== id))) return;
    $('#placeDialog').close();
    undoMy = row;
    const el = $('#toast');
    clearTimeout(toastTimer); clearTimeout(undoTimer);
    el.innerHTML = 'Đã xoá địa điểm. <button type="button" id="myUndo">Hoàn tác</button>';
    el.classList.add('show');
    undoTimer = setTimeout(() => { undoMy = null; el.classList.remove('show'); }, 5000);
  }
  function exportMy() {
    const json = JSON.stringify({ app: 'ghim', version: 1, places: state.myPlaces }, null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a'); const d = new Date();
    a.href = url; a.download = `ghim-noi-muon-di-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(`Đã xuất ${state.myPlaces.length} địa điểm. Ảnh của bạn chỉ lưu trên thiết bị này.`);
  }
  async function importMy(input) {
    const file = input.files[0]; input.value = '';
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch { $('#myStatus').textContent = 'Tệp JSON không hợp lệ.'; return; }
    if (!data || data.app !== 'ghim' || data.version !== 1 || !Array.isArray(data.places)) { $('#myStatus').textContent = 'Tệp nơi muốn đi không hợp lệ.'; return; }
    const result = My.merge(state.myPlaces, data.places);
    if (persistMy(result.places)) { $('#myStatus').textContent = `Đã thêm ${result.added}, bỏ qua ${result.skipped}.`; toast($('#myStatus').textContent); }
  }

  function wireCarousel(n, onIndex) {
    const track = $('#carTrack');
    const prev = $('#carPrev');
    const next = $('#carNext');
    let index = 0;
    const update = () => {
      const i = Math.max(0, Math.min(n - 1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth))));
      if (i === index && $('#carCount').dataset.ready) return;
      index = i;
      $('#carCount').dataset.ready = '1';
      $('#carCount').textContent = `${i + 1}/${n}`;
      prev.disabled = i === 0;
      next.disabled = i === n - 1;
      onIndex(i);
    };
    const go = (i) => track.scrollTo({ left: i * track.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' });
    prev.addEventListener('click', () => go(index - 1));
    next.addEventListener('click', () => go(index + 1));
    track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
    update();
  }

  /* ---------- IndexedDB cho khoảnh khắc ---------- */
  const DB_NAME = 'ghim';
  const STORE = 'moments';
  let dbPromise = null;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) { reject(new Error('no-idb')); return; }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
          s.createIndex('ts', 'ts');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('blocked'));
      });
    }
    return dbPromise;
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const s = t.objectStore(STORE);
      const out = fn(s);
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('abort'));
    });
  }
  const dbAll = () => tx('readonly', (s) => s.getAll());
  const dbPut = (m) => tx('readwrite', (s) => s.put(m));
  const dbDelete = (id) => tx('readwrite', (s) => s.delete(id));

  async function loadMoments() {
    try {
      state.moments = (await dbAll()) || [];
    } catch {
      state.memOnly = true;
      state.moments = [];
      toast('Trình duyệt không cho lưu lâu dài. Khoảnh khắc sẽ mất khi đóng trang; hãy xuất sao lưu.');
    }
    state.moments.sort((a, b) => b.ts - a.ts);
    renderMoments();
    renderGrid();
  }
  function urlOf(m) {
    if (!state.urls.has(m.id)) state.urls.set(m.id, URL.createObjectURL(m.blob));
    return state.urls.get(m.id);
  }
  const countryMoments = () => state.moments.filter((m) => !m.country || m.country === state.country.id);
  function momentLL(m) {
    const p = m.place && placeById(m.place);
    if (p && Array.isArray(p.ll)) return p.ll;
    return Array.isArray(m.ll) ? m.ll : null;
  }
  function momentWhere(m) {
    const p = m.place && placeById(m.place);
    if (p) return p.name;
    return m.ll ? 'Vị trí của tôi' : 'Chưa gắn vị trí';
  }

  /* ---------- dải khoảnh khắc ---------- */
  function renderMoments() {
    const list = countryMoments();
    const add = `<li><label class="tile-add">
        <span class="ring">${icon('i-camera')}</span>
        <span>Thêm khoảnh khắc</span>
        <input type="file" accept="image/*" capture="environment" class="visually-hidden" data-capture="">
      </label></li>`;
    const tiles = list.map((m) => {
      const label = `${m.note ? m.note + '. ' : ''}${fmtFull(m.ts)}, ${momentWhere(m)}`;
      return `<li><button class="tile" type="button" data-moment="${esc(m.id)}" aria-label="${esc(label)}">
          <img src="${urlOf(m)}" alt="" decoding="async">
          <span class="tile-time" aria-hidden="true"><span>${esc(fmtWhen(m.ts))}</span></span>
          ${m.note ? `<span class="tile-note" aria-hidden="true">${esc(m.note)}</span>` : ''}
        </button></li>`;
    }).join('');
    $('#strip').innerHTML = add + (tiles || '<li class="strip-empty">Chưa có khoảnh khắc nào. Tấm đầu tiên sẽ nằm ở đây.</li>');
    renderMomentMarkers();
  }

  function renderMomentMarkers() {
    if (!map) return;
    momentLayer.clearLayers();
    const groups = new Map();
    for (const m of countryMoments()) {
      const ll = momentLL(m);
      if (!ll) continue;
      const key = m.place && placeById(m.place) ? 'p:' + m.place : `g:${ll[0].toFixed(4)},${ll[1].toFixed(4)}`;
      if (!groups.has(key)) groups.set(key, { ll, atPlace: key.startsWith('p:'), list: [] });
      groups.get(key).list.push(m);
    }
    for (const g of groups.values()) {
      const top = g.list[0];
      const html = `<div class="mpin"><img src="${urlOf(top)}" alt="">${g.list.length > 1 ? `<span class="mpin-count">${g.list.length}</span>` : ''}</div>`;
      // Ảnh tại một địa điểm: đặt lệch lên trên bên phải ghim địa điểm để không che nhau.
      const anchor = g.atPlace ? [-6, 52] : [21, 21];
      const mk = L.marker(g.ll, {
        icon: L.divIcon({ className: 'pin-icon', html, iconSize: [42, 42], iconAnchor: anchor }),
        title: `${g.list.length} khoảnh khắc`, keyboard: true, zIndexOffset: 600
      }).on('click', () => openMoment(g.list, 0));
      mk.addTo(momentLayer);
      const el = mk.getElement();
      if (el) { el.setAttribute('role', 'button'); el.setAttribute('aria-label', `${g.list.length} khoảnh khắc tại ${momentWhere(top)}, mở ảnh`); }
    }
  }

  /* ---------- chụp và soạn ---------- */
  async function resizeImage(file, quality = 0.85) {
    let src = null;
    let url = '';
    let w;
    let h;
    try {
      src = await createImageBitmap(file, { imageOrientation: 'from-image' });
      w = src.width; h = src.height;
    } catch {
      url = URL.createObjectURL(file);
      src = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
      w = src.naturalWidth; h = src.naturalHeight;
    }
    const k = Math.min(1, PHOTO_MAX / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * k));
    const ch = Math.max(1, Math.round(h * k));
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, cw, ch);
    if (src.close) src.close();
    if (url) URL.revokeObjectURL(url);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('encode');
    return { blob, w: cw, h: ch };
  }

  async function handleCapture(input) {
    const file = input.files && input.files[0];
    const placeId = input.dataset.capture || '';
    input.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type) && file.type) { toast('Tệp này không phải ảnh.'); return; }
    let shot;
    try { shot = await resizeImage(file); } catch { toast('Không đọc được ảnh này. Thử ảnh khác.'); return; }
    if ($('#placeDialog').open) $('#placeDialog').close();
    openCompose(shot, placeId);
  }

  function openCompose(shot, placeId) {
    state.compose = { ...shot, url: URL.createObjectURL(shot.blob), ll: null, acc: null };
    $('#cmPreview').src = state.compose.url;
    $('#cmNote').value = '';
    $('#cmCount').textContent = `0/${NOTE_MAX}`;
    $('#cmLocStatus').textContent = '';
    const byCity = new Map();
    for (const p of [...state.country.places, ...state.myPlaces]) {
      const k = cityName(p) || state.country.name;
      if (!byCity.has(k)) byCity.set(k, []);
      byCity.get(k).push(p);
    }
    $('#cmPlace').innerHTML = '<option value="">Không gắn địa điểm</option>' +
      [...byCity].map(([city, ps]) => `<optgroup label="${esc(city)}">${ps.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
    $('#cmPlace').value = placeId && placeById(placeId) ? placeId : '';
    openDialog($('#composeDialog'));
    $('#cmNote').focus();
  }

  function locate() {
    const status = $('#cmLocStatus');
    if (!('geolocation' in navigator)) { status.textContent = 'Trình duyệt này không hỗ trợ lấy vị trí.'; return; }
    status.textContent = 'Đang lấy vị trí…';
    $('#cmLocate').disabled = true;
    navigator.geolocation.getCurrentPosition((pos) => {
      $('#cmLocate').disabled = false;
      if (!state.compose) return;
      const ll = [pos.coords.latitude, pos.coords.longitude];
      state.compose.ll = ll;
      state.compose.acc = Math.round(pos.coords.accuracy || 0);
      const sel = $('#cmPlace');
      let opt = sel.querySelector('option[value="__here"]');
      if (!opt) { opt = document.createElement('option'); opt.value = '__here'; sel.insertBefore(opt, sel.options[1] || null); }
      opt.textContent = 'Vị trí của tôi';
      sel.value = '__here';
      const near = nearestPlace(ll);
      status.textContent = `Đã lấy vị trí, sai số khoảng ${state.compose.acc} m.` + (near && near.d < 400 ? ` Bạn đang gần ${near.p.name}.` : '');
    }, (err) => {
      $('#cmLocate').disabled = false;
      const msg = { 1: 'Bạn chưa cho phép truy cập vị trí. Hãy chọn địa điểm trong danh sách.', 2: 'Không xác định được vị trí lúc này.', 3: 'Lấy vị trí quá lâu. Thử lại ở nơi thoáng hơn.' }[err.code];
      status.textContent = msg || 'Không lấy được vị trí.';
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  function nearestPlace(ll) {
    const rad = (x) => x * Math.PI / 180;
    let best = null;
    for (const p of state.country.places) {
      if (!Array.isArray(p.ll)) continue;
      const dLat = rad(p.ll[0] - ll[0]);
      const dLng = rad(p.ll[1] - ll[1]);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(ll[0])) * Math.cos(rad(p.ll[0])) * Math.sin(dLng / 2) ** 2;
      const d = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      if (!best || d < best.d) best = { p, d };
    }
    return best;
  }

  async function saveCompose(e) {
    e.preventDefault();
    const c = state.compose;
    if (!c) return;
    const sel = $('#cmPlace').value;
    const m = {
      id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      v: 1,
      ts: Date.now(),
      country: state.country.id,
      place: sel && sel !== '__here' ? sel : null,
      ll: sel === '__here' ? c.ll : null,
      note: $('#cmNote').value.trim().slice(0, NOTE_MAX),
      w: c.w,
      h: c.h,
      blob: c.blob
    };
    $('#cmSave').disabled = true;
    try {
      if (!state.memOnly) await dbPut(m);
    } catch {
      $('#cmSave').disabled = false;
      toast('Không lưu được ảnh (bộ nhớ trình duyệt đầy?). Thử xuất sao lưu rồi xoá bớt.');
      return;
    }
    $('#cmSave').disabled = false;
    state.moments.unshift(m);
    $('#composeDialog').close();
    renderMoments();
    toast(m.place || m.ll ? 'Đã lưu và ghim lên bản đồ.' : 'Đã lưu khoảnh khắc.');
    const first = $('#strip .tile');
    if (first) first.focus({ preventScroll: true });
  }

  /* ---------- xem khoảnh khắc ---------- */
  function openMoment(list, index) {
    state.viewer = { list, index };
    const m = list[index];
    const ll = momentLL(m);
    const multi = list.length > 1;
    $('#momentBody').innerHTML = `
      <button class="icon-btn sheet-close" type="button" data-close aria-label="Đóng">${icon('i-close')}</button>
      <div class="mv-photo"><img src="${urlOf(m)}" alt="${esc(m.note || 'Khoảnh khắc không ghi chú')}"></div>
      <div class="sheet-pad">
        <h2 class="mv-note" id="mvTitle">${m.note ? esc(m.note) : 'Không có ghi chú'}</h2>
        <div class="mv-meta"><span>${esc(fmtFull(m.ts))}</span><span>${esc(momentWhere(m))}</span>${multi ? `<span>${index + 1}/${list.length}</span>` : ''}</div>
        <div class="sheet-actions" style="padding-inline:0">
          ${multi ? `<button class="icon-btn" type="button" data-mv="-1" aria-label="Khoảnh khắc trước" ${index === 0 ? 'disabled' : ''}>${icon('i-prev')}</button>
            <button class="icon-btn" type="button" data-mv="1" aria-label="Khoảnh khắc sau" ${index === list.length - 1 ? 'disabled' : ''}>${icon('i-next')}</button>` : ''}
          ${ll && map ? `<button class="btn btn-ghost" type="button" id="mvMap">${icon('i-pin')}<span>Xem trên bản đồ</span></button>` : ''}
          <button class="btn btn-ghost btn-danger" type="button" id="mvDelete">${icon('i-trash')}<span>Xoá</span></button>
        </div>
      </div>`;
    $$('[data-mv]', $('#momentBody')).forEach((b) => b.addEventListener('click', () => {
      openMoment(list, index + Number(b.dataset.mv));
      const again = $(`[data-mv="${b.dataset.mv}"]`, $('#momentBody'));
      if (again && !again.disabled) again.focus(); else $('#momentBody .sheet-close').focus();
    }));
    const mapBtn = $('#mvMap');
    if (mapBtn) mapBtn.addEventListener('click', () => { $('#momentDialog').close(); showOnMap(ll, 16, null); });
    $('#mvDelete').addEventListener('click', () => deleteMoment(m.id));
    openDialog($('#momentDialog'));
  }

  async function deleteMoment(id) {
    if (!window.confirm('Xoá khoảnh khắc này? Không hoàn tác được.')) return;
    try { if (!state.memOnly) await dbDelete(id); } catch { toast('Không xoá được. Thử lại.'); return; }
    state.moments = state.moments.filter((m) => m.id !== id);
    if (state.urls.has(id)) { URL.revokeObjectURL(state.urls.get(id)); state.urls.delete(id); }
    $('#momentDialog').close();
    renderMoments();
    toast('Đã xoá khoảnh khắc.');
  }

  /* ---------- sao lưu ---------- */
  const blobToDataURL = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
  function dataURLToBlob(url) {
    const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(url || '');
    if (!m) return null;
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  }

  async function exportMoments() {
    if (!state.moments.length) { toast('Chưa có khoảnh khắc nào để xuất.'); return; }
    const out = [];
    for (const m of state.moments) {
      out.push({ id: m.id, ts: m.ts, country: m.country, place: m.place, ll: m.ll, note: m.note, w: m.w, h: m.h, image: await blobToDataURL(m.blob) });
    }
    const json = JSON.stringify({ app: 'ghim', version: 1, exported: new Date().toISOString(), moments: out });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const d = new Date();
    a.download = `ghim-khoanh-khac-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Đã xuất ${out.length} khoảnh khắc.`);
  }

  async function importMoments(input) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch { toast('Tệp không phải JSON hợp lệ.'); return; }
    const list = Array.isArray(data) ? data : data && data.moments;
    if (!Array.isArray(list)) { toast('Không tìm thấy khoảnh khắc trong tệp này.'); return; }
    const have = new Set(state.moments.map((m) => m.id));
    let added = 0;
    let skipped = 0;
    for (const r of list) {
      const blob = dataURLToBlob(r && r.image);
      if (!blob || !r.id || have.has(r.id)) { skipped++; continue; }
      const m = {
        id: String(r.id), v: 1, ts: Number(r.ts) || Date.now(), country: r.country || null,
        place: r.place || null, ll: Array.isArray(r.ll) && r.ll.length === 2 ? r.ll.map(Number) : null,
        note: String(r.note || '').slice(0, NOTE_MAX), w: Number(r.w) || 0, h: Number(r.h) || 0, blob
      };
      try { if (!state.memOnly) await dbPut(m); } catch { toast('Bộ nhớ trình duyệt đầy, dừng nhập.'); break; }
      state.moments.push(m);
      have.add(m.id);
      added++;
    }
    state.moments.sort((a, b) => b.ts - a.ts);
    renderMoments();
    toast(`Đã nhập ${added} khoảnh khắc${skipped ? `, bỏ qua ${skipped} (trùng hoặc lỗi)` : ''}.`);
  }

  /* ---------- gắn sự kiện ---------- */
  function wire() {
    $('#countries').addEventListener('click', (e) => { const b = e.target.closest('[data-country]'); if (b) setCountry(b.dataset.country); });
    $('#days').addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]');
      if (b) selectDay(b.dataset.day === 'all' ? null : Number(b.dataset.day));
    });
    $('#filters').addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      state.filter = b.dataset.filter;
      renderFilters(); renderGrid(); renderSavedCount();
    });
    $('#search').addEventListener('input', (e) => { state.query = e.target.value; renderGrid(); });
    $('#grid').addEventListener('click', (e) => {
      const save = e.target.closest('[data-save]');
      if (save) { toggleSaved(save.dataset.save); return; }
      const open = e.target.closest('[data-open]');
      if (open) openPlace(open.dataset.open);
    });
    $('#grid').addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.hidden = true; }, true);
    $('#savedTop').addEventListener('click', () => {
      state.filter = state.filter === 'saved' ? 'all' : 'saved';
      renderFilters(); renderGrid(); renderSavedCount();
      $('#dia-diem').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
    });
    $('#placeBody').addEventListener('click', (e) => {
      const editMy = e.target.closest('[data-my-edit]');
      if (editMy) { const row = state.myPlaces.find((p) => p.id === editMy.dataset.myEdit); $('#placeDialog').close(); if (row) openMyForm(row); return; }
      const delMy = e.target.closest('[data-my-delete]');
      if (delMy) { deleteMy(delMy.dataset.myDelete); return; }
      const save = e.target.closest('#pdSave');
      if (save) { toggleSaved(save.dataset.save); return; }
      const near = e.target.closest('[data-explore-pick]');
      if (near && explore) {
        $('#placeDialog').close();
        explore.selectById(near.dataset.explorePick);
        $('#ban-do').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
    });
    document.addEventListener('change', (e) => {
      const t = e.target;
      if (t.matches('input[type="file"][data-capture]')) handleCapture(t);
    });
    $('#captureInput').dataset.capture = '';
    $('#strip').addEventListener('click', (e) => {
      const t = e.target.closest('[data-moment]');
      if (!t) return;
      const list = countryMoments();
      openMoment(list, Math.max(0, list.findIndex((m) => m.id === t.dataset.moment)));
    });
    $('#cmNote').addEventListener('input', (e) => { $('#cmCount').textContent = `${e.target.value.length}/${NOTE_MAX}`; });
    $('#cmLocate').addEventListener('click', locate);
    $('#composeForm').addEventListener('submit', saveCompose);
    $('#exportBtn').addEventListener('click', exportMoments);
    $('#importInput').addEventListener('change', (e) => importMoments(e.target));
    $('#myAdd').addEventListener('click', () => openMyForm());
    $('#myExport').addEventListener('click', exportMy);
    $('#myImport').addEventListener('change', (e) => importMy(e.target));
    $('#myForm').addEventListener('submit', saveMyForm);
    $('#myLink').addEventListener('input', (e) => { const ll = My.parseMapsLink(e.target.value); $('#myCoords').textContent = ll ? `Tọa độ: ${ll[0].toFixed(5)}, ${ll[1].toFixed(5)}` : e.target.value ? 'Đường dẫn chưa có tọa độ hợp lệ.' : myDraft && myDraft.ll ? `Tọa độ: ${myDraft.ll[0].toFixed(5)}, ${myDraft.ll[1].toFixed(5)}` : 'Dán đường dẫn Google Maps có tọa độ.'; });
    $('#toast').addEventListener('click', (e) => { if (e.target.id !== 'myUndo' || !undoMy) return; const row = undoMy; undoMy = null; clearTimeout(undoTimer); if (persistMy([...state.myPlaces, row])) toast('Đã hoàn tác.'); });
    wireDialog($('#placeDialog'));
    wireDialog($('#myDialog'));
    wireDialog($('#momentDialog'), () => { state.viewer = null; });
    wireDialog($('#composeDialog'), () => {
      if (state.compose) URL.revokeObjectURL(state.compose.url);
      state.compose = null;
      $('#cmPreview').removeAttribute('src');
    });
    $('#heroImg').addEventListener('error', (e) => { e.target.hidden = true; }, { once: true });
  }

  function renderAll() {
    renderHero();
    renderCountries();
    renderDays();
    renderPlaceMarkers();
    renderFilters();
    renderGrid();
    renderSavedCount();
    if (state.moments.length || $('#strip').children.length) renderMoments();
  }

  function init() {
    const open = (W.countries || []).filter(isOpen);
    if (!open.length) {
      $('#heroTitle').textContent = 'Chưa có chuyến đi nào.';
      $('#heroCount').textContent = '';
      return;
    }
    loadSaved();
    state.myPlaces = My.load();
    let saved = '';
    try { saved = localStorage.getItem(LS_COUNTRY) || ''; } catch { /* bỏ qua */ }
    state.country = open.find((c) => c.id === saved) || open[0];
    wire();
    initMap();
    renderAll();
    fitAll(false);
    if (window.GhimExplore) explore = window.GhimExplore.mount(map, {
      world: W, saved: state.saved, toggleSaved, openPlace,
      addMyPlace: (item) => {
        const source = String(item.id || '').startsWith('osm:') ? item.id : `osm:${String(item.id || 'search').replace(/[^A-Za-z0-9:_-]/g, '')}`;
        openMyForm({ name: item.name || item.name_zh || '', ll: item.ll, cat: My.CATS.has(item.cat) ? item.cat : 'sight', note: '', source, ...(item.photo ? { photo: item.photo } : {}) });
      }
    });
    renderMoments();
    loadMoments();
  }

  init();
})();
