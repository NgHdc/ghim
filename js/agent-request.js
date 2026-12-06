/* Invited visitor queue. The request ID stays in this tab only. */
(() => {
  'use strict';
  const INVITE_KEY = 'ghim.agent.invite.v1';
  const OFFLINE_TEXT = 'Máy chủ agent đang tắt — yêu cầu sẽ được xử lý khi bật lại (tối đa 2 giờ)';
  const offline = (health, now = Date.now()) => !health?.worker_last_seen ||
    now - Date.parse(health.worker_last_seen) > 10 * 60 * 1000;
  const statusText = (job) => job.status === 'queued'
    ? `Đang chờ máy chủ agent (vị trí ${Math.max(1, Number(job.position) || 1)})…`
    : job.status === 'running' ? 'Agent đang đọc Traveloka…' : '';
  window.GhimAgentRequest = { offline, statusText };

  const panel = document.getElementById('flAgentRequest');
  if (!panel) return;
  const reveal = document.getElementById('flAgentReveal');
  const form = document.getElementById('flAgentRequestForm');
  const input = document.getElementById('flAgentInvite');
  const send = document.getElementById('flAgentSend');
  const status = document.getElementById('flAgentRequestStatus');
  const results = document.getElementById('flAgentRequestResults');
  let search = null;
  let id = '';
  let timer = null;
  let busy = false;
  let generation = 0;
  let position = 1;

  const readInvite = () => { try { return localStorage.getItem(INVITE_KEY) || ''; } catch { return ''; } };
  const saveInvite = (value) => { try { localStorage.setItem(INVITE_KEY, value); } catch { /* storage unavailable */ } };
  const api = (path) => window.GhimApi.mode === 'local'
    ? String(window.GHIM_CONFIG?.cloudApi || '').replace(/\/+$/, '') + path
    : window.GhimApi.url(path);
  function stop() { if (timer) clearTimeout(timer); timer = null; id = ''; generation++; }
  function show() { panel.hidden = false; reveal.hidden = true; }
  function setStatus(message) { status.textContent = message; status.hidden = !message; }
  function escapeHTML(value) { return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
  function renderItems(items) {
    const priced = (Array.isArray(items) ? items : []).filter((it) => it.source === 'traveloka' &&
      Number.isFinite(Number(it.price_vnd ?? it.price)) && Number(it.price_vnd ?? it.price) >= 100000);
    const merged = window.GhimFlights?.addAgentResults?.(priced);
    results.innerHTML = !merged && priced.length ? `<h4>Traveloka · agent</h4><ul>${priced.map((it) =>
      `<li>${escapeHTML(it.airline || 'Chuyến bay')} · ${escapeHTML(it.dep_time || '')} · ${Math.round(Number(it.price_vnd ?? it.price)).toLocaleString('vi-VN')} đ</li>`).join('')}</ul>` : '';
    results.hidden = merged || !priced.length;
  }
  async function checkHealth() {
    try {
      const response = await fetch(api('/api/agent/health'), { signal: AbortSignal.timeout(8000) });
      return response.ok && offline(await response.json());
    } catch { return false; }
  }
  async function poll(epoch) {
    if (!id || document.hidden || epoch !== generation || busy) return;
    busy = true;
    try {
      const response = await fetch(api(`/api/agent/status?id=${encodeURIComponent(id)}`), { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Không đọc được trạng thái agent.');
      const job = await response.json();
      if (epoch !== generation) return;
      if (job.status === 'queued') {
        position = Number(job.position) || position;
        setStatus(await checkHealth() ? OFFLINE_TEXT : statusText({ ...job, position }));
      } else if (job.status === 'running') setStatus(statusText(job));
      else if (job.status === 'done') {
        const result = job.result || {};
        renderItems(result.items);
        const saving = Number(result.saving_vnd);
        setStatus(Number.isFinite(saving) && saving > 0
          ? `Agent tìm được rẻ hơn Google ${Math.round(saving).toLocaleString('vi-VN')} đ`
          : 'Không rẻ hơn Google lần này');
        stop(); return;
      } else if (job.status === 'error' || job.status === 'expired') {
        setStatus(job.status === 'expired' ? 'Yêu cầu đã hết hạn. Hãy gửi lại.' : 'Agent chưa tìm được giá lần này. Hãy thử lại sau.');
        stop(); return;
      }
    } catch { if (epoch === generation) setStatus('Chưa kết nối được máy chủ agent. Đang thử lại…'); }
    finally { busy = false; }
    if (id && epoch === generation && !document.hidden) timer = setTimeout(() => poll(epoch), 5000);
  }

  input.value = readInvite();
  if (input.value) show();
  reveal.addEventListener('click', show);
  window.addEventListener('ghim:flight-search', (event) => {
    stop();
    search = event.detail;
    results.hidden = true;
    results.replaceChildren();
    setStatus('');
    if (readInvite()) show();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const invite = input.value.trim();
    if (!invite || !search) { setStatus(invite ? 'Hãy tìm chuyến bay trước.' : 'Hãy nhập mã mời.'); return; }
    if (search.legs.length > 2) { setStatus('Agent hiện hỗ trợ tối đa 2 chặng.'); return; }
    saveInvite(invite);
    show();
    stop();
    send.disabled = true;
    setStatus('Đang gửi yêu cầu…');
    try {
      const response = await fetch(api('/api/agent/request'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invite, trip: search.trip, legs: search.legs, sources: ['traveloka'] }),
        signal: AbortSignal.timeout(10000)
      });
      const body = await response.json();
      if (!response.ok) throw new Error(response.status === 403 ? 'Mã mời không hợp lệ.' : response.status === 429 ? 'Đã đạt giới hạn yêu cầu hôm nay.' : body.message || 'Không gửi được yêu cầu.');
      id = body.id;
      position = Number(body.position) || 1;
      setStatus(statusText(body));
      const epoch = generation;
      timer = setTimeout(() => poll(epoch), 5000);
    } catch (error) { setStatus(error.message); }
    finally { send.disabled = false; }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (timer) clearTimeout(timer); timer = null; }
    else if (id && !timer) poll(generation);
  });
  window.addEventListener('pagehide', stop);
})();
