import * as path from 'node:path';
import * as vscode from 'vscode';

import {
  isActusCommandAvailable,
  resolveActusCommand,
  type CommandResolutionContext,
} from '../actusCommand';
import { ActusExtensionConfiguration } from '../extensionConfiguration';
import {
  installActusToolchain,
  resolveLatestReleaseVersion,
  verifyCompilerBinary,
} from './downloader';
import {
  ACTUS_WEBSITE_URL,
  compareVersions,
  defaultActusHome,
  manualInstallCommand,
} from './releaseTarget';

export interface ToolchainResolution {
  command: string;
  available: boolean;
  installedNow: boolean;
}

export function managedInstallRoot(
  context: vscode.ExtensionContext,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const homeDirectory = env.HOME ?? env.USERPROFILE;
  const standardHome = defaultActusHome(platform, env, homeDirectory);
  if (standardHome) {
    return standardHome;
  }
  return path.join(context.globalStorageUri.fsPath, 'toolchain');
}

export function buildResolutionContext(
  context: vscode.ExtensionContext,
  configuration: ActusExtensionConfiguration,
): CommandResolutionContext {
  const homeDirectory = process.env.HOME ?? process.env.USERPROFILE;
  return {
    configuredPath: configuration.compilerPath,
    workspaceRoot: configuration.workspaceFolder?.uri.fsPath,
    extensionPath: context.extensionPath,
    homeDirectory,
    actusHome: defaultActusHome(process.platform, process.env, homeDirectory),
    managedStorageRoot: path.join(context.globalStorageUri.fsPath, 'toolchain'),
    envPath: process.env.PATH,
    platform: process.platform,
  };
}

export function syncTerminalPath(
  context: vscode.ExtensionContext,
  commandPath: string,
  enabled: boolean,
): void {
  if (!enabled) {
    context.environmentVariableCollection.delete('PATH');
    return;
  }
  if (!path.isAbsolute(commandPath)) {
    return;
  }
  const binDir = path.dirname(commandPath);
  const separator = process.platform === 'win32' ? ';' : ':';
  context.environmentVariableCollection.prepend('PATH', `${binDir}${separator}`);
}

export function resolveWorkingActusCommand(
  context: vscode.ExtensionContext,
  configuration: ActusExtensionConfiguration,
  output?: vscode.OutputChannel,
): string {
  const resolutionContext = buildResolutionContext(context, configuration);
  const direct = resolveActusCommand(resolutionContext);
  if (isActusCommandAvailable(direct, process.env.PATH, process.platform)) {
    return direct;
  }
  if (configuration.compilerPath !== 'actus') {
    const fallback = resolveActusCommand({ ...resolutionContext, configuredPath: 'actus' });
    if (isActusCommandAvailable(fallback, process.env.PATH, process.platform)) {
      output?.appendLine(
        `Configured actus.lsp.path "${configuration.compilerPath}" was not found; falling back to "${fallback}".`,
      );
      return fallback;
    }
  }
  return direct;
}

export async function ensureActusToolchain(
  context: vscode.ExtensionContext,
  configuration: ActusExtensionConfiguration,
  output: vscode.OutputChannel,
): Promise<ToolchainResolution> {
  const resolved = resolveWorkingActusCommand(context, configuration, output);
  if (isActusCommandAvailable(resolved, process.env.PATH, process.platform)) {
    syncTerminalPath(context, resolved, configuration.toolchain.addToTerminalPath);
    return { command: resolved, available: true, installedNow: false };
  }
  if (configuration.compilerPath !== 'actus') {
    output.appendLine(`Configured actus.lsp.path was not found: ${configuration.compilerPath}`);
    return { command: resolved, available: false, installedNow: false };
  }
  const mode = configuration.toolchain.autoDownload;
  if (mode === 'off') {
    output.appendLine('Actus compiler not found and actus.toolchain.autoDownload is off.');
    return { command: resolved, available: false, installedNow: false };
  }
  if (mode === 'prompt') {
    const choice = await vscode.window.showInformationMessage(
      'Actus compiler was not found on this machine. Install the latest Actus toolchain automatically?',
      'Install Actus',
      'Manual Install',
      'Not Now',
    );
    if (choice === 'Manual Install') {
      await showManualInstallGuide();
      return { command: resolved, available: false, installedNow: false };
    }
    if (choice !== 'Install Actus') {
      return { command: resolved, available: false, installedNow: false };
    }
  }
  const installed = await runGuidedToolchainInstall(context, configuration, output);
  if (!installed) {
    return { command: resolved, available: false, installedNow: false };
  }
  syncTerminalPath(context, installed, configuration.toolchain.addToTerminalPath);
  return { command: installed, available: true, installedNow: true };
}

