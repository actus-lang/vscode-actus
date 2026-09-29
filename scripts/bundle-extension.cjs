const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const outputDirectory = path.resolve(__dirname, '..', 'out');
const entryPoint = path.join(outputDirectory, 'extension.js');
const bundledEntryPoint = path.join(outputDirectory, 'extension.bundle.js');

esbuild
  .build({
    bundle: true,
    entryPoints: [entryPoint],
    external: ['vscode'],
    format: 'cjs',
    minify: true,
    outfile: bundledEntryPoint,
    platform: 'node',
  })
  .then(() => {
    fs.rmSync(entryPoint);
    fs.renameSync(bundledEntryPoint, entryPoint);
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
