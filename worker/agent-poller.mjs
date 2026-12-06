#!/usr/bin/env node
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from '../lib/travelpayouts.mjs';
import { getRunsFile, readAgentRuns, runTravelokaLookup, validateRouteDate } from '../lib/traveloka-agent.mjs';
import { runVietjetLookup } from '../lib/vietjet-agent.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const price = (item) => Number(item?.price_vnd ?? item?.price);
const validPrice = (n) => Number.isFinite(n) && n >= 100000 && n <= 100000000;
const DEFAULT_METRICS = path.join(ROOT, 'out', 'agent-poc-metrics.json');
const DEFAULT_STATE = path.join(ROOT, 'out', 'agent-poller-state.json');

async function readJSON(file, fallback) {
  if (!file) return fallback;
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

async function saveJSON(file, value) {
  if (!file) return;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

export function validateRequest(request) {
  if (!request || typeof request.id !== 'string' || !/^[0-9a-f]{32}$/.test(request.id)) throw new Error('ID yêu cầu không hợp lệ.');
  if (!['oneway', 'roundtrip', 'multicity'].includes(request.trip)) throw new Error('Loại chuyến không hợp lệ.');
  const expected = request.trip === 'roundtrip' ? 2 : request.trip === 'oneway' ? 1 : null;
  if (!Array.isArray(request.legs) || !request.legs.length || request.legs.length > 2 || (expected && request.legs.length !== expected)) throw new Error('Số chặng không hợp lệ.');
  const legs = request.legs.map((leg) => {
    const checked = validateRouteDate(leg);
    if (checked.error) throw new Error(checked.error);
    return checked;
  });
  const sources = [...new Set(request.sources || ['traveloka'])];
  if (!sources.length || sources.some((s) => !['traveloka', 'vietjet'].includes(s))) throw new Error('Nguồn không hợp lệ.');
  return { id: request.id, created_at: request.created_at, trip: request.trip, legs, sources };
}

export function cheapestGoogle(body) {
  const candidates = [body?.cheapest_price_vnd, body?.cheapest_vnd,
    ...(body?.results || []).map(price), ...(body?.flights || []).map(price)];
  const valid = candidates.map(Number).filter(validPrice);
  return valid.length ? Math.min(...valid) : null;
}

export async function pollOnce({ cloud, key, googleBase = cloud, dailyLimit = 20, mock = false,
  fetchFn = fetch, runners = { traveloka: runTravelokaLookup, vietjet: runVietjetLookup },
  runsFile = getRunsFile(ROOT, mock), historyFile = '', metricsFile = DEFAULT_METRICS,
  stateFile = DEFAULT_STATE, now = new Date() }) {
  if (!cloud || !/^https?:\/\//.test(cloud)) throw new Error('CLOUD không hợp lệ.');
  if (!key) throw new Error('Thiếu AGENT_WORKER_KEY.');
  const { all } = await readAgentRuns(runsFile, { limit: 0 });
  const today = now.toLocaleDateString('en-CA');
  const used = all.filter((r) => r.at && new Date(r.at).toLocaleDateString('en-CA') === today).length;
  const headers = { Authorization: `Bearer ${key}` };
  const nextRes = await fetchFn(new URL('/api/agent/next', cloud), { headers, signal: AbortSignal.timeout(15000) });
  if (nextRes.status === 204) return { status: 'empty' };
  if (!nextRes.ok) throw new Error(`Queue HTTP ${nextRes.status}`);
  const request = validateRequest(await nextRes.json());
  const started = Date.now();
  const state = await readJSON(stateFile, {});
  const vietjetDisabled = Number(state.vietjet_disabled_until || 0) > started;
  const items = [];
  let tokens = 0;
  let seconds = 0;
  let status = 'ok';
  let remaining = dailyLimit - used;
  for (const leg of request.legs) {
    for (const source of request.sources) {
      if (source === 'vietjet' && (vietjetDisabled || Number(state.vietjet_disabled_until || 0) > Date.now())) {
        if (request.sources.length === 1) status = 'blocked';
        continue;
      }
      if (remaining <= 0) { status = 'daily_limit'; break; }
      remaining--;
      try {
        const runStarted = Date.now();
        const result = await runners[source]({ ...leg, runsFile, historyFile, mock });
        tokens += Number(result.tokens) || 0;
        seconds += Number(result.duration_seconds ?? result.seconds) || (Number(result.duration_ms) || Date.now() - runStarted) / 1000;
        if (result.status !== 'ok') status = result.status || 'error';
        if (source === 'vietjet' && result.status === 'blocked') {
          state.vietjet_disabled_until = Date.now() + 24 * 60 * 60 * 1000;
          await saveJSON(stateFile, state);
        }
        items.push(...(result.items || []).map((item) => ({ ...item, source, origin: leg.origin, destination: leg.destination, date: leg.date })));
      } catch { status = 'error'; }
    }
  }
  let cheapest_google_vnd = null;
  try {
    const prices = [];
    for (const leg of request.legs) {
      const url = new URL('/api/live/search', googleBase);
      url.searchParams.set('trip', 'one-way');
      url.searchParams.set('legs', `${leg.origin}-${leg.destination}-${leg.date}`);
      url.searchParams.set('direct', '0');
      const res = await fetchFn(url, { signal: AbortSignal.timeout(30000) });
      if (res.ok) prices.push(cheapestGoogle(await res.json()));
    }
    const valid = prices.filter(validPrice);
    if (valid.length) cheapest_google_vnd = Math.min(...valid);
  } catch { /* Giá Google có thể tạm vắng. */ }
  const acceptedItems = items.filter((item) => (item.price_vnd ?? item.price) == null || validPrice(price(item))).slice(0, 60);
  const agentPrices = acceptedItems.map(price).filter(validPrice);
  const cheapest_agent_vnd = agentPrices.length ? Math.min(...agentPrices) : null;
  const saving_vnd = cheapest_google_vnd !== null && cheapest_agent_vnd !== null
    ? cheapest_google_vnd - cheapest_agent_vnd : null;
  const payload = { id: request.id, status, items: acceptedItems, tokens, seconds: Math.round(seconds),
    cheapest_google_vnd, cheapest_agent_vnd, saving_vnd };
  const postRes = await fetchFn(new URL('/api/agent/result', cloud), {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(15000)
  });
  if (!postRes.ok) throw new Error(`Result HTTP ${postRes.status}`);
  const created = Date.parse(request.created_at);
  const metric = { at: new Date().toISOString(), id: request.id, status,
    wait_s: Number.isFinite(created) ? Math.max(0, Math.round((started - created) / 1000)) : null,
    run_s: Math.round(seconds || (Date.now() - started) / 1000), tokens,
    cheapest_google_vnd, cheapest_agent_vnd, saving_vnd };
  const metrics = await readJSON(metricsFile, []);
  metrics.push(metric);
  await saveJSON(metricsFile, metrics);
  return payload;
}

async function main() {
  const args = process.argv.slice(2);
  const mock = args.includes('--mock');
  const envFile = loadDotEnv(path.join(ROOT, '.env'));
  const env = (key, fallback = '') => String(process.env[key] ?? envFile[key] ?? fallback).trim();
  const options = { cloud: env('CLOUD', 'https://ghim-api.vercel.app'), key: env('AGENT_WORKER_KEY'),
    googleBase: env('GOOGLE_API', env('CLOUD', 'https://ghim-api.vercel.app')),
    dailyLimit: Math.max(1, Number(env('AGENT_DAILY_LIMIT', '20')) || 20), mock,
    runsFile: getRunsFile(ROOT, mock) };
  do {
    try { const result = await pollOnce(options); console.log(`[agent-poller] ${result.status}`); }
    catch (error) { console.error(`[agent-poller] ${error.message}`); }
    if (args.includes('--once')) break;
    await wait(30000);
  } while (true);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
