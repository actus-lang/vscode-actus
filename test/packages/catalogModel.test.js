const assert = require('node:assert/strict');
const test = require('node:test');

const {
  effectsText, findPackage, otherVersions, parseCatalog, searchPackages,
} = require('../../out/packages/catalogModel.js');

const entry = (name, description, extra = {}) => ({
  name, description, version: '1.0.0', versions: ['0.9.0', '1.0.0'], runtime: 'std', effects: [], repository: '', ...extra,
});
const catalog = [
  entry('a/audio', 'Plays sound'),
  entry('b/greeting', 'Returns a greeting text'),
  entry('c/hello', 'A greeting for the world'),
  entry('d/greeting-tools', 'Tools'),
];

test('parseCatalog reads a version 1 catalog', () => {
  const text = JSON.stringify({ version: 1, packages: [{
    name: 'magradze/greeting', description: 'Hi', version: '0.1.4', versions: ['0.1.0', '0.1.4'],
    runtime: 'std', effects: [], repository: 'https://github.com/magradze/actus-greeting',
  }] });
  const parsed = parseCatalog(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.packages[0].name, 'magradze/greeting');
  assert.deepEqual(parsed.packages[0].versions, ['0.1.0', '0.1.4']);
});

test('parseCatalog refuses a format version it does not know', () => {
  const parsed = parseCatalog(JSON.stringify({ version: 2, packages: [] }));
  assert.equal(parsed.ok, false);
  assert.match(parsed.error, /version 2/);
  assert.equal(parseCatalog(JSON.stringify({ packages: [] })).ok, false);
});

test('parseCatalog refuses text that is not a catalog', () => {
  assert.equal(parseCatalog('not json').ok, false);
  assert.equal(parseCatalog('[]').ok, false);
  assert.equal(parseCatalog('null').ok, false);
  assert.equal(parseCatalog(JSON.stringify({ version: 1 })).ok, false);
});

test('parseCatalog tolerates a missing description and skips broken entries', () => {
  const parsed = parseCatalog(JSON.stringify({ version: 1, packages: [
    { name: 'a/b', version: '1.0.0' }, 42, { name: 'no/version' },
  ] }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.packages.length, 1);
  assert.equal(parsed.packages[0].description, '');
  assert.deepEqual(parsed.packages[0].effects, []);
});

test('an empty or blank query returns every package in catalog order', () => {
  assert.deepEqual(searchPackages(catalog, '').map(p => p.name), catalog.map(p => p.name));
  assert.deepEqual(searchPackages(catalog, '   ').map(p => p.name), catalog.map(p => p.name));
});

test('every word must occur, case-insensitively, in name or description', () => {
  assert.deepEqual(searchPackages(catalog, 'GREETING').map(p => p.name), ['b/greeting', 'd/greeting-tools', 'c/hello']);
  assert.deepEqual(searchPackages(catalog, 'greeting text').map(p => p.name), ['b/greeting']);
  assert.deepEqual(searchPackages(catalog, 'greeting nothing-here'), []);
  assert.deepEqual(searchPackages(catalog, 'world greeting').map(p => p.name), ['c/hello']);
});

test('a match in the name ranks before a match in the description only', () => {
  const ranked = searchPackages([entry('a/aaa', 'about hello'), entry('z/hello', 'zzz')], 'hello');
  assert.deepEqual(ranked.map(p => p.name), ['z/hello', 'a/aaa']);
});

test('a word in the name and another in the description still matches', () => {
  const found = searchPackages(catalog, 'hello world');
  assert.deepEqual(found.map(p => p.name), ['c/hello']);
});

test('findPackage, otherVersions and effectsText', () => {
  assert.equal(findPackage(catalog, 'c/hello').name, 'c/hello');
  assert.equal(findPackage(catalog, 'x/none'), undefined);
  assert.deepEqual(otherVersions(catalog[0]), ['0.9.0']);
  assert.equal(effectsText(catalog[0]), 'none');
  assert.equal(effectsText(entry('x/y', '', { effects: ['io', 'allocation'] })), 'io, allocation');
});
