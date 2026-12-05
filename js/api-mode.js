// Một lần dò API dùng chung cho mọi phần của trang.
window.GhimApi = (() => {
  let pending;
  let publicPending;
  function publicPrices() {
    if (!publicPending) publicPending = fetch('data/public-prices.json', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    return publicPending;
  }
  function detect() {
    if (!pending) {
      pending = (async () => {
        if (location.protocol === 'file:') return null;
        try {
          const res = await fetch('api/flights/status', {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(2500)
          });
          if (!res.ok) return null;
          const body = await res.json();
          return body && typeof body.token === 'boolean' ? body : null;
        } catch { return null; }
      })();
    }
    return pending;
  }
  return { detect, publicPrices };
})();
