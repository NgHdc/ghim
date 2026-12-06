import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalize, category, dedupe, fetchOverpass, build, overpassQuery, jsText } from '../scripts/poi/build-poi.mjs';
import { allowedLicence, photoFromImageInfo, addCommonsPhotos } from '../scripts/poi/commons-photos.mjs';

const overpass = JSON.parse(await readFile(new URL('./fixtures/overpass-sample.json', import.meta.url)));
const commons = JSON.parse(await readFile(new URL('./fixtures/commons-sample.json', import.meta.url)));

test('query includes all requested sources in one bbox request', () => {
  const query = overpassQuery();
  for (const tag of ['historic', 'place_of_worship', 'marketplace', 'food_court', 'confectionery', 'bubble_tea', 'beverages', 'books', 'music']) assert.ok(query.includes(tag));
  assert.match(query, /24\.95,121\.40,25\.20,121\.80/);
});

test('category mapping prioritizes bubble tea and food', () => {
  assert.equal(category({ amenity: 'fast_food', cuisine: 'bubble_tea' }), 'bubbletea');
  assert.equal(category({ amenity: 'restaurant' }), 'food');
  assert.equal(category({ shop: 'pastry' }), 'food');
  assert.equal(category({ shop: 'beverages' }), 'bubbletea');
  assert.equal(category({ amenity: 'cafe' }), 'cafe');
  assert.equal(category({ tourism: 'museum' }), 'museum');
});

test('normalizer keeps useful attributes, centers ways, and deduplicates nearby names', () => {
  const items = overpass.elements.map(normalize).filter(Boolean);
  assert.equal(items.length, 9);
  assert.deepEqual(items[0].ll, [25.03333, 121.5654]);
  assert.deepEqual(items[0].tags.cuisine, ['noodle', 'taiwanese']);
  assert.equal(items[0].hours, 'Mo-Su 11:00-21:00');
  assert.equal(items[0].tags['diet:vegetarian'], 'yes');
  const unique = dedupe(items);
  assert.equal(unique.length, 8);
  assert.equal(unique.find(item => item.name === 'Noodle House').id, 'osm:n1');
});

test('licence filter accepts only approved open licences and requires attribution', () => {
  for (const name of ['CC0', 'CC BY 4.0', 'CC BY-SA 3.0', 'Public domain']) assert.equal(allowedLicence(name), true);
  for (const name of ['CC BY-NC 4.0', 'CC BY-ND 4.0', 'All rights reserved', '']) assert.equal(allowedLicence(name), false);
  const good = photoFromImageInfo(commons.query.pages['1']);
  assert.equal(good.by, 'Photo Artist & Friends');
  assert.equal(photoFromImageInfo(commons.query.pages['2']), null);
  assert.equal(photoFromImageInfo({ imageinfo: [{ ...commons.query.pages['1'].imageinfo[0], extmetadata: { LicenseShortName: { value: 'CC0' } } }] }), null);
});

test('Commons batches Wikidata and imageinfo, applying only licensed photos', async () => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    return { ok: true, json: async () => String(url).includes('wikidata.org') ? { entities: commons.entities } : { query: commons.query } };
  };
  const items = [{ wikidata: 'Q123' }, { wikidata: 'Q456' }];
  let clock = 0;
  await addCommonsPhotos(items, { fetchImpl, now: () => clock, sleep: async ms => { clock += ms; } });
  assert.equal(calls.length, 2);
  assert.match(calls[1], /iiurlwidth=640/);
  assert.ok(items[0].photo);
  assert.equal(items[1].photo, undefined);
  assert.equal(clock, 1000);
});

test('failed server retries preserve existing snapshot files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ghim-poi-'));
  try {
    await writeFile(join(dir, 'poi-tw.json'), 'old json');
    await writeFile(join(dir, 'poi-tw.js'), 'old js');
    const calls = [], waits = [];
    const fetchImpl = async url => { calls.push(url); return { ok: false, status: 502 }; };
    await assert.rejects(build({ outputDir: dir, fetchImpl, sleep: async ms => waits.push(ms), photos: false }), /overpass unavailable/);
    assert.equal(calls.length, 15);
    assert.deepEqual(waits, [5000, 10000, 20000, 40000, 5000, 10000, 20000, 40000, 5000, 10000, 20000, 40000]);
    assert.equal(await readFile(join(dir, 'poi-tw.json'), 'utf8'), 'old json');
    assert.equal(await readFile(join(dir, 'poi-tw.js'), 'utf8'), 'old js');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('fixture build writes equivalent JSON and file-friendly JS', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ghim-poi-'));
  try {
    const snapshot = await build({ fixture: new URL('./fixtures/overpass-sample.json', import.meta.url), outputDir: dir, photos: false });
    assert.equal(snapshot.count_by_cat.food, 2);
    assert.equal(snapshot.count_by_cat.bubbletea, 2);
    assert.equal(await readFile(join(dir, 'poi-tw.js'), 'utf8'), jsText(snapshot));
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'poi-tw.json'), 'utf8')), snapshot);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Wikimedia rate limit still permits a photo-free POI snapshot', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ghim-poi-'));
  try {
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      const snapshot = await build({
        fixture: new URL('./fixtures/overpass-sample.json', import.meta.url), outputDir: dir,
        fetchImpl: async () => ({ ok: false, status: 429 })
      });
      assert.equal(snapshot.items.some(item => item.photo), false);
      assert.equal(JSON.parse(await readFile(join(dir, 'poi-tw.json'), 'utf8')).items.length, snapshot.items.length);
    } finally { console.warn = originalWarn; }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('fitSize trims minor shrines before food', async () => {
  const { fitSize, jsText, MAX_TEMPLES } = await import('../scripts/poi/build-poi.mjs');
  const item = (cat, n) => ({ id: `osm:n${cat}${n}`, name: `${cat} ${n} ${'x'.repeat(60)}`, cat, tags: cat === 'food' ? { cuisine: ['noodle'] } : {}, ll: [25, 121.5] });
  const items = [...Array.from({ length: 1600 }, (_, n) => item('food', n)), ...Array.from({ length: MAX_TEMPLES + 900 }, (_, n) => item('temple', n))];
  const full = Buffer.byteLength(jsText(fitSize(items, 't', Infinity)));
  const snap = fitSize(items, 't', full - 50_000);
  assert.equal(snap.count_by_cat.food, 1600);
  assert.equal(snap.count_by_cat.temple, MAX_TEMPLES);
});