export async function runGuidedToolchainInstall(
  context: vscode.ExtensionContext,
  configuration: ActusExtensionConfiguration,
  output: vscode.OutputChannel,
): Promise<string | undefined> {
  const installRoot = managedInstallRoot(context);
  output.appendLine(`Installing Actus toolchain into ${installRoot}...`);
  try {
    const result = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Actus Toolchain',
        cancellable: true,
      },
      async (progress, token) => {
        const controller = new AbortController();
        token.onCancellationRequested(() => controller.abort());
        return installActusToolchain({
          installRoot,
          version: configuration.toolchain.version,
          signal: controller.signal,
          onProgress: update => {
            progress.report({
              message: update.message,
              increment: update.increment,
            });
          },
        });
      },
    );
    output.appendLine(`Installed Actus v${result.version} at ${result.binaryPath}`);
    syncTerminalPath(context, result.binaryPath, configuration.toolchain.addToTerminalPath);
    void vscode.window.showInformationMessage(
      `Actus v${result.version} installed and ready.`,
    );
    return result.binaryPath;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    output.appendLine(`Actus toolchain installation failed: ${message}`);
    const choice = await vscode.window.showErrorMessage(
      `Failed to install Actus toolchain: ${message}`,
      'Manual Install',
    );
    if (choice === 'Manual Install') {
      await showManualInstallGuide();
    }
    return undefined;
  }
}

export async function checkActusToolchainVersion(
  context: vscode.ExtensionContext,
  configuration: ActusExtensionConfiguration,
  output: vscode.OutputChannel,
  onUpdated: () => void,
): Promise<void> {
  const resolved = resolveActusCommand(buildResolutionContext(context, configuration));
  if (!isActusCommandAvailable(resolved, process.env.PATH, process.platform)) {
    const choice = await vscode.window.showWarningMessage(
      'Actus compiler is not installed yet.',
      'Install Actus',
    );
    if (choice === 'Install Actus') {
      const installed = await runGuidedToolchainInstall(context, configuration, output);
      if (installed) {
        onUpdated();
      }
    }
    return;
  }
  try {
    const localVersion = await verifyCompilerBinary(resolved);
    const latestVersion = await resolveLatestReleaseVersion();
    if (!localVersion) {
      void vscode.window.showInformationMessage(`Actus found at ${resolved} (latest release: v${latestVersion}).`);
      return;
    }
    if (compareVersions(localVersion, latestVersion) < 0) {
      const choice = await vscode.window.showInformationMessage(
        `Actus v${localVersion} is installed; v${latestVersion} is available.`,
        'Update Now',
      );
      if (choice === 'Update Now') {
        const installed = await runGuidedToolchainInstall(context, configuration, output);
        if (installed) {
          onUpdated();
        }
      }
      return;
    }
    void vscode.window.showInformationMessage(`Actus v${localVersion} is up to date (${resolved}).`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    output.appendLine(`Toolchain version check failed: ${message}`);
    void vscode.window.showErrorMessage(`Could not check Actus version: ${message}`);
  }
}

async function showManualInstallGuide(): Promise<void> {
  const command = manualInstallCommand(process.platform);
  const action = await vscode.window.showInformationMessage(
    `Install Actus manually by running:\n${command}`,
    'Copy Command',
    'Open actus-lang.org',
  );
  if (action === 'Copy Command') {
    await vscode.env.clipboard.writeText(command);
  } else if (action === 'Open actus-lang.org') {
    await vscode.env.openExternal(vscode.Uri.parse(ACTUS_WEBSITE_URL));
  }
}
