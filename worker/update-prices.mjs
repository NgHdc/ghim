#!/usr/bin/env node
import { readFile, writeFile, open, stat, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveService } from '../lib/live-service.mjs';
import { validateWatchlist, sanitizePublic, safeLink, keepSourceFlights } from '../lib/public-prices.mjs';
import { loadDotEnv, liveDates, liveCalendar, dayNum, isoDay } from '../lib/travelpayouts.mjs';
import { appendSnapshotRecords, getHistoryFile, readStore, normalizeSource, validateManualBatchPayload } from '../lib/price-store.mjs';
import { runTravelokaLookup } from '../lib/traveloka-agent.mjs';
import { runVietjetLookup } from '../lib/vietjet-agent.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const DATA = path.join(ROOT, 'data');
const args = process.argv.slice(2);
const routeIndex = args.indexOf('--route');
const routeId = routeIndex >= 0 ? args[routeIndex + 1] : null;
if (routeIndex >= 0 && !routeId) throw new Error('Thiếu ID sau --route.');
const noDeploy = args.includes('--no-deploy') || args.includes('--dry-run');
const envFile = loadDotEnv(path.join(ROOT, '.env'));
const env = (key, fallback = '') => String(process.env[key] ?? envFile[key] ?? fallback).trim();
const port = Number(env('LIVE_PORT', '5175'));
const service = createLiveService({ root: ROOT, port, enabled: !/^(0|false|no)$/i.test(env('LIVE', '1')) });
const historyFile = getHistoryFile(ROOT);
const publicFile = path.join(DATA, 'public-prices.json');
const runsFile = path.join(DATA, 'worker-runs.json');
const lockFile = path.join(DATA, 'worker.lock');
const now = () => new Date().toISOString();
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const readJson = async (file, fallback) => { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; } };
const validPrice = n => Number.isFinite(Number(n)) && Number(n) >= 100000 && Number(n) <= 500000000;
let googleCalls = 0, lastGoogle = 0, flightCount = 0;

