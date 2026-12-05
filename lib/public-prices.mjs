import { IATA, MONTH, realDay } from './travelpayouts.mjs';

export function validateWatchlist(list, today = new Date().toISOString().slice(0, 10)) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 5) throw new Error('Watchlist phải có 1–5 tuyến.');
  const ids = new Set();
  for (const r of list) {
    if (!r || !/^[a-z0-9-]{1,40}$/.test(r.id) || ids.has(r.id)) throw new Error('ID tuyến không hợp lệ hoặc trùng.');
    ids.add(r.id);
    if (!IATA.test(r.origin) || !IATA.test(r.destination) || r.origin === r.destination) throw new Error(`IATA không hợp lệ: ${r.id}`);
    if (!realDay(r.depart) || r.depart < today || !['one-way', 'round-trip'].includes(r.trip)) throw new Error(`Ngày đi hoặc loại vé không hợp lệ: ${r.id}`);
    if (r.trip === 'round-trip' && (!realDay(r.return) || r.return <= r.depart)) throw new Error(`Ngày về không hợp lệ: ${r.id}`);
    if (!Number.isInteger(r.flex_days) || r.flex_days < 0 || r.flex_days > 3) throw new Error(`flex_days không hợp lệ: ${r.id}`);
    if (!Array.isArray(r.calendar_months) || r.calendar_months.length > 4 || !r.calendar_months.length || r.calendar_months.some(m => !MONTH.test(m))) throw new Error(`calendar_months không hợp lệ: ${r.id}`);
  }
  return list;
}

const hosts = { google: ['www.google.com'], aviasales: ['www.aviasales.com', 'aviasales.com'], traveloka: ['www.traveloka.com'], vietjet: ['www.vietjetair.com'] };
export function safeLink(raw, source) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || !(hosts[source] || []).includes(u.hostname)) return '';
    if (source === 'google' && !u.pathname.startsWith('/travel/')) return '';
    if (source === 'aviasales' && !u.pathname.startsWith('/search/')) return '';
    const allowed = { google: ['tfs', 'q', 'curr', 'hl'], aviasales: [], traveloka: ['ap', 'dt', 'ps', 'sc'], vietjet: [] }[source];
    for (const key of [...u.searchParams.keys()]) if (!allowed.includes(key)) u.searchParams.delete(key);
    u.hash = '';
    return u.href;
  } catch { return ''; }
}
const price = n => Number.isFinite(Number(n)) && Number(n) >= 100000 && Number(n) <= 500000000 ? Math.round(Number(n)) : null;
const clean = s => String(s || '').replace(/[<>\u0000-\u001f]/g, '').slice(0, 80);
export function keepSourceFlights(current, old, source, failed) {
  return failed ? [...current, ...(old || []).filter(f => f.source === source)] : current;
}
export function sanitizeFlight(f) {
  if (!f || !['google', 'aviasales', 'traveloka', 'vietjet'].includes(f.source) || !price(f.price_vnd)) return null;
  return {
    airlines: (Array.isArray(f.airlines) ? f.airlines : [f.airlines]).map(clean).filter(Boolean).slice(0, 4),
    flight_numbers: (Array.isArray(f.flight_numbers) ? f.flight_numbers : [f.flight_numbers]).map(clean).filter(Boolean).slice(0, 5),
    dep: clean(f.dep), arr: clean(f.arr), day_offset: Math.max(0, Math.min(2, Number(f.day_offset) || 0)),
    duration_min: Math.max(0, Math.min(6000, Number(f.duration_min) || 0)), stops: Math.max(0, Math.min(5, Number(f.stops) || 0)),
    layovers: (Array.isArray(f.layovers) ? f.layovers : []).slice(0, 4).map(l => ({ airport: clean(l.airport), duration_min: Math.max(0, Math.min(3000, Number(l.duration_min) || 0)) })),
    price_vnd: price(f.price_vnd), source: f.source, link: safeLink(f.link, f.source), ...(f.before_tax ? { before_tax: true } : {})
  };
}
export function sanitizePublic(doc) {
  return { schema: 1, updated_at: doc.updated_at, next_update_hint: doc.next_update_hint,
    routes: doc.routes.map(r => ({ id: r.id, origin: r.origin, destination: r.destination, depart: r.depart, return: r.return || null, trip: r.trip,
      flights: Object.fromEntries(['outbound', 'inbound', 'roundtrip'].map(k => [k, (r.flights?.[k] || []).map(sanitizeFlight).filter(Boolean).slice(0, 40)])),
      calendar: Object.fromEntries(['oneway', 'roundtrip'].map(k => [k, Object.fromEntries(Object.entries(r.calendar?.[k] || {}).filter(([d, p]) => realDay(d) && price(p)).map(([d, p]) => [d, price(p)]))])),
      cheapest: r.cheapest ? { price_vnd: price(r.cheapest.price_vnd), source: clean(r.cheapest.source), airlines: clean(r.cheapest.airlines), dep: clean(r.cheapest.dep) } : null,
      sources: (r.sources || []).map(s => ({ name: clean(s.name), updated_at: s.updated_at || null, status: ['ok', 'stale', 'disabled'].includes(s.status) ? s.status : 'stale' }))
    })), history: (doc.history || []).filter(h => h && price(h.cheapest_vnd)).slice(-600).map(h => ({ checked_at: h.checked_at, route_id: h.route_id, cheapest_vnd: price(h.cheapest_vnd), by_source: Object.fromEntries(Object.entries(h.by_source || {}).filter(([s, p]) => ['google', 'aviasales', 'traveloka', 'vietjet'].includes(s) && price(p)).map(([s, p]) => [s, price(p)])) })) };
}
