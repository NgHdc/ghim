#!/usr/bin/env node
// ghim. — máy chủ nhỏ cho trang tĩnh + proxy giá vé Travelpayouts (Aviasales Data API) + lịch sử giá.
// Node 22, không dependency.
//   node server.mjs           chạy thật, cần TRAVELPAYOUTS_TOKEN trong .env hoặc biến môi trường
//   node server.mjs --mock    dữ liệu giả lập để thử giao diện (hoặc MOCK=1), lưu riêng ở data/price-history.mock.json
// Token chỉ nằm ở máy chủ: gửi lên Travelpayouts qua header X-Access-Token, không bao giờ trả xuống trình duyệt.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CURRENCY,
  DAY,
  IATA,
  MONTH,
  UpstreamError,
  liveCalendar,
  liveDates,
  livePlaces,
  loadDotEnv,
  mockCalendar,
  mockDates,
  realDay
} from './lib/travelpayouts.mjs';
import {
  appendSnapshotRecords,
  deleteManualRecord,
  getHistory,
  getHistoryFile,
  getManualItems,
  saveManualEntry,
  saveManualRecord,
  validateManualBatchPayload,
  validateManualRecordPayload
} from './lib/price-store.mjs';
import { runTrack } from './track.mjs';
import {
  findFreshCacheEntry,
  getRunsFile,
  readAgentRuns,
  runTravelokaLookup,
  summarizeTodayRuns,
  validateRouteDate
} from './lib/traveloka-agent.mjs';
import { runVietjetLookup } from './lib/vietjet-agent.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

/* ---------- cấu hình ---------- */
const DOTENV = loadDotEnv(path.join(ROOT, '.env'));
const env = (k, d = '') => (process.env[k] ?? DOTENV[k] ?? d).toString().trim();

const TOKEN = env('TRAVELPAYOUTS_TOKEN');
const MARKET = env('TRAVELPAYOUTS_MARKET').toLowerCase(); // tuỳ chọn, ví dụ "vn"; để trống dùng mặc định của API
const MOCK = process.argv.includes('--mock') || /^(1|true|yes)$/i.test(env('MOCK'));
const PORT = Number(env('PORT', '5173')) || 5173;
const HOST = env('HOST', '127.0.0.1');
const LIVE_ENABLED = !/^(0|false|no)$/i.test(env('LIVE', '1'));
const LIVE_PORT = Number(env('LIVE_PORT') || env('LIVE_FLIGHTS_PORT', '5175')) || 5175;
const LIVE_BASE = `http://127.0.0.1:${LIVE_PORT}`;
const LIVE_TIMEOUT_MS = 65_000;
const LIVE_DATES_TIMEOUT_MS = 60_000;
const LIVE_HEALTH_TIMEOUT_MS = 2_500;
const MANUAL_SINGLE_MAX_BYTES = 10 * 1024;
const MANUAL_BATCH_MAX_BYTES = 200 * 1024;
const HISTORY_FILE = getHistoryFile(ROOT, MOCK);
const AGENT_ENABLED = !/^(0|false|no)$/i.test(env('TRAVELOKA_AGENT', '1'));
const AGENT_MOCK = /^(1|true|yes)$/i.test(env('TRAVELOKA_AGENT_MOCK', '0'));
const TRAVELOKA_TTL_MIN = Math.max(1, Number(env('TRAVELOKA_TTL_MIN', '60')) || 60);
const VIETJET_TTL_MIN = Math.max(1, Number(env('VIETJET_TTL_MIN', String(TRAVELOKA_TTL_MIN))) || TRAVELOKA_TTL_MIN);
const RUNS_FILE = getRunsFile(ROOT, MOCK || AGENT_MOCK);
const AGENT_QUEUE_MAX = 6;
const AGENT_MAX_LEGS = 3;

const CACHE_MS = 30 * 60 * 1000;
const PLACES_CACHE_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 300;

/* ---------- tiện ích ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};

function sendJSON(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(data);
}
const fail = (res, status, error, extra = {}) => sendJSON(res, status, { error, ...extra });

/* ---------- cache ---------- */
const cache = new Map();
function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.exp < Date.now()) { cache.delete(key); return null; }
  return hit.value;
}
function cacheSet(key, value, ttl = CACHE_MS) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { exp: Date.now() + ttl, value });
}

/* ---------- dịch vụ Google Flights trực tiếp (Python) ---------- */
let liveChild = null;
let liveStopping = false;

function findLivePython() {
  const winPy = path.join(ROOT, 'live', '.venv', 'Scripts', 'python.exe');
  if (existsSync(winPy)) return winPy;
  const posixPy = path.join(ROOT, 'live', '.venv', 'bin', 'python');
  if (existsSync(posixPy)) return posixPy;
  return null;
}

