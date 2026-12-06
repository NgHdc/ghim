import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pollOnce } from '../worker/agent-poller.mjs';

test('poller nhận yêu cầu, tra giá và gửi kết quả', async () => {
  let posted;
  const server = createServer(async (req, res) => {
    if (req.url === '/api/agent/next') {
      assert.equal(req.headers.authorization, 'Bearer secret');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id: 'a'.repeat(32), created_at: new Date().toISOString(), trip: 'oneway',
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
    const metricsFile = path.join(dir, 'metrics.json');
    const payload = await pollOnce({ cloud, key: 'secret', runsFile: path.join(dir, 'runs.json'), metricsFile,
      stateFile: path.join(dir, 'state.json'),
      runners: { traveloka: async () => ({ status: 'ok', items: [{ price: 6000000 }], tokens: 100, duration_seconds: 2 }) } });
    assert.equal(payload.saving_vnd, 2000000);
    assert.equal(payload.tokens, 100);
    assert.equal(payload.seconds, 2);
    const metrics = JSON.parse(await readFile(metricsFile, 'utf8'));
    assert.equal(metrics[0].saving_vnd, 2000000);
    assert.equal(metrics[0].run_s, 2);
    assert.ok(metrics[0].wait_s >= 0);
    assert.deepEqual(posted, payload);
  } finally { server.close(); await rm(dir, { recursive: true, force: true }); }
});

test('blocked Vietjet is disabled for 24 hours', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agent-vietjet-'));
  const stateFile = path.join(dir, 'state.json');
  let calls = 0;
  const request = { id: 'b'.repeat(32), trip: 'oneway', created_at: new Date().toISOString(),
    legs: [{ origin: 'HAN', destination: 'TPE', date: '2027-02-25' }], sources: ['vietjet'] };
  const fetchFn = async (url) => new URL(url).pathname === '/api/agent/next'
    ? new Response(JSON.stringify(request)) : new Response('{}');
  const options = { cloud: 'http://127.0.0.1:5181', key: 'secret', fetchFn,
    runsFile: path.join(dir, 'runs.json'), metricsFile: path.join(dir, 'metrics.json'), stateFile,
    runners: { vietjet: async () => { calls++; return { status: 'blocked', items: [], duration_ms: 1000 }; } } };
  try {
    const first = await pollOnce(options);
    assert.equal(first.status, 'blocked');
    assert.ok(JSON.parse(await readFile(stateFile, 'utf8')).vietjet_disabled_until > Date.now());
    await pollOnce(options);
    assert.equal(calls, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
