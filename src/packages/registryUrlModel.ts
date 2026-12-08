/** URLs of the package registry (ADR-0144). No `vscode` import. */

export const DEFAULT_REGISTRY_URL = 'https://packages.actus-lang.org';

const PACKAGE_NAME = /^([A-Za-z0-9][A-Za-z0-9_.-]*)\/([A-Za-z0-9][A-Za-z0-9_.-]*)$/;
const VERSION_TEXT = /^[0-9A-Za-z][0-9A-Za-z.+-]*$/;

export interface PackageIdentity {
  owner: string;
  name: string;
}

/** Splits `<owner>/<name>`; undefined for anything else. */
export function parsePackageName(text: string): PackageIdentity | undefined {
  const match = PACKAGE_NAME.exec(text.trim());
  if (!match || match[1].includes('..') || match[2].includes('..')) return undefined;
  return { owner: match[1], name: match[2] };
}

export function validatePackageName(text: string): string | undefined {
  return parsePackageName(text) ? undefined : 'Use <owner>/<name>, for example magradze/greeting';
}

function trimmedBase(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

export function searchUrl(baseUrl: string): string {
  return `${trimmedBase(baseUrl)}/search.json`;
}

export function configUrl(baseUrl: string): string {
  return `${trimmedBase(baseUrl)}/config.json`;
}

/** The `dl` template of config.json, or undefined when it is missing or not https. */
export function parseDownloadTemplate(text: string): string | undefined {
  try {
    const dl = (JSON.parse(text) as { dl?: unknown }).dl;
    return typeof dl === 'string' && dl.startsWith('https://') ? dl : undefined;
  } catch {
    return undefined;
  }
}

/** Fills {owner} {name} {version}; undefined when a part is not a plain name or version. */
export function archiveUrl(template: string, packageName: string, version: string): string | undefined {
  const identity = parsePackageName(packageName);
  if (!identity || !VERSION_TEXT.test(version)) return undefined;
  return template
    .split('{owner}').join(identity.owner)
    .split('{name}').join(identity.name)
    .split('{version}').join(version);
}

/** The repository link may be opened only when it is an https URL. */
export function safeRepositoryUrl(text: string): string | undefined {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
