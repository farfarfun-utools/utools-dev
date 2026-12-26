const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const file = path.join(__dirname, '../.cache/built-revs.json');

function readCache() {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {
    // A missing or damaged cache must never cause a skip.
  }
  return {};
}

const cache = readCache();

function fingerprint(dir) {
  const dist = path.join(dir, 'utools/dist');
  const hash = createHash('sha256');
  const files = fs.readdirSync(dist, { recursive: true }).sort();
  if (fs.existsSync(path.join(dir, 'vite.preload.config.ts'))) files.push('../search-core.cjs');
  for (const name of files) {
    const source = path.join(dist, name);
    const stat = fs.lstatSync(source);
    if (stat.isDirectory()) continue;
    if (!stat.isFile()) throw new Error(`Unexpected build output: ${source}`);
    hash.update(JSON.stringify([name, stat.size])).update(fs.readFileSync(source));
  }
  return hash.digest('hex');
}

function distState(repo) {
  const index = fs.statSync(path.join(repo, 'utools/dist/index.html'), { throwIfNoEntry: false });
  if (!index?.isFile() || !index.size) return 'missing';
  if (fs.existsSync(path.join(repo, 'vite.preload.config.ts')) && !fs.existsSync(path.join(repo, 'utools/search-core.cjs'))) return 'missing';
  const record = cache[repo];
  if (!record || !fs.existsSync(path.join(repo, '.git'))) return 'unknown';
  try {
    const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: 'pipe' }).trim();
    // Old entries only recorded HEAD and cannot verify the files on disk.
    if (git('rev-parse', 'HEAD') !== (record.head || record) || git('status', '--porcelain')) return 'stale';
    if (!record.digest) return 'unknown';
    return record.digest === fingerprint(repo) ? 'built' : 'stale';
  } catch {
    return 'unknown';
  }
}

module.exports = distState;

if (require.main === module) {
  const [repo, head] = process.argv.slice(2);
  if (head) cache[repo] = { head, digest: fingerprint(repo) };
  else if (cache[repo]) delete cache[repo];
  else process.exit(0);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cache, null, 2) + '\n');
}
