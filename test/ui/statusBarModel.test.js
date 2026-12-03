const assert = require('node:assert/strict');
const test = require('node:test');

const {
  COMMON_ACTUS_TARGETS,
  formatStatusBar,
} = require('../../out/ui/statusBarModel.js');

test('formats Actus status bar text and tooltip for ready, starting, and unavailable states', () => {
  const ready = formatStatusBar({
    state: 'ready',
    version: '0.2.1',
    profile: 'release',
    target: 'host',
    detail: 'Compiler-backed features are available',
  });
  assert.equal(ready.text, '$(actus-logo) Actus v0.2.1 · release · host');
  assert.match(ready.tooltip, /Compiler: v0\.2\.1/);

  const starting = formatStatusBar({
    state: 'starting',
    profile: 'debug',
    target: 'host',
    detail: 'Starting language server',
  });
  assert.match(starting.text, /^\$\(sync~spin\) Actus/);

  const unavailable = formatStatusBar({
    state: 'unavailable',
    profile: 'debug',
    target: 'thumbv7em-none-eabihf',
    detail: 'Actus compiler not found',
  });
  assert.match(unavailable.text, /^\$\(warning\) Actus/);
  assert.ok(COMMON_ACTUS_TARGETS.includes('thumbv7em-none-eabihf'));
});
