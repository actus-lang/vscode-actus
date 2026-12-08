/** Catalog of the package registry (ADR-0144 [S3], [S4]). No `vscode` import. */

export const SUPPORTED_CATALOG_VERSION = 1;

export interface CatalogPackage {
  name: string;
  description: string;
  version: string;
  versions: string[];
  runtime: string;
  effects: string[];
  repository: string;
}

export type CatalogParse =
  | { ok: true; packages: CatalogPackage[] }
  | { ok: false; error: string };

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function textListOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function parseEntry(raw: unknown): CatalogPackage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const entry = raw as Record<string, unknown>;
  const name = textOf(entry.name);
  const version = textOf(entry.version);
  if (!name || !version) return undefined;
  return {
    name,
    description: textOf(entry.description),
    version,
    versions: textListOf(entry.versions),
    runtime: textOf(entry.runtime),
    effects: textListOf(entry.effects),
    repository: textOf(entry.repository),
  };
}

/** Reads `search.json`; a format version other than 1 is refused, not guessed. */
export function parseCatalog(text: string): CatalogParse {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The package catalog is not valid JSON.' };
  }
  if (!document || typeof document !== 'object') {
    return { ok: false, error: 'The package catalog is not a JSON object.' };
  }
  const catalog = document as Record<string, unknown>;
  if (catalog.version !== SUPPORTED_CATALOG_VERSION) {
    return {
      ok: false,
      error: `The package catalog has format version ${String(catalog.version)}; this extension reads version ${SUPPORTED_CATALOG_VERSION}. Update the extension.`,
    };
  }
  if (!Array.isArray(catalog.packages)) {
    return { ok: false, error: 'The package catalog has no "packages" list.' };
  }
  const packages: CatalogPackage[] = [];
  for (const raw of catalog.packages) {
    const entry = parseEntry(raw);
    if (entry) packages.push(entry);
  }
  return { ok: true, packages };
}

/**
 * The match of `actus search` (ADR-0144 [S4]): a package matches when every word occurs,
 * without regard to case, in its name or description; a match in the name ranks first.
 * The order inside a rank is the order of the catalog (sorted by name).
 */
export function searchPackages(packages: CatalogPackage[], query: string): CatalogPackage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...packages];
  const inName: CatalogPackage[] = [];
  const inDescription: CatalogPackage[] = [];
  for (const entry of packages) {
    const name = entry.name.toLowerCase();
    const description = entry.description.toLowerCase();
    if (!words.every(word => name.includes(word) || description.includes(word))) continue;
    if (words.every(word => name.includes(word))) inName.push(entry);
    else inDescription.push(entry);
  }
  return [...inName, ...inDescription];
}

export function findPackage(packages: CatalogPackage[], name: string): CatalogPackage | undefined {
  return packages.find(entry => entry.name === name);
}

/** Versions other than the newest, in the catalog order (oldest first). */
export function otherVersions(entry: CatalogPackage): string[] {
  return entry.versions.filter(version => version !== entry.version);
}

/** "none" when the package needs no effect; else the effects joined. */
export function effectsText(entry: CatalogPackage): string {
  return entry.effects.length === 0 ? 'none' : entry.effects.join(', ');
}
