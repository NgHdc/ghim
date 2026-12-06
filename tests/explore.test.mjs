import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { normalise, search, similar, nearby, distanceKm, openNow, teaBrand, topTeaBrands, filterTea, popupHTML } = require('../js/explore.js');
const item = (id, name, cat, ll, tags = {}) => ({ id, name, cat, ll, tags });

test('normalise strips Vietnamese marks including đ', () => {
  assert.equal(normalise('  MÌ BÒ Ở ĐÀI BẮC '), 'mi bo o dai bac');
});

test('search ranks exact, prefix, then contains', () => {
  const items = [item('c', 'Phố Mì Bò', 'food', [25, 121]), item('p', 'Mì Bò Đài Loan', 'food', [25, 121]), item('e', 'Mì Bò', 'food', [25, 121])];
  assert.deepEqual(search('mi bo', items).map((p) => p.id), ['e', 'p', 'c']);
});

test('Vietnamese category and vegetarian keywords', () => {
  const food = item('f', 'Quán A', 'food', [25, 121]);
  const tea = item('t', '茶舖', 'bubbletea', [25, 121]);
  const veg = item('v', '蔬食小館', 'food', [25, 121]);
  assert.deepEqual(search('quán ăn', [food, tea]).map((p) => p.id), ['f']);
  assert.deepEqual(search('trà sữa', [food, tea]).map((p) => p.id), ['t']);
  assert.deepEqual(search('ăn chay', [food, veg]).map((p) => p.id), ['v']);
});

test('dish words find matching cuisine', () => {
  const noodle = item('n', '老店牛肉麵', 'food', [25, 121], { cuisine: ['noodle'] });
  const dumpling = item('d', '小籠包', 'food', [25, 121], { cuisine: ['dumplings'] });
  assert.deepEqual(search('mì bò', [noodle, dumpling]).map((p) => p.id), ['n']);
  assert.deepEqual(search('tiểu long bao', [noodle, dumpling]).map((p) => p.id), ['d']);
});

test('simple daily hours parse in Taiwan time; complex hours stay unknown', () => {
  const noon = new Date('2027-02-24T04:00:00Z');
  assert.equal(openNow('Mo-Su 10:00-22:00', noon), true);
  assert.equal(openNow('Mo-Su 13:00-22:00', noon), false);
  assert.equal(openNow('Mo-Fr 10:00-22:00', noon), null);
});

test('similar uses category, Jaccard, distance, and photo bonus', () => {
  const origin = item('o', 'Origin', 'food', [25, 121], { cuisine: ['noodle'] });
  const tagged = item('tagged', 'Tagged', 'food', [25.001, 121], { cuisine: ['noodle'] });
  const photo = { ...item('photo', 'Photo', 'food', [25.002, 121]), photo: { thumb: 'x' } };
  const distant = item('far', 'Far', 'food', [26, 121], { cuisine: ['noodle'] });
  assert.deepEqual(similar(origin, [origin, photo, tagged, distant]).map((p) => p.id), ['tagged', 'photo']);
});

test('nearby respects radius and orders by distance', () => {
  const origin = [25, 121];
  const close = item('close', 'Close', 'food', [25.001, 121]);
  const edge = item('edge', 'Edge', 'food', [25.01, 121]);
  const far = item('far', 'Far', 'food', [25.1, 121]);
  const tea = item('tea', 'Tea', 'bubbletea', [25, 121]);
  assert.deepEqual(nearby(origin, [far, edge, close, tea], { cat: 'food', km: 1.5 }).map((p) => p.id), ['close', 'edge']);
  assert.ok(distanceKm(origin, close.ll) < distanceKm(origin, edge.ll));
});

