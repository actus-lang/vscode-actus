import * as path from 'node:path';
import * as vscode from 'vscode';

import { runActusCommand } from '../commands/commandExecution';
import { readActusConfiguration } from '../extensionConfiguration';
import { resolveWorkingActusCommand } from '../toolchain/toolchainManager';
import {
  buildActusTestArgs,
  colorizeActusTestOutput,
  discoverMetaTests,
  matchTestResult,
  parseActusTestOutput,
} from './testDiscovery';

interface TestMetadata {
  kind: 'file' | 'test';
  fileUri: vscode.Uri;
  testName?: string;
}

export class ActusTestController implements vscode.Disposable {
  private readonly controller: vscode.TestController;
  private readonly metadata = new WeakMap<vscode.TestItem, TestMetadata>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly context: vscode.ExtensionContext) {
    this.controller = vscode.tests.createTestController('actusTestController', 'Actus Tests');
    this.controller.refreshHandler = () => this.discoverWorkspaceTests();
    this.controller.resolveHandler = async item => {
      if (!item) {
        await this.discoverWorkspaceTests();
      }
    };
    this.controller.createRunProfile(
      'Run Actus Tests',
      vscode.TestRunProfileKind.Run,
      (request, token) => this.runTests(request, token),
      true,
    );

    const watcher = vscode.workspace.createFileSystemWatcher('**/*.act');
    this.disposables.push(
      this.controller,
      watcher,
      watcher.onDidCreate(uri => void this.refreshFile(uri)),
      watcher.onDidChange(uri => void this.refreshFile(uri)),
      watcher.onDidDelete(uri => this.controller.items.delete(uri.toString())),
      vscode.workspace.onDidChangeWorkspaceFolders(() => void this.discoverWorkspaceTests()),
      vscode.workspace.onDidOpenTextDocument(doc => {
        if (doc.languageId === 'actus' && doc.uri.scheme === 'file') {
          this.updateFileItems(doc.uri, doc.getText());
        }
      }),
      vscode.workspace.onDidChangeTextDocument(event => {
        if (event.document.languageId === 'actus' && event.document.uri.scheme === 'file') {
          this.updateFileItems(event.document.uri, event.document.getText());
        }
      }),
    );

    void this.discoverWorkspaceTests();
  }

  async discoverWorkspaceTests(): Promise<void> {
    const seen = new Set<string>();
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.languageId === 'actus' && doc.uri.scheme === 'file') {
        seen.add(doc.uri.toString());
        this.updateFileItems(doc.uri, doc.getText());
      }
    }
    const uris = await vscode.workspace.findFiles('**/*.act');
    for (const uri of uris) {
      const normalized = uri.fsPath.replace(/\\/g, '/');
      if (
        normalized.includes('/target/')
        || normalized.includes('/node_modules/')
        || normalized.includes('/.git/')
      ) {
        continue;
      }
      if (seen.has(uri.toString())) {
        continue;
      }
      await this.refreshFile(uri);
    }
  }

  private async refreshFile(uri: vscode.Uri): Promise<void> {
    try {
      const bytes = await vscode.workspace.fs.readFile(uri);
      const text = Buffer.from(bytes).toString('utf8');
      this.updateFileItems(uri, text);
    } catch {
      this.controller.items.delete(uri.toString());
    }
  }

  private updateFileItems(uri: vscode.Uri, text: string): void {
    const discovered = discoverMetaTests(text);
    const fileId = uri.toString();
    if (discovered.length === 0) {
      this.controller.items.delete(fileId);
      return;
    }
    const label = vscode.workspace.asRelativePath(uri, false);
    const fileItem = this.controller.createTestItem(fileId, label, uri);
    this.metadata.set(fileItem, { kind: 'file', fileUri: uri });

    for (const entry of discovered) {
      const testId = `${fileId}::${entry.name}`;
      const testItem = this.controller.createTestItem(testId, entry.name, uri);
      testItem.range = new vscode.Range(
        new vscode.Position(entry.line, entry.character),
        new vscode.Position(entry.line, entry.endCharacter),
      );
      this.metadata.set(testItem, { kind: 'test', fileUri: uri, testName: entry.name });
      fileItem.children.add(testItem);
    }
    this.controller.items.add(fileItem);
  }

  private async runTests(
    request: vscode.TestRunRequest,
    token: vscode.CancellationToken,
  ): Promise<void> {
    const run = this.controller.createTestRun(request);
    try {
      if (!vscode.workspace.isTrusted) {
        run.appendOutput('Actus tests require a trusted workspace.\r\n');
        return;
      }
      const queue = this.collectTargets(request);
      if (queue.length === 0) {
        return;
      }
      for (const item of queue) {
        run.enqueued(item);
      }

      const configuration = readActusConfiguration();
      const workspaceRoot = configuration.workspaceFolder?.uri.fsPath;
      const command = resolveWorkingActusCommand(this.context, configuration);

      // Group requested items by file so each file runs efficiently.
      const byFile = new Map<string, vscode.TestItem[]>();
      for (const item of queue) {
        const meta = this.metadata.get(item);
        if (!meta) continue;
        const key = meta.fileUri.fsPath;
        const list = byFile.get(key) ?? [];
        list.push(item);
        byFile.set(key, list);
      }

      for (const [filePath, items] of byFile.entries()) {
        if (token.isCancellationRequested) {
          break;
        }
        const cwd = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(filePath))?.uri.fsPath ?? workspaceRoot;
        const relFile = cwd ? path.relative(cwd, filePath) : filePath;
        const singleTest = items.length === 1 ? this.metadata.get(items[0])?.testName : undefined;
        const args = buildActusTestArgs({
          filePath: relFile,
          testName: singleTest,
          exact: Boolean(singleTest),
          profile: configuration.profile,
        });

        for (const item of items) {
          run.started(item);
        }
        run.appendOutput(`\x1b[36m$ ${command} ${args.join(' ')}\x1b[0m\r\n`);
        const result = await runActusCommand({
          command,
          args,
          cwd,
          onOutput: (_, chunk) => run.appendOutput(colorizeActusTestOutput(chunk)),
        });
        const parsed = parseActusTestOutput(`${result.stdout}\n${result.stderr}`);

        for (const item of items) {
          const name = this.metadata.get(item)?.testName;
          const outcome = name ? matchTestResult(parsed, relFile, name) : undefined;
          if (outcome) {
            if (outcome.passed) {
              run.passed(item, outcome.durationMs);
            } else {
              run.failed(item, new vscode.TestMessage(outcome.detail || 'Test failed'), outcome.durationMs);
            }
          } else if (result.exitCode === 0) {
            run.passed(item, result.durationMs);
          } else {
            const detail = (result.stderr || result.stdout).trim() || `actus test exited with code ${result.exitCode ?? 'unknown'}`;
            run.failed(item, new vscode.TestMessage(detail), result.durationMs);
          }
        }
      }
    } finally {
      run.end();
    }
  }

  private collectTargets(request: vscode.TestRunRequest): vscode.TestItem[] {
    const excluded = new Set(request.exclude ?? []);
    const collected: vscode.TestItem[] = [];
    const visit = (item: vscode.TestItem) => {
      if (excluded.has(item)) {
        return;
      }
      const meta = this.metadata.get(item);
      if (meta?.kind === 'test') {
        collected.push(item);
      } else {
        item.children.forEach(child => visit(child));
      }
    };
    if (request.include && request.include.length > 0) {
      for (const item of request.include) {
        visit(item);
      }
    } else {
      this.controller.items.forEach(item => visit(item));
    }
    return collected;
  }

  dispose(): void {
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
  }
}
