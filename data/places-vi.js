// Bảng bí danh sân bay & thành phố tiếng Việt + ánh xạ tên quốc gia.
// Dùng cùng /api/places để tìm kiếm không dấu (vì API Travelpayouts không hiểu tiếng Việt có dấu).
window.PLACES_VI = (() => {
  'use strict';

  const COUNTRIES = {
    'Vietnam': 'Việt Nam',
    'Viet Nam': 'Việt Nam',
    'Taiwan': 'Đài Loan',
    'Japan': 'Nhật Bản',
    'South Korea': 'Hàn Quốc',
    'Korea, South': 'Hàn Quốc',
    'Republic of Korea': 'Hàn Quốc',
    'Thailand': 'Thái Lan',
    'Singapore': 'Singapore',
    'Malaysia': 'Malaysia',
    'Hong Kong': 'Hồng Kông',
    'Macau': 'Ma Cao',
    'Macao': 'Ma Cao',
    'China': 'Trung Quốc',
    'Indonesia': 'Indonesia',
    'Philippines': 'Philippines',
    'Cambodia': 'Campuchia',
    'Laos': 'Lào',
    'Myanmar': 'Myanmar',
    'India': 'Ấn Độ',
    'France': 'Pháp',
    'United Kingdom': 'Anh',
    'Germany': 'Đức',
    'Italy': 'Ý',
    'Spain': 'Tây Ban Nha',
    'Netherlands': 'Hà Lan',
    'Switzerland': 'Thụy Sĩ',
    'Turkey': 'Thổ Nhĩ Kỳ',
    'Australia': 'Úc',
    'New Zealand': 'New Zealand',
    'United States': 'Mỹ',
    'USA': 'Mỹ',
    'Canada': 'Canada',
    'United Arab Emirates': 'UAE',
    'Qatar': 'Qatar',
    'Russia': 'Nga'
  };

  // [code, type, name, city_name, country_en, aliases[]]
  const RAW = [
    // Việt Nam
    ['HAN', 'city', 'Hà Nội', 'Hà Nội', 'Vietnam', ['ha noi', 'hanoi', 'noi bai', 'noibai']],
    ['SGN', 'city', 'TP. Hồ Chí Minh', 'TP. Hồ Chí Minh', 'Vietnam', ['sai gon', 'saigon', 'tp hcm', 'tphcm', 'hcm', 'ho chi minh', 'tan son nhat']],
    ['DAD', 'city', 'Đà Nẵng', 'Đà Nẵng', 'Vietnam', ['da nang', 'danang']],
    ['CXR', 'city', 'Nha Trang', 'Nha Trang', 'Vietnam', ['nha trang', 'cam ranh', 'khanh hoa']],
    ['PQC', 'city', 'Phú Quốc', 'Phú Quốc', 'Vietnam', ['phu quoc', 'phuquoc']],
    ['HPH', 'city', 'Hải Phòng', 'Hải Phòng', 'Vietnam', ['hai phong', 'haiphong', 'cat bi']],
    ['HUI', 'city', 'Huế', 'Huế', 'Vietnam', ['hue', 'phu bai']],
    ['DLI', 'city', 'Đà Lạt', 'Đà Lạt', 'Vietnam', ['da lat', 'dalat', 'lien khuong']],
    ['VCA', 'city', 'Cần Thơ', 'Cần Thơ', 'Vietnam', ['can tho', 'cantho']],
    ['VII', 'city', 'Vinh', 'Vinh', 'Vietnam', ['vinh', 'nghe an']],

    // Đài Loan
    ['TPE', 'city', 'Đài Bắc', 'Đài Bắc', 'Taiwan', ['dai bac', 'taipei', 'dao vien', 'taoyuan']],
    ['TSA', 'airport', 'Tùng Sơn', 'Đài Bắc', 'Taiwan', ['tung son', 'songshan', 'dai bac', 'taipei']],
    ['KHH', 'city', 'Cao Hùng', 'Cao Hùng', 'Taiwan', ['cao hung', 'kaohsiung']],
    ['RMQ', 'city', 'Đài Trung', 'Đài Trung', 'Taiwan', ['dai trung', 'taichung']],

    // Nhật Bản
    ['TYO', 'city', 'Tokyo', 'Tokyo', 'Japan', ['tokyo', 'nhat ban']],
    ['NRT', 'airport', 'Narita', 'Tokyo', 'Japan', ['narita', 'tokyo']],
    ['HND', 'airport', 'Haneda', 'Tokyo', 'Japan', ['haneda', 'tokyo']],
    ['OSA', 'city', 'Osaka', 'Osaka', 'Japan', ['osaka', 'kansai', 'kyoto']],
    ['KIX', 'airport', 'Kansai', 'Osaka', 'Japan', ['kansai', 'osaka']],
    ['FUK', 'city', 'Fukuoka', 'Fukuoka', 'Japan', ['fukuoka']],
    ['SPK', 'city', 'Sapporo', 'Sapporo', 'Japan', ['sapporo', 'hokkaido', 'new chitose']],
    ['NGO', 'city', 'Nagoya', 'Nagoya', 'Japan', ['nagoya']],
    ['OKA', 'city', 'Okinawa', 'Okinawa', 'Japan', ['okinawa', 'naha']],

    // Hàn Quốc
    ['SEL', 'city', 'Seoul', 'Seoul', 'South Korea', ['seoul', 'han quoc']],
    ['ICN', 'airport', 'Incheon', 'Seoul', 'South Korea', ['incheon', 'seoul']],
    ['GMP', 'airport', 'Gimpo', 'Seoul', 'South Korea', ['gimpo', 'seoul']],
    ['PUS', 'city', 'Busan', 'Busan', 'South Korea', ['busan', 'gimhae']],
    ['CJU', 'city', 'Jeju', 'Jeju', 'South Korea', ['jeju']],

    // Đông Nam Á
    ['BKK', 'city', 'Bangkok', 'Bangkok', 'Thailand', ['bangkok', 'thai lan', 'suvarnabhumi']],
    ['DMK', 'airport', 'Don Mueang', 'Bangkok', 'Thailand', ['don mueang', 'bangkok']],
    ['CNX', 'city', 'Chiang Mai', 'Chiang Mai', 'Thailand', ['chiang mai', 'chiangmai']],
    ['HKT', 'city', 'Phuket', 'Phuket', 'Thailand', ['phuket']],
    ['SIN', 'city', 'Singapore', 'Singapore', 'Singapore', ['singapore', 'changi', 'sing']],
    ['KUL', 'city', 'Kuala Lumpur', 'Kuala Lumpur', 'Malaysia', ['kuala lumpur', 'kl', 'malaysia']],
    ['PEN', 'city', 'Penang', 'Penang', 'Malaysia', ['penang']],
    ['MNL', 'city', 'Manila', 'Manila', 'Philippines', ['manila', 'philippines']],
    ['DPS', 'city', 'Bali', 'Bali', 'Indonesia', ['bali', 'denpasar']],
    ['JKT', 'city', 'Jakarta', 'Jakarta', 'Indonesia', ['jakarta']],
    ['PNH', 'city', 'Phnom Penh', 'Phnom Penh', 'Cambodia', ['phnom penh', 'campuchia']],
    ['VTE', 'city', 'Viêng Chăn', 'Viêng Chăn', 'Laos', ['vieng chan', 'vientiane', 'lao']],

    // Trung Quốc / Hồng Kông / Ma Cao
    ['HKG', 'city', 'Hồng Kông', 'Hồng Kông', 'Hong Kong', ['hong kong', 'hongkong']],
    ['MFM', 'city', 'Ma Cao', 'Ma Cao', 'Macau', ['ma cao', 'macau', 'macao']],
    ['SHA', 'city', 'Thượng Hải', 'Thượng Hải', 'China', ['thuong hai', 'shanghai', 'pudong']],
    ['BJS', 'city', 'Bắc Kinh', 'Bắc Kinh', 'China', ['bac kinh', 'beijing']],
    ['CAN', 'city', 'Quảng Châu', 'Quảng Châu', 'China', ['quang chau', 'guangzhou']],
    ['SZX', 'city', 'Thâm Quyến', 'Thâm Quyến', 'China', ['tham quyen', 'shenzhen']],
    ['CTU', 'city', 'Thành Đô', 'Thành Đô', 'China', ['thanh do', 'chengdu']],

    // Châu Âu, Úc, Mỹ, Trung Đông
    ['PAR', 'city', 'Paris', 'Paris', 'France', ['paris', 'phap', 'charles de gaulle']],
    ['LON', 'city', 'London', 'London', 'United Kingdom', ['london', 'luan don', 'anh', 'heathrow']],
    ['FRA', 'city', 'Frankfurt', 'Frankfurt', 'Germany', ['frankfurt', 'duc']],
    ['AMS', 'city', 'Amsterdam', 'Amsterdam', 'Netherlands', ['amsterdam', 'ha lan']],
    ['ROM', 'city', 'Rome', 'Rome', 'Italy', ['rome', 'roma', 'y']],
    ['IST', 'city', 'Istanbul', 'Istanbul', 'Turkey', ['istanbul', 'tho nhi ky']],
    ['SYD', 'city', 'Sydney', 'Sydney', 'Australia', ['sydney', 'uc']],
    ['MEL', 'city', 'Melbourne', 'Melbourne', 'Australia', ['melbourne', 'uc']],
    ['AKL', 'city', 'Auckland', 'Auckland', 'New Zealand', ['auckland', 'new zealand']],
    ['NYC', 'city', 'New York', 'New York', 'United States', ['new york', 'my']],
    ['LAX', 'city', 'Los Angeles', 'Los Angeles', 'United States', ['los angeles', 'la', 'my']],
    ['SFO', 'city', 'San Francisco', 'San Francisco', 'United States', ['san francisco', 'sf', 'my']],
    ['DXB', 'city', 'Dubai', 'Dubai', 'United Arab Emirates', ['dubai', 'uae']],
    ['DOH', 'city', 'Doha', 'Doha', 'Qatar', ['doha', 'qatar']]
  ];

  function strip(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function countryVi(en) {
    const k = String(en || '').trim();
    return COUNTRIES[k] || k;
  }

  const list = RAW.map(([code, type, name, city_name, country_name, aliases]) => ({
    code,
    type,
    name,
    city_name,
    country_name,
    _hay: [code.toLowerCase(), strip(name), strip(city_name), strip(country_name), strip(countryVi(country_name)), ...aliases.map(strip)]
  }));

  const byCodeMap = new Map();
  for (const p of list) {
    if (!byCodeMap.has(p.code) || p.type === 'city') byCodeMap.set(p.code, p);
  }

  function byCode(code) {
    return byCodeMap.get(String(code || '').toUpperCase()) || null;
  }

  function format(p) {
    if (!p || !p.code) return '';
    const country = countryVi(p.country_name);
    const label = p.type === 'airport' && p.city_name && p.city_name !== p.name
      ? `${p.name}, ${p.city_name}`
      : (p.name || p.city_name || p.code);
    return `${label} (${p.code})${country ? ` · ${country}` : ''}`;
  }

  function shortLabel(p) {
    if (!p || !p.code) return '';
    const name = p.type === 'airport' && p.city_name && p.city_name !== p.name
      ? `${p.name}, ${p.city_name}`
      : (p.name || p.city_name || p.code);
    return `${name} (${p.code})`;
  }

  function search(term, limit = 8) {
    const q = strip(term);
    if (!q) return [];
    const scored = [];
    for (const p of list) {
      let score = 0;
      if (p.code.toLowerCase() === q) score = 100;
      else if (p._hay.some((h) => h === q)) score = 90;
      else if (p._hay.some((h) => h.startsWith(q))) score = 70;
      else if (p._hay.some((h) => h.includes(q))) score = 40;
      if (score > 0) scored.push({ p, score });
    }
    scored.sort((a, b) => b.score - a.score || (a.p.type === 'city' ? -1 : 1));
    return scored.slice(0, limit).map((x) => ({
      code: x.p.code,
      type: x.p.type,
      name: x.p.name,
      city_name: x.p.city_name,
      country_name: x.p.country_name
    }));
  }

  return { strip, countryVi, list, byCode, format, shortLabel, search };
})();
