const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { detectWorkspaceKind } = require('../out/workspaceState.js');

test('workspace state distinguishes empty folders from Actus projects', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'actus-extension-'));
  assert.equal(await detectWorkspaceKind(root), 'empty');
  await fs.writeFile(path.join(root, 'Actus.toml'), '[package]\nname = "demo"\n');
  assert.equal(await detectWorkspaceKind(root), 'project');
  await fs.rm(root, { recursive: true, force: true });
});
