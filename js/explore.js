(function (root) {
  'use strict';

  const normalise = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();
  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const validLL = (ll) => Array.isArray(ll) && ll.length === 2 && ll.every(Number.isFinite);
  const catLabels = { food: 'Quán ăn', bubbletea: 'Trà sữa', cafe: 'Cà phê', temple: 'Chùa, miếu', market: 'Chợ', museum: 'Bảo tàng', park: 'Công viên', books: 'Hiệu sách', music: 'Đĩa nhạc', view: 'Ngắm cảnh', sight: 'Điểm tham quan' };
  const cuisineLabels = { dumplings: 'Bánh bao, sủi cảo', noodle: 'Mì', beef_noodle: 'Mì bò', beef_bowl: 'Cơm bò', hotpot: 'Lẩu', japanese: 'Món Nhật', sushi: 'Sushi', ramen: 'Ramen', taiwanese: 'Món Đài Loan', chinese: 'Món Hoa', breakfast: 'Bữa sáng', chicken: 'Gà', burger: 'Burger', pizza: 'Pizza', korean: 'Món Hàn', vegetarian: 'Ăn chay', vegan: 'Ăn chay' };
  const keywordRules = [
    { re: /\b(an chay|chay)\b/, cat: 'food', vegetarian: true },
    // Dish words: match OSM cuisine OR the (mostly Chinese) shop name.
    { re: /\b(mi bo)\b/, cat: 'food', cuisines: ['beef_noodle'], names: /牛肉麵|牛肉面|beef noodle/i },
    { re: /\b(com bo)\b/, cat: 'food', cuisines: ['beef_bowl'], names: /牛丼|beef bowl/i },
    { re: /\b(tieu long bao|banh bao|sui cao|ha cao)\b/, cat: 'food', cuisines: ['dumplings', 'dumpling', 'dim_sum', 'xiaolongbao'], names: /小籠包|湯包|餃|包子|點心/ },
    { re: /\b(lau)\b/, cat: 'food', cuisines: ['hotpot', 'hot_pot'], names: /火鍋|鍋|shabu|hot ?pot/i },
    { re: /\b(do nuong|thit nuong)\b/, cat: 'food', cuisines: ['barbecue', 'bbq'], names: /燒肉|燒烤|烤肉|bbq|yakiniku/i },
    { re: /\b(sushi|do nhat)\b/, cat: 'food', cuisines: ['japanese', 'sushi', 'ramen'], names: /壽司|拉麵|sushi|ramen/i },
    { re: /\b(banh dua|banh)\b/, cat: 'food', cuisines: ['bakery', 'pastry'], names: /鳳梨酥|麵包|烘焙|bakery/i },
    { re: /\b(com)\b/, cat: 'food', cuisines: ['rice', 'taiwanese'], names: /飯|便當/ },
    { re: /\b(hai san)\b/, cat: 'food', cuisines: ['seafood'], names: /海鮮|seafood/i },
    { re: /\b(quan an|an gi|nha hang)\b/, cat: 'food' },
    { re: /\b(tra sua)\b/, cat: 'bubbletea' },
    { re: /\b(ca phe)\b/, cat: 'cafe' },
    { re: /\b(chua|mieu)\b/, cat: 'temple' },
    { re: /\b(cho dem)\b/, cat: 'market' },
    { re: /\b(bao tang)\b/, cat: 'museum' },
    { re: /\b(cong vien)\b/, cat: 'park' },
    { re: /\b(hieu sach)\b/, cat: 'books' },
    { re: /\b(dia nhac)\b/, cat: 'music' },
    { re: /\b(ngam canh)\b/, cat: 'view' }
  ];
  function cuisineOf(item) {
    const raw = item && item.tags && item.tags.cuisine;
    return (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(';') : []).map(normalise);
  }
  function nameScore(q, item) {
    const names = [item.name, item.name_zh, item.name_en, item.local, item.brand, item.map].filter(Boolean).map(normalise);
    return names.reduce((best, name) => Math.max(best, name === q ? 3 : name.startsWith(q) ? 2 : name.includes(q) ? 1 : 0), 0);
  }
  function search(q, items) {
    const query = normalise(q);
    if (!query) return [];
    const rules = keywordRules.filter((rule) => rule.re.test(query));
    return (items || []).map((item, index) => {
      const name = nameScore(query, item);
      const cuisines = cuisineOf(item);
      const keyword = rules.some((rule) => item.cat === rule.cat &&
        (!rule.vegetarian || cuisines.some((c) => c === 'vegetarian' || c === 'vegan') || /素|蔬食|vegan|vegetarian/i.test([item.name, item.name_zh, item.name_en].join(' '))) &&
        (!rule.cuisines || cuisines.some((c) => rule.cuisines.includes(c)) || (rule.names && rule.names.test([item.name, item.name_zh, item.name_en].join(' ')))));
      return { item, index, name, keyword };
    }).filter((hit) => hit.name || hit.keyword)
      .sort((a, b) => Number(Boolean(b.item.curated)) - Number(Boolean(a.item.curated)) || b.name - a.name || Number(b.keyword) - Number(a.keyword) || a.index - b.index)
      .map((hit) => hit.item);
  }
  function distanceKm(a, b) {
    if (!validLL(a) || !validLL(b)) return Infinity;
    const rad = Math.PI / 180;
    const dLat = (b[0] - a[0]) * rad;
    const dLon = (b[1] - a[1]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function tagSet(item) {
    const set = new Set();
    for (const [key, raw] of Object.entries(item.tags || {})) {
      for (const value of (Array.isArray(raw) ? raw : String(raw).split(';'))) if (value) set.add(`${key}:${normalise(value)}`);
    }
    // Most shops have no cuisine tag: infer the dish from the name (牛肉麵, 火鍋, 素食…) so similar() compares like with like.
    if (item.cat === 'food') {
      const label = [item.name, item.name_zh, item.name_en].join(' ');
      keywordRules.forEach((rule, i) => {
        const byName = rule.names && rule.names.test(label);
        const byCuisine = rule.cuisines && rule.cuisines.some((c) => set.has(`cuisine:${normalise(c)}`));
        const veg = rule.vegetarian && /素|蔬食|vegan|vegetarian/i.test(label);
        if (byName || byCuisine || veg) set.add(`dish:${i}`);
      });
    }
    return set;
  }
  function similar(item, items, n = 8) {
    if (!item || !validLL(item.ll)) return [];
    const originTags = tagSet(item);
    const originChain = chainKey(item);
    const seen = new Set();
    return (items || []).filter((other) => other !== item && other.id !== item.id && validLL(other.ll))
      .map((other) => {
        const km = distanceKm(item.ll, other.ll);
        if (km > 15) return null;
        const tags = tagSet(other);
        const shared = [...originTags].filter((tag) => tags.has(tag)).length;
        const union = new Set([...originTags, ...tags]).size;
        const score = (other.cat === item.cat ? 3 : 0) + (union ? shared / union * 3 : 0) + 1 / (1 + km) + (other.photo || other.wikidata ? 0.5 : 0);
        return { item: other, score, km };
      }).filter(Boolean).sort((a, b) => b.score - a.score || a.km - b.km || String(a.item.id).localeCompare(String(b.item.id)))
      .filter((hit) => { // other branches of a chain are not "similar places": skip the origin's chain, keep one branch per chain
        const key = chainKey(hit.item);
        if (!key) return true;
        if (key === originChain || seen.has(key)) return false;
        seen.add(key); return true;
      })
      .slice(0, n).map((hit) => hit.item);
  }
  function chainKey(item) { return normalise(item.brand || item.name || ''); }
  function nearby(ll, items, { cat, n = 10, km = 1.5 } = {}) {
    return (items || []).filter((item) => (!cat || item.cat === cat) && validLL(item.ll))
      .map((item) => ({ item, distance: distanceKm(ll, item.ll) }))
      .filter((hit) => hit.distance <= km)
      .sort((a, b) => a.distance - b.distance || String(a.item.id).localeCompare(String(b.item.id)))
      .slice(0, n).map((hit) => hit.item);
  }
  function openNow(hours, date = new Date()) {
    const match = /^Mo-Su\s+(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(String(hours || '').trim());
    if (!match) return null;
    const [, h1, m1, h2, m2] = match.map(Number);
    if ([h1, h2].some((h) => h > 23) || [m1, m2].some((m) => m > 59)) return null;
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    const now = Number(parts.find((p) => p.type === 'hour').value) * 60 + Number(parts.find((p) => p.type === 'minute').value);
    const start = h1 * 60 + m1; const end = h2 * 60 + m2;
    return start <= end ? now >= start && now < end : now >= start || now < end;
  }
  const mapsURL = (item) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.ll.join(','))}`;
  const canonicalBrand = (value) => normalise(value).replace(/\s+/g, '');
  function teaBrand(item, notes = []) {
    const raw = String(item.brand || item.name || item.name_zh || '').trim();
    const key = canonicalBrand(raw);
    const known = notes.find((note) => key === canonicalBrand(note.brand) || (!item.brand && key.startsWith(canonicalBrand(note.brand))));
    return known ? known.brand : raw;
  }
  function topTeaBrands(items, notes = [], limit = 8) {
    const counts = new Map();
    for (const item of items) {
      if (item.cat !== 'bubbletea' || !validLL(item.ll)) continue;
      const brand = teaBrand(item, notes);
      if (!brand) continue;
      const key = canonicalBrand(brand);
      const previous = counts.get(key);
      counts.set(key, { brand: previous ? previous.brand : brand, count: (previous ? previous.count : 0) + 1 });
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand)).slice(0, limit);
  }
  function filterTea(items, brand, topBrands, notes = []) {
    if (brand === 'all') return items;
    const top = new Set(topBrands.map((entry) => canonicalBrand(entry.brand)));
    return items.filter((item) => {
      const key = canonicalBrand(teaBrand(item, notes));
      return brand === 'other' ? !top.has(key) : key === canonicalBrand(brand);
    });
  }
  const safeImageURL = (url) => /^https?:\/\//i.test(String(url || '')) ? esc(url) : '';
  function popupHTML(item, note, saved = false) {
    const photo = item.photo;
    const thumb = photo && safeImageURL(photo.thumb);
    const name = item.name || item.name_zh || 'Địa điểm';
    return `<div class="explore-popup">
      ${thumb ? `<img src="${thumb}" alt="" loading="lazy">` : ''}
      <strong>${esc(name)}</strong>
      ${item.name_en && item.name_en !== name ? `<span>${esc(item.name_en)}</span>` : ''}
      ${item.brand ? `<span>${esc(item.brand)}</span>` : ''}
      ${item.hours ? `<span>Giờ mở cửa: ${esc(item.hours)}</span>` : ''}
      ${note ? `<p><b>Gợi ý món:</b> ${esc(note.signature)}</p><p><b>Mẹo gọi món:</b> ${esc(note.tip)}</p>` : ''}
      ${photo ? creditHTML(photo) : ''}
      <div class="explore-actions"><button type="button" data-explore-save="${esc(item.id)}" aria-pressed="${Boolean(saved)}">${saved ? 'Đã lưu' : 'Lưu'}</button><button type="button" data-explore-add="${esc(item.id)}">Thêm vào nơi muốn đi</button><a href="${mapsURL(item)}" target="_blank" rel="noopener noreferrer">Chỉ đường</a></div>
    </div>`;
  }
  function creditHTML(photo) {
    const page = photo && safeImageURL(photo.page);
    if (!page) return '';
    return `<a class="explore-credit" href="${page}" target="_blank" rel="noopener noreferrer">Ảnh: ${esc(photo.by || 'Wikimedia Commons')}, ${esc(photo.licence || '')}</a>`;
  }
  function cardHTML(item, { distance, saved, compact = false, number } = {}) {
    const photo = item.photo;
    const hours = item.hours ? `<span>${esc(item.hours)}</span>` : '';
    const brand = item.brand && item.brand !== item.name ? `<span>${esc(item.brand)}</span>` : '';
    return `<li class="explore-item${compact ? ' is-compact' : ''}">
      ${photo && photo.thumb ? `<img class="explore-thumb" src="${esc(photo.thumb)}" alt="" loading="lazy">` : ''}
      <div class="explore-item-body"><button type="button" class="explore-place" data-explore-pick="${esc(item.id)}">${number ? `${number}. ` : ''}${esc(item.name || item.name_zh || 'Địa điểm')}</button>
      <div class="explore-meta"><span>${esc(catLabels[item.cat] || item.cat || 'Địa điểm')}</span>${distance !== undefined ? `<span>${distance < 1 ? `${Math.round(distance * 1000)} m` : `${distance.toFixed(1)} km`}</span>` : ''}${brand}${hours}</div>
      ${creditHTML(photo)}
      <div class="explore-actions">${compact ? '' : `<button type="button" data-explore-save="${esc(item.id)}" aria-pressed="${Boolean(saved)}">${saved ? 'Đã lưu' : 'Lưu'}</button>`}<button type="button" data-explore-add="${esc(item.id)}">Thêm vào nơi muốn đi</button>${compact ? '' : `<a href="${mapsURL(item)}" target="_blank" rel="noopener noreferrer">Chỉ đường</a>`}</div></div></li>`;
  }
  function nearbyFoodHTML(place, items) {
    if (!validLL(place && place.ll)) return '';
    const food = nearby(place.ll, items, { cat: 'food', n: 5, km: 2 });
    return `<section class="explore-card-near"><h3>Ăn gì gần đây</h3>${food.length ? `<ul>${food.map((item) => cardHTML(item, { distance: distanceKm(place.ll, item.ll), compact: true })).join('')}</ul>` : '<p>Chưa có quán ăn trong 2 km.</p>'}</section>`;
  }
  function mount(map, app) {
    const panel = document.querySelector('#explore');
    if (!panel) return null;
    const input = panel.querySelector('#exploreSearch');
    const list = panel.querySelector('#exploreList');
    const resultsWrap = panel.querySelector('#exploreResults');
    const heading = panel.querySelector('#exploreHeading');
    const status = panel.querySelector('#exploreStatus');
    const foodChip = panel.querySelector('[data-explore-near="food"]');
    const teaChip = panel.querySelector('[data-explore-near="bubbletea"]');
    const world = (app.world.countries || []).flatMap((country) => (country.places || []).map((p) => ({ ...p, curated: true })));
    const pois = root.POI_TW && Array.isArray(root.POI_TW.items) ? root.POI_TW.items : [];
    const notes = root.POI_NOTES_VI || { brands: [], sweetness: { sugar: [], ice: [] } };
    const teaNotes = Array.isArray(notes.brands) ? notes.brands : [];
    const teaItems = pois.filter((item) => item.cat === 'bubbletea' && validLL(item.ll));
    const foodItems = pois.filter((item) => item.cat === 'food' && validLL(item.ll));
    const topBrands = topTeaBrands(teaItems, teaNotes);
    const items = [...world, ...pois];
    const byId = new Map(items.map((item) => [item.id, item]));
    const layer = map && root.L ? root.L.layerGroup().addTo(map) : null;
    const mapButtons = { bubbletea: panel.querySelector('[data-explore-layer="bubbletea"]'), food: panel.querySelector('[data-explore-layer="food"]') };
    const chainWrap = panel.querySelector('#exploreChainWrap');
    const chainChips = panel.querySelector('#exploreChainChips');
    const mapStatus = panel.querySelector('#exploreMapStatus');
    const orderGuide = panel.querySelector('#exploreOrderGuide');
    const orderTables = panel.querySelector('#exploreOrderTables');
    const mapLayers = { bubbletea: null, food: null };
    const layerRuns = { bubbletea: 0, food: 0 };
    const canvas = map && root.L ? root.L.canvas() : null;
    let activeBrand = 'all'; let visibleTea = teaItems; let statusTimer = 0;
    const noteFor = (item) => teaNotes.find((note) => canonicalBrand(note.brand) === canonicalBrand(teaBrand(item, teaNotes)));
    const table = (rows, sugar) => `<table><thead><tr><th scope="col">Tiếng Hoa</th><th scope="col">Pinyin</th>${sugar ? '<th scope="col">Đường</th>' : ''}<th scope="col">Nghĩa</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(row.zh)}</td><td>${esc(row.pinyin)}</td>${sugar ? `<td>${esc(row.pct)}</td>` : ''}<td>${esc(row.vi)}</td></tr>`).join('')}</tbody></table>`;
    orderTables.innerHTML = `<h4>Độ ngọt</h4>${table(notes.sweetness?.sugar || [], true)}<h4>Đá và nhiệt độ</h4>${table(notes.sweetness?.ice || [], false)}`;
    function updateMapStatus() {
      if (mapButtons.bubbletea.getAttribute('aria-pressed') !== 'true') return;
      const bounds = map && map.getBounds();
      const count = bounds ? visibleTea.filter((item) => bounds.contains(item.ll)).length : visibleTea.length;
      mapStatus.textContent = `Đang hiện ${count} quán trà sữa trong khung bản đồ`;
    }
    if (map) map.on('moveend', () => {
      clearTimeout(statusTimer);
      statusTimer = setTimeout(updateMapStatus, 200);
    });
    function rebuildMapLayer(cat) {
      if (!map || !root.L || !mapLayers[cat]) return;
      const run = ++layerRuns[cat];
      const group = mapLayers[cat];
      group.clearLayers();
      const source = cat === 'bubbletea' ? visibleTea : foodItems;
      const color = cat === 'bubbletea' ? '#b34c36' : '#352d76';
      let index = 0;
      const addBatch = () => {
        if (run !== layerRuns[cat] || mapButtons[cat].getAttribute('aria-pressed') !== 'true') return;
        const end = Math.min(index + 80, source.length);
        for (; index < end; index++) {
          const item = source[index];
          root.L.circleMarker(item.ll, { renderer: canvas, radius: 5, color: '#fff', weight: 1, fillColor: color, fillOpacity: 0.9, bubblingMouseEvents: false })
            .bindPopup(() => popupHTML(item, noteFor(item), app.saved.has(item.id)), { maxWidth: 310 })
            .addTo(group);
        }
        if (index < source.length) requestAnimationFrame(addBatch);
      };
      requestAnimationFrame(addBatch);
    }
    function setMapLayer(cat, on) {
      mapButtons[cat].setAttribute('aria-pressed', String(on));
      if (on) { resultsWrap.hidden = true; input.setAttribute('aria-expanded', 'false'); }
      if (cat === 'bubbletea') {
        chainWrap.hidden = !on; mapStatus.hidden = !on; orderGuide.hidden = !on;
      }
      if (!map || !root.L) { updateMapStatus(); return; }
      if (!on) {
        ++layerRuns[cat];
        if (mapLayers[cat]) map.removeLayer(mapLayers[cat]);
        return;
      }
      if (!mapLayers[cat]) mapLayers[cat] = root.L.layerGroup();
      mapLayers[cat].addTo(map);
      // Zoomed out (or looking elsewhere) the dots form one blob under the photo pins: zoom to central Taipei.
      if (map.getZoom() < 13 || teaItems.filter((item) => map.getBounds().contains(item.ll)).length < 20) {
        map.fitBounds([[25.01, 121.49], [25.07, 121.58]], { padding: [12, 12], animate: false });
      }
      rebuildMapLayer(cat);
      updateMapStatus();
    }
    const chainOptions = [{ brand: 'all', label: 'Tất cả' }, ...topBrands.map(({ brand }) => ({ brand, label: teaNotes.find((note) => canonicalBrand(note.brand) === canonicalBrand(brand))?.name_vi || brand })), { brand: 'other', label: 'Khác' }];
    chainChips.innerHTML = chainOptions.map(({ brand, label }) => `<button type="button" class="chip" data-explore-brand="${esc(brand)}" aria-pressed="${brand === 'all'}">${esc(label)}</button>`).join('');
    if (map) map.getContainer().addEventListener('click', (event) => {
      if (!event.target.closest('.explore-popup')) return;
      const save = event.target.closest('[data-explore-save]');
      if (save) {
        app.toggleSaved(save.dataset.exploreSave);
        const saved = app.saved.has(save.dataset.exploreSave);
        save.setAttribute('aria-pressed', String(saved)); save.textContent = saved ? 'Đã lưu' : 'Lưu';
      }
      const add = event.target.closest('[data-explore-add]');
      if (add && app.addMyPlace) { const item = byId.get(add.dataset.exploreAdd); if (item) app.addMyPlace(item); }
    });
    if (map && map.attributionControl) map.attributionControl.addAttribution('POI © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
    let results = []; let active = -1; let timer = 0; let controller = null; let requestId = 0; let selected = null;
    function clearLayer() { if (layer) layer.clearLayers(); }
    function renderList(found, title, origin) {
      results = found; active = -1; heading.textContent = title;
      list.hidden = false; resultsWrap.hidden = false;
      list.innerHTML = found.length ? found.map((item, i) => cardHTML(item, { distance: origin ? distanceKm(origin, item.ll) : undefined, saved: app.saved.has(item.id), number: title === 'Nơi tương tự' ? i + 1 : undefined })).join('') : '<li class="explore-empty">Chưa tìm thấy địa điểm gần đây.</li>';
      input.setAttribute('aria-expanded', String(found.length > 0));
    }
    function marker(item, number, primary) {
      if (!layer || !validLL(item.ll)) return;
      const label = primary ? '●' : String(number);
      root.L.marker(item.ll, { icon: root.L.divIcon({ className: `explore-marker${primary ? ' is-primary' : ''}`, html: `<span>${label}</span>`, iconSize: [32, 32], iconAnchor: [16, 16] }), title: item.name, keyboard: true })
        .on('click', () => select(item)).addTo(layer);
    }
    function select(item) {
      selected = item;
      clearTimeout(timer); if (controller) controller.abort();
      clearLayer(); marker(item, 0, true);
      const related = similar(item, pois, 8);
      related.forEach((other, i) => marker(other, i + 1, false));
      if (map && validLL(item.ll)) map.fitBounds(root.L.latLngBounds([item.ll, ...related.map((other) => other.ll)]), { padding: [36, 36], maxZoom: 16, animate: false });
      status.textContent = `${item.name}: ${related.length} nơi tương tự`;
      renderList(related, 'Nơi tương tự', item.ll);
    }
    function searchLocal() {
      const q = input.value.trim();
      clearTimeout(timer); if (controller) controller.abort();
      const id = ++requestId;
      if (!q) { renderNearby('food'); return; }
      const found = search(q, items);
      renderList(found.slice(0, 12), `Kết quả cho “${q}”`);
      status.textContent = `${found.length} kết quả`;
      if (normalise(q).length < 3 || found.length >= 3) return;
      timer = setTimeout(async () => {
        controller = new AbortController();
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&bbox=119.3,21.8,122.1,25.4&limit=5`;
        try {
          const response = await fetch(url, { signal: controller.signal });
          if (!response.ok) return;
          const data = await response.json();
          if (id !== requestId) return;
          const remote = (data.features || []).filter((f) => Array.isArray(f.geometry && f.geometry.coordinates)).map((f, i) => ({ id: `photon:${i}:${f.properties && f.properties.osm_id || ''}`, name: f.properties && (f.properties.name || f.properties.city) || 'Địa điểm', cat: 'sight', ll: [f.geometry.coordinates[1], f.geometry.coordinates[0]], tags: {} }));
          renderList([...found, ...remote].slice(0, 12), `Kết quả cho “${q}”`);
        } catch { /* Photon is optional. */ }
      }, 400);
    }
    function renderNearby(cat) {
      clearTimeout(timer); if (controller) controller.abort(); ++requestId;
      input.value = ''; selected = null; clearLayer();
      foodChip.setAttribute('aria-pressed', String(cat === 'food'));
      teaChip.setAttribute('aria-pressed', String(cat === 'bubbletea'));
      const finish = (ll, fromCentre) => {
        const found = nearby(ll, pois, { cat, n: 10, km: 1.5 });
        if (cat === 'food') found.sort((a, b) => Number(openNow(b.hours) === true) - Number(openNow(a.hours) === true));
        status.textContent = fromCentre && cat === 'bubbletea'
          ? 'Bạn đang ở ngoài Đài Loan — đang dùng tâm bản đồ. Kéo bản đồ tới khu muốn xem rồi bấm lại.'
          : fromCentre ? 'Đang dùng tâm bản đồ' : 'Đang dùng vị trí của bạn';
        heading.textContent = cat === 'food' ? 'Quán ăn gần đây' : 'Trà sữa gần đây';
        results = found; active = -1; list.hidden = false; resultsWrap.hidden = false;
        if (cat === 'food' && found.length) {
          const groups = new Map();
          for (const item of found) { const key = cuisineOf(item)[0] || 'Khác'; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(item); }
          list.innerHTML = [...groups].map(([cuisine, group]) => `<li class="explore-group"><h4>${esc(cuisineLabels[cuisine] || cuisine)}</h4><ul>${group.map((item) => cardHTML(item, { distance: distanceKm(ll, item.ll), saved: app.saved.has(item.id) })).join('')}</ul></li>`).join('');
        } else list.innerHTML = found.length ? found.map((item) => cardHTML(item, { distance: distanceKm(ll, item.ll), saved: app.saved.has(item.id) })).join('') : '<li class="explore-empty">Chưa có địa điểm trong 1,5 km. Hãy di chuyển bản đồ rồi thử lại.</li>';
        input.setAttribute('aria-expanded', String(found.length > 0));
      };
      const centre = () => map ? [map.getCenter().lat, map.getCenter().lng] : [25.0418, 121.5079];
      if (!navigator.geolocation) { finish(centre(), true); return; }
      navigator.geolocation.getCurrentPosition((position) => {
        const ll = [position.coords.latitude, position.coords.longitude];
        if (ll[0] < 21.8 || ll[0] > 25.4 || ll[1] < 119.3 || ll[1] > 122.1) finish(centre(), true);
        else finish(ll, false);
      }, () => finish(centre(), true), { timeout: 8000, maximumAge: 60000 });
    }
    input.addEventListener('input', searchLocal);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { resultsWrap.hidden = true; input.setAttribute('aria-expanded', 'false'); input.blur(); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); if (!results.length) return;
        active = (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
        const buttons = list.querySelectorAll('[data-explore-pick]');
        buttons.forEach((button) => button.classList.remove('is-active'));
        const button = [...buttons].find((b) => b.dataset.explorePick === results[active].id);
        if (button) { button.classList.add('is-active'); button.scrollIntoView({ block: 'nearest' }); }
      }
      if (event.key === 'Enter' && active >= 0 && results[active]) { event.preventDefault(); select(results[active]); }
    });
    panel.addEventListener('click', (event) => {
      const layerButton = event.target.closest('[data-explore-layer]');
      if (layerButton) { setMapLayer(layerButton.dataset.exploreLayer, layerButton.getAttribute('aria-pressed') !== 'true'); return; }
      const brandButton = event.target.closest('[data-explore-brand]');
      if (brandButton) {
        activeBrand = brandButton.dataset.exploreBrand;
        chainChips.querySelectorAll('[data-explore-brand]').forEach((button) => button.setAttribute('aria-pressed', String(button === brandButton)));
        visibleTea = filterTea(teaItems, activeBrand, topBrands, teaNotes);
        rebuildMapLayer('bubbletea'); updateMapStatus(); return;
      }
      const near = event.target.closest('[data-explore-near]'); if (near) { renderNearby(near.dataset.exploreNear); return; }
      const add = event.target.closest('[data-explore-add]'); if (add) { const item = byId.get(add.dataset.exploreAdd) || results.find((r) => r.id === add.dataset.exploreAdd); if (item && app.addMyPlace) app.addMyPlace(item); return; }
      const save = event.target.closest('[data-explore-save]'); if (save) { app.toggleSaved(save.dataset.exploreSave); save.setAttribute('aria-pressed', String(app.saved.has(save.dataset.exploreSave))); save.textContent = app.saved.has(save.dataset.exploreSave) ? 'Đã lưu' : 'Lưu'; return; }
      const pick = event.target.closest('[data-explore-pick]'); if (pick) { const item = byId.get(pick.dataset.explorePick) || results.find((r) => r.id === pick.dataset.explorePick); if (item) select(item); }
    });
    panel.querySelector('#exploreClose').addEventListener('click', () => { resultsWrap.hidden = true; input.setAttribute('aria-expanded', 'false'); });
    renderNearby('food');
    return { select, selectById: (id) => { const item = byId.get(id); if (item) select(item); }, renderNearby, nearbyFoodHTML: (place) => nearbyFoodHTML(place, pois), get selected() { return selected; } };
  }
  const api = { normalise, search, similar, nearby, distanceKm, openNow, teaBrand, topTeaBrands, filterTea, popupHTML, mount, nearbyFoodHTML };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GhimExplore = api;
})(typeof window !== 'undefined' ? window : globalThis);