test('dish words match Chinese shop names, not the wrong dish', () => {
  const beefNoodle = item('n', '林東芳牛肉麵', 'food', [25, 121]);
  const gyudon = item('g', '吉野家', 'food', [25, 121], { cuisine: ['beef_bowl'] });
  const hotpot = item('h', '老四川麻辣火鍋', 'food', [25, 121]);
  const items = [beefNoodle, gyudon, hotpot];
  assert.deepEqual(search('mì bò', items).map((p) => p.id), ['n']);
  assert.deepEqual(search('cơm bò', items).map((p) => p.id), ['g']);
  assert.deepEqual(search('lẩu', items).map((p) => p.id), ['h']);
});

test('similar skips the origin chain and keeps one branch per chain', () => {
  const origin = { ...item('o', 'すき家', 'food', [25.04, 121.5], { cuisine: ['beef_bowl'] }), brand: 'すき家' };
  const items = [origin,
    { ...item('s2', 'すき家', 'food', [25.041, 121.5], { cuisine: ['beef_bowl'] }), brand: 'すき家' },
    item('y1', '吉野家', 'food', [25.042, 121.5], { cuisine: ['beef_bowl'] }),
    item('y2', '吉野家', 'food', [25.043, 121.5], { cuisine: ['beef_bowl'] }),
    item('m', '松屋', 'food', [25.044, 121.5], { cuisine: ['beef_bowl'] })];
  assert.deepEqual(similar(origin, items).map((p) => p.id), ['y1', 'm']);
});

test('similar infers the dish from the shop name when cuisine is missing', () => {
  const origin = item('o', '瑪岌牛肉麵', 'food', [25.04, 121.5]);
  const items = [origin, item('x', '好享宴小館', 'food', [25.0401, 121.5]), item('b', '老王原汁牛肉麵', 'food', [25.05, 121.5])];
  assert.equal(similar(origin, items)[0].id, 'b');
});

test('browser notes script matches the JSON source exactly', () => {
  const source = JSON.parse(readFileSync(new URL('../data/poi-notes-vi.json', import.meta.url), 'utf8'));
  const context = { window: {} };
  runInNewContext(readFileSync(new URL('../data/poi-notes-vi.js', import.meta.url), 'utf8'), context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.window.POI_NOTES_VI)), source);
});

test('tea brands normalise Comebuy and rank the top eight', () => {
  const notes = [{ brand: 'COMEBUY', name_vi: 'COMEBUY' }];
  const items = [
    ...Array.from({ length: 10 }, (_, i) => ({ ...item(`c${i}`, 'Comebuy branch', 'bubbletea', [25, 121]), brand: i % 2 ? 'Comebuy' : 'COMEBUY' })),
    ...Array.from({ length: 9 }, (_, i) => ({ ...item(`l${i}`, '50嵐 branch', 'bubbletea', [25, 121]), brand: '50嵐' })),
    ...Array.from({ length: 8 }, (_, i) => item(`b${i}`, `Brand ${i}`, 'bubbletea', [25, 121])),
    item('food', 'COMEBUY', 'food', [25, 121])
  ];
  assert.equal(teaBrand(items[1], notes), 'COMEBUY');
  const top = topTeaBrands(items, notes);
  assert.equal(top.length, 8);
  assert.deepEqual(top.slice(0, 2).map(({ brand, count }) => [brand, count]), [['COMEBUY', 10], ['50嵐', 9]]);
  assert.equal(filterTea(items.filter((p) => p.cat === 'bubbletea'), 'COMEBUY', top, notes).length, 10);
  assert.equal(filterTea(items.filter((p) => p.cat === 'bubbletea'), 'other', top, notes).length, 2);
});

test('popup escapes place data and includes ordering tip', () => {
  const place = { ...item('x', '<script>alert(1)</script>', 'bubbletea', [25, 121]), name_en: '<img onerror=alert(1)>', brand: '50嵐', hours: '<b>24h</b>' };
  const html = popupHTML(place, { signature: '四季春', tip: '<script>tip</script>' });
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img onerror=alert(1)&gt;'));
  assert.ok(html.includes('&lt;script&gt;tip&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('data-explore-add="x"'));
});
