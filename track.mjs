#!/usr/bin/env node
// ghim. — chụp giá vé theo ngày (Aviasales + Google Flights cục bộ nếu bật) và lưu vào data/price-history.json.
// Dùng:
//   node track.mjs
//   node track.mjs --origin=HAN --destination=TPE --month=2027-02 --return-month=2027-03
//   node track.mjs --mock
//   node track.mjs --no-google
//
// Giới hạn Google Flights: tối đa 1 tuyến × 7 ngày mỗi lần chạy, giãn cách >= 3 giây giữa các lượt gọi.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IATA,
  MONTH,
  dayNum,
  isoDay,
  liveCalendar,
  liveDates,
  loadDotEnv,
  mockCalendar,
  mockDates,
  realDay,
  sleep
} from './lib/travelpayouts.mjs';
import { appendSnapshotRecords, getHistoryFile } from './lib/price-store.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const GOOGLE_MAX_DAYS = 7;
const GOOGLE_GAP_MS = 3_200;

function nextMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function checkGoogleHealth(liveBase) {
  try {
    const res = await fetch(`${liveBase}/health`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2500)
    });
    if (!res.ok) return false;
    const body = await res.json();
    return Boolean(body && body.ok);
  } catch {
    return false;
  }
}

async function fetchGoogleDay(liveBase, origin, destination, depart, ret) {
  const isRT = Boolean(ret && realDay(ret));
  const trip = isRT ? 'round-trip' : 'one-way';
  const legs = isRT
    ? `${origin}-${destination}-${depart},${destination}-${origin}-${ret}`
    : `${origin}-${destination}-${depart}`;
  const url = `${liveBase}/search?trip=${encodeURIComponent(trip)}&legs=${encodeURIComponent(legs)}&direct=0`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(45_000)
  });
  if (!res.ok) return null;
  const body = await res.json();
  const list = Array.isArray(body && body.results) ? body.results : [];
  const priced = list.filter((r) => r && typeof r.price === 'number' && r.price > 0).sort((a, b) => a.price - b.price);
  if (!priced.length) return null;
  const best = priced[0];
  return {
    price: Math.round(best.price),
    airline: Array.isArray(best.airlines) && best.airlines.length ? best.airlines.join(', ') : (best.carrier || ''),
    link: best.google_url || ''
  };
}

