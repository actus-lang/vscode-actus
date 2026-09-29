import * as fs from 'node:fs';
import * as path from 'node:path';

export interface CommandResolutionContext {
  configuredPath: string;
  workspaceRoot?: string;
  extensionPath: string;
  homeDirectory?: string;
  platform: NodeJS.Platform;
}

export function resolveActusCommand(context: CommandResolutionContext): string {
  if (context.configuredPath !== 'actus') {
    return context.configuredPath;
  }
  const candidates = [
    context.workspaceRoot &&
      path.join(context.workspaceRoot, 'target', 'debug', executableName(context.platform)),
    path.join(context.extensionPath, '..', 'actus', 'target', 'debug', executableName(context.platform)),
    cargoInstalledExecutable(context.homeDirectory, context.platform),
  ].filter((candidate): candidate is string => Boolean(candidate));
  return candidates.find(candidate => fs.existsSync(candidate)) ?? context.configuredPath;
}

export function executableName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'actus.exe' : 'actus';
}

function cargoInstalledExecutable(homeDirectory: string | undefined, platform: NodeJS.Platform): string | undefined {
  return homeDirectory && path.join(homeDirectory, '.cargo', 'bin', executableName(platform));
}
