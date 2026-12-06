import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontMatter, readyTasks } from '../scripts/agents/board.mjs';

test('front-matter: scalars, inline lists, block lists, comments', () => {
  const m = parseFrontMatter('---\nid: T-1\nstatus: todo   # note\ndeps: [T-0, T-2]\nfiles:\n  - a.js\n  - b.py\n---\nbody');
  assert.equal(m.id, 'T-1');
  assert.equal(m.status, 'todo');
  assert.deepEqual(m.deps, ['T-0', 'T-2']);
  assert.deepEqual(m.files, ['a.js', 'b.py']);
});

test('ready = todo with every dep done', () => {
  const tasks = [
    { id: 'A', status: 'done', deps: [] },
    { id: 'B', status: 'todo', deps: ['A'] },
    { id: 'C', status: 'todo', deps: ['B'] },
    { id: 'D', status: 'doing', deps: [] },
  ];
  assert.deepEqual(readyTasks(tasks).map((t) => t.id), ['B']);
});
