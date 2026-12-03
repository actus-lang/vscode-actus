import * as fs from 'node:fs';
import * as path from 'node:path';

import { currentToolchainBinary } from './toolchain/releaseTarget';

export interface CommandResolutionContext {
  configuredPath: string;
  workspaceRoot?: string;
  extensionPath: string;
  homeDirectory?: string;
  actusHome?: string;
  managedStorageRoot?: string;
  envPath?: string;
  platform: NodeJS.Platform;
}

export function resolveActusCommand(context: CommandResolutionContext): string {
  if (context.configuredPath !== 'actus') {
    return context.configuredPath;
  }
  const binary = executableName(context.platform);
  const candidates = [
    context.workspaceRoot &&
      path.join(context.workspaceRoot, 'target', 'debug', binary),
    path.join(context.extensionPath, '..', 'actus', 'target', 'debug', binary),
    findInPath(context.envPath, context.platform),
    context.actusHome && currentToolchainBinary(context.actusHome, context.platform),
    context.managedStorageRoot && currentToolchainBinary(context.managedStorageRoot, context.platform),
    cargoInstalledExecutable(context.homeDirectory, context.platform),
  ].filter((candidate): candidate is string => Boolean(candidate));
  return candidates.find(candidate => fs.existsSync(candidate)) ?? context.configuredPath;
}

export function isActusCommandAvailable(
  command: string,
  envPath: string | undefined,
  platform: NodeJS.Platform,
): boolean {
  if (path.isAbsolute(command) || command.includes(path.sep) || command.includes('/')) {
    return fs.existsSync(command);
  }
  return Boolean(findInPath(envPath, platform, command));
}

export function findInPath(
  envPath: string | undefined,
  platform: NodeJS.Platform,
  commandName?: string,
): string | undefined {
  if (!envPath) {
    return undefined;
  }
  const binary = commandName
    ? (platform === 'win32' && !commandName.toLowerCase().endsWith('.exe')
      ? `${commandName}.exe`
      : commandName)
    : executableName(platform);
  const separator = platform === 'win32' ? ';' : ':';
  for (const entry of envPath.split(separator)) {
    const trimmed = entry.trim();
    if (!trimmed) {
      continue;
    }
    const candidate = path.join(trimmed, binary);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export function executableName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'actus.exe' : 'actus';
}

function cargoInstalledExecutable(
  homeDirectory: string | undefined,
  platform: NodeJS.Platform,
): string | undefined {
  return homeDirectory && path.join(homeDirectory, '.cargo', 'bin', executableName(platform));
}
