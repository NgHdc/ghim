// ghim. — kho lưu lịch sử giá (data/price-history.json và data/price-history.mock.json).
// Tương thích hoàn toàn với dữ liệu dán sẵn (`entries`) và lịch sử giá từng bản ghi (`records`).
// Ghi tệp an toàn (ghi tệp tạm rồi rename). Node 22+, không dependency.

import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { IATA, dayNum, daysInMonth, hash, isoDay, pad, realDay, rng } from './travelpayouts.mjs';

export const ALLOWED_SOURCES = new Set([
  'google',
  'aviasales',
  'traveloka',
  'tripcom',
  'vietjet',
  'vna',
  'other'
]);

export const SOURCE_LABELS = {
  google: 'Google Flights',
  aviasales: 'Aviasales',
  traveloka: 'Traveloka',
  tripcom: 'Trip.com',
  vietjet: 'Vietjet',
  vna: 'Vietnam Airlines',
  other: 'Khác'
};

export const SAFE_HTTP_URL = /^https?:\/\/[^\s]{4,1000}$/i;
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEDUP_WINDOW_MS = 6 * 60 * 60 * 1000;
const MAX_RECORDS = 5000;
const MAX_ENTRIES = 500;

export function normalizeSource(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (ALLOWED_SOURCES.has(s)) return s;
  if (s === 'google flights' || s === 'google_flights' || s === 'gflights') return 'google';
  if (s === 'aviasales' || s === 'travelpayouts') return 'aviasales';
  if (s === 'traveloka') return 'traveloka';
  if (s === 'trip.com' || s === 'tripcom' || s === 'trip') return 'tripcom';
  if (s === 'vietjet' || s === 'vietjet air' || s === 'vj' || s.startsWith('vietjet ')) return 'vietjet';
  if (s === 'vietnam airlines' || s === 'vna' || s === 'vn') return 'vna';
  if (s === 'khác' || s === 'khac' || s === 'other') return 'other';
  return '';
}

export function sourceDisplayName(raw) {
  const code = normalizeSource(raw);
  return code ? SOURCE_LABELS[code] : String(raw || 'Khác');
}

export function makeRecordId(prefix = 'r') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function getHistoryFile(root, mock = false) {
  return path.join(root, 'data', mock ? 'price-history.mock.json' : 'price-history.json');
}

