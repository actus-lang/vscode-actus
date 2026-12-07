const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
  buildMcpConfigSnippet,
  buildNewProjectArgs,
  validateProjectName,
} = require('../../out/commands/projectWizardModel.js');

test('validates Actus project names and builds actus new CLI arguments', () => {
  assert.equal(validateProjectName('my-app_1'), undefined);
  assert.ok(validateProjectName(''));
  assert.ok(validateProjectName('123bad'));
  assert.ok(validateProjectName('bad name'));

  assert.deepEqual(buildNewProjectArgs('sensor-node', 'core'), ['new', 'sensor-node', '--runtime', 'core']);
  assert.deepEqual(buildNewProjectArgs('web-cli', 'std'), ['new', 'web-cli', '--runtime', 'std']);
});

test('generates valid MCP server JSON snippet for actus mcp', () => {
  const snippet = buildMcpConfigSnippet('/home/user/.actus/current/bin/actus');
  const parsed = JSON.parse(snippet);
  assert.deepEqual(parsed.mcpServers.actus, {
    command: '/home/user/.actus/current/bin/actus',
    args: ['mcp', '--root', '${workspaceFolder}'],
  });
});

test('ships a valid JSON Schema for Actus.toml manifests', () => {
  const schemaPath = path.resolve(__dirname, '..', '..', 'schemas', 'actus-manifest.schema.json');
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  assert.equal(schema.type, 'object');
  assert.ok(schema.properties.package);
  assert.ok(schema.properties.build);
  assert.deepEqual(schema.properties.build.properties.runtime.enum, ['std', 'core']);
});
