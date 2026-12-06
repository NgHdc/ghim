import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { parseAgyStream, runBrowserAgent } from '../lib/browser-agent.mjs';

const result = (status, response, total_tokens = 123) => JSON.stringify({ event: 'result', result: {
  status, response, duration_seconds: 54, usage: { total_tokens }
} });

test('stream-json bỏ dòng rác và lấy kết quả cuối, bước, token', () => {
  const parsed = parseAgyStream(['junk', '{"event":"init"}',
    '{"event":"step_update","step_update":{"step_index":1,"state":"done"}}',
    result('SUCCESS', '```json\n{"status":"ok","items":[]}\n```', 16513)].join('\n'));
  assert.equal(parsed.status, 'ok');
  assert.equal(parsed.tokens, 16513);
  assert.equal(parsed.seconds, 54);
  assert.equal(parsed.steps.length, 1);
  assert.match(parsed.response, /```json/);
  assert.equal(parseAgyStream(result('ERROR', 'failed')).status, 'error');
  assert.equal(parseAgyStream('{"event":"print_timeout"}').status, 'error');
});

test('timeout giết đúng cây tiến trình đã mở', async () => {
  let killed;
  const child = new EventEmitter();
  child.pid = 4321;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  const response = await runBrowserAgent({ engine: 'agy', prompt: 'test', timeoutMs: 10,
    spawnFn: () => child, killFn: (pid) => { killed = pid; child.emit('close', 1); } });
  assert.equal(killed, 4321);
  assert.equal(response.status, 'error');
  assert.match(response.note, /Quá thời gian/);
});

test('Agy duration_seconds is retained as duration_ms for run records', async () => {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  const pending = runBrowserAgent({ engine: 'agy', prompt: 'test', spawnFn: () => child });
  child.stdout.emit('data', result('SUCCESS', '{}'));
  child.emit('close', 0);
  const response = await pending;
  assert.equal(response.seconds, 54);
  assert.equal(response.duration_ms, 54000);
});
