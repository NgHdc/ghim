#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.resolve(fileURLToPath(new URL('../out/agent-poc-metrics.json', import.meta.url)));
let runs = [];
try { runs = JSON.parse(await readFile(file, 'utf8')); } catch { /* No runs yet. */ }
if (!Array.isArray(runs)) runs = [];
const comparable = runs.filter((r) => Number.isFinite(r.saving_vnd));
const cheaper = comparable.filter((r) => r.saving_vnd > 0);
const mean = (values) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
console.log(`Runs: ${runs.length}`);
console.log(`Cheaper than Google: ${comparable.length ? (100 * cheaper.length / comparable.length).toFixed(1) : '0.0'}% (${cheaper.length}/${comparable.length} comparable)`);
console.log(`Mean saving vs Google: ${Math.round(mean(comparable.map((r) => r.saving_vnd))).toLocaleString('vi-VN')} đ`);
console.log(`Mean tokens: ${Math.round(mean(runs.map((r) => Number(r.tokens) || 0))).toLocaleString('vi-VN')}`);