/* ---------- dữ liệu mẫu cho chế độ MOCK=1 ---------- */
function buildMockSeed() {
  const now = Date.now();
  const DAY_MS = 86_400_000;
  const checkTimes = [
    new Date(now - 6 * DAY_MS).toISOString(),
    new Date(now - 4 * DAY_MS).toISOString(),
    new Date(now - 2 * DAY_MS).toISOString(),
    new Date(now - 1 * DAY_MS).toISOString(),
    new Date(now - 2 * 3600_000).toISOString()
  ];

  const records = [];
  const month = '2027-02';
  const totalDays = daysInMonth(month);

  // Dữ liệu lượt chụp mới nhất cho tháng 2027-02 (cả một chiều và khứ hồi)
  const latestAt = checkTimes[checkTimes.length - 1];
  for (let d = 1; d <= totalDays; d++) {
    const dep = `${month}-${pad(d)}`;
    const ret = isoDay(dayNum(dep) + 7);
    const r = rng(hash(`mock-tracker-${dep}`));
    const dow = new Date(dayNum(dep) * 86400000).getUTCDay();
    const peak = (dow === 5 || dow === 6 || dow === 0) ? 1.12 : (d >= 22 && d <= 26) ? 0.94 : 1.0;

    // Google Flights (một chiều & khứ hồi, chừa vài ngày trống để kiểm tra đứt đường)
    if (d % 9 !== 0) {
      const gOw = Math.round((2_750_000 * peak * (0.93 + r() * 0.16)) / 1000) * 1000;
      const gRt = Math.round((4_950_000 * peak * (0.93 + r() * 0.16)) / 1000) * 1000;
      records.push({
        id: `mock_g_ow_${dep}`,
        checked_at: latestAt,
        source: 'google',
        origin: 'HAN',
        destination: 'TPE',
        depart_date: dep,
        return_date: null,
        trip: 'oneway',
        price: gOw,
        airline: r() < 0.5 ? 'VietJet Air' : 'China Airlines',
        link: `https://www.google.com/travel/flights?q=Flights+from+HAN+to+TPE+on+${dep}+one+way&hl=vi&curr=VND`,
        manual: false
      });
      records.push({
        id: `mock_g_rt_${dep}`,
        checked_at: latestAt,
        source: 'google',
        origin: 'HAN',
        destination: 'TPE',
        depart_date: dep,
        return_date: ret,
        trip: 'roundtrip',
        price: gRt,
        airline: r() < 0.5 ? 'VietJet Air' : 'EVA Air',
        link: `https://www.google.com/travel/flights?q=Flights+from+HAN+to+TPE+on+${dep}+through+${ret}&hl=vi&curr=VND`,
        manual: false
      });
    }

    // Aviasales (một chiều & khứ hồi, bỏ vài ngày để thấy đứt đường)
    if (d % 7 !== 0) {
      const aOw = Math.round((2_950_000 * peak * (0.91 + r() * 0.18)) / 1000) * 1000;
      const aRt = Math.round((5_200_000 * peak * (0.91 + r() * 0.18)) / 1000) * 1000;
      records.push({
        id: `mock_a_ow_${dep}`,
        checked_at: latestAt,
        source: 'aviasales',
        origin: 'HAN',
        destination: 'TPE',
        depart_date: dep,
        return_date: null,
        trip: 'oneway',
        price: aOw,
        airline: 'VJ',
        link: `https://www.aviasales.com/search/HAN${pad(d)}02TPE1`,
        manual: false
      });
      records.push({
        id: `mock_a_rt_${dep}`,
        checked_at: latestAt,
        source: 'aviasales',
        origin: 'HAN',
        destination: 'TPE',
        depart_date: dep,
        return_date: ret,
        trip: 'roundtrip',
        price: aRt,
        airline: 'VN',
        link: `https://www.aviasales.com/search/HAN${pad(d)}02TPE${ret.slice(8, 10)}${ret.slice(5, 7)}1`,
        manual: false
      });
    }

    // Traveloka (một số ngày tiêu biểu quanh chuyến đi)
    if ([18, 20, 22, 23, 24, 25, 26, 28].includes(d)) {
      const tOw = Math.round((2_620_000 * peak * (0.95 + r() * 0.12)) / 1000) * 1000;
      const tRt = Math.round((4_780_000 * peak * (0.95 + r() * 0.12)) / 1000) * 1000;
      records.push({
        id: `mock_t_ow_${dep}`,
        checked_at: latestAt,
        source: 'traveloka',
        origin: 'HAN',
        destination: 'TPE',
        depart_date: dep,
        return_date: null,
        trip: 'oneway',
        price: tOw,
        airline: 'VietJet Air',
        link: `https://www.traveloka.com/vi-vn/flight/fullsearch?ap=HAN.TPE&dt=${pad(d)}-02-2027.NA&ps=1.0.0&sc=ECONOMY`,
        note: 'Giá mẫu Traveloka',
        manual: true
      });
      records.push({
        id: `mock_t_rt_${dep}`,
        checked_at: latestAt,
        source: 'traveloka',
        origin: 'HAN',
        destination: 'TPE',
        depart_date: dep,
        return_date: ret,
        trip: 'roundtrip',
        price: tRt,
        airline: 'VietJet Air',
        link: `https://www.traveloka.com/vi-vn/flight/fullsearch?ap=HAN.TPE&dt=${pad(d)}-02-2027.${ret.slice(8, 10)}-${ret.slice(5, 7)}-2027&ps=1.0.0&sc=ECONOMY`,
        note: 'Giá mẫu Traveloka',
        manual: true
      });
    }

    // Hãng / khác (Vietjet, Trip.com) ở vài ngày
    if ([21, 24, 25, 27].includes(d)) {
      const vOw = Math.round((2_550_000 * peak * (0.94 + r() * 0.14)) / 1000) * 1000;
      const vRt = Math.round((4_650_000 * peak * (0.94 + r() * 0.14)) / 1000) * 1000;
      records.push({
        id: `mock_vj_ow_${dep}`,
        checked_at: latestAt,
        source: d % 2 === 0 ? 'vietjet' : 'tripcom',
        origin: 'HAN',
        destination: 'TPE',
        depart_date: dep,
        return_date: null,
        trip: 'oneway',
        price: vOw,
        airline: d % 2 === 0 ? 'VietJet Air' : 'Scoot',
        link: d % 2 === 0 ? 'https://www.vietjetair.com/vi' : 'https://vn.trip.com/flights/',
        note: 'Giá khuyến mãi mẫu',
        manual: true
      });
      records.push({
        id: `mock_vj_rt_${dep}`,
        checked_at: latestAt,
        source: d % 2 === 0 ? 'vietjet' : 'tripcom',
        origin: 'HAN',
        destination: 'TPE',
        depart_date: dep,
        return_date: ret,
        trip: 'roundtrip',
        price: vRt,
        airline: d % 2 === 0 ? 'VietJet Air' : 'Scoot',
        link: d % 2 === 0 ? 'https://www.vietjetair.com/vi' : 'https://vn.trip.com/flights/',
        note: 'Giá khuyến mãi mẫu',
        manual: true
      });
    }
  }

  // Lịch sử nhiều lượt kiểm tra cho ngày đi 2027-02-24 (để Biểu đồ 2 hiển thị ngay)
  const histDays = ['2027-02-24', '2027-02-25', '2027-02-22'];
  const factors = [1.08, 1.05, 1.02, 0.99];
  for (let i = 0; i < checkTimes.length - 1; i++) {
    const ts = checkTimes[i];
    const f = factors[i];
    for (const dep of histDays) {
      const ret = isoDay(dayNum(dep) + 7);
      const baseG = dep === '2027-02-24' ? 4_820_000 : 5_050_000;
      const baseA = dep === '2027-02-24' ? 5_100_000 : 5_350_000;
      const baseT = dep === '2027-02-24' ? 4_680_000 : 4_890_000;
      records.push(
        {
          id: `mock_h_g_rt_${i}_${dep}`,
          checked_at: ts,
          source: 'google',
          origin: 'HAN',
          destination: 'TPE',
          depart_date: dep,
          return_date: ret,
          trip: 'roundtrip',
          price: Math.round((baseG * f) / 1000) * 1000,
          airline: 'VietJet Air',
          manual: false
        },
        {
          id: `mock_h_a_rt_${i}_${dep}`,
          checked_at: ts,
          source: 'aviasales',
          origin: 'HAN',
          destination: 'TPE',
          depart_date: dep,
          return_date: ret,
          trip: 'roundtrip',
          price: Math.round((baseA * (f + 0.01)) / 1000) * 1000,
          airline: 'VN',
          manual: false
        },
        {
          id: `mock_h_t_rt_${i}_${dep}`,
          checked_at: ts,
          source: 'traveloka',
          origin: 'HAN',
          destination: 'TPE',
          depart_date: dep,
          return_date: ret,
          trip: 'roundtrip',
          price: Math.round((baseT * (f - 0.01)) / 1000) * 1000,
          airline: 'VietJet Air',
          manual: true
        },
        {
          id: `mock_h_g_ow_${i}_${dep}`,
          checked_at: ts,
          source: 'google',
          origin: 'HAN',
          destination: 'TPE',
          depart_date: dep,
          return_date: null,
          trip: 'oneway',
          price: Math.round((baseG * 0.56 * f) / 1000) * 1000,
          airline: 'VietJet Air',
          manual: false
        },
        {
          id: `mock_h_a_ow_${i}_${dep}`,
          checked_at: ts,
          source: 'aviasales',
          origin: 'HAN',
          destination: 'TPE',
          depart_date: dep,
          return_date: null,
          trip: 'oneway',
          price: Math.round((baseA * 0.56 * f) / 1000) * 1000,
          airline: 'VJ',
          manual: false
        },
        {
          id: `mock_h_t_ow_${i}_${dep}`,
          checked_at: ts,
          source: 'traveloka',
          origin: 'HAN',
          destination: 'TPE',
          depart_date: dep,
          return_date: null,
          trip: 'oneway',
          price: Math.round((baseT * 0.56 * (f - 0.01)) / 1000) * 1000,
          airline: 'VietJet Air',
          manual: true
        }
      );
    }
  }

  const entries = [
    {
      saved_at: latestAt,
      route_key: 'HAN-TPE-2027-02-24-2027-03-03',
      origin: 'HAN',
      destination: 'TPE',
      depart: '2027-02-24',
      return: '2027-03-03',
      source: 'Traveloka',
      link: 'https://www.traveloka.com/vi-vn/flight/fullsearch?ap=HAN.TPE&dt=24-02-2027.03-03-2027&ps=1.0.0&sc=ECONOMY',
      items: [
        { airline: 'VietJet Air', dep_time: '07:35', arr_time: '11:15', day_offset: 0, duration: 160, stops: 0, price: 3_650_000 },
        { airline: 'Scoot', dep_time: '23:40', arr_time: '09:55', day_offset: 1, duration: 555, stops: 1, price: 4_250_000 }
      ]
    }
  ];

  return { entries, records };
}

