const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MAX_CODE_LINES = 600;
const SOURCE_DIRS = ['src', 'scripts'];
const WHITESPACE_DIRS = ['src', 'test', 'scripts', '.github'];
const JSON_FILES = [
  'package.json',
  'tsconfig.json',
  'language-configuration.json',
  'syntaxes/actus.tmLanguage.json',
  'schemas/actus-manifest.schema.json',
];

function walkFiles(dir, predicate, results = []) {
  if (!fs.existsSync(dir)) {
    return results;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, predicate, results);
    } else if (predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

function countCodeLines(content) {
  let count = 0;
  let inBlockComment = false;
  for (const rawLine of content.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) {
      continue;
    }
    if (inBlockComment) {
      const endIndex = line.indexOf('*/');
      if (endIndex === -1) {
        continue;
      }
      inBlockComment = false;
      line = line.slice(endIndex + 2).trim();
      if (!line) {
        continue;
      }
    }
    if (line.startsWith('//')) {
      continue;
    }
    if (line.startsWith('/*')) {
      const endIndex = line.indexOf('*/', 2);
      if (endIndex === -1) {
        inBlockComment = true;
        continue;
      }
      line = line.slice(endIndex + 2).trim();
      if (!line) {
        continue;
      }
    }
    count += 1;
  }
  return count;
}

function checkFileSizes(errors) {
  for (const relativeDir of SOURCE_DIRS) {
    const files = walkFiles(
      path.join(ROOT, relativeDir),
      file => /\.(ts|js|cjs|mjs)$/.test(file),
    );
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const codeLines = countCodeLines(content);
      if (codeLines > MAX_CODE_LINES) {
        const rel = path.relative(ROOT, file);
        errors.push(`${rel}: ${codeLines} code lines exceeds limit of ${MAX_CODE_LINES}`);
      }
    }
  }
}

function checkJsonFiles(errors) {
  const candidates = [...JSON_FILES];
  const snippetsDir = path.join(ROOT, 'snippets');
  if (fs.existsSync(snippetsDir)) {
    for (const file of walkFiles(snippetsDir, f => f.endsWith('.json'))) {
      candidates.push(path.relative(ROOT, file));
    }
  }
  for (const relativeFile of candidates) {
    const fullPath = path.join(ROOT, relativeFile);
    if (!fs.existsSync(fullPath)) {
      errors.push(`${relativeFile}: expected JSON file is missing`);
      continue;
    }
    try {
      JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch (error) {
      errors.push(`${relativeFile}: invalid JSON (${error.message})`);
    }
  }
}

function checkTrailingWhitespace(errors) {
  for (const relativeDir of WHITESPACE_DIRS) {
    const files = walkFiles(
      path.join(ROOT, relativeDir),
      file => /\.(ts|js|cjs|mjs|css|yml|yaml|json)$/.test(file),
    );
    for (const file of files) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        if (/[ \t]+$/.test(lines[i])) {
          const rel = path.relative(ROOT, file);
          errors.push(`${rel}:${i + 1}: trailing whitespace`);
          break;
        }
      }
    }
  }
}

const errors = [];
checkFileSizes(errors);
checkJsonFiles(errors);
checkTrailingWhitespace(errors);

if (errors.length > 0) {
  console.error('Hygiene check failed:');
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log('Hygiene check passed.');