async function liveHealth(timeoutMs = LIVE_HEALTH_TIMEOUT_MS) {
  if (!LIVE_ENABLED) return { enabled: false, available: false };
  try {
    const res = await fetch(`${LIVE_BASE}/health`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) return { enabled: true, available: false };
    const body = await res.json();
    if (body && body.ok) {
      return { enabled: true, available: true, version: body.version || null };
    }
    return { enabled: true, available: false };
  } catch {
    return { enabled: true, available: false };
  }
}

async function startLiveService() {
  if (!LIVE_ENABLED) {
    console.log('[live] Đã tắt nguồn Google Flights trực tiếp (LIVE=0).');
    return;
  }
  const existing = await liveHealth(1500);
  if (existing.available) {
    console.log(`[live] Đang dùng dịch vụ Google Flights sẵn có tại ${LIVE_BASE}.`);
    return;
  }
  const py = findLivePython();
  const script = path.join(ROOT, 'live', 'live_flights.py');
  if (!py || !existsSync(script)) {
    console.log('[live] Không thấy live/.venv — chạy tiếp không có nguồn Google Flights trực tiếp.');
    return;
  }
  liveChild = spawn(py, [script], {
    cwd: ROOT,
    env: {
      ...process.env,
      PYTHONUTF8: '1',
      LIVE_PORT: String(LIVE_PORT),
      LIVE_FLIGHTS_PORT: String(LIVE_PORT)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  liveChild.stdout.on('data', (chunk) => process.stdout.write(chunk));
  liveChild.stderr.on('data', (chunk) => process.stderr.write(chunk));
  liveChild.on('error', (err) => {
    console.log(`[live] Không khởi động được dịch vụ Google Flights: ${err.message}`);
    liveChild = null;
  });
  liveChild.on('exit', (code) => {
    if (!liveStopping && code) {
      liveHealth(1200).then((st) => {
        if (st.available) {
          console.log(`[live] Cổng ${LIVE_PORT} đã có dịch vụ sẵn — dùng lại dịch vụ tại ${LIVE_BASE}.`);
        } else {
          console.log(`[live] Dịch vụ Google Flights đã dừng (mã ${code}).`);
        }
      }).catch(() => {
        console.log(`[live] Dịch vụ Google Flights đã dừng (mã ${code}).`);
      });
    }
    liveChild = null;
  });
}

function stopLiveService() {
  liveStopping = true;
  if (liveChild && !liveChild.killed) {
    try { liveChild.kill(); } catch { /* bỏ qua */ }
  }
  liveChild = null;
}

/* ---------- đọc body có giới hạn ---------- */
function readBodyLimited(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('payload_too_large');
        err.status = 413;
        reject(err);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

/* ---------- ghi nhận tự động kết quả Google Flights vào lịch sử ---------- */
function recordLiveSearchToHistory(searchParams, body) {
  if (!body || !Array.isArray(body.results) || !body.results.length) return;
  const trip = searchParams.get('trip');
  if (trip !== 'one-way' && trip !== 'round-trip') return;
  const rawLegs = String(searchParams.get('legs') || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!rawLegs.length) return;
  const m0 = /^([A-Z]{3})-([A-Z]{3})-(\d{4}-\d{2}-\d{2})$/.exec(rawLegs[0]);
  if (!m0 || !realDay(m0[3])) return;
  let retDate = null;
  if (trip === 'round-trip' && rawLegs[1]) {
    const m1 = /^([A-Z]{3})-([A-Z]{3})-(\d{4}-\d{2}-\d{2})$/.exec(rawLegs[1]);
    if (m1 && realDay(m1[3])) retDate = m1[3];
  }
  const priced = body.results.filter((r) => r && typeof r.price === 'number' && r.price > 0).sort((a, b) => a.price - b.price);
  if (!priced.length) return;
  const best = priced[0];
  appendSnapshotRecords(HISTORY_FILE, [{
    checked_at: new Date().toISOString(),
    source: 'google',
    origin: m0[1],
    destination: m0[2],
    depart_date: m0[3],
    return_date: retDate,
    trip: trip === 'round-trip' ? 'roundtrip' : 'oneway',
    price: Math.round(best.price),
    airline: Array.isArray(best.airlines) && best.airlines.length ? best.airlines.join(', ') : (best.carrier || ''),
    link: best.google_url || '',
    manual: false
  }], { mock: MOCK, dedup: true }).catch((err) => {
    console.error('[history-live]', err.message || err);
  });
}

/* ---------- hàng đợi tác nhân Chrome (Traveloka & Vietjet, chỉ loopback) ---------- */
function isLoopbackReq(req) {
  const ip = String(req.socket && req.socket.remoteAddress || '').trim();
  const isLocalIp = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  if (!isLocalIp) return false;
  // Chặn nếu có proxy chuyển tiếp từ địa chỉ khác
  const xff = req.headers['x-forwarded-for'];
  if (xff) {
    const first = String(xff).split(',')[0].trim();
    if (first !== '127.0.0.1' && first !== '::1') return false;
  }
  return true;
}

const agentJobs = new Map(); // id -> job
const agentActiveByKey = new Map(); // `${source}|${origin}|${dest}|${date}` -> jobId
const agentRecentCache = new Map(); // `${source}|${origin}|${dest}|${date}` -> { updated_at, count, items }
const agentQueue = []; // array of jobId
let agentRunning = false;
let agentJobSeq = 0;

function agentTtlMin(source) {
  return source === 'vietjet' ? VIETJET_TTL_MIN : TRAVELOKA_TTL_MIN;
}

function agentJobKey(source, origin, destination, date) {
  return `${source}|${origin}|${destination}|${date}`;
}

function pruneAgentJobs() {
  if (agentJobs.size <= 120) return;
  for (const [id, job] of agentJobs) {
    if (agentJobs.size <= 100) break;
    if (job.status !== 'queued' && job.status !== 'running') {
      agentJobs.delete(id);
    }
  }
}

function publicJob(job) {
  return {
    id: job.id,
    source: job.source,
    origin: job.origin,
    destination: job.destination,
    date: job.date,
    status: job.status,
    updated_at: job.updated_at || null,
    count: typeof job.count === 'number' ? job.count : 0,
    cost_usd: typeof job.cost_usd === 'number' ? job.cost_usd : 0,
    tokens: typeof job.tokens === 'number' ? job.tokens : 0,
    duration_ms: typeof job.duration_ms === 'number' ? job.duration_ms : 0,
    note: job.note || '',
    before_tax: job.source === 'vietjet',
    ...(Array.isArray(job.items) ? { items: job.items } : {})
  };
}

async function pumpAgentQueue() {
  if (agentRunning) return;
  const nextId = agentQueue.shift();
  if (!nextId) return;
  const job = agentJobs.get(nextId);
  if (!job) { pumpAgentQueue(); return; }

  agentRunning = true;
  job.status = 'running';
  job.started_at = new Date().toISOString();
  const key = agentJobKey(job.source, job.origin, job.destination, job.date);

  try {
    const runner = job.source === 'vietjet' ? runVietjetLookup : runTravelokaLookup;
    const res = await runner({
      origin: job.origin,
      destination: job.destination,
      date: job.date,
      historyFile: HISTORY_FILE,
      runsFile: RUNS_FILE,
      mock: AGENT_MOCK,
      cwd: ROOT,
      storeMock: MOCK
    });
    job.status = res.status === 'ok' ? 'done' : res.status; // done | blocked | error
    job.updated_at = res.updated_at || new Date().toISOString();
    job.count = res.count || 0;
    job.items = Array.isArray(res.items) ? res.items : [];
    job.cost_usd = res.cost_usd || 0;
    job.tokens = res.tokens || 0;
    job.duration_ms = res.duration_ms || 0;
    job.note = res.note || '';
    if (res.status === 'ok') {
      agentRecentCache.set(key, {
        updated_at: job.updated_at,
        count: job.count,
        items: job.items
      });
    }
  } catch (err) {
    job.status = 'error';
    job.updated_at = new Date().toISOString();
    job.note = (err && err.message) || 'Lỗi không xác định khi chạy tác nhân Chrome.';
  } finally {
    if (agentActiveByKey.get(key) === job.id) agentActiveByKey.delete(key);
    agentRunning = false;
    pruneAgentJobs();
    if (agentQueue.length > 0) setImmediate(pumpAgentQueue);
  }
}

async function enqueueAgentJob(source, leg) {
  const key = agentJobKey(source, leg.origin, leg.destination, leg.date);
  const ttlMin = agentTtlMin(source);
  const ttlMs = ttlMin * 60 * 1000;

  // 1. Đang chạy hoặc đang chờ trong hàng đợi
  const existingId = agentActiveByKey.get(key);
  if (existingId && agentJobs.has(existingId)) {
    const ex = agentJobs.get(existingId);
    if (ex.status === 'queued' || ex.status === 'running') {
      return { id: ex.id, source, origin: leg.origin, destination: leg.destination, date: leg.date, status: ex.status, updated_at: ex.updated_at || null };
    }
  }

  // 2. Đã cập nhật trong bộ nhớ gần đây (trong TTL)
  const memHit = agentRecentCache.get(key);
  if (memHit && Date.now() - Date.parse(memHit.updated_at) <= ttlMs) {
    const id = `ag_${++agentJobSeq}_${Date.now().toString(36)}`;
    const job = {
      id,
      source,
      origin: leg.origin,
      destination: leg.destination,
      date: leg.date,
      status: 'cached',
      updated_at: memHit.updated_at,
      count: memHit.count,
      items: memHit.items,
      cost_usd: 0,
      tokens: 0,
      duration_ms: 0,
      note: ''
    };
    agentJobs.set(id, job);
    pruneAgentJobs();
    return { id, source, origin: leg.origin, destination: leg.destination, date: leg.date, status: 'cached', updated_at: memHit.updated_at, count: memHit.count };
  }

  // 3. Đã cập nhật trên đĩa (data/price-history.json) trong TTL
  const diskHit = await findFreshCacheEntry(HISTORY_FILE, {
    source,
    origin: leg.origin,
    destination: leg.destination,
    date: leg.date,
    ttlMin,
    mock: MOCK
  });
  if (diskHit) {
    agentRecentCache.set(key, { updated_at: diskHit.saved_at, count: diskHit.count, items: diskHit.items });
    const id = `ag_${++agentJobSeq}_${Date.now().toString(36)}`;
    const job = {
      id,
      source,
      origin: leg.origin,
      destination: leg.destination,
      date: leg.date,
      status: 'cached',
      updated_at: diskHit.saved_at,
      count: diskHit.count,
      items: diskHit.items,
      cost_usd: 0,
      tokens: 0,
      duration_ms: 0,
      note: ''
    };
    agentJobs.set(id, job);
    pruneAgentJobs();
    return { id, source, origin: leg.origin, destination: leg.destination, date: leg.date, status: 'cached', updated_at: diskHit.saved_at, count: diskHit.count };
  }

  // 4. Hàng đợi đầy (tối đa 6 lượt chờ)
  if (agentQueue.length >= AGENT_QUEUE_MAX) {
    return { id: null, source, origin: leg.origin, destination: leg.destination, date: leg.date, status: 'queue_full', updated_at: null };
  }

  const id = `ag_${++agentJobSeq}_${Date.now().toString(36)}`;
  const job = {
    id,
    source,
    origin: leg.origin,
    destination: leg.destination,
    date: leg.date,
    status: 'queued',
    updated_at: null,
    count: 0,
    cost_usd: 0,
    tokens: 0,
    duration_ms: 0,
    note: ''
  };
  agentJobs.set(id, job);
  agentActiveByKey.set(key, id);
  agentQueue.push(id);
  setImmediate(pumpAgentQueue);

  return { id, source, origin: leg.origin, destination: leg.destination, date: leg.date, status: 'queued', updated_at: null };
}

/* ---------- API ---------- */
function readQuery(sp, res, spec) {
  const q = {};
  for (const [name, kind, required] of spec) {
    const raw = sp.get(name);
    if (raw === null || raw === '') {
      if (required) { fail(res, 400, 'bad_request', { field: name, message: `Thiếu tham số ${name}` }); return null; }
      continue;
    }
    const v = raw.trim();
    const ok = kind === 'iata' ? IATA.test(v)
      : kind === 'day' ? realDay(v)
      : kind === 'month' ? MONTH.test(v)
      : kind === 'dayOrMonth' ? realDay(v) || MONTH.test(v)
      : kind === 'bool' ? /^(true|false|1|0)$/.test(v)
      : kind === 'nights' ? /^\d{1,2}$/.test(v) && +v >= 1 && +v <= 60
      : false;
    if (!ok) {
      const hint = { iata: 'mã IATA 3 chữ in hoa, ví dụ SGN', day: 'ngày dạng YYYY-MM-DD', month: 'tháng dạng YYYY-MM', dayOrMonth: 'ngày YYYY-MM-DD hoặc tháng YYYY-MM', bool: 'true hoặc false', nights: 'số ngày 1–60' }[kind];
      fail(res, 400, 'bad_request', { field: name, message: `${name} không hợp lệ: cần ${hint}` });
      return null;
    }
    q[name] = kind === 'bool' ? v === 'true' || v === '1' : kind === 'nights' ? +v : v;
  }
  return q;
}

async function handleApi(req, res, url) {
  const route = url.pathname.replace(/\/+$/, '');

  /* --- GET /api/prices/history --- */
  if (route === '/api/prices/history') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const p = readQuery(url.searchParams, res, [['origin', 'iata', false], ['destination', 'iata', false]]);
    if (!p) return;
    try {
      const data = await getHistory(HISTORY_FILE, {
        origin: p.origin || '',
        destination: p.destination || '',
        mock: MOCK
      });
      return sendJSON(res, 200, { ...(MOCK ? { mock: true } : {}), ...data });
    } catch (err) {
      console.error('[prices-history]', err);
      return fail(res, 500, 'internal', { message: 'Không đọc được lịch sử giá.' });
    }
  }

  /* --- GET & POST /api/prices/manual --- */
  if (route === '/api/prices/manual') {
    if (req.method === 'GET' || req.method === 'HEAD') {
      const p = readQuery(url.searchParams, res, [
        ['origin', 'iata', false],
        ['destination', 'iata', false],
        ['depart', 'day', false],
        ['return', 'day', false],
        ['oneway', 'bool', false]
      ]);
      if (!p) return;
      try {
        const items = await getManualItems(HISTORY_FILE, {
          origin: p.origin || '',
          destination: p.destination || '',
          depart: p.depart || '',
          ret: p.return || '',
          oneway: Boolean(p.oneway),
          mock: MOCK
        });
        return sendJSON(res, 200, { ...(MOCK ? { mock: true } : {}), items });
      } catch (err) {
        console.error('[manual-get]', err);
        return fail(res, 500, 'internal', { message: 'Không đọc được danh sách giá đã lưu.' });
      }
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'GET, POST' }).end();
      return;
    }
    let raw;
    try {
      raw = await readBodyLimited(req, MANUAL_BATCH_MAX_BYTES);
    } catch (e) {
      if (e && e.status === 413) return fail(res, 413, 'payload_too_large', { message: 'Dữ liệu vượt quá giới hạn cho phép.' });
      return fail(res, 400, 'bad_request', { message: 'Không đọc được nội dung yêu cầu.' });
    }
    let parsed;
    try { parsed = JSON.parse(raw); } catch {
      return fail(res, 400, 'bad_request', { message: 'JSON không hợp lệ.' });
    }

    // Dạng 1: dán nhiều chuyến từ hộp thoại (có mảng items)
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.items)) {
      const check = validateManualBatchPayload(parsed);
      if (check.error) return fail(res, 400, 'bad_request', { message: check.error });
      const saved_at = new Date().toISOString();
      const record = {
        saved_at,
        route_key: `${check.data.origin}-${check.data.destination}-${check.data.depart}-${check.data.return || 'oneway'}`,
        ...check.data
      };
      try {
        await saveManualEntry(HISTORY_FILE, record, { mock: MOCK });
      } catch (err) {
        console.error('[manual-prices]', err);
        return fail(res, 500, 'internal', { message: 'Không lưu được dữ liệu lên máy chủ.' });
      }
      return sendJSON(res, 200, { ok: true, saved: record.items.length, saved_at });
    }

    // Dạng 2: nhập một bản ghi giá lẻ từ form "Thêm giá bạn thấy" (giới hạn 10 KB)
    if (Buffer.byteLength(raw, 'utf8') > MANUAL_SINGLE_MAX_BYTES) {
      return fail(res, 413, 'payload_too_large', { message: 'Dữ liệu vượt quá giới hạn 10 KB.' });
    }
    const check = validateManualRecordPayload(parsed);
    if (check.error) return fail(res, 400, 'bad_request', { message: check.error });
    try {
      const saved = await saveManualRecord(HISTORY_FILE, check.data, { mock: MOCK });
      return sendJSON(res, 201, { ok: true, record: saved });
    } catch (err) {
      console.error('[manual-record]', err);
      return fail(res, 500, 'internal', { message: 'Không lưu được bản ghi giá.' });
    }
  }

  /* --- DELETE /api/prices/manual/:id --- */
  if (route.startsWith('/api/prices/manual/')) {
    if (req.method !== 'DELETE') {
      res.writeHead(405, { Allow: 'DELETE' }).end();
      return;
    }
    const id = decodeURIComponent(route.slice('/api/prices/manual/'.length)).trim();
    if (!id || id.length > 80 || /[/\\]/.test(id)) {
      return fail(res, 400, 'bad_request', { message: 'Mã bản ghi không hợp lệ.' });
    }
    try {
      const result = await deleteManualRecord(HISTORY_FILE, id, { mock: MOCK });
      if (result.status === 'not_found') return fail(res, 404, 'not_found', { message: 'Không tìm thấy bản ghi.' });
      if (result.status === 'forbidden') return fail(res, 403, 'forbidden', { message: 'Chỉ được xoá bản ghi do bạn nhập tay.' });
      return sendJSON(res, 200, { ok: true, id });
    } catch (err) {
      console.error('[manual-delete]', err);
      return fail(res, 500, 'internal', { message: 'Không xoá được bản ghi.' });
    }
  }

  /* --- POST /api/prices/track --- */
  if (route === '/api/prices/track') {
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' }).end();
      return;
    }
    let body = {};
    try {
      const raw = await readBodyLimited(req, MANUAL_SINGLE_MAX_BYTES);
      if (raw.trim()) body = JSON.parse(raw);
    } catch (e) {
      if (e && e.status === 413) return fail(res, 413, 'payload_too_large', { message: 'Dữ liệu vượt quá giới hạn 10 KB.' });
      return fail(res, 400, 'bad_request', { message: 'JSON không hợp lệ.' });
    }
    if (!MOCK && !TOKEN) {
      return fail(res, 503, 'no_token', { message: 'Chưa cấu hình TRAVELPAYOUTS_TOKEN trên máy chủ.' });
    }
    try {
      const result = await runTrack({
        origin: body.origin || 'HAN',
        destination: body.destination || 'TPE',
        month: body.month || '2027-02',
        returnMonth: body.return_month || undefined,
        depart: body.depart || undefined,
        ret: body.return || undefined,
        mock: MOCK,
        token: TOKEN,
        market: MARKET,
        livePort: LIVE_PORT,
        includeGoogle: false
      });
      return sendJSON(res, 200, result);
    } catch (err) {
      console.error('[prices-track]', err);
      return fail(res, 500, 'internal', { message: err.message || 'Không cập nhật được giá Aviasales.' });
    }
  }

  /* --- Traveloka / Vietjet Chrome Agent API (CHỈ loopback 127.0.0.1 / ::1) --- */
  if (route === '/api/traveloka/refresh' || route === '/api/traveloka/status' || route === '/api/traveloka/runs') {
    if (!isLoopbackReq(req)) {
      return fail(res, 403, 'forbidden', { message: 'API tự cập nhật qua Chrome chỉ nhận yêu cầu từ máy cục bộ (127.0.0.1 / ::1).' });
    }

    if (route === '/api/traveloka/runs') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const { runs, all } = await readAgentRuns(RUNS_FILE, { limit: 20 });
      const today = summarizeTodayRuns(all);
      return sendJSON(res, 200, {
        enabled: AGENT_ENABLED,
        mock: AGENT_MOCK,
        ttl_min: { traveloka: TRAVELOKA_TTL_MIN, vietjet: VIETJET_TTL_MIN },
        runs,
        today
      });
    }

    if (route === '/api/traveloka/status') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const rawIds = String(url.searchParams.get('ids') || '').trim();
      const ids = rawIds ? rawIds.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20) : [];
      const jobs = ids.map((id) => {
        const j = agentJobs.get(id);
        return j ? publicJob(j) : { id, status: 'not_found' };
      });
      return sendJSON(res, 200, { enabled: AGENT_ENABLED, mock: AGENT_MOCK, jobs });
    }

    if (route === '/api/traveloka/refresh') {
      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST' }).end();
        return;
      }
      if (!AGENT_ENABLED) {
        return fail(res, 503, 'disabled', { message: 'Tự cập nhật qua Chrome đang tắt (TRAVELOKA_AGENT=0).' });
      }
      let body;
      try {
        const raw = await readBodyLimited(req, MANUAL_SINGLE_MAX_BYTES);
        body = JSON.parse(raw);
      } catch (e) {
        if (e && e.status === 413) return fail(res, 413, 'payload_too_large', { message: 'Dữ liệu vượt quá giới hạn.' });
        return fail(res, 400, 'bad_request', { message: 'JSON không hợp lệ.' });
      }
      if (!body || typeof body !== 'object' || !Array.isArray(body.legs) || !body.legs.length) {
        return fail(res, 400, 'bad_request', { message: 'Thiếu danh sách chặng (legs).' });
      }

      const rawSources = Array.isArray(body.sources)
        ? body.sources
        : body.source
          ? [body.source]
          : ['traveloka'];
      const sources = [...new Set(rawSources.map((s) => String(s || '').trim().toLowerCase()))]
        .filter((s) => s === 'traveloka' || s === 'vietjet');
      if (!sources.length) {
        return fail(res, 400, 'bad_request', { message: 'Nguồn không hợp lệ (chỉ hỗ trợ traveloka hoặc vietjet).' });
      }

      const validLegs = [];
      for (const leg of body.legs.slice(0, AGENT_MAX_LEGS)) {
        const v = validateRouteDate({
          origin: leg && leg.origin,
          destination: leg && leg.destination,
          date: leg && leg.date
        });
        if (v.error) return fail(res, 400, 'bad_request', { message: v.error });
        validLegs.push(v);
      }

      const jobs = [];
      for (const src of sources) {
        for (const leg of validLegs) {
          jobs.push(await enqueueAgentJob(src, leg));
        }
      }
      return sendJSON(res, 200, { enabled: AGENT_ENABLED, mock: AGENT_MOCK, jobs });
    }
  }

  if (route === '/api/flights/status') {
    return sendJSON(res, 200, {
      token: Boolean(TOKEN),
      mock: MOCK,
      agent: {
        enabled: AGENT_ENABLED,
        mock: AGENT_MOCK,
        ttl_min: { traveloka: TRAVELOKA_TTL_MIN, vietjet: VIETJET_TTL_MIN }
      }
    });
  }

  if (route === '/api/live/status') {
    const st = await liveHealth();
    return sendJSON(res, 200, st);
  }

  if (route === '/api/live/search') {
    if (!LIVE_ENABLED) return fail(res, 503, 'disabled', { message: 'Nguồn Google Flights trực tiếp đang tắt (LIVE=0).' });
    let upstream;
    try {
      upstream = await fetch(`${LIVE_BASE}/search${url.search}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(LIVE_TIMEOUT_MS)
      });
    } catch (e) {
      if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
        return fail(res, 504, 'timeout', { message: 'Google Flights phản hồi quá lâu.' });
      }
      return fail(res, 503, 'unavailable', { message: 'Dịch vụ Google Flights cục bộ chưa sẵn sàng.' });
    }
    let body = null;
    try { body = await upstream.json(); } catch { /* không phải JSON */ }
    if (!body || typeof body !== 'object') {
      return fail(res, 502, 'upstream', { message: 'Phản hồi không hợp lệ từ dịch vụ Google Flights.' });
    }
    if (upstream.ok) recordLiveSearchToHistory(url.searchParams, body);
    return sendJSON(res, upstream.status, body);
  }

  if (route === '/api/live/dates') {
    if (!LIVE_ENABLED) return fail(res, 503, 'disabled', { message: 'Nguồn Google Flights trực tiếp đang tắt (LIVE=0).' });
    let upstream;
    try {
      upstream = await fetch(`${LIVE_BASE}/dates${url.search}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(LIVE_DATES_TIMEOUT_MS)
      });
    } catch (e) {
      if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
        return fail(res, 504, 'timeout', { message: 'Google Flights phản hồi quá lâu.' });
      }
      return fail(res, 503, 'unavailable', { message: 'Dịch vụ Google Flights cục bộ chưa sẵn sàng.' });
    }
    let body = null;
    try { body = await upstream.json(); } catch { /* không phải JSON */ }
    if (!body || typeof body !== 'object') {
      return fail(res, 502, 'upstream', { message: 'Phản hồi không hợp lệ từ dịch vụ Google Flights.' });
    }
    return sendJSON(res, upstream.status, body);
  }

  if (route === '/api/places') {
    const rawTerm = url.searchParams.get('term');
    const term = rawTerm === null ? '' : rawTerm.trim();
    if (term.length < 1 || term.length > 40) {
      return fail(res, 400, 'bad_request', { field: 'term', message: 'term không hợp lệ: cần 1–40 ký tự' });
    }
    const key = `places|${term.toLowerCase()}`;
    let data = cacheGet(key);
    if (!data) {
      try {
        data = await livePlaces(term);
        cacheSet(key, data, PLACES_CACHE_MS);
      } catch (e) {
        if (e instanceof UpstreamError) {
          if (e.code === 'upstream') return fail(res, 502, 'upstream', { status: e.status });
          return fail(res, e.status, e.code);
        }
        console.error(e);
        return fail(res, 500, 'internal');
      }
    }
    return sendJSON(res, 200, data);
  }

  if (route !== '/api/flights/dates' && route !== '/api/flights/calendar') return fail(res, 404, 'not_found');
  if (!MOCK && !TOKEN) return fail(res, 503, 'no_token', { message: 'Chưa cấu hình TRAVELPAYOUTS_TOKEN trên máy chủ' });

  try {
    if (route === '/api/flights/dates') {
      const p = readQuery(url.searchParams, res, [['origin', 'iata', true], ['destination', 'iata', true], ['depart', 'dayOrMonth', true], ['return', 'dayOrMonth', false], ['direct', 'bool', false], ['oneway', 'bool', false]]);
      if (!p) return;
      const oneway = Boolean(p.oneway || !p.return);
      const q = { origin: p.origin, destination: p.destination, depart: p.depart, ret: oneway ? '' : (p.return || ''), direct: Boolean(p.direct), oneway };
      if (q.origin === q.destination) return fail(res, 400, 'bad_request', { field: 'destination', message: 'Điểm đi và điểm đến trùng nhau' });
      const badRange = DAY.test(q.depart) && DAY.test(q.ret) ? q.ret < q.depart : q.ret.slice(0, 7) < q.depart.slice(0, 7);
      if (q.ret && badRange) return fail(res, 400, 'bad_request', { field: 'return', message: 'Ngày về phải sau ngày đi' });
      const key = `dates|${MOCK}|${q.origin}|${q.destination}|${q.depart}|${q.ret}|${q.direct}|${q.oneway}`;
      let data = cacheGet(key);
      const cached = Boolean(data);
      if (!data) { data = MOCK ? await mockDates(q) : await liveDates(q, { token: TOKEN, market: MARKET }); cacheSet(key, data); }
      return sendJSON(res, 200, { ...(MOCK ? { mock: true } : {}), currency: CURRENCY, origin: q.origin, destination: q.destination, depart: q.depart, return: q.ret || null, direct: q.direct, oneway: q.oneway, cached, data });
    }

    const p = readQuery(url.searchParams, res, [['origin', 'iata', true], ['destination', 'iata', true], ['month', 'month', true], ['direct', 'bool', false], ['nights', 'nights', false]]);
    if (!p) return;
    const q = { origin: p.origin, destination: p.destination, month: p.month, direct: Boolean(p.direct), nights: p.nights || 0 };
    if (q.origin === q.destination) return fail(res, 400, 'bad_request', { field: 'destination', message: 'Điểm đi và điểm đến trùng nhau' });
    const key = `cal|${MOCK}|${q.origin}|${q.destination}|${q.month}|${q.direct}|${q.nights}`;
    let out = cacheGet(key);
    const cached = Boolean(out);
    if (!out) { out = MOCK ? await mockCalendar(q) : await liveCalendar(q, { token: TOKEN, market: MARKET }); cacheSet(key, out); }
    return sendJSON(res, 200, { ...(MOCK ? { mock: true } : {}), currency: CURRENCY, origin: q.origin, destination: q.destination, month: q.month, direct: q.direct, nights: q.nights || null, cached, ...out });
  } catch (e) {
    if (e instanceof UpstreamError) {
      if (e.code === 'upstream') return fail(res, 502, 'upstream', { status: e.status, ...(e.detail ? { message: e.detail } : {}) });
      return fail(res, e.status, e.code);
    }
    console.error(e);
    return fail(res, 500, 'internal');
  }
}