/* ---------- đọc / ghi tệp an toàn ---------- */
const writeChains = new Map();

function queueWrite(file, fn) {
  const prev = writeChains.get(file) || Promise.resolve();
  const next = prev.then(fn, fn);
  writeChains.set(file, next);
  return next;
}

async function writeAtomic(file, store) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
  try {
    await writeFile(tmp, JSON.stringify(store, null, 2), 'utf8');
    await rename(tmp, file);
  } catch (err) {
    try { await unlink(tmp); } catch { /* bỏ qua */ }
    throw err;
  }
}

export async function readStore(file, { mock = false } = {}) {
  if (mock && !existsSync(file)) {
    const seed = buildMockSeed();
    await queueWrite(file, async () => {
      if (!existsSync(file)) await writeAtomic(file, seed);
    });
    return seed;
  }
  try {
    const raw = await readFile(file, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      entries: Array.isArray(parsed && parsed.entries) ? parsed.entries : [],
      records: Array.isArray(parsed && parsed.records) ? parsed.records : []
    };
  } catch {
    if (mock) {
      const seed = buildMockSeed();
      await queueWrite(file, () => writeAtomic(file, seed));
      return seed;
    }
    return { entries: [], records: [] };
  }
}

/* ---------- chuyển đổi entries (tự dán) sang bản ghi lịch sử ---------- */
export function deriveRecordsFromEntries(entries) {
  const out = [];
  for (let idx = 0; idx < entries.length; idx++) {
    const e = entries[idx];
    if (!e || typeof e !== 'object' || !Array.isArray(e.items) || !e.items.length) continue;
    const validItems = e.items.filter((it) => it && typeof it.price === 'number' && it.price > 0);
    if (!validItems.length) continue;
    const cheapest = [...validItems].sort((a, b) => a.price - b.price)[0];
    const src = normalizeSource(e.source) || 'other';
    const ret = e.return && realDay(e.return) ? e.return : null;
    const id = `entry_${idx}_${String(e.saved_at || '').replace(/[^0-9]/g, '').slice(0, 14)}`;
    out.push({
      id,
      checked_at: e.saved_at || new Date().toISOString(),
      source: src,
      origin: String(e.origin || '').toUpperCase(),
      destination: String(e.destination || '').toUpperCase(),
      depart_date: e.depart,
      return_date: ret,
      trip: ret ? 'roundtrip' : 'oneway',
      price: Math.round(cheapest.price),
      airline: cheapest.airline || '',
      link: e.link || '',
      note: `Dán từ ${e.source || sourceDisplayName(src)} (${validItems.length} chuyến)`,
      manual: true,
      from_entry: true
    });
  }
  return out;
}

