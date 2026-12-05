import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const name of ['index.html', 'credits.html', 'taipei-gallery.html', 'css', 'js', 'assets']) {
  await cp(join(root, name), join(dist, name), { recursive: true });
}
await mkdir(join(dist, 'data'));
for (const name of await readdir(join(root, 'data'))) {
  if (name.endsWith('.js')) await cp(join(root, 'data', name), join(dist, 'data', name));
}
// config.js chứa duy nhất URL API công khai; được quét token cùng toàn bộ dist ở cuối build.
if (!(await readdir(join(dist, 'data'))).includes('config.js')) throw new Error('Thiếu data/config.js trong dist');
for (const name of ['watchlist.json', 'public-prices.json']) {
  await cp(join(root, 'data', name), join(dist, 'data', name));
}
const version = (await readFile(join(root, 'VERSION'), 'utf8')).trim();
const commit = execFileSync('git', ['-c', `safe.directory=${root.replaceAll('\\', '/')}`, 'rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
await writeFile(join(dist, 'version.json'), JSON.stringify({ version, commit }) + '\n');

const files = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else files.push(path);
  }
}
await walk(dist);
for (const file of files) {
  const name = relative(dist, file).split(sep).join('/');
  if (name.split('/').some(part => part.startsWith('.')) || /(^|\/)\.env/i.test(name)) throw new Error(`Tệp ẩn trong dist: ${name}`);
  if (name.endsWith('.json') && !['version.json', 'assets/img/credits.json', 'data/watchlist.json', 'data/public-prices.json'].includes(name)) throw new Error(`JSON riêng trong dist: ${name}`);
  if (!/\.(html|js|css|json|svg|txt|xml)$/i.test(name)) continue;
  const body = await readFile(file, 'utf8');
  if (/(?:sk_[a-z0-9]{24,}|AIza[a-zA-Z0-9_-]{30,}|ghp_[a-zA-Z0-9]{30,})/.test(body)) throw new Error(`Chuỗi giống token trong dist: ${name}`);
}
console.log(`Đã tạo dist: ${files.length} tệp, phiên bản ${version} (${commit}).`);
