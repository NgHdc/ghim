(() => {
  const el = document.querySelector('#siteVersion');
  if (!el || location.protocol === 'file:') return;
  window.GhimApi.detect().then(api => api ? null : fetch('version.json', { signal: AbortSignal.timeout(2500) }))
    .then(res => res && res.ok ? res.json() : null)
    .then((data) => {
      if (!data || !/^\d+\.\d+\.\d+$/.test(data.version)) return;
      el.textContent = `v${data.version}${/^[a-f0-9]{7,12}$/.test(data.commit || '') ? ` · ${data.commit}` : ''}`;
      el.hidden = false;
    }).catch(() => {});
})();
