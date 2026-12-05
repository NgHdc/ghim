/* ghim. — bộ phân tích văn bản sao chép từ trang đặt vé (Traveloka, Vietjet, Vietnam Airlines, Trip.com…).
   Hàm thuần, không phụ thuộc DOM, dùng chung được cho trình duyệt (window.PasteParser) và Node.js (test). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PasteParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const AIRLINE_PATTERNS = [
    { name: 'VietJet Air', re: /\b(?:vietjet\s*air|vietjetair|vietjet|vj\s*\d{2,4})\b/i },
    { name: 'Thai Vietjet', re: /\b(?:thai\s+vietjet|vz\s*\d{2,4})\b/i },
    { name: 'Vietnam Airlines', re: /\b(?:vietnam\s*airlines?|vn\s*\d{2,4})\b/i },
    { name: 'Bamboo Airways', re: /\b(?:bamboo\s*airways?|qh\s*\d{2,4})\b/i },
    { name: 'Vietravel Airlines', re: /\b(?:vietravel\s*airlines?|vu\s*\d{2,4})\b/i },
    { name: 'Pacific Airlines', re: /\b(?:pacific\s*airlines?|bl\s*\d{2,4})\b/i },
    { name: 'EVA Air', re: /\b(?:eva\s*air|br\s*\d{2,4})\b/i },
    { name: 'China Airlines', re: /\b(?:china\s*airlines?|ci\s*\d{2,4})\b/i },
    { name: 'STARLUX', re: /\b(?:starlux(?:\s*airlines?)?|jx\s*\d{2,4})\b/i },
    { name: 'Tigerair Taiwan', re: /\b(?:tigerair(?:\s*taiwan)?|it\s*\d{2,4})\b/i },
    { name: 'Scoot', re: /\b(?:scoot|tr\s*\d{2,4})\b/i },
    { name: 'Thai AirAsia', re: /\b(?:thai\s+airasia|fd\s*\d{2,4})\b/i },
    { name: 'AirAsia X', re: /\b(?:airasia\s*x|d7\s*\d{2,4})\b/i },
    { name: 'AirAsia', re: /\b(?:air\s*asia|ak\s*\d{2,4})\b/i },
    { name: 'HK Express', re: /\b(?:hk\s*express|uo\s*\d{2,4})\b/i },
    { name: 'Cathay Pacific', re: /\b(?:cathay\s*pacific|cx\s*\d{2,4})\b/i },
    { name: 'Hong Kong Airlines', re: /\b(?:hong\s*kong\s*airlines?|hx\s*\d{2,4})\b/i },
    { name: 'Jetstar', re: /\b(?:jetstar(?:\s*asia|\s*pacific|\s*japan)?|jq\s*\d{2,4}|3k\s*\d{2,4})\b/i },
    { name: 'Singapore Airlines', re: /\b(?:singapore\s*airlines?|sq\s*\d{2,4})\b/i },
    { name: 'Malaysia Airlines', re: /\b(?:malaysia\s*airlines?|mh\s*\d{2,4})\b/i },
    { name: 'Batik Air', re: /\b(?:batik\s*air(?:\s*malaysia)?|od\s*\d{2,4})\b/i },
    { name: 'Thai Airways', re: /\b(?:thai\s*airways?|tg\s*\d{2,4})\b/i },
    { name: 'Philippine Airlines', re: /\b(?:philippine\s*airlines?|pr\s*\d{2,4})\b/i },
    { name: 'Cebu Pacific', re: /\b(?:cebu\s*pacific|5j\s*\d{2,4})\b/i },
    { name: 'Korean Air', re: /\b(?:korean\s*air|ke\s*\d{2,4})\b/i },
    { name: 'Asiana Airlines', re: /\b(?:asiana\s*airlines?|oz\s*\d{2,4})\b/i },
    { name: 'Jeju Air', re: /\b(?:jeju\s*air|7c\s*\d{2,4})\b/i },
    { name: "T'way Air", re: /\b(?:t'?way\s*air|tw\s*\d{2,4})\b/i },
    { name: 'Japan Airlines', re: /\b(?:japan\s*airlines?|jal|jl\s*\d{2,4})\b/i },
    { name: 'ANA', re: /\b(?:all\s*nippon\s*airways|ana|nh\s*\d{2,4})\b/i },
    { name: 'Peach', re: /\b(?:peach(?:\s*aviation)?|mm\s*\d{2,4})\b/i },
    { name: 'ZIPAIR', re: /\b(?:zipair|zg\s*\d{2,4})\b/i },
    { name: 'China Southern', re: /\b(?:china\s*southern|cz\s*\d{2,4})\b/i },
    { name: 'China Eastern', re: /\b(?:china\s*eastern|mu\s*\d{2,4})\b/i },
    { name: 'Air China', re: /\b(?:air\s*china|ca\s*\d{2,4})\b/i },
    { name: 'Emirates', re: /\b(?:emirates|ek\s*\d{2,4})\b/i },
    { name: 'Qatar Airways', re: /\b(?:qatar\s*airways?|qr\s*\d{2,4})\b/i }
  ];

  // Các mã 3 chữ in hoa KHÔNG phải mã sân bay IATA
  const NON_AIRPORT = new Set([
    'VND', 'USD', 'TWD', 'EUR', 'GBP', 'JPY', 'KRW', 'SGD', 'THB', 'MYR', 'HKD', 'AUD', 'CAD', 'CNY', 'PHP', 'IDR',
    'ECO', 'BIZ', 'VIP', 'NEW', 'HOT', 'OFF', 'TAX', 'MAX', 'MIN', 'ALL', 'PRO', 'APP', 'WEB', 'FAQ', 'PDF', 'URL',
    'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
    'EVA', 'ANA', 'JAL', 'LCC', 'OTA', 'API', 'HRS', 'MIN', 'SEC', 'DAY', 'WAY', 'ONE', 'TWO', 'LOW', 'TOP', 'BUY', 'NOW', 'GET'
  ]);

  const PROMO_LINE_RE = /\b(?:giảm|khuyến\s*mãi|ưu\s*đãi|voucher|coupon|mã\s*giảm|hoàn\s*tiền|cashback|tích\s*điểm|điểm\s*thưởng|đơn\s*từ|tối\s*đa|tiết\s*kiệm|save\s*up\s*to)\b/i;
  const CTA_LINE_RE = /^(?:chọn|chọn\s*chuyến|đặt\s*ngay|xem\s*chi\s*tiết|chi\s*tiết|select|choose|book\s*now|continue)$/i;
  const FILTER_BUCKET_RE = /^(?:00:00\s*[-–—]\s*06:00|06:00\s*[-–—]\s*12:00|12:00\s*[-–—]\s*18:00|18:00\s*[-–—]\s*24:00|00:00\s*[-–—]\s*05:00|05:00\s*[-–—]\s*12:00)$/;
  const TIME_RE = /(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g;

  const pad2 = (n) => String(n).padStart(2, '0');

  function matchAirline(text) {
    const s = String(text || '');
    for (const item of AIRLINE_PATTERNS) {
      if (item.re.test(s)) return item.name;
    }
    return '';
  }

  function parseDuration(text) {
    const s = String(text || '');
    // "2h 35m", "2 giờ 35 phút", "2g 35p", "2 tiếng 35 phút", "2h35m", "2g35"
    let m = /\b(\d{1,2})\s*(?:giờ|tiếng|hrs?|h|g)\s*(\d{1,2})\s*(?:phút|mins?|m|p)?\b/i.exec(s);
    if (m) {
      const h = Number(m[1]);
      const mi = Number(m[2]);
      if (h >= 0 && h <= 60 && mi >= 0 && mi < 60) return h * 60 + mi;
    }
    // Chỉ có giờ: "3h", "3 giờ", "3g"
    m = /\b(\d{1,2})\s*(?:giờ|tiếng|hrs?|h|g)\b/i.exec(s);
    if (m) {
      const h = Number(m[1]);
      if (h >= 1 && h <= 60) return h * 60;
    }
    // Chỉ có phút: "55m", "55 phút", "55p"
    m = /\b(\d{2,3})\s*(?:phút|mins?|m|p)\b/i.exec(s);
    if (m) {
      const mi = Number(m[1]);
      if (mi >= 20 && mi <= 600) return mi;
    }
    return null;
  }

  function parseStops(text) {
    const s = String(text || '');
    if (/\b(?:bay\s*thẳng|trực\s*tiếp|direct|non-?stop|0\s*(?:điểm\s*dừng|chặng\s*dừng|transit|stops?))\b/i.test(s)) {
      return 0;
    }
    const m = /\b([1-3])\s*(?:điểm\s*dừng|chặng\s*dừng|điểm\s*quá\s*cảnh|quá\s*cảnh|transit|stops?)\b/i.exec(s);
    if (m) return Number(m[1]);
    return null;
  }

  function extractAirports(text) {
    const s = String(text || '');
    const out = [];
    const seen = new Set();
    const re = /\b([A-Z]{3})\b/g;
    let m;
    while ((m = re.exec(s)) !== null) {
      const code = m[1];
      if (NON_AIRPORT.has(code) || seen.has(code)) continue;
      seen.add(code);
      out.push(code);
    }
    return out;
  }

  function parsePricesFromLine(line) {
    const s = String(line || '');
    if (!s || PROMO_LINE_RE.test(s)) return [];
    const prices = [];

    // Dạng "4,1 triệu", "4.15 triệu", "4,1 tr"
    const trRe = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:triệu|tr)\b/gi;
    let m;
    while ((m = trRe.exec(s)) !== null) {
      const val = parseFloat(m[1].replace(',', '.'));
      if (Number.isFinite(val) && val >= 0.1 && val <= 500) {
        prices.push(Math.round(val * 1_000_000));
      }
    }

    // Dạng "VND 4,123,456" hoặc "VND 4.123.456"
    const preRe = /\b(?:VND|₫|đ)\s*(\d{1,3}(?:[.,\s]\d{3})+)\b/gi;
    while ((m = preRe.exec(s)) !== null) {
      const n = Number(m[1].replace(/[.,\s]/g, ''));
      if (Number.isFinite(n) && n >= 100_000 && n <= 500_000_000) prices.push(n);
    }

    // Dạng "4.123.456 VND", "4.123.456 ₫", "4.123.456 đ", "4,123,456 VND/khách"
    const postRe = /\b(\d{1,3}(?:[.,\s]\d{3})+)\s*(?:VND|₫|đ)(?:\b|\/|$)/gi;
    while ((m = postRe.exec(s)) !== null) {
      const n = Number(m[1].replace(/[.,\s]/g, ''));
      if (Number.isFinite(n) && n >= 100_000 && n <= 500_000_000) prices.push(n);
    }

    return prices;
  }

  function parsePrice(text) {
    const lines = String(text || '').split(/\r?\n/);
    let best = null;
    for (const line of lines) {
      for (const p of parsePricesFromLine(line)) {
        if (best === null || p < best) best = p;
      }
    }
    return best;
  }

  function detectDayOffset(text, arrLineIdx, lines) {
    // Tìm +1, +2 ngay trên dòng giờ đến hoặc dòng kế tiếp
    const line = lines[arrLineIdx] || '';
    const m1 = /\+\s*([12])\s*(?:ngày|ngay|day|d)?\b/i.exec(line);
    if (m1) return Number(m1[1]);
    if (arrLineIdx + 1 < lines.length) {
      const next = lines[arrLineIdx + 1].trim();
      const m2 = /^\(?\s*\+\s*([12])\s*(?:ngày|ngay|day|d)?\s*\)?$/i.exec(next);
      if (m2) return Number(m2[1]);
    }
    const m3 = /\(\s*\+\s*([12])\s*(?:ngày|ngay|day|d)?\s*\)/i.exec(text);
    if (m3) return Number(m3[1]);
    return 0;
  }

  function extractTimeTokens(lines) {
    const tokens = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (FILTER_BUCKET_RE.test(line.trim())) continue;
      TIME_RE.lastIndex = 0;
      let m;
      while ((m = TIME_RE.exec(line)) !== null) {
        const h = Number(m[1]);
        const mi = Number(m[2]);
        tokens.push({ lineIdx: i, time: `${pad2(h)}:${pad2(mi)}`, index: m.index });
      }
    }
    return tokens;
  }

  function pairTimeTokens(tokens) {
    const pairs = [];
    let i = 0;
    while (i < tokens.length - 1) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (b.lineIdx - a.lineIdx <= 6) {
        pairs.push({
          dep_time: a.time,
          arr_time: b.time,
          startLine: a.lineIdx,
          endLine: b.lineIdx
        });
        i += 2;
      } else {
        i += 1;
      }
    }
    return pairs;
  }

  function parsePastedFlights(rawText, options = {}) {
    const text = String(rawText || '').trim();
    if (!text) return [];

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (!lines.length) return [];

    const tokens = extractTimeTokens(lines);
    const pairs = pairTimeTokens(tokens);
    if (!pairs.length) return [];

    // Xác định ranh giới dòng cho mỗi chuyến
    const bounds = pairs.map((p) => ({ start: p.startLine, end: p.endLine }));

    // Đầu chuyến 0: lùi tối đa 3 dòng để bắt tên hãng nằm phía trên giờ cất cánh
    bounds[0].start = Math.max(0, pairs[0].startLine - 3);
    // Không lùi qua dòng rác/tiêu đề quá xa nếu có dòng hãng gần hơn
    for (let j = pairs[0].startLine - 1; j >= bounds[0].start; j--) {
      if (matchAirline(lines[j])) {
        bounds[0].start = j;
        break;
      }
    }

    // Chia khoảng giữa chuyến k và chuyến k+1
    for (let k = 0; k < pairs.length - 1; k++) {
      const prevEnd = pairs[k].endLine;
      const nextStart = pairs[k + 1].startLine;

      if (prevEnd === nextStart) {
        bounds[k].end = prevEnd;
        bounds[k + 1].start = nextStart;
        continue;
      }

      // Tìm dòng giá cuối cùng thuộc chuyến k trong khoảng (prevEnd .. nextStart - 1)
      let lastPriceLine = -1;
      for (let l = prevEnd; l < nextStart; l++) {
        if (parsePricesFromLine(lines[l]).length > 0) {
          lastPriceLine = l;
        }
      }

      let splitAt = nextStart;
      if (lastPriceLine >= 0) {
        // Bắt đầu chuyến sau ngay sau dòng giá (và nút "Chọn" nếu có)
        let after = lastPriceLine + 1;
        while (after < nextStart && CTA_LINE_RE.test(lines[after])) after++;
        splitAt = after;
      } else {
        // Không có giá ở giữa -> kiểm tra nếu ngay trước nextStart có tên hãng thì nhường cho chuyến sau
        for (let l = nextStart - 1; l > prevEnd && l >= nextStart - 3; l--) {
          if (matchAirline(lines[l])) {
            splitAt = l;
            break;
          }
        }
      }

      bounds[k].end = Math.max(prevEnd, splitAt - 1);
      bounds[k + 1].start = Math.min(nextStart, splitAt);
    }

    // Cuối chuyến cuối: tiến tối đa 8 dòng sau endLine
    const lastIdx = pairs.length - 1;
    bounds[lastIdx].end = Math.min(lines.length - 1, pairs[lastIdx].endLine + 8);

    const out = [];
    for (let k = 0; k < pairs.length; k++) {
      const p = pairs[k];
      const slice = lines.slice(bounds[k].start, bounds[k].end + 1);
      const blockText = slice.join('\n');

      const price = parsePrice(blockText);
      if (price === null) continue; // Bỏ qua khối không có giá (dòng quảng cáo/bộ lọc)

      const airline = matchAirline(blockText) || (options.defaultAirline || '');
      const duration = parseDuration(blockText);
      const stops = parseStops(blockText);
      const airports = extractAirports(blockText);
      const day_offset = detectDayOffset(blockText, p.endLine, lines);

      // Kiểm tra tín hiệu chuyến bay tối thiểu để tránh nhận nhầm dòng rác có giờ + số tiền
      const hasFlightSignal = Boolean(airline || duration !== null || stops !== null || airports.length >= 2 || price >= 300_000);
      if (!hasFlightSignal) continue;

      out.push({
        airline: airline || 'Hãng chưa rõ',
        dep_time: p.dep_time,
        arr_time: p.arr_time,
        day_offset,
        duration,
        stops,
        airports,
        price,
        raw_snippet: slice.join(' · ').slice(0, 160)
      });
    }

    return out;
  }

  return {
    parsePastedFlights,
    parsePrice,
    parseDuration,
    parseStops,
    matchAirline,
    extractAirports
  };
});
