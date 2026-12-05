// Ph?t hi?n API m?t l?n; c?c m?n h?nh d?ng c?ng m?t base URL.
window.GhimApi = (() => {
  let pending;
  let publicPending;
  let base = '';
  let mode = 'static';
  const cloud = String(window.GHIM_CONFIG?.cloudApi || '').replace(/\/+$/, '');
  const firebaseHost = /\.(?:web\.app|firebaseapp\.com)$/.test(location.hostname);
  function publicPrices() {
    if (!publicPending) publicPending = fetch('data/public-prices.json', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    return publicPending;
  }
  function url(path) {
    const normalized = '/' + String(path).replace(/^\/+/, '');
    return base ? base + normalized : normalized;
  }
  async function probe(candidate) {
    try {
      const res = await fetch(candidate + '/api/flights/status', {
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(2500)
      });
      if (!res.ok) return null;
      const body = await res.json();
      return body && typeof body.token === 'boolean' && (body.ok === true || !('ok' in body)) ? body : null;
    } catch { return null; }
  }
  function detect() {
    if (!pending) pending = (async () => {
      if (location.protocol === 'file:') return null;
      const candidates = (firebaseHost || location.port === '5187') ? [[cloud, 'cloud'], ['', 'local']] : [['', 'local'], [cloud, 'cloud']];
      for (const [candidate, candidateMode] of candidates) {
        if (candidateMode === 'cloud' && !candidate) continue;
        const body = await probe(candidate);
        if (body) { base = candidate; mode = candidateMode; return body; }
      }
      return null;
    })();
    return pending;
  }
  return { detect, publicPrices, url, get mode() { return mode; } };
})();
