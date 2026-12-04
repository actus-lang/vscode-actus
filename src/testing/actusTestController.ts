import * as path from 'node:path';
import * as vscode from 'vscode';

import { runActusCommand } from '../commands/commandExecution';
import { readActusConfiguration } from '../extensionConfiguration';
import { resolveWorkingActusCommand } from '../toolchain/toolchainManager';
import {
  classifyTestOutcome,
  colorizeActusTestOutput,
  discoverMetaTests,
  findActusProjectRoot,
  parseActusTestOutput,
  planTestRuns,
} from './testDiscovery';

interface TestMetadata {
  kind: 'project' | 'file' | 'test';
  fileUri: vscode.Uri;
  projectRoot: string;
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
      watcher.onDidDelete(uri => this.removeFileItem(uri)),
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
      this.removeFileItem(uri);
    }
  }

  private removeFileItem(uri: vscode.Uri): void {
    const fileId = uri.toString();
    this.controller.items.forEach(projectItem => {
      if (projectItem.children.get(fileId)) {
        projectItem.children.delete(fileId);
        if (projectItem.children.size === 0) {
          this.controller.items.delete(projectItem.id);
        }
      }
    });
    this.controller.items.delete(fileId);
  }

  private updateFileItems(uri: vscode.Uri, text: string): void {
    const discovered = discoverMetaTests(text);
    const fileId = uri.toString();
    if (discovered.length === 0) {
      this.removeFileItem(uri);
      return;
    }
    const workspaceRoot = vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath;
    const projectRoot = findActusProjectRoot(uri.fsPath, workspaceRoot);
    const projectId = `project:${projectRoot}`;
    let projectItem = this.controller.items.get(projectId);
    if (!projectItem) {
      const projectLabel = workspaceRoot && path.resolve(projectRoot) !== path.resolve(workspaceRoot)
        ? path.relative(workspaceRoot, projectRoot).replace(/\\/g, '/')
        : path.basename(projectRoot);
      projectItem = this.controller.createTestItem(projectId, projectLabel, vscode.Uri.file(projectRoot));
      this.metadata.set(projectItem, { kind: 'project', fileUri: vscode.Uri.file(projectRoot), projectRoot });
      this.controller.items.add(projectItem);
    }

    const relLabel = path.relative(projectRoot, uri.fsPath).replace(/\\/g, '/');
    const fileItem = this.controller.createTestItem(fileId, relLabel, uri);
    this.metadata.set(fileItem, { kind: 'file', fileUri: uri, projectRoot });

    for (const entry of discovered) {
      const testId = `${fileId}::${entry.name}`;
      const testItem = this.controller.createTestItem(testId, entry.name, uri);
      testItem.range = new vscode.Range(
        new vscode.Position(entry.line, entry.character),
        new vscode.Position(entry.line, entry.endCharacter),
      );
      this.metadata.set(testItem, { kind: 'test', fileUri: uri, projectRoot, testName: entry.name });
      fileItem.children.add(testItem);
    }
    projectItem.children.add(fileItem);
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

      const targets = queue
        .map(item => {
          const meta = this.metadata.get(item);
          if (!meta || !meta.testName) {
            return undefined;
          }
          return {
            item,
            filePath: meta.fileUri.fsPath,
            testName: meta.testName,
            projectRoot: meta.projectRoot,
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

      const plans = planTestRuns(targets, {
        profile: configuration.profile,
        workspaceRoot,
      });

      for (const plan of plans) {
        if (token.isCancellationRequested) {
          break;
        }
        for (const target of plan.targets) {
          run.started(target.item);
        }
        run.appendOutput(`\x1b[36m[${plan.cwd}] $ ${command} ${plan.args.join(' ')}\x1b[0m\r\n`);
        const result = await runActusCommand({
          command,
          args: plan.args,
          cwd: plan.cwd,
          onOutput: (_, chunk) => run.appendOutput(colorizeActusTestOutput(chunk)),
        });
        const combinedOutput = `${result.stdout}\n${result.stderr}`;
        const parsed = parseActusTestOutput(combinedOutput);

        for (const target of plan.targets) {
          const outcome = classifyTestOutcome(
            parsed,
            { relFilePath: target.relFilePath, testName: target.testName },
            {
              command,
              args: plan.args,
              cwd: plan.cwd,
              exitCode: result.exitCode,
              output: combinedOutput,
            },
          );
          if (outcome.status === 'passed') {
            run.passed(target.item, outcome.durationMs);
          } else if (outcome.status === 'failed') {
            run.failed(target.item, new vscode.TestMessage(outcome.message || 'Test failed'), outcome.durationMs);
          } else {
            run.errored(target.item, new vscode.TestMessage(outcome.message || 'Test did not run'), outcome.durationMs);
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
