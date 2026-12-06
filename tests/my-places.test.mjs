import test from 'node:test';
import assert from 'node:assert/strict';
import My from '../js/my-places.js';

const base = (id = 'u_12345678') => ({ id, name: 'Tượng Sơn', ll: [25.027, 121.576], cat: 'view', note: '', source: 'pin', created_at: '2026-12-06T00:00:00.000Z' });

test('Google Maps parser accepts five coordinate link shapes and rejects bad links', () => {
  const good = [
    'https://www.google.com/maps/@25.027,121.576,17z',
    'https://www.google.com/maps/place/Xiangshan/@25.027,121.576,15z?entry=ttu',
    'https://maps.google.com/?q=25.027,121.576',
    'https://www.google.com/maps?q=25.027%2C121.576',
    'https://www.google.com/maps/search/?api=1&query=25.027%2C121.576'
  ];
  for (const url of good) assert.deepEqual(My.parseMapsLink(url), [25.027, 121.576], url);
  for (const url of ['https://maps.app.goo.gl/short', 'https://evil.example/maps/@25.027,121.576', 'https://www.google.com/maps/@95,121.576,17z']) assert.equal(My.parseMapsLink(url), null, url);
});

test('schema validation drops malformed rows and preserves safe fields', () => {
  assert.deepEqual(My.validate(base()), base());
  assert.equal(My.validate({ ...base(), name: '<img>' }).name, '<img>');
  assert.equal(My.validate({ ...base(), note: 'a'.repeat(281) }), null);
  assert.equal(My.validate({ ...base(), ll: [NaN, 121] }), null);
  assert.equal(My.validate({ ...base(), source: 'javascript:bad' }), null);
  assert.equal(My.validate({ ...base(), photo: { thumb: 'javascript:bad', page: 'https://commons.wikimedia.org/a', by: 'A', licence: 'CC BY' } }), null);
  assert.deepEqual(My.clean([base(), { ...base(), id: 'bad' }, base()]), [base()]);
  const store = { getItem: () => JSON.stringify([base(), { ...base(), id: 'bad' }]) };
  assert.deepEqual(My.load(store), [base()]);
});

test('merge counts added, duplicate, invalid and overflow rows', () => {
  const imported = [base(), base('u_87654321'), { ...base(), id: 'bad' }];
  const merged = My.merge([base()], imported);
  assert.equal(merged.added, 1);
  assert.equal(merged.skipped, 2);
  assert.equal(merged.places.length, 2);
  const full = Array.from({ length: 300 }, (_, i) => base(`u_${String(i).padStart(8, '0')}`));
  const capped = My.merge(full, [base('u_99999999')]);
  assert.equal(capped.places.length, 300);
  assert.equal(capped.added, 0);
  assert.equal(capped.skipped, 1);
});
