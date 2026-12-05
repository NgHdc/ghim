import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWatchlist, sanitizePublic, keepSourceFlights } from '../lib/public-prices.mjs';

const route = { id: 'han-tpe', trip: 'round-trip', origin: 'HAN', destination: 'TPE', depart: '2027-02-24', return: '2027-03-03', flex_days: 3, calendar_months: ['2027-02'] };
test('watchlist kiểm tra ngày, IATA, số tuyến và flex', () => {
  assert.equal(validateWatchlist([route], '2026-12-06').length, 1);
  for (const bad of [{ origin: 'H4N' }, { depart: '2027-02-30' }, { depart: '2026-01-01' }, { flex_days: 4 }, { return: '2027-02-23' }])
    assert.throws(() => validateWatchlist([{ ...route, ...bad }], '2026-12-06'));
  assert.throws(() => validateWatchlist(Array(6).fill(route), '2026-12-06'));
});
test('dữ liệu công khai bỏ trường riêng tư và liên kết lạ', () => {
  const doc = sanitizePublic({ updated_at: '2026-12-06', next_update_hint: '2026-12-07', routes: [{ ...route, token: 'secret', flights: { outbound: [{ source: 'google', price_vnd: 2000000, link: 'https://evil.example/x', token: 'secret', airlines: ['Test'], dep: '07:00' }] }, calendar: {}, sources: [] }], history: [] });
  assert.equal(doc.routes[0].flights.outbound[0].link, '');
  assert.equal(JSON.stringify(doc).includes('secret'), false);
});
test('nguồn stale giữ chuyến cũ khi làm sạch', () => {
  const flight = { source: 'google', price_vnd: 2000000, link: 'https://www.google.com/travel/flights', airlines: ['CI'] };
  const saved = keepSourceFlights([], [flight, { source: 'aviasales', price_vnd: 3000000 }], 'google', true);
  assert.deepEqual(saved, [flight]);
  assert.deepEqual(keepSourceFlights([], [flight], 'google', false), []);
  const doc = sanitizePublic({ updated_at: '2026-12-06', next_update_hint: '2026-12-07', routes: [{ ...route, flights: { outbound: saved }, calendar: { oneway: { '2027-02-24': 2000000 } }, sources: [{ name: 'google', status: 'stale', updated_at: '2026-12-05' }] }], history: [] });
  assert.equal(doc.routes[0].flights.outbound[0].price_vnd, 2000000);
  assert.equal(doc.routes[0].sources[0].status, 'stale');
});
