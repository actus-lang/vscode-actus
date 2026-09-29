const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { executableName, resolveActusCommand } = require('../out/actusCommand.js');

test('uses an explicitly configured compiler path without probing fallbacks', () => {
  assert.equal(
    resolveActusCommand({
      configuredPath: '/opt/actus/bin/actus',
      extensionPath: '/tmp/extension',
      platform: 'linux',
    }),
    '/opt/actus/bin/actus',
  );
});

test('selects the workspace debug executable before the installed compiler', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'actus-extension-'));
  const executable = path.join(root, 'target', 'debug', 'actus');
  fs.mkdirSync(path.dirname(executable), { recursive: true });
  fs.writeFileSync(executable, 'test');
  try {
    assert.equal(
      resolveActusCommand({
        configuredPath: 'actus',
        workspaceRoot: root,
        extensionPath: '/tmp/extension',
        homeDirectory: '/tmp/home',
        platform: 'linux',
      }),
      executable,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('uses the Windows executable name for every fallback path', () => {
  assert.equal(executableName('win32'), 'actus.exe');
});
