import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { addCommonsPhotos, UA } from './commons-photos.mjs';

export const BBOX = '24.95,121.40,25.20,121.80';
export const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const BACKOFF_MS = [5000, 10000, 20000, 40000];
export const SOURCE = '© OpenStreetMap contributors (ODbL)';
export const MAX_JS_BYTES = 1_200_000;
export const MAX_TEMPLES = 500;
export const CATEGORIES = ['food', 'sight', 'view', 'museum', 'temple', 'market', 'park', 'cafe', 'bubbletea', 'books', 'music'];

export function overpassQuery() {
  const b = `(${BBOX})`;
  return `[out:json][timeout:180];(\n` + [
    `nwr["tourism"~"^(attraction|viewpoint|museum|gallery)$"]${b};`,
    `nwr["historic"]${b};`,
    `nwr["amenity"="place_of_worship"]["name"]${b};`,
    `nwr["leisure"="park"]["name"]["wikidata"]${b};`,
    `nwr["amenity"="marketplace"]${b};`,
    `nwr["amenity"~"^(restaurant|fast_food|food_court)$"]${b};`,
    `nwr["shop"~"^(bakery|pastry|confectionery)$"]${b};`,
    `nwr["amenity"="cafe"]${b};`,
    `nwr["cuisine"~"bubble_tea"]${b};`,
    `nwr["drink:bubble_tea"="yes"]${b};`,
    `nwr["shop"~"^(beverages|books|music)$"]${b};`
  ].join('\n') + '\n);out center tags;';
}

export function category(tags) {
  const cuisine = String(tags.cuisine || '').split(';').map(x => x.trim().toLowerCase());
  if (cuisine.includes('bubble_tea') || tags['drink:bubble_tea'] === 'yes' || tags.shop === 'beverages') return 'bubbletea';
  if (['restaurant', 'fast_food', 'food_court'].includes(tags.amenity) || ['bakery', 'pastry', 'confectionery'].includes(tags.shop)) return 'food';
  if (tags.amenity === 'cafe') return 'cafe';
  if (tags.shop === 'books') return 'books';
  if (tags.shop === 'music') return 'music';
  if (tags.amenity === 'marketplace') return 'market';
  if (tags.amenity === 'place_of_worship') return 'temple';
  if (tags.leisure === 'park') return 'park';
  if (tags.tourism === 'viewpoint') return 'view';
  if (tags.tourism === 'museum' || tags.tourism === 'gallery') return 'museum';
  if (tags.tourism === 'attraction' || tags.historic) return 'sight';
  return null;
}

const USEFUL_TAGS = ['amenity', 'tourism', 'historic', 'leisure', 'shop', 'cuisine', 'diet:vegetarian', 'opening_hours', 'michelin', 'stars', 'website', 'drink:bubble_tea'];
export function normalize(element) {
  const raw = element.tags || {};
  const name = String(raw.name || raw['name:zh'] || raw['name:en'] || '').trim();
  const cat = category(raw);
  const lat = Number(element.lat ?? element.center?.lat);
  const lon = Number(element.lon ?? element.center?.lon);
  if (!name || !cat || !Number.isFinite(lat) || !Number.isFinite(lon) || !['node', 'way', 'relation'].includes(element.type) || !Number.isInteger(element.id)) return null;
  const tags = {};
  for (const key of USEFUL_TAGS) if (raw[key]) tags[key] = key === 'cuisine' ? String(raw[key]).split(';').map(x => x.trim()).filter(Boolean) : raw[key];
  const item = { id: `osm:${element.type[0]}${element.id}`, name, cat, tags, ll: [Number(lat.toFixed(5)), Number(lon.toFixed(5))] };
  if (raw['name:zh']) item.name_zh = raw['name:zh'];
  if (raw['name:en']) item.name_en = raw['name:en'];
  if (raw.brand) item.brand = raw.brand;
  if (raw.opening_hours) item.hours = raw.opening_hours;
  if (/^Q\d+$/.test(raw.wikidata || '')) item.wikidata = raw.wikidata;
  return item;
}

function distanceM(a, b) {
  const lat = (a.ll[0] + b.ll[0]) * Math.PI / 360;
  const x = (a.ll[1] - b.ll[1]) * 111_195 * Math.cos(lat);
  const y = (a.ll[0] - b.ll[0]) * 111_195;
  return Math.hypot(x, y);
}

function quality(item) {
  return Number(!!item.tags.cuisine?.length) * 8 + Number(!!item.hours) * 4 + Number(!!item.wikidata) * 2 + Number(!!item.tags.website) + Number(!!item.brand);
}

