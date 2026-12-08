const assert = require('node:assert/strict');
const test = require('node:test');

const {
  archiveUrl, configUrl, parseDownloadTemplate, parsePackageName, safeRepositoryUrl, searchUrl, validatePackageName,
} = require('../../out/packages/registryUrlModel.js');

const TEMPLATE = 'https://packages.actus-lang.org/archives/{owner}/{name}/{version}.tar';

test('catalog and config URLs ignore a trailing slash', () => {
  assert.equal(searchUrl('https://packages.actus-lang.org'), 'https://packages.actus-lang.org/search.json');
  assert.equal(searchUrl('https://example.org/reg//'), 'https://example.org/reg/search.json');
  assert.equal(configUrl('https://packages.actus-lang.org/'), 'https://packages.actus-lang.org/config.json');
});

test('archive URL fills owner, name and version', () => {
  assert.equal(archiveUrl(TEMPLATE, 'magradze/greeting', '0.1.4'),
    'https://packages.actus-lang.org/archives/magradze/greeting/0.1.4.tar');
});

test('archive URL refuses names and versions that could change the path', () => {
  assert.equal(archiveUrl(TEMPLATE, '../x/y', '1.0.0'), undefined);
  assert.equal(archiveUrl(TEMPLATE, 'a/b/c', '1.0.0'), undefined);
  assert.equal(archiveUrl(TEMPLATE, 'a/b', '../1'), undefined);
  assert.equal(archiveUrl(TEMPLATE, 'a/b', '1.0.0?x=1'), undefined);
  assert.equal(archiveUrl(TEMPLATE, 'noowner', '1.0.0'), undefined);
});

test('the download template must be https', () => {
  assert.equal(parseDownloadTemplate(JSON.stringify({ dl: TEMPLATE })), TEMPLATE);
  assert.equal(parseDownloadTemplate(JSON.stringify({ dl: 'http://x/{owner}' })), undefined);
  assert.equal(parseDownloadTemplate(JSON.stringify({})), undefined);
  assert.equal(parseDownloadTemplate('nope'), undefined);
});

test('package names are <owner>/<name>', () => {
  assert.deepEqual(parsePackageName(' magradze/greeting '), { owner: 'magradze', name: 'greeting' });
  assert.equal(parsePackageName('greeting'), undefined);
  assert.equal(parsePackageName(''), undefined);
  assert.equal(parsePackageName('a/..'), undefined);
  assert.equal(validatePackageName('a/b'), undefined);
  assert.ok(validatePackageName('a'));
});

test('only an https repository link may be opened', () => {
  assert.equal(safeRepositoryUrl('https://github.com/a/b'), 'https://github.com/a/b');
  assert.equal(safeRepositoryUrl('javascript:alert(1)'), undefined);
  assert.equal(safeRepositoryUrl('http://github.com/a/b'), undefined);
  assert.equal(safeRepositoryUrl(''), undefined);
});
