const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const testRoot = path.resolve(__dirname, '..', 'test');

function collectTestFiles(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTestFiles(fullPath, results);
    } else if (entry.isFile() && entry.name.endsWith('.test.js')) {
      results.push(fullPath);
    }
  }
  return results;
}

const files = collectTestFiles(testRoot).sort();
if (files.length === 0) {
  console.error('No *.test.js files found under test/.');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