export function dedupe(items) {
  const kept = [];
  const cells = new Map();
  for (const item of [...items].sort((a, b) => quality(b) - quality(a) || a.id.localeCompare(b.id))) {
    const name = item.name.normalize('NFKC').trim().toLocaleLowerCase();
    const latCell = Math.floor(item.ll[0] * 2000);
    const lonCell = Math.floor(item.ll[1] * 2000);
    let duplicate = false;
    for (let dy = -1; dy <= 1 && !duplicate; dy++) for (let dx = -1; dx <= 1 && !duplicate; dx++) {
      for (const other of cells.get(`${name}|${latCell + dy}|${lonCell + dx}`) || []) {
        if (distanceM(item, other) < 30) { duplicate = true; break; }
      }
    }
    if (!duplicate) {
      kept.push(item);
      const key = `${name}|${latCell}|${lonCell}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(item);
    }
  }
  return kept.sort((a, b) => a.id.localeCompare(b.id));
}

export function makeSnapshot(items, generatedAt = new Date().toISOString()) {
  return { generated_at: generatedAt, source: SOURCE, count_by_cat: Object.fromEntries(CATEGORIES.map(cat => [cat, items.filter(item => item.cat === cat).length])), items };
}

export function jsText(snapshot) { return `window.POI_TW = ${JSON.stringify(snapshot)};\n`; }

export function fitSize(items, generatedAt, maxBytes = MAX_JS_BYTES) {
  let work = items.map(item => ({ ...item, tags: { ...item.tags } }));
  const foodRank = work.filter(item => item.cat === 'food').sort((a, b) => quality(b) - quality(a) || a.id.localeCompare(b.id));
  let snapshot = makeSnapshot(work, generatedAt);
  const size = () => Buffer.byteLength(jsText(snapshot));
  if (size() <= maxBytes) return snapshot;
  // Keep category and food comparison fields; remove lower-value tag duplication first.
  const removable = ['drink:bubble_tea', 'leisure', 'tourism', 'historic', 'shop', 'amenity', 'website', 'stars', 'michelin', 'diet:vegetarian', 'opening_hours'];
  for (const key of removable) {
    for (const item of work) delete item.tags[key];
    snapshot = makeSnapshot(work, generatedAt);
    if (size() <= maxBytes) return snapshot;
  }
  // Small neighbourhood shrines dominate the temple count; keep notable ones (photo/wikidata first) before touching food.
  const temples = work.filter(item => item.cat === 'temple').sort((a, b) => Number(!!b.photo) - Number(!!a.photo) || quality(b) - quality(a) || a.id.localeCompare(b.id));
  const keepTemples = new Set(temples.slice(0, MAX_TEMPLES).map(item => item.id));
  work = work.filter(item => item.cat !== 'temple' || keepTemples.has(item.id));
  snapshot = makeSnapshot(work, generatedAt);
  if (size() <= maxBytes) return snapshot;
  const keepFood = new Set(foodRank.slice(0, Math.max(1500, Math.min(3000, foodRank.length))).map(item => item.id));
  work = work.filter(item => item.cat !== 'food' || keepFood.has(item.id));
  snapshot = makeSnapshot(work, generatedAt);
  if (size() <= maxBytes) return snapshot;
  const cafes = work.filter(item => item.cat === 'cafe').sort((a, b) => Number(!!b.wikidata) - Number(!!a.wikidata) || Number(!!b.brand) - Number(!!a.brand) || a.id.localeCompare(b.id));
  const others = work.filter(item => item.cat !== 'cafe');
  let low = 0, high = cafes.length;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const candidate = makeSnapshot([...others, ...cafes.slice(0, middle)].sort((a, b) => a.id.localeCompare(b.id)), generatedAt);
    if (Buffer.byteLength(jsText(candidate)) <= maxBytes) { snapshot = candidate; low = middle + 1; }
    else high = middle - 1;
  }
  if (size() <= maxBytes) return snapshot;
  const nonFood = [...others.filter(item => item.cat !== 'food'), ...cafes.slice(0, 200)];
  low = 1500;
  high = Math.min(3000, foodRank.length);
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const keep = new Set(foodRank.slice(0, middle).map(item => item.id));
    const candidate = makeSnapshot([...nonFood, ...others.filter(item => item.cat === 'food' && keep.has(item.id))].sort((a, b) => a.id.localeCompare(b.id)), generatedAt);
    if (Buffer.byteLength(jsText(candidate)) <= maxBytes) { snapshot = candidate; low = middle + 1; }
    else high = middle - 1;
  }
  if (size() <= maxBytes) return snapshot;
  // Preserve at least 1,500 food entries and the bubble tea index if other categories dominate.
  const keepFoodMin = new Set(foodRank.slice(0, Math.min(1500, foodRank.length)).map(item => item.id));
  const essentialIds = new Set([...keepFoodMin, ...others.filter(item => item.cat === 'bubbletea').map(item => item.id), ...cafes.slice(0, 50).map(item => item.id)]);
  for (const cat of CATEGORIES.filter(cat => !['food', 'bubbletea', 'cafe'].includes(cat))) {
    const best = others.filter(item => item.cat === cat).sort((a, b) => quality(b) - quality(a) || a.id.localeCompare(b.id));
    for (const item of best.slice(0, 50)) essentialIds.add(item.id);
  }
  const essential = [...others, ...cafes.slice(0, 50)].filter(item => essentialIds.has(item.id));
  const optional = [...others, ...cafes].filter(item => !essentialIds.has(item.id) && item.cat !== 'food').sort((a, b) => quality(b) - quality(a) || a.id.localeCompare(b.id));
  low = 0;
  high = optional.length;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const candidate = makeSnapshot([...essential, ...optional.slice(0, middle)].sort((a, b) => a.id.localeCompare(b.id)), generatedAt);
    if (Buffer.byteLength(jsText(candidate)) <= maxBytes) { snapshot = candidate; low = middle + 1; }
    else high = middle - 1;
  }
  if (size() > maxBytes) throw new Error(`Snapshot exceeds ${maxBytes} bytes after pruning (${size()})`);
  return snapshot;
}

export async function fetchOverpass({ fetchImpl = fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), servers = SERVERS, backoff = BACKOFF_MS } = {}) {
  let lastError;
  for (const server of servers) {
    for (let attempt = 0; attempt <= backoff.length; attempt++) {
      try {
        const response = await fetchImpl(server, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ data: overpassQuery() }), signal: AbortSignal.timeout(210_000) });
        if (!response.ok) throw new Error(`${server}: HTTP ${response.status}`);
        const data = await response.json();
        if (!Array.isArray(data.elements)) throw new Error(`${server}: invalid Overpass response`);
        return data;
      } catch (error) {
        lastError = error;
        if (attempt < backoff.length) await sleep(backoff[attempt]);
      }
    }
  }
  throw new Error(`overpass unavailable: ${lastError?.message || 'unknown error'}`);
}

async function replaceSnapshot(snapshot, outputDir) {
  const jsonPath = resolve(outputDir, 'poi-tw.json');
  const jsPath = resolve(outputDir, 'poi-tw.js');
  const jsonTemp = `${jsonPath}.tmp`;
  const jsTemp = `${jsPath}.tmp`;
  try {
    await writeFile(jsonTemp, `${JSON.stringify(snapshot)}\n`, 'utf8');
    await writeFile(jsTemp, jsText(snapshot), 'utf8');
    await rename(jsonTemp, jsonPath);
    await rename(jsTemp, jsPath);
  } finally {
    await Promise.all([rm(jsonTemp, { force: true }), rm(jsTemp, { force: true })]);
  }
}

export async function build({ fixture, dryRun = false, outputDir = resolve('data'), fetchImpl = fetch, sleep, photos = true, now } = {}) {
  const data = fixture ? JSON.parse(await readFile(fixture, 'utf8')) : await fetchOverpass({ fetchImpl, sleep });
  if (!Array.isArray(data.elements)) throw new Error('Invalid Overpass elements');
  const items = dedupe(data.elements.map(normalize).filter(Boolean));
  if (photos) {
    try {
      await addCommonsPhotos(items, { fetchImpl, sleep, now });
    } catch (error) {
      if (!/HTTP 429/.test(error.message)) throw error;
      console.warn('Wikimedia rate limited photo enrichment (HTTP 429); snapshot has no unverified photos.');
    }
  }
  const snapshot = fitSize(items, new Date().toISOString());
  if (!dryRun) await replaceSnapshot(snapshot, outputDir);
  return snapshot;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const fixtureIndex = args.indexOf('--fixture');
  if (fixtureIndex >= 0 && !args[fixtureIndex + 1]) {
    console.error('--fixture needs a path');
    process.exitCode = 1;
  } else {
    build({ dryRun, fixture: fixtureIndex >= 0 ? resolve(args[fixtureIndex + 1]) : undefined })
      .then(snapshot => console.log(JSON.stringify({ count_by_cat: snapshot.count_by_cat, bytes: Buffer.byteLength(jsText(snapshot)), dry_run: dryRun })))
      .catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
