import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pollOnce } from '../worker/agent-poller.mjs';

test('poller nhận yêu cầu, tra giá và gửi kết quả', async () => {
  let posted;
  const server = createServer(async (req, res) => {
    if (req.url === '/api/agent/next') {
      assert.equal(req.headers.authorization, 'Bearer secret');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id: 'q1', created_at: new Date().toISOString(), trip: 'oneway',
        legs: [{ origin: 'HAN', destination: 'TPE', date: '2027-02-25' }], sources: ['traveloka'], requester: 'hash' }));
    } else if (req.url.startsWith('/api/live/search')) {
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ results: [{ price: 8000000 }] }));
    } else if (req.url === '/api/agent/result') {
      posted = JSON.parse(await new Promise((resolve) => { let s = ''; req.on('data', (c) => s += c); req.on('end', () => resolve(s)); }));
      res.end('{}');
    } else { res.statusCode = 404; res.end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const dir = await mkdtemp(path.join(tmpdir(), 'agent-poller-'));
  try {
    const cloud = `http://127.0.0.1:${server.address().port}`;
    const payload = await pollOnce({ cloud, key: 'secret', runsFile: path.join(dir, 'runs.json'),
      runners: { traveloka: async () => ({ status: 'ok', items: [{ price: 6000000 }], tokens: 100, duration_ms: 2000 }) } });
    assert.equal(payload.saving_vnd, 2000000);
    assert.equal(payload.tokens, 100);
    assert.deepEqual(posted, payload);
  } finally { server.close(); await rm(dir, { recursive: true, force: true }); }
});
