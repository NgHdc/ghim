export const UA = 'ghim-poi/1.0 (+https://ghim-travel.web.app; offline POI snapshot, 1 req/s)';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';

export function allowedLicence(value) {
  const name = String(value || '').trim();
  return /^(?:CC0(?:\s+\d+(?:\.\d+)?)?|CC BY(?:-SA)?\s+\d+(?:\.\d+)?|Public domain)$/i.test(name);
}

export function stripHtml(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/gi, entity => ({
      '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ', '&#39;': "'"
    })[entity.toLowerCase()] || '')
    .replace(/\s+/g, ' ').trim();
}

export function photoFromImageInfo(page) {
  const info = page?.imageinfo?.[0];
  const licence = stripHtml(info?.extmetadata?.LicenseShortName?.value);
  const by = stripHtml(info?.extmetadata?.Artist?.value);
  const thumb = String(info?.thumburl || '').split('?')[0]; // drop utm_* tracking params
  const source = info?.descriptionurl;
  if (!allowedLicence(licence) || !by || !thumb || !source ||
      !thumb.startsWith('https://') || !source.startsWith('https://commons.wikimedia.org/')) return null;
  return { thumb, page: source, by, licence };
}

function batches(values, size) {
  const result = [];
  for (let i = 0; i < values.length; i += size) result.push(values.slice(i, i + size));
  return result;
}

export async function addCommonsPhotos(items, { fetchImpl = fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), now = () => Date.now() } = {}) {
  const ids = [...new Set(items.map(item => item.wikidata).filter(id => /^Q\d+$/.test(id || '')))];
  if (!ids.length) return items;
  let lastRequest = -Infinity;
  async function request(url) {
    const delay = Math.max(0, 1000 - (now() - lastRequest));
    if (delay) await sleep(delay);
    lastRequest = now();
    const response = await fetchImpl(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Commons/Wikidata HTTP ${response.status}`);
    return response.json();
  }
  const imagesById = new Map();
  for (const batch of batches(ids, 50)) {
    const url = new URL(WIKIDATA);
    url.search = new URLSearchParams({ action: 'wbgetentities', ids: batch.join('|'), props: 'claims', format: 'json' });
    const data = await request(url);
    for (const [id, entity] of Object.entries(data.entities || {})) {
      const file = entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (typeof file === 'string' && file.trim()) imagesById.set(id, `File:${file.replace(/^File:/i, '')}`);
    }
  }
  const titles = [...new Set(imagesById.values())];
  const photosByTitle = new Map();
  for (const batch of batches(titles, 50)) {
    const url = new URL(COMMONS);
    url.search = new URLSearchParams({ action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '640', titles: batch.join('|'), format: 'json' });
    const data = await request(url);
    for (const page of Object.values(data.query?.pages || {})) {
      const photo = photoFromImageInfo(page);
      if (photo) photosByTitle.set(page.title, photo);
    }
  }
  for (const item of items) {
    const photo = photosByTitle.get(imagesById.get(item.wikidata));
    if (photo) item.photo = photo;
  }
  return items;
}