/* ---------- file tĩnh ---------- */
async function handleStatic(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end('Bad request'); return; }
  if (rel.includes('\0')) { res.writeHead(400).end('Bad request'); return; }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(ROOT, '.' + path.posix.normalize('/' + rel.replace(/\\/g, '/')));
  // Chặn đi ra ngoài thư mục và mọi file/thư mục bắt đầu bằng dấu chấm (.env, .git, …).
  const inside = file === ROOT || file.startsWith(ROOT + path.sep);
  const hidden = path.relative(ROOT, file).split(path.sep).some((seg) => seg.startsWith('.'));
  if (!inside || hidden) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Không tìm thấy'); return; }
  let info;
  try { info = await stat(file); } catch { info = null; }
  if (info && info.isDirectory()) { res.writeHead(301, { Location: url.pathname + '/' }).end(); return; }
  if (!info || !info.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Không tìm thấy'); return; }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const body = req.method === 'HEAD' ? null : await readFile(file);
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': /\.(jpe?g|png|webp|avif|gif|woff2)$/i.test(file) ? 'public, max-age=86400' : 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const cleanPath = url.pathname.replace(/\/+$/, '');
    const isAllowedApiWrite =
      (req.method === 'POST' && (cleanPath === '/api/prices/manual' || cleanPath === '/api/prices/track' || cleanPath === '/api/traveloka/refresh')) ||
      (req.method === 'DELETE' && cleanPath.startsWith('/api/prices/manual/'));
    if (req.method !== 'GET' && req.method !== 'HEAD' && !isAllowedApiWrite) {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else await handleStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500).end('Lỗi máy chủ');
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  const mode = MOCK ? 'DỮ LIỆU MẪU (--mock)' : TOKEN ? 'Travelpayouts (đã có token)' : 'chưa có token: API vé trả no_token';
  console.log(`ghim. chạy tại http://localhost:${PORT}  [${mode}]`);
  startLiveService();
});
const stop = () => {
  stopLiveService();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', stopLiveService);