async function google(endpoint, params) {
  if (googleCalls >= 15) throw new Error('Đã đạt giới hạn 15 lượt Google.');
  await wait(Math.max(0, 3000 - (Date.now() - lastGoogle)));
  lastGoogle = Date.now(); googleCalls++;
  const url = new URL(endpoint, service.base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const response = await fetch(url, { signal: AbortSignal.timeout(70000) });
  if (!response.ok) throw new Error(`Google HTTP ${response.status}`);
  const body = await response.json();
  if (body.error) throw new Error(String(body.error));
  return body;
}

function googleFlight(result, legIndex = 0) {
  const leg = result.legs?.[legIndex];
  const segments = leg?.segments || [];
  const first = segments[0], last = segments.at(-1);
  if (!first || !last || !validPrice(result.price)) return null;
  const dep = String(first.dep || ''), arr = String(last.arr || '');
  return { airlines: result.airlines || [], flight_numbers: segments.map(s => s.flight_number).filter(Boolean),
    dep, arr, day_offset: Math.max(0, dayNum(arr.slice(0, 10)) - dayNum(dep.slice(0, 10))),
    duration_min: leg.duration || result.total_duration || 0, stops: segments.length - 1,
    layovers: (leg.layovers || []).map(l => ({ airport: l.airport, duration_min: l.duration })),
    price_vnd: result.price, source: 'google', link: result.google_url || result.booking_url };
}
function avFlight(t) {
  return { airlines: [t.airline], flight_numbers: [t.flight_number], dep: t.departure_at,
    arr: '', day_offset: 0, duration_min: t.duration_to || t.duration || 0,
    stops: t.transfers || 0, layovers: [], price_vnd: t.price, source: 'aviasales', link: t.link };
}
function oldSourceFlights(old, name, key) { return keepSourceFlights([], old?.flights?.[key], name, true); }
function sourceStamp(old, name) { return old?.sources?.find(s => s.name === name)?.updated_at || null; }

async function acquire() {
  try { return await open(lockFile, 'wx'); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (Date.now() - (await stat(lockFile)).mtimeMs < 30 * 60_000) throw new Error('Worker đang chạy (file lock còn hiệu lực).');
    await unlink(lockFile);
    return open(lockFile, 'wx');
  }
}
async function command(program, cmdArgs) {
  return new Promise((resolve, reject) => {
    // Node ≥ 18.20/20.12 trên Windows không cho spawn thẳng file .cmd (EINVAL): gọi qua cmd.exe.
    // Tham số ở đây là hằng số trong code (không có dữ liệu người dùng).
    const win = process.platform === 'win32' && /\.cmd$/i.test(program);
    const child = win
      ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', program, ...cmdArgs], { cwd: ROOT, stdio: 'inherit', shell: false })
      : spawn(program, cmdArgs, { cwd: ROOT, stdio: 'inherit', shell: false });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${program} kết thúc mã ${code}`)));
  });
}

export async function run() {
  const started = Date.now();
  const lock = await acquire();
  const log = { at: now(), duration_ms: 0, google_calls: 0, flights: 0, sources: {}, deploy: 'skipped' };
  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, started_at: log.at }));
    let watch = validateWatchlist(await readJson(path.join(DATA, 'watchlist.json'), null));
    if (routeId) { watch = watch.filter(r => r.id === routeId); if (!watch.length) throw new Error(`Không có tuyến ${routeId}.`); }
    const prior = await readJson(publicFile, { routes: [], history: [] });
    const store = await readStore(historyFile);
    await service.start();
    const live = (await service.health()).available;
    const routes = [];
    let successful = 0;
    for (const r of watch) {
      const old = prior.routes.find(x => x.id === r.id);
      const flights = { outbound: [], inbound: [], roundtrip: [] };
      const calendar = { oneway: { ...(old?.calendar?.oneway || {}) }, roundtrip: { ...(old?.calendar?.roundtrip || {}) } };
      const sources = [];
      const records = [];
      let googleOk = false, googleError = false;
      if (live) {
        const searches = [['outbound', r.origin, r.destination, r.depart, 'one-way'], ...(r.return ? [['inbound', r.destination, r.origin, r.return, 'one-way'], ['roundtrip', r.origin, r.destination, r.depart, 'round-trip']] : [])];
        for (const [key, o, d, date, trip] of searches) {
          try {
            const legs = trip === 'round-trip' ? `${o}-${d}-${date},${d}-${o}-${r.return}` : `${o}-${d}-${date}`;
            const body = await google('/search', { trip, legs, direct: 0 });
            flights[key].push(...(body.results || []).map(x => googleFlight(x)).filter(Boolean));
            googleOk = true;
          } catch (e) { googleError = true; console.warn(`[worker] ${r.id} ${key}: ${e.message}`); flights[key].push(...oldSourceFlights(old, 'google', key)); }
        }
        for (const month of r.calendar_months) {
          for (const [key, round] of [['oneway', false], ...(r.return ? [['roundtrip', true]] : [])]) {
            if (googleCalls >= 15) break;
            try {
              const from = `${month}-01` < now().slice(0, 10) ? now().slice(0, 10) : `${month}-01`;
              const to = `${month}-${new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()}`;
              if (from > to) continue;
              const body = await google('/dates', { origin: r.origin, destination: r.destination, from, to, round: round ? 1 : 0, ...(round ? { duration: dayNum(r.return) - dayNum(r.depart) } : {}) });
              for (const d of body.days || []) if (validPrice(d.price)) {
                calendar[key][d.date] = Math.round(d.price);
                records.push({ checked_at: log.at, source: 'google', origin: r.origin, destination: r.destination, depart_date: d.date, return_date: round ? d.return_date : null, trip: round ? 'roundtrip' : 'oneway', price: d.price, link: d.booking_url, manual: false });
              }
              googleOk = true;
            } catch (e) { googleError = true; console.warn(`[worker] ${r.id} calendar ${month}: ${e.message}`); }
          }
        }
      }
      sources.push({ name: 'google', updated_at: googleOk && !googleError ? log.at : sourceStamp(old, 'google'), status: googleOk && !googleError ? 'ok' : 'stale' });
      if (googleOk) successful++;
      let avOk = false;
      if (env('TRAVELPAYOUTS_TOKEN')) {
        try {
          const q = { origin: r.origin, destination: r.destination, depart: r.depart, ret: r.return || '' };
          const data = await liveDates(q, { token: env('TRAVELPAYOUTS_TOKEN'), market: env('TRAVELPAYOUTS_MARKET') });
          flights[r.return ? 'roundtrip' : 'outbound'].push(...data.map(avFlight)); avOk = true;
          for (const month of r.calendar_months) {
            const cal = await liveCalendar({ origin: r.origin, destination: r.destination, month, nights: r.return ? dayNum(r.return) - dayNum(r.depart) : 0 }, { token: env('TRAVELPAYOUTS_TOKEN'), market: env('TRAVELPAYOUTS_MARKET') });
            for (const t of cal.data || []) if (validPrice(t.price)) records.push({ checked_at: log.at, source: 'aviasales', origin: r.origin, destination: r.destination, depart_date: (t.date || t.departure_at || '').slice(0, 10), return_date: t.return_at?.slice(0, 10) || null, trip: r.return ? 'roundtrip' : 'oneway', price: t.price, airline: t.airline, link: t.link, manual: false });
          }
        } catch (e) { console.warn(`[worker] Aviasales: ${e.message}`); }
      }
      if (!avOk) for (const key of Object.keys(flights)) flights[key].push(...oldSourceFlights(old, 'aviasales', key));
      sources.push({ name: 'aviasales', updated_at: avOk ? log.at : sourceStamp(old, 'aviasales'), status: avOk ? 'ok' : 'stale' });
      if (avOk) successful++;
      for (const [name, runner] of [['traveloka', runTravelokaLookup], ['vietjet', runVietjetLookup]]) {
        let ok = false;
        let savedAt = sourceStamp(old, name);
        if (env('TRAVELOKA_AGENT', '0') === '1') {
          try {
            const result = await runner({ origin: r.origin, destination: r.destination, date: r.depart, historyFile, cwd: ROOT });
            if (result.status === 'ok') {
              flights.outbound.push(...(result.items || []).map(it => ({ airlines: [it.airline], flight_numbers: [], dep: it.dep_time, arr: it.arr_time, day_offset: it.day_offset, duration_min: it.duration, stops: it.stops, layovers: [], price_vnd: it.price, source: name, link: result.url, before_tax: it.before_tax })));
              ok = true;
            }
          } catch (e) { console.warn(`[worker] ${name}: ${e.message}`); }
        }
        if (!ok) {
          const entries = store.entries.filter(x => normalizeSource(x.source) === name && x.origin === r.origin && x.destination === r.destination && x.depart === r.depart && !x.return).sort((a, b) => String(b.saved_at || '').localeCompare(String(a.saved_at || '')));
          let found = false;
          for (const entry of entries) {
            const checked = validateManualBatchPayload(entry);
            const link = safeLink(entry.link, name);
            if (checked.error || !link) continue;
            flights.outbound.push(...checked.data.items.map(it => ({ airlines: [it.airline], flight_numbers: [], dep: it.dep_time, arr: it.arr_time, day_offset: it.day_offset, duration_min: it.duration, stops: it.stops, layovers: [], price_vnd: it.price, source: name, link, before_tax: it.before_tax || entry.before_tax })));
            savedAt = entry.saved_at || savedAt;
            found = true;
            break;
          }
          if (!found) flights.outbound.push(...oldSourceFlights(old, name, 'outbound'));
        }
        sources.push({ name, updated_at: ok ? log.at : savedAt, status: ok ? 'ok' : 'stale' });
        if (ok) successful++;
      }
      if (records.length) await appendSnapshotRecords(historyFile, records, { dedup: false });
      for (const key of Object.keys(flights)) flightCount += flights[key].length;
      const all = (r.return ? flights.roundtrip : flights.outbound).filter(f => validPrice(f.price_vnd)).sort((a, b) => a.price_vnd - b.price_vnd);
      const cheapest = all[0] ? { price_vnd: all[0].price_vnd, source: all[0].source, airlines: all[0].airlines?.[0] || '', dep: all[0].dep } : old?.cheapest || null;
      routes.push({ ...r, flights, calendar, cheapest, sources });
      log.sources[r.id] = Object.fromEntries(sources.map(s => [s.name, s.status]));
    }
    if (!successful) {
      log.status = 'all_sources_failed';
      console.warn('[worker] Mọi nguồn đều lỗi; giữ nguyên public-prices.json và không deploy.');
      return;
    }
    const history = [...(prior.history || [])];
    for (const r of routes) {
      const prices = (r.return ? r.flights.roundtrip : r.flights.outbound).filter(f => validPrice(f.price_vnd));
      const by_source = {};
      for (const f of prices) by_source[f.source] = Math.min(by_source[f.source] || Infinity, f.price_vnd);
      if (Object.keys(by_source).length) history.push({ checked_at: log.at, route_id: r.id, cheapest_vnd: Math.min(...Object.values(by_source)), by_source });
    }
    const limitedHistory = history.filter((h, i) => i >= history.length - 600 && history.filter(x => x.route_id === h.route_id && x.checked_at >= h.checked_at).length <= 120);
    const allRoutes = routeId ? [...prior.routes.filter(x => x.id !== routeId), ...routes] : routes;
    const doc = sanitizePublic({ updated_at: log.at, next_update_hint: new Date(Date.now() + 12 * 3600_000).toISOString(), routes: allRoutes, history: limitedHistory });
    const json = JSON.stringify(doc) + '\n';
    if (Buffer.byteLength(json) > 300 * 1024) throw new Error('public-prices.json vượt 300 KB.');
    await writeFile(publicFile + '.tmp', json); await (await import('node:fs/promises')).rename(publicFile + '.tmp', publicFile);
    log.status = 'ok';
    if (!noDeploy) {
      try {
        await command(process.execPath, [path.join(ROOT, 'scripts', 'build.mjs')]);
        await command(process.platform === 'win32' ? 'firebase.cmd' : 'firebase', ['deploy', '--only', 'hosting', '--project', 'cineview-wq8bx', '--non-interactive', '-m', `gia-${log.at}`]);
        log.deploy = 'ok';
      } catch (e) { log.deploy = `error: ${e.code === 'ENOENT' ? 'Không tìm thấy firebase CLI trong PATH' : e.message}`; console.error(log.deploy); }
    }
  } catch (e) { log.status = 'error'; log.error = e.message; throw e; }
  finally {
    service.stop(); await lock.close(); await unlink(lockFile).catch(() => {});
    log.duration_ms = Date.now() - started; log.google_calls = googleCalls; log.flights = flightCount;
    const runs = await readJson(runsFile, []); runs.push(log); await writeFile(runsFile, JSON.stringify(runs.slice(-200), null, 2) + '\n');
    console.log(`[worker] ${log.status}: ${googleCalls} lượt Google, ${flightCount} chuyến, ${Math.round(log.duration_ms / 1000)} giây, deploy ${log.deploy}`);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run().catch(e => { console.error(`[worker] ${e.message}`); process.exitCode = 1; });