export async function runTrack(opts = {}) {
  const dotenv = loadDotEnv(path.join(ROOT, '.env'));
  const env = (k, d = '') => (process.env[k] ?? dotenv[k] ?? d).toString().trim();

  const origin = String(opts.origin || 'HAN').trim().toUpperCase();
  const destination = String(opts.destination || 'TPE').trim().toUpperCase();
  const month = String(opts.month || '2027-02').trim();
  const returnMonth = String(opts.returnMonth || nextMonth(month)).trim();
  const focusDepart = realDay(opts.depart || '') ? opts.depart : `${month}-24`;
  const focusReturn = realDay(opts.ret || '') ? opts.ret : isoDay(dayNum(focusDepart) + 7);
  const mock = Boolean(opts.mock ?? /^(1|true|yes)$/i.test(env('MOCK')));
  const token = opts.token ?? env('TRAVELPAYOUTS_TOKEN');
  const market = (opts.market ?? env('TRAVELPAYOUTS_MARKET')).toLowerCase();
  const livePort = Number(opts.livePort || env('LIVE_FLIGHTS_PORT', '5175')) || 5175;
  const liveBase = `http://127.0.0.1:${livePort}`;
  const includeGoogle = Boolean(opts.includeGoogle);
  const googleDays = Math.min(GOOGLE_MAX_DAYS, Math.max(1, Number(opts.googleDays) || GOOGLE_MAX_DAYS));

  if (!IATA.test(origin) || !IATA.test(destination) || origin === destination) {
    throw new Error('Mã sân bay origin/destination không hợp lệ.');
  }
  if (!MONTH.test(month) || !MONTH.test(returnMonth)) {
    throw new Error('Tháng không hợp lệ (cần YYYY-MM).');
  }

  const checked_at = new Date().toISOString();
  const incoming = [];
  const errors = [];
  const counts = { aviasales_oneway: 0, aviasales_roundtrip: 0, google: 0 };

  // 1. Aviasales một chiều theo từng ngày trong tháng (grouped_prices)
  if (mock || token) {
    try {
      const qCal = { origin, destination, month, direct: false, nights: 0 };
      const cal = mock
        ? await mockCalendar(qCal, { delay: false })
        : await liveCalendar(qCal, { token, market });
      for (const t of (cal && cal.data) || []) {
        const dep = t && (t.date || String(t.departure_at || '').slice(0, 10));
        if (!realDay(dep) || typeof t.price !== 'number' || t.price <= 0) continue;
        // Chỉ lấy một chiều nếu không có return_at, hoặc lưu theo đúng loại trả về
        const ret = t.return_at && realDay(String(t.return_at).slice(0, 10)) ? String(t.return_at).slice(0, 10) : null;
        incoming.push({
          checked_at,
          source: 'aviasales',
          origin,
          destination,
          depart_date: dep,
          return_date: ret,
          trip: ret ? 'roundtrip' : 'oneway',
          price: Math.round(t.price),
          airline: t.airline || '',
          link: t.link || '',
          manual: false
        });
        if (ret) counts.aviasales_roundtrip++;
        else counts.aviasales_oneway++;
      }
    } catch (err) {
      errors.push(`aviasales_calendar: ${err.message || err}`);
    }

    // 2. Aviasales khứ hồi tháng 2027-02 / 2027-03 (prices_for_dates)
    try {
      const qRT = { origin, destination, depart: month, ret: returnMonth, direct: false, oneway: false };
      const list = mock
        ? await mockDates(qRT, { delay: false })
        : await liveDates(qRT, { token, market });
      const bestByDay = new Map();
      for (const t of list || []) {
        const dep = String(t.departure_at || '').slice(0, 10);
        const ret = String(t.return_at || '').slice(0, 10);
        if (!realDay(dep) || !realDay(ret) || typeof t.price !== 'number' || t.price <= 0) continue;
        const prev = bestByDay.get(dep);
        if (!prev || t.price < prev.price) bestByDay.set(dep, { ...t, dep, ret });
      }
      // Bổ sung đúng ngày trọng tâm (24/02 → 03/03) nếu chưa có
      if (realDay(focusDepart) && realDay(focusReturn)) {
        try {
          const exactQ = { origin, destination, depart: focusDepart, ret: focusReturn, direct: false, oneway: false };
          const exactList = mock
            ? await mockDates(exactQ, { delay: false })
            : await liveDates(exactQ, { token, market });
          if (exactList && exactList.length && typeof exactList[0].price === 'number') {
            const best = exactList[0];
            const prev = bestByDay.get(focusDepart);
            if (!prev || best.price < prev.price) {
              bestByDay.set(focusDepart, { ...best, dep: focusDepart, ret: focusReturn });
            }
          }
        } catch { /* bỏ qua nếu ngày cụ thể trống */ }
      }
      for (const t of bestByDay.values()) {
        incoming.push({
          checked_at,
          source: 'aviasales',
          origin,
          destination,
          depart_date: t.dep,
          return_date: t.ret,
          trip: 'roundtrip',
          price: Math.round(t.price),
          airline: t.airline || '',
          link: t.link || '',
          manual: false
        });
        counts.aviasales_roundtrip++;
      }
    } catch (err) {
      errors.push(`aviasales_roundtrip: ${err.message || err}`);
    }
  } else {
    errors.push('aviasales: thiếu TRAVELPAYOUTS_TOKEN');
  }

  // 3. Google Flights cục bộ (tối đa 1 tuyến × 7 ngày, giãn cách >= 3 giây)
  if (includeGoogle && !mock) {
    const ok = await checkGoogleHealth(liveBase);
    if (ok) {
      const center = dayNum(focusDepart);
      const half = Math.floor(googleDays / 2);
      const nights = Math.max(1, dayNum(focusReturn) - dayNum(focusDepart));
      const days = [];
      for (let i = 0; i < googleDays; i++) {
        days.push(isoDay(center - half + i));
      }
      for (let i = 0; i < days.length; i++) {
        const dep = days[i];
        const ret = isoDay(dayNum(dep) + nights);
        if (i > 0) await sleep(GOOGLE_GAP_MS);
        try {
          const hit = await fetchGoogleDay(liveBase, origin, destination, dep, ret);
          if (hit) {
            incoming.push({
              checked_at,
              source: 'google',
              origin,
              destination,
              depart_date: dep,
              return_date: ret,
              trip: 'roundtrip',
              price: hit.price,
              airline: hit.airline,
              link: hit.link,
              manual: false
            });
            counts.google++;
          }
        } catch (err) {
          errors.push(`google_${dep}: ${err.message || err}`);
        }
      }
    }
  }

  const file = getHistoryFile(ROOT, mock);
  // Khi MOCK=1 gọi từ nút "Cập nhật giá Aviasales", thêm một chút biến động nhẹ trên ngày trọng tâm nếu bị trùng 6 giờ
  const saved = await appendSnapshotRecords(file, incoming, { mock, dedup: true });

  return {
    ok: true,
    mock,
    checked_at,
    origin,
    destination,
    month,
    return_month: returnMonth,
    fetched: incoming.length,
    counts,
    added: saved.added,
    skipped: saved.skipped,
    total: saved.total,
    errors
  };
}

function parseCli(argv) {
  const opts = { includeGoogle: true };
  for (const arg of argv) {
    if (arg === '--mock') opts.mock = true;
    else if (arg === '--no-google') opts.includeGoogle = false;
    else if (arg.startsWith('--origin=')) opts.origin = arg.slice(9);
    else if (arg.startsWith('--destination=')) opts.destination = arg.slice(14);
    else if (arg.startsWith('--month=')) opts.month = arg.slice(8);
    else if (arg.startsWith('--return-month=')) opts.returnMonth = arg.slice(15);
    else if (arg.startsWith('--depart=')) opts.depart = arg.slice(9);
    else if (arg.startsWith('--return=')) opts.ret = arg.slice(9);
    else if (arg.startsWith('--google-days=')) opts.googleDays = Number(arg.slice(14));
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = parseCli(process.argv.slice(2));
  runTrack(opts)
    .then((res) => {
      console.log(
        `[track] ${res.origin}->${res.destination} (${res.month}/${res.return_month})${res.mock ? ' [MOCK]' : ''}: ` +
        `lấy ${res.fetched} giá, lưu mới ${res.added}, bỏ qua trùng ${res.skipped} (tổng ${res.total}).`
      );
      if (res.errors.length) {
        console.log(`[track] Lưu ý: ${res.errors.join('; ')}`);
      }
    })
    .catch((err) => {
      console.error('[track] Lỗi:', err.message || err);
      process.exitCode = 1;
    });
}
