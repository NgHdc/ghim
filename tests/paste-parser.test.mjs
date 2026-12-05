#!/usr/bin/env node
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  parsePastedFlights,
  parsePrice,
  parseDuration,
  parseStops,
  matchAirline
} = require('../js/paste-parser.js');

test('1. Traveloka — chuyến bay thẳng chuẩn', () => {
  const sample = `
    VietJet Air
    07:30
    HAN
    2h 35m
    Bay thẳng
    11:05
    TPE
    4.123.456 VND/khách
    Chọn
  `;
  const res = parsePastedFlights(sample);
  assert.equal(res.length, 1);
  assert.equal(res[0].airline, 'VietJet Air');
  assert.equal(res[0].dep_time, '07:30');
  assert.equal(res[0].arr_time, '11:05');
  assert.equal(res[0].day_offset, 0);
  assert.equal(res[0].duration, 155);
  assert.equal(res[0].stops, 0);
  assert.deepEqual(res[0].airports, ['HAN', 'TPE']);
  assert.equal(res[0].price, 4123456);
});

test('2. Traveloka — 1 điểm dừng có mã sân bay quá cảnh và định dạng giờ tiếng Việt', () => {
  const sample = `
    Cathay Pacific
    10:15 HAN
    6 giờ 40 phút
    1 điểm dừng tại HKG
    17:55 TPE
    VND 6,850,000
    Chọn chuyến
  `;
  const res = parsePastedFlights(sample);
  assert.equal(res.length, 1);
  assert.equal(res[0].airline, 'Cathay Pacific');
  assert.equal(res[0].dep_time, '10:15');
  assert.equal(res[0].arr_time, '17:55');
  assert.equal(res[0].duration, 400);
  assert.equal(res[0].stops, 1);
  assert.deepEqual(res[0].airports, ['HAN', 'HKG', 'TPE']);
  assert.equal(res[0].price, 6850000);
});

test('3. Chuyến bay qua đêm (+1 ngày)', () => {
  const sample = `
    Scoot
    23:40 HAN
    1 transit (SIN) · 9g 15p
    09:55 +1 TPE
    3.950.000 ₫
  `;
  const res = parsePastedFlights(sample);
  assert.equal(res.length, 1);
  assert.equal(res[0].airline, 'Scoot');
  assert.equal(res[0].dep_time, '23:40');
  assert.equal(res[0].arr_time, '09:55');
  assert.equal(res[0].day_offset, 1);
  assert.equal(res[0].duration, 555);
  assert.equal(res[0].stops, 1);
  assert.equal(res[0].price, 3950000);
});

test('4. Giá có gạch ngang / giá cũ và giá khuyến mãi — chọn giá thấp nhất', () => {
  const sample = `
    Vietnam Airlines
    08:25 HAN
    2h 50m · Trực tiếp
    12:15 TPE
    6.450.000 VND
    5.120.000 VND
    Chọn
  `;
  const res = parsePastedFlights(sample);
  assert.equal(res.length, 1);
  assert.equal(res[0].airline, 'Vietnam Airlines');
  assert.equal(res[0].price, 5120000);
  assert.equal(res[0].stops, 0);
});

test('5. Nhiều chuyến liên tiếp (Vietjet + EVA Air + STARLUX)', () => {
  const sample = `
    Vietjet
    07:35 HAN
    2g 40p · Bay thẳng
    11:15 TPE
    3.680.000 ₫
    Chọn
    EVA Air
    12:05 HAN
    2h 40m · Direct
    15:45 TPE
    7.850.000 VND
    Chọn
    STARLUX
    17:40 HAN
    2 giờ 45 phút · Bay thẳng
    21:25 TPE
    8.290.000 VND
    Chọn
  `;
  const res = parsePastedFlights(sample);
  assert.equal(res.length, 3);
  assert.equal(res[0].airline, 'VietJet Air');
  assert.equal(res[0].price, 3680000);
  assert.equal(res[1].airline, 'EVA Air');
  assert.equal(res[1].price, 7850000);
  assert.equal(res[2].airline, 'STARLUX');
  assert.equal(res[2].price, 8290000);
});

test('6. Bỏ qua dòng rác, bộ lọc giờ, quảng cáo khuyến mãi không có chuyến bay', () => {
  const sample = `
    Traveloka · Vé máy bay
    Bộ lọc
    Giờ cất cánh
    00:00 - 06:00
    06:00 - 12:00
    12:00 - 18:00
    Khuyến mãi giảm 300.000 đ cho đơn từ 3 triệu
    Đặt khách sạn tiết kiệm tới 50%
    HK Express
    19:10 HAN
    1 điểm dừng · 7h 20m
    03:30 (+1 ngày) TPE
    4,1 triệu
    Chọn
    © 2027 Traveloka. Điều khoản sử dụng.
  `;
  const res = parsePastedFlights(sample);
  assert.equal(res.length, 1);
  assert.equal(res[0].airline, 'HK Express');
  assert.equal(res[0].dep_time, '19:10');
  assert.equal(res[0].arr_time, '03:30');
  assert.equal(res[0].day_offset, 1);
  assert.equal(res[0].duration, 440);
  assert.equal(res[0].stops, 1);
  assert.equal(res[0].price, 4100000);
});

test('7. Kiểm tra các hàm trợ giúp parsePrice / parseDuration / parseStops / matchAirline', () => {
  assert.equal(parsePrice('VND 4,123,456'), 4123456);
  assert.equal(parsePrice('4.500.000 ₫\n3.990.000 ₫'), 3990000);
  assert.equal(parsePrice('4,2 triệu'), 4200000);
  assert.equal(parseDuration('2h 35m'), 155);
  assert.equal(parseDuration('2 giờ 35 phút'), 155);
  assert.equal(parseDuration('2g 35p'), 155);
  assert.equal(parseStops('Bay thẳng'), 0);
  assert.equal(parseStops('1 transit'), 1);
  assert.equal(matchAirline('VJ942'), 'VietJet Air');
  assert.equal(matchAirline('China Airlines'), 'China Airlines');
});