/* ---------- truy vấn lịch sử giá ---------- */
export async function getHistory(file, { origin = '', destination = '', mock = false } = {}) {
  const store = await readStore(file, { mock });
  const derived = deriveRecordsFromEntries(store.entries);
  const all = [...derived, ...store.records].filter((r) => {
    if (!r || typeof r.price !== 'number' || !realDay(r.depart_date)) return false;
    if (origin && r.origin !== origin) return false;
    if (destination && r.destination !== destination) return false;
    return true;
  });
  all.sort((a, b) => String(a.checked_at || '').localeCompare(String(b.checked_at || '')));
  const lastChecked = all.length ? all[all.length - 1].checked_at : null;
  return { records: all, last_checked: lastChecked, count: all.length };
}

/* ---------- truy vấn vé tự dán / nhập tay theo tuyến + ngày ---------- */
export async function getManualItems(file, { origin = '', destination = '', depart = '', ret = '', oneway = false, mock = false } = {}) {
  const store = await readStore(file, { mock });
  const items = [];
  for (let i = store.entries.length - 1; i >= 0; i--) {
    const e = store.entries[i];
    if (!e || typeof e !== 'object') continue;
    if (origin && e.origin !== origin) continue;
    if (destination && e.destination !== destination) continue;
    if (depart && e.depart !== depart) continue;
    if (oneway) {
      if (e.return) continue;
    } else if (ret) {
      if (e.return !== ret) continue;
    }
    const list = Array.isArray(e.items) ? e.items : [];
    const entryBeforeTax = Boolean(e.before_tax) || /chưa\s*gồm\s*thuế/i.test(String(e.source || ''));
    for (let j = 0; j < list.length; j++) {
      const it = list[j];
      if (!it || typeof it.price !== 'number' || it.price <= 0) continue;
      items.push({
        id: `srv_e${i}_${j}`,
        saved_at: e.saved_at || '',
        source: e.source || 'Khác',
        source_code: normalizeSource(e.source) || 'other',
        label: e.label || '',
        agent: Boolean(e.agent),
        before_tax: Boolean(it.before_tax || entryBeforeTax),
        baggage: it.baggage || '',
        self_transfer: Boolean(it.self_transfer),
        origin: e.origin,
        destination: e.destination,
        depart: e.depart,
        return: e.return || null,
        link: e.link || '',
        airline: it.airline || 'Hãng chưa rõ',
        dep_time: it.dep_time || '',
        arr_time: it.arr_time || '',
        day_offset: Number(it.day_offset) || 0,
        duration: typeof it.duration === 'number' ? it.duration : null,
        stops: typeof it.stops === 'number' ? it.stops : null,
        price: Math.round(it.price),
        from_server: true
      });
    }
  }
  // Cũng đưa bản ghi nhập tay đơn lẻ (store.records với manual: true) vào danh sách nếu khớp tuyến+ngày
  for (const r of store.records) {
    if (!r || !r.manual) continue;
    if (origin && r.origin !== origin) continue;
    if (destination && r.destination !== destination) continue;
    if (depart && r.depart_date !== depart) continue;
    if (oneway) {
      if (r.trip !== 'oneway' || r.return_date) continue;
    } else if (ret) {
      if (r.return_date !== ret) continue;
    }
    items.push({
      id: r.id,
      saved_at: r.checked_at || '',
      source: sourceDisplayName(r.source),
      source_code: r.source,
      origin: r.origin,
      destination: r.destination,
      depart: r.depart_date,
      return: r.return_date || null,
      link: r.link || '',
      airline: r.airline || 'Hãng chưa rõ',
      dep_time: '',
      arr_time: '',
      day_offset: 0,
      duration: null,
      stops: null,
      price: Math.round(r.price),
      note: r.note || '',
      from_server: true
    });
  }
  return items;
}

