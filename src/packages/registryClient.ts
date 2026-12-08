import { CatalogPackage, parseCatalog } from './catalogModel';
import { archiveUrl, configUrl, parseDownloadTemplate, searchUrl } from './registryUrlModel';
import { extractReadme, ReadmeText } from './tarReadmeModel';

const CATALOG_LIMIT_BYTES = 8 * 1024 * 1024;
const ARCHIVE_LIMIT_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

async function fetchBytes(url: string, limit: number): Promise<Buffer> {
  if (!url.startsWith('https://')) throw new Error(`Refusing a non-https URL: ${url}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`${url} answered ${response.status}`);
  const chunks: Buffer[] = [];
  let total = 0;
  const reader = response.body.getReader();
  while (total < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
    total += value.length;
  }
  await reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).subarray(0, limit);
}

/** Reads `search.json`; the error text is ready to show to the person. */
export async function fetchCatalog(baseUrl: string): Promise<CatalogPackage[]> {
  let body: Buffer;
  try {
    body = await fetchBytes(searchUrl(baseUrl), CATALOG_LIMIT_BYTES);
  } catch (error) {
    throw new Error(`The package catalog could not be reached (${error instanceof Error ? error.message : String(error)}). Check the network and refresh.`);
  }
  const parsed = parseCatalog(body.toString('utf8'));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.packages;
}

/** The README of one version, read from its archive; undefined when the archive has none. */
export async function fetchReadme(baseUrl: string, packageName: string, version: string): Promise<ReadmeText | undefined> {
  const config = await fetchBytes(configUrl(baseUrl), 64 * 1024);
  const template = parseDownloadTemplate(config.toString('utf8'));
  const url = template ? archiveUrl(template, packageName, version) : undefined;
  if (!url) throw new Error('The registry does not say where archives are.');
  return extractReadme(await fetchBytes(url, ARCHIVE_LIMIT_BYTES));
}
