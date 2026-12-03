import * as path from 'node:path';

export const ACTUS_REPOSITORY_URL = 'https://github.com/actus-lang/actus';
export const ACTUS_WEBSITE_URL = 'https://actus-lang.org';

export interface ReleaseTarget {
  triple: string;
  archiveExt: '.tar.xz' | '.zip';
  binaryName: 'actus' | 'actus.exe';
}

export function resolveReleaseTarget(
  platform: NodeJS.Platform,
  arch: string,
): ReleaseTarget | undefined {
  if (platform === 'linux' && arch === 'x64') {
    return {
      triple: 'x86_64-unknown-linux-gnu',
      archiveExt: '.tar.xz',
      binaryName: 'actus',
    };
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return {
      triple: 'aarch64-apple-darwin',
      archiveExt: '.tar.xz',
      binaryName: 'actus',
    };
  }
  if (platform === 'win32' && arch === 'x64') {
    return {
      triple: 'x86_64-pc-windows-msvc',
      archiveExt: '.zip',
      binaryName: 'actus.exe',
    };
  }
  return undefined;
}

export function normalizeVersion(rawVersion: string): string {
  const cleaned = rawVersion.trim().replace(/^v/i, '');
  if (!cleaned || !/^[0-9A-Za-z.+-]+$/.test(cleaned)) {
    throw new Error(`Invalid Actus version: "${rawVersion}"`);
  }
  return cleaned;
}

export function releaseArchiveBaseName(version: string, target: ReleaseTarget): string {
  return `actus-${normalizeVersion(version)}-${target.triple}`;
}

export function releaseArchiveFileName(version: string, target: ReleaseTarget): string {
  return `${releaseArchiveBaseName(version, target)}${target.archiveExt}`;
}

export function releaseDownloadUrl(
  version: string,
  fileName: string,
  repositoryUrl = ACTUS_REPOSITORY_URL,
  baseUrlOverride?: string,
): string {
  if (baseUrlOverride) {
    return `${baseUrlOverride.replace(/\/+$/, '')}/${fileName}`;
  }
  const normalized = normalizeVersion(version);
  return `${repositoryUrl.replace(/\/+$/, '')}/releases/download/v${normalized}/${fileName}`;
}

export function parseSha256Sums(content: string, fileName: string): string | undefined {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line);
    if (!match) {
      continue;
    }
    if (match[2].trim() === fileName) {
      return match[1].toLowerCase();
    }
  }
  return undefined;
}

export function parseActusVersionOutput(output: string): string | undefined {
  const match = /\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)\b/.exec(output);
  return match ? match[1] : undefined;
}

export function compareVersions(left: string, right: string): number {
  const a = parseSemverCore(left);
  const b = parseSemverCore(right);
  if (!a || !b) {
    return left.localeCompare(right);
  }
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) {
      return a[i] - b[i];
    }
  }
  return 0;
}

function parseSemverCore(version: string): [number, number, number] | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!match) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function defaultActusHome(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  homeDirectory: string | undefined,
): string | undefined {
  if (env.ACTUS_HOME && env.ACTUS_HOME.trim()) {
    return env.ACTUS_HOME.trim();
  }
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA?.trim()
      || (homeDirectory ? path.join(homeDirectory, 'AppData', 'Local') : undefined);
    return localAppData ? path.join(localAppData, 'Actus') : undefined;
  }
  return homeDirectory ? path.join(homeDirectory, '.actus') : undefined;
}

export function currentToolchainBinary(installRoot: string, platform: NodeJS.Platform): string {
  const binary = platform === 'win32' ? 'actus.exe' : 'actus';
  return path.join(installRoot, 'current', 'bin', binary);
}

export function manualInstallCommand(platform: NodeJS.Platform): string {
  if (platform === 'win32') {
    return `irm ${ACTUS_WEBSITE_URL}/install.ps1 | iex`;
  }
  return `curl -fsSL ${ACTUS_WEBSITE_URL}/install.sh | sh`;
}
