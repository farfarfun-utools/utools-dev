import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('sync-shared checks all destinations before updating clean copies', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'utools-shared-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const plugin = name => path.join(root, 'plugins', 'utools-fun' + name);
  const mobile = path.join(root, 'apps/utools-mobile');
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const read = file => fs.readFileSync(file, 'utf8');
  const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args]);
  const run = () => execFileSync(process.execPath, ['scripts/ws.mjs', 'sync-shared'],
    { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  write(path.join(root, 'repos.json'), '{"repos":[]}');
  write(path.join(root, 'scripts/ws.mjs'), read(new URL('ws.mjs', import.meta.url)));
  for (const name of ['color', 'data', 'json', 'meme', 'time', 'calendar', 'chat', 'doc', 'otp', 'qr']) {
    git(root, 'init', '-q', plugin(name));
  }

  const build = path.join(plugin('data'), 'build.sh');
  const release = '.github/workflows/release.yml';
  const dialog = 'src/components/BackupPasswordDialog.vue';
  const target = path.join(mobile, dialog);
  write(path.join(plugin('color'), 'build.sh'), 'source');
  write(path.join(plugin('color'), release), 'utools-funcolor: utools-funcolor.upxs');
  write(path.join(plugin('otp'), 'src/lib/backup-crypto.ts'), 'from utools-funotp');
  write(path.join(plugin('otp'), dialog), 'password');
  assert.throws(run, /Missing repo checkout/);
  git(root, 'init', '-q', mobile);
  write(target, 'local work');
  assert.throws(run, /Refusing to overwrite/);
  git(mobile, 'add', dialog);
  assert.throws(run, /Refusing to overwrite/);
  assert.equal(read(target), 'local work');
  assert.equal(fs.existsSync(build), false);

  git(mobile, '-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'fixture');
  fs.renameSync(path.dirname(target), path.join(mobile, 'real'));
  fs.symlinkSync('../real', path.dirname(target), 'dir');
  assert.throws(run, /Unexpected file type or link/);
  assert.equal(read(target), 'local work');
  assert.equal(fs.existsSync(build), false);
  fs.unlinkSync(path.dirname(target));
  fs.renameSync(path.join(mobile, 'real'), path.dirname(target));

  assert.match(run(), /updated/);
  assert.equal(read(build), 'source');
  assert.equal(read(path.join(plugin('chat'), release)), 'utools-funchat: utools-funchat.upxs');
  assert.equal(read(path.join(plugin('chat'), 'src/services/backup-crypto.ts')), 'from utools-funotp');
  assert.equal(read(path.join(mobile, 'src/shared/otp/backup-crypto.ts')), 'from utools-funotp');
  assert.equal(read(target), 'password');
  assert.equal(run(), '');
  write(target, 'uncommitted');
  assert.throws(run, /Refusing to overwrite/);
  assert.equal(read(target), 'uncommitted');
});
