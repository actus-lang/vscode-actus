import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as https from 'node:https';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTUS_REPOSITORY_URL,
  normalizeVersion,
  parseActusVersionOutput,
  parseSha256Sums,
  releaseArchiveBaseName,
  releaseArchiveFileName,
  releaseDownloadUrl,
  resolveReleaseTarget,
} from './releaseTarget';

const MAX_REDIRECTS = 5;

export interface DownloadProgress {
  message: string;
  increment?: number;
}

export interface InstallToolchainOptions {
  installRoot: string;
  version?: string;
  platform?: NodeJS.Platform;
  arch?: string;
  repositoryUrl?: string;
  baseUrlOverride?: string;
  onProgress?: (progress: DownloadProgress) => void;
  signal?: AbortSignal;
}

export interface InstalledToolchain {
  version: string;
  binaryPath: string;
  binDir: string;
  installRoot: string;
}

export async function resolveLatestReleaseVersion(
  repositoryUrl = ACTUS_REPOSITORY_URL,
  signal?: AbortSignal,
): Promise<string> {
  const latestUrl = `${repositoryUrl.replace(/\/+$/, '')}/releases/latest`;
  const finalUrl = await resolveRedirectUrl(latestUrl, signal);
  const match = /\/tag\/v([^/?#]+)$/.exec(finalUrl);
  if (!match) {
    throw new Error(`Could not determine latest Actus release from ${finalUrl}`);
  }
  return normalizeVersion(match[1]);
}

export async function installActusToolchain(
  options: InstallToolchainOptions,
): Promise<InstalledToolchain> {
  const platform = options.platform ?? process.platform;
  const arch = options.arch ?? process.arch;
  const target = resolveReleaseTarget(platform, arch);
  if (!target) {
    throw new Error(
      `No prebuilt Actus release for ${platform} (${arch}). Releases cover Linux x86-64, macOS arm64, and Windows x86-64.`,
    );
  }
  checkAborted(options.signal);
  const requested = options.version?.trim();
  const version = !requested || requested === 'latest'
    ? await resolveLatestReleaseVersion(options.repositoryUrl, options.signal)
    : normalizeVersion(requested);

  const archiveBase = releaseArchiveBaseName(version, target);
  const archiveFile = releaseArchiveFileName(version, target);
  const sumsUrl = releaseDownloadUrl(version, 'SHA256SUMS', options.repositoryUrl, options.baseUrlOverride);
  const archiveUrl = releaseDownloadUrl(version, archiveFile, options.repositoryUrl, options.baseUrlOverride);

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'actus-vscode-install-'));
  const toolchainsDir = path.join(options.installRoot, 'toolchains');
  fs.mkdirSync(toolchainsDir, { recursive: true });
  const stagingDir = fs.mkdtempSync(path.join(toolchainsDir, '.install-'));

  try {
    options.onProgress?.({ message: `Fetching Actus v${version} checksums...` });
    const sumsPath = path.join(workDir, 'SHA256SUMS');
    await downloadFile(sumsUrl, sumsPath, undefined, options.signal);
    const expectedHash = parseSha256Sums(fs.readFileSync(sumsPath, 'utf8'), archiveFile);
    if (!expectedHash) {
      throw new Error(`SHA256SUMS does not contain an entry for ${archiveFile}`);
    }

    const archivePath = path.join(workDir, archiveFile);
    let lastPercent = 0;
    options.onProgress?.({ message: `Downloading Actus v${version} (${target.triple})...` });
    await downloadFile(
      archiveUrl,
      archivePath,
      (received, total) => {
        if (total > 0) {
          const percent = Math.min(80, Math.floor((received / total) * 80));
          const delta = percent - lastPercent;
          if (delta > 0) {
            lastPercent = percent;
            options.onProgress?.({
              message: `Downloading Actus v${version} (${Math.floor((received / total) * 100)}%)...`,
              increment: delta,
            });
          }
        }
      },
      options.signal,
    );

    checkAborted(options.signal);
    options.onProgress?.({ message: 'Verifying SHA-256 checksum...', increment: 5 });
    const actualHash = await computeFileSha256(archivePath);
    if (actualHash !== expectedHash) {
      throw new Error(`Checksum mismatch for ${archiveFile}: expected ${expectedHash}, got ${actualHash}`);
    }

    options.onProgress?.({ message: 'Extracting Actus toolchain...', increment: 10 });
    await extractArchive(archivePath, stagingDir, target.archiveExt, platform);

    const stagedToolchainDir = path.join(stagingDir, archiveBase);
    const stagedBinary = path.join(stagedToolchainDir, 'bin', target.binaryName);
    if (!fs.existsSync(stagedBinary)) {
      throw new Error(`Extracted archive is missing ${archiveBase}/bin/${target.binaryName}`);
    }
    if (platform !== 'win32') {
      fs.chmodSync(stagedBinary, 0o755);
    }

    options.onProgress?.({ message: 'Verifying installed compiler...', increment: 5 });
    const verifiedVersion = await verifyCompilerBinary(stagedBinary);

    const destinationDir = path.join(toolchainsDir, archiveBase);
    const currentLink = path.join(options.installRoot, 'current');
    if (fs.existsSync(destinationDir)) {
      removeLinkIfExists(currentLink);
      fs.rmSync(destinationDir, { recursive: true, force: true });
    }
    fs.renameSync(stagedToolchainDir, destinationDir);
    updateCurrentLink(currentLink, destinationDir, platform);

    const binDir = path.join(currentLink, 'bin');
    const binaryPath = path.join(binDir, target.binaryName);
    return {
      version: verifiedVersion ?? version,
      binaryPath,
      binDir,
      installRoot: options.installRoot,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export function verifyCompilerBinary(binaryPath: string): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const child = spawn(binaryPath, ['--version'], {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout?.on('data', data => {
      output += data.toString();
    });
    child.stderr?.on('data', data => {
      output += data.toString();
    });
    child.on('error', error => reject(new Error(`Failed to execute ${binaryPath}: ${error.message}`)));
    child.on('close', code => {
      if (code !== 0) {
        reject(new Error(`Compiler verification failed (exit ${code}): ${output.trim()}`));
        return;
      }
      resolve(parseActusVersionOutput(output));
    });
  });
}

function removeLinkIfExists(linkPath: string): void {
  try {
    const stat = fs.lstatSync(linkPath);
    if (stat.isSymbolicLink()) {
      fs.unlinkSync(linkPath);
    } else {
      fs.rmSync(linkPath, { recursive: true, force: true });
    }
  } catch {
    // Link does not exist yet.
  }
}

function updateCurrentLink(linkPath: string, destinationDir: string, platform: NodeJS.Platform): void {
  removeLinkIfExists(linkPath);
  if (platform === 'win32') {
    fs.symlinkSync(destinationDir, linkPath, 'junction');
  } else {
    const relativeTarget = path.relative(path.dirname(linkPath), destinationDir);
    fs.symlinkSync(relativeTarget, linkPath, 'dir');
  }
}

function extractArchive(
  archivePath: string,
  targetDir: string,
  archiveExt: '.tar.xz' | '.zip',
  platform: NodeJS.Platform,
): Promise<void> {
  if (archiveExt === '.tar.xz') {
    return runProcess('tar', ['-xJf', archivePath, '-C', targetDir]);
  }
  if (platform === 'win32') {
    const escapedArchive = archivePath.replace(/'/g, "''");
    const escapedTarget = targetDir.replace(/'/g, "''");
    return runProcess('powershell', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${escapedArchive}' -DestinationPath '${escapedTarget}' -Force`,
    ]);
  }
  return runProcess('unzip', ['-q', archivePath, '-d', targetDir]);
}

function runProcess(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr?.on('data', data => {
      stderr += data.toString();
    });
    child.on('error', error => reject(new Error(`Failed to run ${command}: ${error.message}`)));
    child.on('close', code => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited with code ${code}: ${stderr.trim()}`));
      }
    });
  });
}

function resolveRedirectUrl(url: string, signal?: AbortSignal, redirects = 0): Promise<string> {
  if (redirects > MAX_REDIRECTS) {
    return Promise.reject(new Error(`Too many redirects while resolving ${url}`));
  }
  checkAborted(signal);
  return new Promise((resolve, reject) => {
    const transport = url.startsWith('http://') ? http : https;
    const req = transport.request(url, { method: 'HEAD', headers: { 'User-Agent': 'vscode-actus' } }, res => {
      res.resume();
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        const nextUrl = new URL(res.headers.location, url).toString();
        resolve(resolveRedirectUrl(nextUrl, signal, redirects + 1));
        return;
      }
      if (status >= 200 && status < 300) {
        resolve(url);
        return;
      }
      reject(new Error(`HTTP ${status} while resolving ${url}`));
    });
    const onAbort = () => {
      req.destroy(new Error('Download canceled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    req.on('error', reject);
    req.end();
  });
}

function downloadFile(
  url: string,
  destinationPath: string,
  onProgress?: (received: number, total: number) => void,
  signal?: AbortSignal,
  redirects = 0,
): Promise<void> {
  if (url.startsWith('file://')) {
    const sourcePath = fileURLToPath(url);
    fs.copyFileSync(sourcePath, destinationPath);
    const size = fs.statSync(destinationPath).size;
    onProgress?.(size, size);
    return Promise.resolve();
  }
  if (redirects > MAX_REDIRECTS) {
    return Promise.reject(new Error(`Too many redirects while downloading ${url}`));
  }
  checkAborted(signal);
  return new Promise((resolve, reject) => {
    const transport = url.startsWith('http://') ? http : https;
    const req = transport.get(url, { headers: { 'User-Agent': 'vscode-actus' } }, res => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        resolve(downloadFile(nextUrl, destinationPath, onProgress, signal, redirects + 1));
        return;
      }
      if (status < 200 || status >= 300) {
        res.resume();
        reject(new Error(`HTTP ${status} while downloading ${url}`));
        return;
      }
      const total = Number(res.headers['content-length'] ?? 0);
      let received = 0;
      const fileStream = fs.createWriteStream(destinationPath);
      res.on('data', chunk => {
        received += chunk.length;
        onProgress?.(received, total);
      });
      res.pipe(fileStream);
      fileStream.on('finish', () => {
        fileStream.close(() => resolve());
      });
      fileStream.on('error', reject);
      res.on('error', reject);
    });
    const onAbort = () => {
      req.destroy(new Error('Download canceled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    req.on('error', reject);
  });
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('Toolchain installation canceled');
  }
}