/* ---------- kiểm tra dữ liệu đầu vào ---------- */
export function validateManualBatchPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Dữ liệu phải là đối tượng JSON.' };
  }
  const origin = String(body.origin || '').trim().toUpperCase();
  const destination = String(body.destination || '').trim().toUpperCase();
  const depart = String(body.depart || '').trim();
  const ret = body.return ? String(body.return).trim() : '';
  const source = String(body.source || '').trim().slice(0, 40);
  const link = body.link ? String(body.link).trim() : '';

  if (!IATA.test(origin)) return { error: 'origin không hợp lệ (cần mã IATA 3 chữ).' };
  if (!IATA.test(destination)) return { error: 'destination không hợp lệ (cần mã IATA 3 chữ).' };
  if (origin === destination) return { error: 'Điểm đi và điểm đến không được trùng nhau.' };
  if (!realDay(depart)) return { error: 'depart không hợp lệ (cần YYYY-MM-DD).' };
  if (ret && (!realDay(ret) || ret < depart)) return { error: 'return không hợp lệ.' };
  if (!source) return { error: 'Thiếu tên nguồn (source).' };
  if (link && !SAFE_HTTP_URL.test(link)) return { error: 'Liên kết nguồn không hợp lệ.' };

  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
    return { error: 'items phải là mảng từ 1 đến 50 chuyến.' };
  }
  const cleanItems = [];
  for (let i = 0; i < body.items.length; i++) {
    const it = body.items[i];
    if (!it || typeof it !== 'object') return { error: `Chuyến #${i + 1} không hợp lệ.` };
    const price = Math.round(Number(it.price));
    if (!Number.isFinite(price) || price < 100_000 || price > 500_000_000) {
      return { error: `Chuyến #${i + 1}: giá phải từ 100.000 đến 500.000.000 VND.` };
    }
    const airline = String(it.airline || 'Hãng chưa rõ').trim().slice(0, 80) || 'Hãng chưa rõ';
    const dep_time = it.dep_time ? String(it.dep_time).trim() : '';
    const arr_time = it.arr_time ? String(it.arr_time).trim() : '';
    if (dep_time && !HHMM.test(dep_time)) return { error: `Chuyến #${i + 1}: dep_time phải dạng HH:MM.` };
    if (arr_time && !HHMM.test(arr_time)) return { error: `Chuyến #${i + 1}: arr_time phải dạng HH:MM.` };
    const day_offset = it.day_offset === undefined || it.day_offset === null || it.day_offset === ''
      ? 0 : Number(it.day_offset);
    if (!Number.isInteger(day_offset) || day_offset < 0 || day_offset > 2) {
      return { error: `Chuyến #${i + 1}: day_offset phải là 0, 1 hoặc 2.` };
    }
    const duration = it.duration === undefined || it.duration === null || it.duration === ''
      ? null : Math.round(Number(it.duration));
    if (duration !== null && (!Number.isFinite(duration) || duration < 0 || duration > 6000)) {
      return { error: `Chuyến #${i + 1}: duration không hợp lệ.` };
    }
    const stops = it.stops === undefined || it.stops === null || it.stops === ''
      ? null : Number(it.stops);
    if (stops !== null && (!Number.isInteger(stops) || stops < 0 || stops > 5)) {
      return { error: `Chuyến #${i + 1}: stops phải từ 0 đến 5.` };
    }
    const baggage = it.baggage ? String(it.baggage).trim().slice(0, 60) : '';
    const self_transfer = typeof it.self_transfer === 'boolean' ? it.self_transfer : undefined;
    const before_tax = typeof it.before_tax === 'boolean' ? it.before_tax : undefined;
    cleanItems.push({
      airline,
      dep_time,
      arr_time,
      day_offset,
      duration,
      stops,
      price,
      ...(baggage ? { baggage } : {}),
      ...(self_transfer !== undefined ? { self_transfer } : {}),
      ...(before_tax !== undefined ? { before_tax } : {})
    });
  }

  const label = body.label ? String(body.label).trim().slice(0, 60) : '';
  const before_tax = typeof body.before_tax === 'boolean' ? body.before_tax : undefined;
  const agent = typeof body.agent === 'boolean' ? body.agent : undefined;

  return {
    data: {
      origin,
      destination,
      depart,
      return: ret || null,
      source,
      link: link || '',
      ...(label ? { label } : {}),
      ...(before_tax !== undefined ? { before_tax } : {}),
      ...(agent !== undefined ? { agent } : {}),
      items: cleanItems
    }
  };
}

