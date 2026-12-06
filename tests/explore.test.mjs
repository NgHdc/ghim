import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalise, search, similar, nearby, distanceKm, openNow } = require('../js/explore.js');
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
  const noodle = item('n', '老店', 'food', [25, 121], { cuisine: ['noodle'] });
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
