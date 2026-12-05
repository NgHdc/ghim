// Kiểm thử đơn vị cho lib/traveloka-agent.mjs và lib/vietjet-agent.mjs.
// Chạy: node tests/traveloka-agent.test.mjs

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTravelokaUrl,
  extractJsonFromText,
  parseClaudeCliOutput,
  summarizeTodayRuns,
  validateRouteDate,
  validateTravelokaAgentResult
} from '../lib/traveloka-agent.mjs';
import { validateVietjetAgentResult } from '../lib/vietjet-agent.mjs';

test('validateRouteDate & buildTravelokaUrl kiểm tra chặt mã IATA và ngày', () => {
  const url = buildTravelokaUrl({ origin: 'han', destination: 'tpe', date: '2027-02-25' });
  assert.equal(
    url,
    'https://www.traveloka.com/vi-vn/flight/fullsearch?ap=HAN.TPE&dt=25-02-2027.NA&ps=1.0.0&sc=ECONOMY'
  );
  assert.ok(validateRouteDate({ origin: 'HAN', destination: 'HAN', date: '2027-02-25' }).error);
  assert.ok(validateRouteDate({ origin: 'HA1', destination: 'TPE', date: '2027-02-25' }).error);
  assert.ok(validateRouteDate({ origin: 'HAN', destination: 'TPE', date: '2027-02-30' }).error);
  assert.ok(validateRouteDate({ origin: 'HAN;rm', destination: 'TPE', date: '2027-02-25' }).error);
});

test('parseClaudeCliOutput đọc JSON wrapper, cộng đủ 4 loại token và total_cost_usd', () => {
  const stdout = JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    total_cost_usd: 0.0712,
    usage: {
      input_tokens: 1200,
      cache_creation_input_tokens: 15000,
      cache_read_input_tokens: 44000,
      output_tokens: 1385
    },
    result: '{"status":"ok","note":"OK","items":[]}'
  });
  const parsed = parseClaudeCliOutput(stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.tokens, 61585);
  assert.equal(parsed.cost_usd, 0.0712);
  assert.equal(parsed.text, '{"status":"ok","note":"OK","items":[]}');
});

test('extractJsonFromText tách JSON thô và JSON bọc trong ```json```', () => {
  const raw = '{"status":"ok","items":[{"airline":"VietJet Air"}]}';
  assert.deepEqual(extractJsonFromText(raw), { status: 'ok', items: [{ airline: 'VietJet Air' }] });

  const fenced = 'Đây là kết quả:\n```json\n{"status":"ok","note":"17 chuyến","items":[]}\n```\nXong.';
  assert.deepEqual(extractJsonFromText(fenced), { status: 'ok', note: '17 chuyến', items: [] });

  const prose = 'Kết quả đọc được: {"status":"blocked","note":"CAPTCHA","items":[]} — đã đóng tab.';
  assert.deepEqual(extractJsonFromText(prose), { status: 'blocked', note: 'CAPTCHA', items: [] });

  assert.equal(extractJsonFromText('không có json nào ở đây'), null);
});

test('validateTravelokaAgentResult nhận mục hợp lệ và bỏ mục sai trường', () => {
  const res = validateTravelokaAgentResult({
    status: 'ok',
    note: 'Đọc xong',
    items: [
      {
        airline: 'VietJet Air',
        dep_time: '7:35',
        arr_time: '11:10',
        day_offset: 0,
        duration_min: 155,
        stops: 0,
        price_vnd: 7583400,
        baggage: '7kg xách tay',
        self_transfer: false
      },
      // Sai giờ
      { airline: 'Bad Time', dep_time: '25:99', arr_time: '11:10', price_vnd: 5000000 },
      // Giá quá nhỏ
      { airline: 'Bad Price', dep_time: '08:00', arr_time: '11:00', price_vnd: 5000 },
      // Thiếu hãng
      { airline: '', dep_time: '08:00', arr_time: '11:00', price_vnd: 5000000 },
      // day_offset sai
      { airline: 'Bad Offset', dep_time: '08:00', arr_time: '11:00', day_offset: 5, price_vnd: 5000000 },
      // stops sai
      { airline: 'Bad Stops', dep_time: '08:00', arr_time: '11:00', stops: -1, price_vnd: 5000000 },
      // Hợp lệ có self_transfer
      {
        airline: 'Scoot',
        dep_time: '09:35',
        arr_time: '17:00',
        day_offset: 1,
        duration_min: 1825,
        stops: 1,
        price_vnd: 4280844,
        self_transfer: true
      }
    ]
  });

  assert.equal(res.status, 'ok');
  assert.equal(res.items.length, 2);
  assert.equal(res.dropped, 5);
  assert.equal(res.items[0].dep_time, '07:35');
  assert.equal(res.items[0].price, 7583400);
  assert.equal(res.items[0].duration, 155);
  assert.equal(res.items[1].self_transfer, true);
});

test('validateTravelokaAgentResult xử lý status blocked', () => {
  const res = validateTravelokaAgentResult({
    status: 'blocked',
    note: 'Truy cập tạm thời bị hạn chế',
    items: [{ airline: 'VietJet Air', dep_time: '07:35', arr_time: '11:10', price_vnd: 7583400 }]
  });
  assert.equal(res.status, 'blocked');
  assert.equal(res.items.length, 0);
  assert.match(res.note, /hạn chế/i);
});

test('validateVietjetAgentResult tách từng hạng vé với before_tax: true và lọc date_strip', () => {
  const res = validateVietjetAgentResult({
    status: 'ok',
    note: '2 chuyến bay thẳng',
    items: [
      {
        flight: 'VJ940',
        dep_time: '07:35',
        arr_time: '11:10',
        day_offset: 0,
        duration_min: 155,
        stops: 0,
        fares: [
          { class: 'Eco', price_vnd: 5810000, sold_out: false },
          { class: 'Deluxe', price_vnd: 7220000, sold_out: false },
          { class: 'Business', price_vnd: null, sold_out: true },
          { class: 'Bad', price_vnd: 100, sold_out: false }
        ]
      }
    ],
    date_strip: [
      { date: '2027-02-24', price_vnd: 5810000 },
      { date: '2027-02-25', price_vnd: 5810000 },
      { date: '2027-02-30', price_vnd: 5810000 } // ngày sai -> bỏ
    ]
  });

  assert.equal(res.status, 'ok');
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].airline, 'Vietjet VJ940 · Eco');
  assert.equal(res.items[0].before_tax, true);
  assert.equal(res.items[0].price, 5810000);
  assert.equal(res.items[1].airline, 'Vietjet VJ940 · Deluxe');
  assert.equal(res.date_strip.length, 2);
});

test('summarizeTodayRuns tính tổng theo ngày hiện tại và tách theo nguồn', () => {
  const now = new Date('2026-12-06T10:00:00+07:00');
  const summary = summarizeTodayRuns([
    { at: '2026-12-06T08:00:00+07:00', source: 'traveloka', tokens: 60000, cost_usd: 0.07 },
    { at: '2026-12-06T09:00:00+07:00', source: 'vietjet', tokens: 45000, cost_usd: 0.05 },
    { at: '2026-12-05T09:00:00+07:00', source: 'traveloka', tokens: 99999, cost_usd: 0.99 }
  ], now);
  assert.equal(summary.runs, 2);
  assert.equal(summary.tokens, 105000);
  assert.equal(summary.cost_usd, 0.12);
  assert.equal(summary.by_source.traveloka.runs, 1);
  assert.equal(summary.by_source.vietjet.runs, 1);
});
