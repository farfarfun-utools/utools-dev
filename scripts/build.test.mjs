import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('incremental build only trusts a clean, successful build of the current commit', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'utools-build-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = { category: 'plugin', name: 'utools-funexample', path: 'plugins/utools-funexample' };
  const dir = path.join(root, repo.path);
  const output = path.join(dir, 'utools/dist/index.html');
  const asset = path.join(dir, 'utools/dist/main.js');
  const cache = path.join(root, '.cache/built-revs.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts'));
  for (const name of ['build.sh', 'build-cache.cjs']) {
    fs.copyFileSync(new URL(name, import.meta.url), path.join(root, 'scripts', name));
  }
  fs.writeFileSync(path.join(root, 'repos.json'), JSON.stringify({ repos: [repo] }));
  fs.writeFileSync(path.join(dir, '.gitignore'), 'utools/dist/\n');
  fs.writeFileSync(path.join(dir, 'build.sh'), 'echo built > utools/dist/index.html\necho js > utools/dist/main.js\n');
  const git = (...args) => execFileSync('git', args, { cwd: dir });
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'fixture');
  const run = (...args) => execFileSync('sh', ['scripts/build.sh', '--no-sync', '--no-check', ...args],
    { cwd: root, encoding: 'utf8', stdio: 'pipe' });

  fs.writeFileSync(output, 'old');
  assert.match(run('--list'), /unknown/);
  assert.match(run('--changed'), /1\/1 succeeded/);
  assert.equal(fs.readFileSync(output, 'utf8'), 'built\n');
  assert.match(run('--changed'), /1 skipped/);
  fs.unlinkSync(asset);
  assert.match(run('--changed'), /1\/1 succeeded/);
  fs.writeFileSync(asset, 'truncated');
  assert.match(run('--changed'), /1\/1 succeeded/);
  assert.equal(fs.readFileSync(asset, 'utf8'), 'js\n');
  const head = git('rev-parse', 'HEAD').toString().trim();
  fs.writeFileSync(cache, JSON.stringify({ [repo.path]: head }));
  assert.match(run('--list'), /unknown/);
  assert.match(run('--changed'), /1\/1 succeeded/);
  git('-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'new HEAD', '--allow-empty');
  assert.match(run('--list'), /stale/);
  assert.match(run('--changed'), /1\/1 succeeded/);
  fs.unlinkSync(output);
  assert.match(run('--list'), /missing/);
  assert.match(run('--changed'), /1\/1 succeeded/);
  fs.writeFileSync(cache, '{');
  assert.match(run('--changed'), /1\/1 succeeded/);
  fs.writeFileSync(path.join(dir, 'build.sh'), 'echo dirty > utools/dist/index.html\n');
  assert.match(run('--changed'), /1\/1 succeeded/);
  git('restore', 'build.sh');
  assert.match(run('--changed'), /1\/1 succeeded/);
  fs.writeFileSync(path.join(dir, 'build.sh'), 'exit 1\n');
  assert.throws(() => run('--changed'));
  git('restore', 'build.sh');
  assert.match(run('--changed'), /1\/1 succeeded/);
});
