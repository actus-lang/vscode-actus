const assert = require('node:assert/strict');
const test = require('node:test');

const { buildDetailState, buildListState } = require('../../out/packages/packagesStateModel.js');

const catalog = [
  { name: 'm/greeting', description: 'Hi <b>there</b>', version: '0.2.0', versions: ['0.1.0', '0.2.0'], runtime: 'std', effects: [], repository: 'https://github.com/m/g' },
  { name: 'm/io', description: 'Files', version: '1.0.0', versions: ['1.0.0'], runtime: 'std', effects: ['io'], repository: 'javascript:alert(1)' },
];
const list = { catalog, loading: false, error: undefined, query: '', added: new Set() };
const detailBase = { added: new Set(), readme: undefined, trustedProject: true, ownPackage: false, busy: false };
const detail = (name, extra = {}) => buildDetailState(catalog.find(p => p.name === name), { ...detailBase, ...extra });

test('the list shows name, version, description and the added mark', () => {
  const state = buildListState({ ...list, added: new Set(['m/io']) });
  assert.deepEqual(state.results.map(r => [r.name, r.added]), [['m/greeting', false], ['m/io', true]]);
  assert.equal(state.message, '2 packages');
});

test('the query filters and an empty result says so', () => {
  assert.deepEqual(buildListState({ ...list, query: 'files' }).results.map(r => r.name), ['m/io']);
  assert.equal(buildListState({ ...list, query: 'zzz' }).message, 'No package matches.');
});

test('loading and an unreachable catalog give a clear message and no list', () => {
  assert.match(buildListState({ ...list, catalog: undefined, loading: true }).message, /Loading/);
  const failed = buildListState({ ...list, catalog: undefined, error: 'The package catalog could not be reached (x).' });
  assert.match(failed.message, /could not be reached/);
  assert.deepEqual(failed.results, []);
});

test('detail shows effects as "none" when empty, other versions and the repository', () => {
  const state = detail('m/greeting', { readme: { kind: 'ready', readme: { text: '# R', truncated: false } } });
  assert.equal(state.effects, 'none');
  assert.equal(state.otherVersions, '0.1.0');
  assert.equal(state.repositoryOpenable, true);
  assert.equal(state.readme, '# R');
  assert.equal(state.description, 'Hi <b>there</b>');
  assert.equal(state.canAdd, true);
  assert.equal(state.addNote, '');
});

test('an unsafe repository link is not openable; effects are listed', () => {
  const state = detail('m/io');
  assert.equal(state.repositoryOpenable, false);
  assert.equal(state.effects, 'io');
});

test('README states: loading, missing, failed, truncated', () => {
  const msg = readme => detail('m/io', { readme }).readmeMessage;
  assert.match(msg({ kind: 'loading' }), /Loading/);
  assert.match(msg({ kind: 'missing' }), /no README/);
  assert.match(msg({ kind: 'failed', reason: 'offline' }), /offline/);
  assert.match(msg({ kind: 'ready', readme: { text: 'x', truncated: true } }), /cut/);
});

test('Add is disabled with a reason when the open project is this package', () => {
  const state = detail('m/io', { ownPackage: true });
  assert.equal(state.canAdd, false);
  assert.equal(state.addNote, 'This project is this package.');
});

test('Add is disabled when already added, without a trusted project, or while busy', () => {
  const added = detail('m/io', { added: new Set(['m/io']) });
  assert.equal(added.canAdd, false);
  assert.match(added.addNote, /Already/);
  assert.equal(added.added, true);
  const none = detail('m/io', { trustedProject: false });
  assert.equal(none.canAdd, false);
  assert.match(none.addNote, /trusted folder/);
  const busy = detail('m/io', { busy: true });
  assert.equal(busy.canAdd, false);
  assert.equal(busy.addNote, '');
});

test('the README text is also posted as a block tree', () => {
  const state = detail('m/io', { readme: { kind: 'ready', readme: { text: '# Title\n\nbody', truncated: false } } });
  assert.deepEqual(state.readmeBlocks.map(b => b.t), ['heading', 'paragraph']);
  assert.deepEqual(detail('m/io').readmeBlocks, []);
});
