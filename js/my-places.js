(function (root) {
  'use strict';

  const KEY = 'ghim.myplaces.v1';
  const MAX = 300;
  const CATS = new Set(['food', 'bubbletea', 'cafe', 'temple', 'market', 'museum', 'park', 'books', 'music', 'view', 'sight']);
  const validLL = (ll) => Array.isArray(ll) && ll.length === 2 && ll.every(Number.isFinite) && Math.abs(ll[0]) <= 90 && Math.abs(ll[1]) <= 180;
  const https = (value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } };

  function parseMapsLink(text) {
    let url;
    try { url = new URL(String(text).trim()); } catch { return null; }
    if (url.protocol !== 'https:' || !/^(?:www\.|maps\.)?google\.(?:com|[a-z]{2,3})(?:\.[a-z]{2})?$/.test(url.hostname)) return null;
    const raw = url.searchParams.get('q') || url.searchParams.get('query') || '';
    const match = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(raw)
      || /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)(?=,|\/|$)/.exec(url.pathname);
    if (!match) return null;
    const ll = [Number(match[1]), Number(match[2])];
    return validLL(ll) ? ll : null;
  }

  function validate(row) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || !/^u_[a-zA-Z0-9_-]{8,64}$/.test(row.id || '')) return null;
    if (typeof row.name !== 'string' || !row.name.trim() || row.name.trim().length > 120 || !validLL(row.ll)) return null;
    if (!CATS.has(row.cat) || typeof row.note !== 'string' || row.note.length > 280) return null;
    if (typeof row.source !== 'string' || !/^(?:pin|gmaps|osm:[A-Za-z0-9:_-]+)$/.test(row.source)) return null;
    if (typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at))) return null;
    let photo;
    if (row.photo !== undefined) {
      const p = row.photo;
      if (!p || typeof p !== 'object' || !https(p.thumb) || !https(p.page) || typeof p.by !== 'string' || typeof p.licence !== 'string' || !p.by || !p.licence || p.by.length > 200 || p.licence.length > 80) return null;
      photo = { thumb: p.thumb, page: p.page, by: p.by, licence: p.licence };
    }
    return { id: row.id, name: row.name.trim(), ll: [...row.ll], cat: row.cat, note: row.note, source: row.source, ...(photo ? { photo } : {}), created_at: row.created_at };
  }

  function clean(rows) {
    if (!Array.isArray(rows)) return [];
    const ids = new Set(); const out = [];
    for (const row of rows) {
      const good = validate(row);
      if (good && !ids.has(good.id) && out.length < MAX) { ids.add(good.id); out.push(good); }
    }
    return out;
  }
  function load(storage = root.localStorage) {
    try { return clean(JSON.parse(storage.getItem(KEY) || '[]')); } catch { return []; }
  }
  function save(rows, storage = root.localStorage) {
    const valid = clean(rows);
    storage.setItem(KEY, JSON.stringify(valid));
    return valid;
  }
  function merge(existing, incoming) {
    if (!Array.isArray(incoming)) return { places: clean(existing), added: 0, skipped: 0 };
    const places = clean(existing); const ids = new Set(places.map((p) => p.id));
    let added = 0; let skipped = 0;
    for (const row of incoming) {
      const good = validate(row);
      if (!good || ids.has(good.id) || places.length >= MAX) { skipped++; continue; }
      places.push(good); ids.add(good.id); added++;
    }
    return { places, added, skipped };
  }
  function make({ name, ll, cat = 'sight', note = '', source = 'pin', photo }) {
    const bytes = new Uint8Array(12);
    root.crypto.getRandomValues(bytes);
    const id = 'u_' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    return validate({ id, name, ll, cat, note, source, ...(photo ? { photo } : {}), created_at: new Date().toISOString() });
  }
  const api = { KEY, MAX, CATS, validLL, parseMapsLink, validate, clean, load, save, merge, make };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GhimMyPlaces = api;
})(typeof window !== 'undefined' ? window : globalThis);
