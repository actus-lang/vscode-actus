const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const {
  computeFileSha256,
  installActusToolchain,
} = require('../../out/toolchain/downloader.js');

test('computes SHA-256 digest of a file accurately', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actus-sha-'));
  const file = path.join(dir, 'sample.txt');
  fs.writeFileSync(file, 'actus');
  try {
    const expected = crypto.createHash('sha256').update('actus').digest('hex');
    const hash = await computeFileSha256(file);
    assert.equal(hash.length, 64);
    assert.equal(hash, expected);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rejects installation on SHA-256 checksum mismatch before modifying installRoot', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actus-mismatch-'));
  const releaseDir = path.join(dir, 'release');
  const installRoot = path.join(dir, 'install');
  fs.mkdirSync(releaseDir, { recursive: true });
  const archiveName = 'actus-0.2.1-x86_64-unknown-linux-gnu.tar.xz';
  fs.writeFileSync(path.join(releaseDir, archiveName), 'corrupted-archive');
  fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS'), `${'0'.repeat(64)}  ${archiveName}\n`);

  try {
    await assert.rejects(
      () => installActusToolchain({
        installRoot,
        version: '0.2.1',
        platform: 'linux',
        arch: 'x64',
        baseUrlOverride: pathToFileURL(releaseDir).toString(),
      }),
      /Checksum mismatch/,
    );
    assert.equal(fs.existsSync(path.join(installRoot, 'current')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('aborts installation immediately when signal is already aborted', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => installActusToolchain({
      installRoot: os.tmpdir(),
      version: '0.2.1',
      platform: 'linux',
      arch: 'x64',
      signal: controller.signal,
    }),
    /canceled/i,
  );
});

test('installs and activates a verified tar.xz toolchain atomically on Unix', async t => {
  if (process.platform === 'win32') {
    t.skip('tar.xz fixture smoke test runs on Unix runners');
    return;
  }
  const tarCheck = spawnSync('tar', ['--version'], { stdio: 'ignore' });
  if (tarCheck.status !== 0) {
    t.skip('tar is unavailable');
    return;
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actus-install-e2e-'));
  const staging = path.join(dir, 'build');
  const releaseDir = path.join(dir, 'release');
  const installRoot = path.join(dir, 'home');
  const baseName = 'actus-0.2.1-x86_64-unknown-linux-gnu';
  const archiveName = `${baseName}.tar.xz`;
  const fakeBinDir = path.join(staging, baseName, 'bin');
  fs.mkdirSync(fakeBinDir, { recursive: true });
  fs.mkdirSync(releaseDir, { recursive: true });

  const fakeBinary = path.join(fakeBinDir, 'actus');
  fs.writeFileSync(fakeBinary, '#!/bin/sh\necho "actus 0.2.1"\n', { mode: 0o755 });

  const archivePath = path.join(releaseDir, archiveName);
  const pack = spawnSync('tar', ['-cJf', archivePath, '-C', staging, baseName], { stdio: 'pipe' });
  if (pack.status !== 0) {
    fs.rmSync(dir, { recursive: true, force: true });
    t.skip(`tar -cJf unavailable: ${pack.stderr?.toString()}`);
    return;
  }

  const hash = await computeFileSha256(archivePath);
  fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS'), `${hash}  ${archiveName}\n`);

  try {
    const installed = await installActusToolchain({
      installRoot,
      version: '0.2.1',
      platform: 'linux',
      arch: 'x64',
      baseUrlOverride: pathToFileURL(releaseDir).toString(),
    });
    assert.equal(installed.version, '0.2.1');
    assert.equal(fs.existsSync(installed.binaryPath), true);
    assert.equal(fs.lstatSync(path.join(installRoot, 'current')).isSymbolicLink(), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
