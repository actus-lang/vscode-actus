const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { commandArguments, commandEntries } = require('../../out/commands/commandModel.js');

const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'package.json'), 'utf8'));

test('the Packages view is a webview in the Actus container, after Actus Commands', () => {
  const views = pkg.contributes.views.actus;
  const ids = views.map(view => view.id);
  assert.ok(ids.indexOf('actus.packages') > ids.indexOf('actus.commands'));
  const view = views.find(entry => entry.id === 'actus.packages');
  assert.equal(view.name, 'Packages');
  assert.equal(view.type, 'webview');
});

test('the Publish tile says it publishes to the registry; its base arguments are unchanged', () => {
  const publish = commandEntries().find(entry => entry.id === 'publish');
  assert.equal(publish.description, 'Publish to the registry');
  assert.deepEqual(commandArguments('publish'), ['publish']);
});
