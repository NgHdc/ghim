import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

export function createLiveService({ root, port, enabled = true, log = console.log }) {
  const base = `http://127.0.0.1:${port}`;
  let child = null;
  async function health(timeout = 2500) {
    if (!enabled) return { enabled: false, available: false };
    try {
      const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(timeout) });
      const body = response.ok ? await response.json() : null;
      return { enabled: true, available: Boolean(body?.ok), version: body?.version || null };
    } catch { return { enabled: true, available: false }; }
  }
  async function start() {
    if (!enabled || (await health(1500)).available) return;
    const python = [path.join(root, 'live/.venv/Scripts/python.exe'), path.join(root, 'live/.venv/bin/python')].find(existsSync);
    const script = path.join(root, 'live/live_flights.py');
    if (!python || !existsSync(script)) { log('[live] Không thấy live/.venv.'); return; }
    child = spawn(python, [script], { cwd: root, env: { ...process.env, PYTHONUTF8: '1', LIVE_PORT: String(port), LIVE_FLIGHTS_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', chunk => process.stdout.write(chunk));
    child.stderr.on('data', chunk => process.stderr.write(chunk));
    child.on('error', err => log(`[live] ${err.message}`));
    for (let i = 0; i < 30; i++) {
      if ((await health(1000)).available) return;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  function stop() { if (child && !child.killed) child.kill(); child = null; }
  return { base, health, start, stop };
}
