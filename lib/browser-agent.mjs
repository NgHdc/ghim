import { spawn } from 'node:child_process';

export const DEFAULT_AGY_PATH = 'C:/Users/Admin/AppData/Local/agy/bin/agy.exe';

export function parseAgyStream(stdout) {
  let result = null;
  const steps = [];
  for (const line of String(stdout || '').split(/\r?\n/)) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event?.event === 'step_update' && event.step_update) steps.push(event.step_update);
    if (event?.event === 'result' && event.result) result = event.result;
  }
  if (!result) return { status: 'error', response: '', tokens: 0, cost_usd: null, seconds: 0, steps, note: 'Agy không trả về sự kiện result.' };
  const status = result.status === 'SUCCESS' ? 'ok' : 'error';
  return {
    status,
    response: typeof result.response === 'string' ? result.response : '',
    tokens: Number(result.usage?.total_tokens) || 0,
    cost_usd: null,
    seconds: Number(result.duration_seconds) || 0,
    steps,
    note: status === 'error' ? String(result.response || 'Agy báo lỗi.').slice(0, 240) : ''
  };
}

export async function runBrowserAgent({ engine = process.env.BROWSER_AGENT || 'agy', prompt, timeoutMs = 240000,
  cwd = process.cwd(), spawnFn = spawn, killFn } = {}) {
  if (!['agy', 'claude'].includes(engine)) throw new Error('BROWSER_AGENT không hợp lệ.');
  if (process.env.BROWSER_AGENT_MOCK === '1') {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const vietjet = String(prompt).includes('vietjetair.com');
    const items = vietjet
      ? [{ flight: 'VJ940', dep_time: '07:35', arr_time: '11:10', day_offset: 0, duration_min: 155, stops: 0, fares: [{ class: 'Eco', price_vnd: 5810000, sold_out: false }] }]
      : [{ airline: 'VietJet Air', dep_time: '07:35', arr_time: '11:10', day_offset: 0, duration_min: 155, stops: 0, price_vnd: 6890000 }];
    return { status: 'ok', response: JSON.stringify({ status: 'ok', note: 'Dữ liệu mẫu', items, date_strip: [] }), tokens: 0, cost_usd: null, seconds: 3, duration_ms: 3000, steps: [], mock: true };
  }
  if (engine === 'claude') {
    const { runClaudeChrome, parseClaudeCliOutput } = await import('./traveloka-agent.mjs');
    const raw = await runClaudeChrome({ prompt, timeoutMs, cwd });
    const parsed = parseClaudeCliOutput(raw.stdout);
    return { status: raw.timedOut || !parsed.ok ? 'error' : 'ok', response: parsed.text,
      tokens: parsed.tokens, cost_usd: parsed.cost_usd, seconds: raw.duration_ms / 1000, duration_ms: raw.duration_ms,
      steps: [], note: raw.timedOut ? 'Quá thời gian chờ.' : parsed.error };
  }
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawnFn(process.env.AGY_PATH || DEFAULT_AGY_PATH,
      ['-p', String(prompt || ''), '--model', 'gemini-4-neon-medium', '--output-format', 'stream-json', '--print-timeout', '240s'],
      { cwd, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    const kill = killFn || ((pid) => {
      if (process.platform === 'win32') spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else child.kill('SIGKILL');
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid) kill(child.pid);
      finish();
    }, timeoutMs);
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const parsed = parseAgyStream(stdout);
      const measuredMs = Date.now() - started;
      const durationMs = Number.isFinite(parsed.seconds) && parsed.seconds > 0 ? parsed.seconds * 1000 : measuredMs;
      const complete = { ...parsed, seconds: durationMs / 1000, duration_ms: durationMs };
      resolve(timedOut ? { ...complete, status: 'error', note: 'Quá thời gian chờ Agy.', seconds: measuredMs / 1000, duration_ms: measuredMs } :
        error ? { ...complete, status: 'error', note: error.message } :
          complete.status === 'error' && !complete.note ? { ...complete, note: stderr.slice(0, 240) } : complete);
    };
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', finish);
    child.on('close', () => finish());
  });
}
