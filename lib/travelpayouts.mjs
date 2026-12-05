// ghim. — hàm dùng chung cho Travelpayouts / Aviasales Data API & dữ liệu mẫu.
// Dùng bởi cả server.mjs và track.mjs. Node 22+, không dependency.

import { readFileSync } from 'node:fs';

export const API = 'https://api.travelpayouts.com';
export const PLACES_API = 'https://autocomplete.travelpayouts.com/places2';
export const CURRENCY = 'vnd';
export const TIMEOUT_MS = 10_000;
export const PLACES_TIMEOUT_MS = 8_000;

export const IATA = /^[A-Z]{3}$/;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function loadDotEnv(file) {
  const out = {};
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return out; }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    out[m[1]] = v;
  }
  return out;
}

export function realDay(s) {
  if (!DAY.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
export const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (n) => {
  const d = new Date(n * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
export const daysInMonth = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();

export const searchLink = (o, d, dep, ret) =>
  `https://www.aviasales.com/search/${o}${dep.slice(8, 10)}${dep.slice(5, 7)}${d}${ret ? ret.slice(8, 10) + ret.slice(5, 7) : ''}1`;

export function normalize(t, q) {
  const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  const rel = typeof t.link === 'string' && t.link ? (t.link.startsWith('/') ? t.link : '/' + t.link) : '';
  const dep = String(t.departure_at || '');
  const ret = String(t.return_at || '');
  return {
    price: num(t.price ?? t.value),
    currency: CURRENCY,
    airline: String(t.airline || ''),
    flight_number: t.flight_number === undefined || t.flight_number === null ? '' : String(t.flight_number),
    departure_at: dep,
    return_at: ret,
    transfers: num(t.transfers ?? t.number_of_changes),
    return_transfers: num(t.return_transfers),
    duration: num(t.duration),
    duration_to: num(t.duration_to),
    duration_back: num(t.duration_back),
    origin_airport: String(t.origin_airport || t.origin || q.origin),
    destination_airport: String(t.destination_airport || t.destination || q.destination),
    link: rel ? 'https://www.aviasales.com' + rel : searchLink(q.origin, q.destination, dep.slice(0, 10) || q.depart, ret.slice(0, 10) || q.ret)
  };
}

export class UpstreamError extends Error {
  constructor(code, status, detail) {
    super(code);
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

export async function tp(pathname, params, token) {
  const url = new URL(pathname, API);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  let res;
  try {
    res = await fetch(url, {
      headers: { 'X-Access-Token': token, Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (e) {
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new UpstreamError('timeout', 504);
    throw new UpstreamError('network', 502);
  }
  let body = null;
  try { body = await res.json(); } catch { /* không phải JSON */ }
  if (!res.ok || !body || body.success === false) {
    const detail = body && (body.error || body.message) ? String(body.error || body.message).slice(0, 200) : undefined;
    throw new UpstreamError('upstream', res.ok ? 502 : res.status, detail);
  }
  return body;
}

export async function livePlaces(term) {
  const url = new URL(PLACES_API);
  url.searchParams.set('term', term);
  url.searchParams.set('locale', 'en');
  url.searchParams.append('types[]', 'city');
  url.searchParams.append('types[]', 'airport');
  let res;
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' },
      signal: AbortSignal.timeout(PLACES_TIMEOUT_MS)
    });
  } catch (e) {
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new UpstreamError('timeout', 504);
    throw new UpstreamError('network', 502);
  }
  let body = null;
  try { body = await res.json(); } catch { /* không phải JSON */ }
  if (!res.ok || !Array.isArray(body)) {
    throw new UpstreamError('upstream', res.ok ? 502 : res.status);
  }
  const out = [];
  const seen = new Set();
  for (const item of body) {
    if (!item || typeof item !== 'object') continue;
    const code = String(item.code || '').toUpperCase();
    if (!IATA.test(code)) continue;
    const type = item.type === 'airport' ? 'airport' : 'city';
    const uniq = `${type}:${code}`;
    if (seen.has(uniq)) continue;
    seen.add(uniq);
    out.push({
      code,
      type,
      name: String(item.name || ''),
      city_name: String(item.city_name || (type === 'city' ? item.name : '') || ''),
      country_name: String(item.country_name || '')
    });
    if (out.length >= 8) break;
  }
  return out;
}

export async function liveDates(q, { token, market = '' }) {
  const oneWay = Boolean(q.oneway || !q.ret);
  const body = await tp('/aviasales/v3/prices_for_dates', {
    origin: q.origin,
    destination: q.destination,
    departure_at: q.depart,
    return_at: oneWay ? undefined : q.ret,
    one_way: oneWay ? 'true' : 'false',
    direct: q.direct ? 'true' : 'false',
    sorting: 'price',
    unique: 'false',
    limit: 30,
    page: 1,
    currency: CURRENCY,
    market: market || undefined
  }, token);
  const list = Array.isArray(body.data) ? body.data : [];
  return list.map((t) => normalize(t, q)).filter((t) => t.price !== null).sort((a, b) => a.price - b.price);
}

export async function liveCalendar(q, { token, market = '' }) {
  const base = {
    origin: q.origin,
    destination: q.destination,
    departure_at: q.month,
    group_by: 'departure_at',
    direct: q.direct ? 'true' : 'false',
    currency: CURRENCY,
    market: market || undefined
  };
  const toList = (data) => Object.entries(data || {})
    .map(([key, t]) => ({ date: DAY.test(key) ? key : String(t.departure_at || '').slice(0, 10), ...normalize(t, { ...q, depart: key }) }))
    .filter((t) => t.price !== null && t.date.startsWith(q.month));
  let v3err = null;
  try {
    if (q.nights) {
      const exact = toList((await tp('/aviasales/v3/grouped_prices', { ...base, trip_duration: q.nights }, token)).data);
      if (exact.length) return { source: 'grouped_prices', exact_length: true, data: exact };
    }
    const any = toList((await tp('/aviasales/v3/grouped_prices', base, token)).data);
    if (any.length || !q.nights) return { source: 'grouped_prices', exact_length: !q.nights, data: any };
  } catch (e) {
    if (!(e instanceof UpstreamError) || e.code !== 'upstream') throw e;
    v3err = e;
  }
  try {
    const body = await tp('/v1/prices/calendar', {
      origin: q.origin,
      destination: q.destination,
      depart_date: q.month,
      calendar_type: 'departure_date',
      length: q.nights || undefined,
      currency: CURRENCY,
      market: market || undefined
    }, token);
    const list = toList(body.data).filter((t) => !q.direct || t.transfers === 0);
    return { source: 'v1_calendar', exact_length: Boolean(q.nights), data: list };
  } catch (e) {
    throw v3err || e;
  }
}

/* ---------- dữ liệu mẫu (--mock) ---------- */
export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOCK_DIRECT = {
  'SGN-TPE': ['VJ', 'VN', 'BR', 'CI', 'JX'], 'HAN-TPE': ['VJ', 'VN', 'CI', 'BR'], 'DAD-TPE': ['VJ'],
  'SGN-KHH': ['VJ'], 'HAN-KHH': ['VJ'], 'SGN-TSA': [], 'HAN-TSA': []
};
const MOCK_VIA = [['CX', 'HKG'], ['TR', 'SIN'], ['MH', 'KUL'], ['PR', 'MNL'], ['5J', 'MNL'], ['FD', 'BKK'], ['OD', 'KUL']];
const LCC = new Set(['VJ', 'TR', '5J', 'FD', 'OD']);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function mockTickets(o, d, dep, ret, direct) {
  const r = rng(hash(`${o}${d}${dep}${ret}`));
  const directs = MOCK_DIRECT[`${o}-${d}`] || (r() < 0.7 ? ['VN', 'VJ'] : ['NH', 'BR']);
  const dow = new Date(dayNum(dep) * 86400000).getUTCDay();
  const weekend = dow === 5 || dow === 6 || dow === 0 ? 1.1 : 1;
  const farOrigin = o === 'CXR' ? 1.12 : o === 'DAD' ? 1.05 : 1;
  const oneWayScale = ret ? 1 : 0.56;
  const base = 4_150_000 * oneWayScale * weekend * farOrigin * (0.92 + r() * 0.18);
  if (r() < 0.08) return [];
  const out = [];
  const time = (h, m) => `${pad(h)}:${pad(m)}:00`;
  for (const al of directs) {
    const n = al === 'VJ' ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const p = base * (LCC.has(al) ? 1 + r() * 0.25 : 1.35 + r() * 0.5);
      const dur = 205 + Math.round(r() * 30);
      out.push({ al, p, t: 0, rt: 0, dur, back: dur - 15 + Math.round(r() * 20), dh: 6 + Math.floor(r() * 16), rh: 7 + Math.floor(r() * 15), via: '' });
    }
  }
  if (!direct) {
    const pick = MOCK_VIA.filter(() => r() < 0.65);
    for (const [al, via] of pick) {
      const p = base * (LCC.has(al) ? 0.95 + r() * 0.3 : 1.2 + r() * 0.55);
      const dur = 360 + Math.round(r() * 600);
      out.push({ al, p, t: 1, rt: r() < 0.8 ? 1 : 2, dur, back: 360 + Math.round(r() * 600), dh: 5 + Math.floor(r() * 17), rh: 6 + Math.floor(r() * 16), via });
    }
  }
  return out.map((x) => {
    const price = Math.round(x.p / 1000) * 1000;
    const fn = String(100 + Math.floor(r() * 899));
    const dm = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55][Math.floor(r() * 12)];
    const rm = [0, 10, 20, 30, 40, 50][Math.floor(r() * 6)];
    return {
      price,
      airline: x.al,
      flight_number: fn,
      departure_at: `${dep}T${time(x.dh, dm)}+07:00`,
      return_at: ret ? `${ret}T${time(x.rh, rm)}+08:00` : '',
      transfers: x.t,
      return_transfers: ret ? x.rt : null,
      duration: ret ? x.dur + x.back : x.dur,
      duration_to: x.dur,
      duration_back: ret ? x.back : null,
      origin_airport: o,
      destination_airport: d,
      link: `/search/${o}${dep.slice(8, 10)}${dep.slice(5, 7)}${d}${ret ? ret.slice(8, 10) + ret.slice(5, 7) : ''}1`
    };
  }).sort((a, b) => a.price - b.price);
}

export async function mockDates(q, { delay = true } = {}) {
  if (delay) await sleep(350 + Math.random() * 300);
  if (MONTH.test(q.depart)) {
    const n = daysInMonth(q.depart);
    const out = [];
    const retIsMonth = MONTH.test(q.ret);
    const retMax = retIsMonth ? daysInMonth(q.ret) : 0;
    for (let i = 1; i <= n; i += 2) {
      const dep = `${q.depart}-${pad(i)}`;
      let ret = q.ret;
      if (retIsMonth) {
        const cand = isoDay(dayNum(dep) + 7);
        ret = cand.startsWith(q.ret) ? cand : `${q.ret}-${pad(Math.min(retMax, Math.max(1, i <= 7 ? i : 3)))}`;
        if (ret < dep) continue;
      }
      for (const t of mockTickets(q.origin, q.destination, dep, ret, q.direct).slice(0, 2)) {
        out.push(normalize(t, { ...q, depart: dep, ret }));
      }
    }
    return out.sort((a, b) => a.price - b.price).slice(0, 30);
  }
  return mockTickets(q.origin, q.destination, q.depart, q.ret, q.direct).map((t) => normalize(t, q));
}

export async function mockCalendar(q, { delay = true } = {}) {
  if (delay) await sleep(300 + Math.random() * 300);
  const n = daysInMonth(q.month);
  const data = [];
  for (let i = 1; i <= n; i++) {
    const dep = `${q.month}-${pad(i)}`;
    const ret = q.nights ? isoDay(dayNum(dep) + q.nights) : '';
    const best = mockTickets(q.origin, q.destination, dep, ret, q.direct)[0];
    if (best) data.push({ date: dep, ...normalize(best, { ...q, depart: dep, ret }) });
  }
  return { source: 'mock', exact_length: Boolean(q.nights), data };
}
