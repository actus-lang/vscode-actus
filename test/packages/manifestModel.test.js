const assert = require('node:assert/strict');
const test = require('node:test');

const {
  addArguments, addConfirmation, dependencyPackages, isPackageOfProject, publishArguments, publishPackagePrefill,
} = require('../../out/packages/manifestModel.js');

const WITH_DEP = `[package]
name = "app"
version = "0.1.0"

[dependencies]
greeting = { package = "magradze/greeting", version = "^0.1.4" }
local = { path = "../local" }
`;

test('a dependency with package = "<owner>/<name>" is detected', () => {
  assert.deepEqual([...dependencyPackages(WITH_DEP)], ['magradze/greeting']);
});

test('a manifest without the dependency yields none', () => {
  assert.deepEqual([...dependencyPackages('[package]\nname = "app"\n\n[dependencies]\nlocal = { path = "../x" }\n')], []);
  assert.deepEqual([...dependencyPackages('')], []);
});

test('a package key outside the dependency tables is not a dependency', () => {
  const text = '[package]\nname = "app"\npackage = "x/y"\n\n[dependencies]\n# g = { package = "c/d" }\n';
  assert.deepEqual([...dependencyPackages(text)], []);
});

test('a [dependencies.<key>] table and a dev table are read', () => {
  const text = '[dependencies.frames]\npackage = "work/wire"\nversion = "^1.0"\n\n[dev-dependencies]\nt = { package = "a/tests", version = "1" }\n';
  assert.deepEqual([...dependencyPackages(text)].sort(), ['a/tests', 'work/wire']);
});

test('publish prefill takes the owner from the repository and the name from [package]', () => {
  const text = '[package]\nname = "greeting"\nversion = "0.1.4"\nrepository = "https://github.com/magradze/actus-greeting"\n';
  assert.equal(publishPackagePrefill(text), 'magradze/greeting');
});

test('publish prefill without a repository gives only the name; without a name, only the owner', () => {
  assert.equal(publishPackagePrefill('[package]\nname = "greeting"\n'), 'greeting');
  assert.equal(publishPackagePrefill('[package]\nrepository = "https://github.com/me/x"\n'), 'me/');
  assert.equal(publishPackagePrefill(''), '');
});

test('publish prefill ignores a non-GitHub repository and keys outside [package]', () => {
  assert.equal(publishPackagePrefill('[package]\nname = "g"\nrepository = "https://example.org/me/x"\n'), 'g');
  assert.equal(publishPackagePrefill('[other]\nname = "no"\n[package]\nname = "yes"\n'), 'yes');
});

test('publish and add arguments', () => {
  assert.deepEqual(publishArguments(' magradze/greeting '), ['publish', '--package', 'magradze/greeting']);
  assert.deepEqual(addArguments('magradze/greeting'), ['add', 'magradze/greeting']);
});

test('the add confirmation names the package, version, folder and effects', () => {
  assert.equal(addConfirmation('magradze/greeting', '0.1.4', 'none', 'demo'),
    'Add magradze/greeting 0.1.4 to demo? Effects: none');
});

const OWN = '[package]\nname = "greeting"\nrepository = "https://github.com/magradze/actus-greeting"\n';

test('the open project is the package when name and repository owner both agree', () => {
  assert.equal(isPackageOfProject(OWN, 'magradze/greeting'), true);
});

test('another owner, another name, or an incomplete manifest is not the open project', () => {
  assert.equal(isPackageOfProject(OWN, 'other/greeting'), false);
  assert.equal(isPackageOfProject(OWN, 'magradze/other'), false);
  assert.equal(isPackageOfProject('[package]\nname = "greeting"\n', 'greeting'), false);
  assert.equal(isPackageOfProject('', 'magradze/greeting'), false);
});
