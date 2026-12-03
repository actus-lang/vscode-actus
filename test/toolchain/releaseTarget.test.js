const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const {
  compareVersions,
  currentToolchainBinary,
  defaultActusHome,
  manualInstallCommand,
  normalizeVersion,
  parseActusVersionOutput,
  parseSha256Sums,
  releaseArchiveFileName,
  releaseDownloadUrl,
  resolveReleaseTarget,
} = require('../../out/toolchain/releaseTarget.js');

test('maps supported OS and architectures to official Actus release targets', () => {
  assert.deepEqual(resolveReleaseTarget('linux', 'x64'), {
    triple: 'x86_64-unknown-linux-gnu',
    archiveExt: '.tar.xz',
    binaryName: 'actus',
  });
  assert.deepEqual(resolveReleaseTarget('darwin', 'arm64'), {
    triple: 'aarch64-apple-darwin',
    archiveExt: '.tar.xz',
    binaryName: 'actus',
  });
  assert.deepEqual(resolveReleaseTarget('win32', 'x64'), {
    triple: 'x86_64-pc-windows-msvc',
    archiveExt: '.zip',
    binaryName: 'actus.exe',
  });
  assert.equal(resolveReleaseTarget('linux', 'arm64'), undefined);
});

test('normalizes versions and rejects malformed version strings', () => {
  assert.equal(normalizeVersion('v0.2.1'), '0.2.1');
  assert.equal(normalizeVersion(' 0.2.1 '), '0.2.1');
  assert.throws(() => normalizeVersion('../evil'), /Invalid Actus version/);
  assert.throws(() => normalizeVersion(''), /Invalid Actus version/);
});

test('builds release archive filenames and download URLs', () => {
  const target = resolveReleaseTarget('linux', 'x64');
  const file = releaseArchiveFileName('v0.2.1', target);
  assert.equal(file, 'actus-0.2.1-x86_64-unknown-linux-gnu.tar.xz');
  assert.equal(
    releaseDownloadUrl('0.2.1', file),
    'https://github.com/actus-lang/actus/releases/download/v0.2.1/actus-0.2.1-x86_64-unknown-linux-gnu.tar.xz',
  );
  assert.equal(
    releaseDownloadUrl('0.2.1', 'SHA256SUMS', undefined, 'file:///tmp/releases/'),
    'file:///tmp/releases/SHA256SUMS',
  );
});

test('parses SHA256SUMS entries with both plain and binary asterisk prefixes', () => {
  const hashA = 'a'.repeat(64);
  const hashB = 'b'.repeat(64);
  const sums = [
    `${hashA}  actus-0.2.1-x86_64-unknown-linux-gnu.tar.xz`,
    `${hashB} *actus-0.2.1-x86_64-pc-windows-msvc.zip`,
  ].join('\n');
  assert.equal(parseSha256Sums(sums, 'actus-0.2.1-x86_64-unknown-linux-gnu.tar.xz'), hashA);
  assert.equal(parseSha256Sums(sums, 'actus-0.2.1-x86_64-pc-windows-msvc.zip'), hashB);
  assert.equal(parseSha256Sums(sums, 'missing.tar.xz'), undefined);
});

test('parses compiler version output and compares semantic versions', () => {
  assert.equal(parseActusVersionOutput('actus 0.2.1 (abc1234)\n'), '0.2.1');
  assert.equal(compareVersions('0.2.0', '0.2.1') < 0, true);
  assert.equal(compareVersions('0.2.1', '0.2.1'), 0);
  assert.equal(compareVersions('0.3.0', '0.2.9') > 0, true);
});

test('resolves standard ACTUS_HOME locations and manual install commands', () => {
  assert.equal(defaultActusHome('linux', { ACTUS_HOME: '/custom/actus' }, '/home/user'), '/custom/actus');
  assert.equal(defaultActusHome('linux', {}, '/home/user'), path.join('/home/user', '.actus'));
  assert.equal(
    defaultActusHome('win32', { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' }, 'C:\\Users\\dev'),
    path.join('C:\\Users\\dev\\AppData\\Local', 'Actus'),
  );
  assert.equal(
    currentToolchainBinary('/home/user/.actus', 'linux'),
    path.join('/home/user/.actus', 'current', 'bin', 'actus'),
  );
  assert.match(manualInstallCommand('linux'), /https:\/\/actus-lang\.org\/install\.sh/);
  assert.match(manualInstallCommand('win32'), /https:\/\/actus-lang\.org\/install\.ps1/);
});
