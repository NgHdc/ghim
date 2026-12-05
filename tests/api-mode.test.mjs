import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../js/api-mode.js', import.meta.url), 'utf8');
async function detect(hostname, port, responses) {
  const calls = [];
  const window = { GHIM_CONFIG: { cloudApi: 'https://ghim-api.vercel.app' } };
  const context = { window, location: { hostname, port, protocol: 'https:' }, AbortSignal,
    fetch: async url => {
      calls.push(url);
      const body = responses[url];
      return { ok: Boolean(body), json: async () => body };
    } };
  vm.runInNewContext(code, context);
  const body = await window.GhimApi.detect();
  return { body, calls, mode: window.GhimApi.mode, url: window.GhimApi.url('api/live/search?x=1') };
}

test('máy cục bộ ưu tiên API cùng origin', async () => {
  const result = await detect('localhost', '5186', { '/api/flights/status': { token: false } });
  assert.equal(result.mode, 'local');
  assert.equal(result.url, '/api/live/search?x=1');
  assert.equal(result.calls.length, 1);
});
test('Firebase ưu tiên cloud và ghép URL đúng', async () => {
  const result = await detect('ghim-travel.web.app', '', { 'https://ghim-api.vercel.app/api/flights/status': { ok: true, token: false } });
  assert.equal(result.mode, 'cloud');
  assert.equal(result.url, 'https://ghim-api.vercel.app/api/live/search?x=1');
  assert.equal(result.calls.length, 1);
});
test('thiếu API rơi về tĩnh', async () => {
  const result = await detect('localhost', '5187', {});
  assert.equal(result.mode, 'static');
  assert.equal(result.body, null);
});