export function validateManualRecordPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Dữ liệu phải là đối tượng JSON.' };
  }
  const source = normalizeSource(body.source);
  if (!source || !ALLOWED_SOURCES.has(source)) {
    return { error: 'Nguồn không hợp lệ (chọn: traveloka, tripcom, vietjet, vna, other, aviasales, google).' };
  }
  const origin = String(body.origin || 'HAN').trim().toUpperCase();
  const destination = String(body.destination || 'TPE').trim().toUpperCase();
  const depart_date = String(body.depart_date || body.depart || '').trim();
  const return_date = body.return_date || body.return ? String(body.return_date || body.return).trim() : '';
  const price = Math.round(Number(body.price));
  const airline = body.airline ? String(body.airline).trim().slice(0, 80) : '';
  const link = body.link ? String(body.link).trim() : '';
  const note = body.note ? String(body.note).trim() : '';

  if (!IATA.test(origin)) return { error: 'origin không hợp lệ (cần mã IATA 3 chữ).' };
  if (!IATA.test(destination)) return { error: 'destination không hợp lệ (cần mã IATA 3 chữ).' };
  if (origin === destination) return { error: 'Điểm đi và điểm đến không được trùng nhau.' };
  if (!realDay(depart_date)) return { error: 'Ngày đi không hợp lệ (cần YYYY-MM-DD).' };
  if (return_date && (!realDay(return_date) || return_date < depart_date)) {
    return { error: 'Ngày về không hợp lệ (phải cùng hoặc sau ngày đi).' };
  }
  if (!Number.isFinite(price) || price < 100_000 || price > 100_000_000) {
    return { error: 'Giá phải là số nguyên từ 100.000 đến 100.000.000 VND.' };
  }
  if (note.length > 120) return { error: 'Ghi chú tối đa 120 ký tự.' };
  if (link && !SAFE_HTTP_URL.test(link)) return { error: 'Liên kết chỉ chấp nhận http:// hoặc https://.' };

  return {
    data: {
      id: makeRecordId('m'),
      checked_at: new Date().toISOString(),
      source,
      origin,
      destination,
      depart_date,
      return_date: return_date || null,
      trip: return_date ? 'roundtrip' : 'oneway',
      price,
      ...(airline ? { airline } : {}),
      ...(link ? { link } : {}),
      ...(note ? { note } : {}),
      manual: true
    }
  };
}

