import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('visitor queue states and stale worker message', async () => {
  const source = await readFile(new URL('../js/agent-request.js', import.meta.url), 'utf8');
  const window = {};
  vm.runInNewContext(source, { window, document: { getElementById: () => null } });
  const { statusText, offline } = window.GhimAgentRequest;
  assert.equal(statusText({ status: 'queued', position: 3 }), 'Đang chờ máy chủ agent (vị trí 3)…');
  assert.equal(statusText({ status: 'running' }), 'Agent đang đọc Traveloka…');
  assert.equal(offline({ worker_last_seen: null }), true);
  assert.equal(offline({ worker_last_seen: '2026-12-06T00:00:00Z' }, Date.parse('2026-12-06T00:11:00Z')), true);
  assert.equal(offline({ worker_last_seen: '2026-12-06T00:05:00Z' }, Date.parse('2026-12-06T00:11:00Z')), false);
});
