const assert = require('node:assert/strict');
const test = require('node:test');

const { renderPackageDetails } = require('../../out/ui/packages-panel/packageDetailsView.js');

const page = renderPackageDetails({ nonce: 'abc' });

test('the details page allows only nonce-marked styles and scripts', () => {
  assert.match(page, /default-src 'none'; style-src 'nonce-abc'; script-src 'nonce-abc'/);
  assert.doesNotMatch(page, /https?:\/\//);
});

test('the details page has the sections, a readable width, and writes text only as text', () => {
  for (const heading of ['Versions', 'Runtime', 'Effects', 'README']) assert.match(page, new RegExp(`<h2>${heading}</h2>`));
  assert.match(page, /max-width: 900px/);
  assert.doesNotMatch(page, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(page, /Add to project/);
  assert.match(page, /id="repository"/);
});

test('the README is built from the block tree with createElement and textContent, and links open through the extension', () => {
  assert.doesNotMatch(page, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.match(page, /document\.createElement\(tag\)/);
  assert.match(page, /type: 'openLink'/);
  assert.doesNotMatch(page, /\.href\s*=|setAttribute\('href'/);
  assert.match(page, /d\.readmeBlocks/);
});