/* ---------- ghi bản ghi & chống trùng 6 giờ ---------- */
export async function saveManualEntry(file, entry, { mock = false } = {}) {
  return queueWrite(file, async () => {
    const store = await readStore(file, { mock });
    store.entries.push(entry);
    if (store.entries.length > MAX_ENTRIES) store.entries = store.entries.slice(-MAX_ENTRIES);
    await writeAtomic(file, store);
    return entry;
  });
}

export async function saveManualRecord(file, record, { mock = false } = {}) {
  return queueWrite(file, async () => {
    const store = await readStore(file, { mock });
    store.records.push(record);
    if (store.records.length > MAX_RECORDS) store.records = store.records.slice(-MAX_RECORDS);
    await writeAtomic(file, store);
    return record;
  });
}

export async function deleteManualRecord(file, id, { mock = false } = {}) {
  return queueWrite(file, async () => {
    const store = await readStore(file, { mock });
    const idx = store.records.findIndex((r) => r && r.id === id);
    if (idx === -1) return { status: 'not_found' };
    if (!store.records[idx].manual) return { status: 'forbidden' };
    store.records.splice(idx, 1);
    await writeAtomic(file, store);
    return { status: 'deleted' };
  });
}

function isDuplicateRecent(existingRecords, candidate) {
  const candTime = Date.parse(candidate.checked_at) || Date.now();
  for (let i = existingRecords.length - 1; i >= 0; i--) {
    const r = existingRecords[i];
    if (!r) continue;
    const rTime = Date.parse(r.checked_at);
    if (Number.isFinite(rTime) && Math.abs(candTime - rTime) > DEDUP_WINDOW_MS) {
      // records được sắp gần như tăng dần theo thời gian, nhưng kiểm tra tiếp để an toàn nếu lịch sử trộn
      continue;
    }
    if (
      r.source === candidate.source &&
      r.origin === candidate.origin &&
      r.destination === candidate.destination &&
      r.depart_date === candidate.depart_date &&
      (r.return_date || null) === (candidate.return_date || null) &&
      r.trip === candidate.trip &&
      r.price === candidate.price
    ) {
      return true;
    }
  }
  return false;
}

export async function appendSnapshotRecords(file, incoming, { mock = false, dedup = true } = {}) {
  return queueWrite(file, async () => {
    const store = await readStore(file, { mock });
    let added = 0;
    let skipped = 0;
    for (const raw of incoming) {
      if (!raw || typeof raw.price !== 'number' || raw.price <= 0 || !realDay(raw.depart_date)) continue;
      const rec = {
        id: raw.id || makeRecordId('t'),
        checked_at: raw.checked_at || new Date().toISOString(),
        source: normalizeSource(raw.source) || 'other',
        origin: String(raw.origin || '').toUpperCase(),
        destination: String(raw.destination || '').toUpperCase(),
        depart_date: raw.depart_date,
        return_date: raw.return_date && realDay(raw.return_date) ? raw.return_date : null,
        trip: raw.trip === 'roundtrip' || raw.return_date ? 'roundtrip' : 'oneway',
        price: Math.round(raw.price),
        ...(raw.airline ? { airline: String(raw.airline).slice(0, 80) } : {}),
        ...(raw.link && SAFE_HTTP_URL.test(raw.link) ? { link: raw.link } : {}),
        ...(raw.note ? { note: String(raw.note).slice(0, 120) } : {}),
        ...(raw.before_tax ? { before_tax: true } : {}),
        manual: Boolean(raw.manual)
      };
      if (dedup && isDuplicateRecent(store.records, rec)) {
        skipped++;
        continue;
      }
      store.records.push(rec);
      added++;
    }
    if (added > 0) {
      if (store.records.length > MAX_RECORDS) store.records = store.records.slice(-MAX_RECORDS);
      await writeAtomic(file, store);
    }
    return { added, skipped, total: store.records.length };
  });
}
