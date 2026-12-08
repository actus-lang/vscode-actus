/** Reads what the package views need from `Actus.toml`. No `vscode` import and no TOML parser. */

import { parsePackageName } from './registryUrlModel';

const PACKAGE_KEY = /(?:^|[\s{,])package\s*=\s*"([^"]*)"/;

function isDependencyTable(header: string): boolean {
  return /^(?:[A-Za-z0-9_.-]+\.)?(?:dev-)?dependencies$/.test(header);
}

function dependencyTableEntry(header: string): boolean {
  return /^(?:[A-Za-z0-9_.-]+\.)?(?:dev-)?dependencies\.[^.]+$/.test(header);
}

/**
 * The `<owner>/<name>` of every dependency written as `package = "<owner>/<name>"`,
 * in an inline table under `[dependencies]` or in a `[dependencies.<key>]` table.
 */
export function dependencyPackages(manifest: string): Set<string> {
  const found = new Set<string>();
  let table = '';
  for (const raw of manifest.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#') || !line) continue;
    const header = /^\[\s*([^\]]+?)\s*\]\s*(?:#.*)?$/.exec(line);
    if (header) {
      table = header[1];
      continue;
    }
    if (!isDependencyTable(table) && !dependencyTableEntry(table)) continue;
    if (isDependencyTable(table) && !/^[A-Za-z0-9_-]+\s*=\s*\{/.test(line)) continue;
    const match = PACKAGE_KEY.exec(line);
    if (match && parsePackageName(match[1])) found.add(match[1]);
  }
  return found;
}

function packageTableValue(manifest: string, key: string): string | undefined {
  let inPackage = false;
  for (const raw of manifest.split(/\r?\n/)) {
    const line = raw.trim();
    const header = /^\[\s*([^\]]+?)\s*\]/.exec(line);
    if (header) {
      inPackage = header[1] === 'package';
      continue;
    }
    if (!inPackage) continue;
    const match = new RegExp(`^${key}\\s*=\\s*"([^"]*)"`).exec(line);
    if (match) return match[1];
  }
  return undefined;
}

/**
 * `<owner>/<name>` for `actus publish --package`: the owner is the account of
 * `repository = "https://github.com/<account>/..."`, the name is `[package] name`.
 * Empty parts are left empty so that the person can finish the text.
 */
export function publishPackagePrefill(manifest: string): string {
  const name = packageTableValue(manifest, 'name') ?? '';
  const repository = packageTableValue(manifest, 'repository') ?? '';
  const owner = /^https:\/\/github\.com\/([^/]+)\//.exec(repository)?.[1] ?? '';
  if (!name) return owner ? `${owner}/` : '';
  return owner ? `${owner}/${name}` : name;
}

/** True when the manifest is the package `<owner>/<name>` itself (name and repository owner agree). */
export function isPackageOfProject(manifest: string, packageName: string): boolean {
  const own = publishPackagePrefill(manifest);
  return parsePackageName(own) !== undefined && own === packageName;
}

export function publishArguments(packageName: string): string[] {
  return ['publish', '--package', packageName.trim()];
}

export function addArguments(packageName: string): string[] {
  return ['add', packageName];
}

export function addConfirmation(packageName: string, version: string, effects: string, folder: string): string {
  return `Add ${packageName} ${version} to ${folder}? Effects: ${effects}`;
}
