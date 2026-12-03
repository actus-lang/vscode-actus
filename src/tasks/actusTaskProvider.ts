import * as vscode from 'vscode';

import { resolveActusCommand } from '../actusCommand';
import { readActusConfiguration } from '../extensionConfiguration';
import { buildResolutionContext } from '../toolchain/toolchainManager';
import {
  ACTUS_TASK_TYPE,
  buildActusTaskArgs,
  DEFAULT_ACTUS_TASKS,
  isSupportedActusTaskCommand,
  type ActusTaskDefinitionData,
} from './taskDefinitions';

export class ActusTaskProvider implements vscode.TaskProvider {
  constructor(private readonly context: vscode.ExtensionContext) {}

  provideTasks(): vscode.Task[] {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      return [];
    }
    const tasks: vscode.Task[] = [];
    for (const folder of folders) {
      for (const spec of DEFAULT_ACTUS_TASKS) {
        tasks.push(this.createTask(spec.label, spec.definition, folder, spec.group));
      }
    }
    return tasks;
  }

  resolveTask(task: vscode.Task): vscode.Task | undefined {
    const def = task.definition as Partial<ActusTaskDefinitionData>;
    if (def.type !== ACTUS_TASK_TYPE || !isSupportedActusTaskCommand(def.command)) {
      return undefined;
    }
    const scope = task.scope && typeof task.scope !== 'number'
      ? task.scope
      : vscode.workspace.workspaceFolders?.[0];
    if (!scope) {
      return undefined;
    }
    const normalized: ActusTaskDefinitionData = {
      type: ACTUS_TASK_TYPE,
      command: def.command,
      strict: def.strict,
      format: def.format,
      args: def.args,
    };
    return this.createTask(task.name || normalized.command, normalized, scope);
  }

  private createTask(
    label: string,
    definition: ActusTaskDefinitionData,
    folder: vscode.WorkspaceFolder,
    group?: 'build' | 'test',
  ): vscode.Task {
    const configuration = readActusConfiguration();
    const command = resolveActusCommand({
      ...buildResolutionContext(this.context, configuration),
      workspaceRoot: folder.uri.fsPath,
    });
    const args = buildActusTaskArgs(definition);
    const execution = new vscode.ProcessExecution(command, args, {
      cwd: folder.uri.fsPath,
    });
    const task = new vscode.Task(
      definition,
      folder,
      label,
      'actus',
      execution,
      '$actus',
    );
    if (group === 'build') {
      task.group = vscode.TaskGroup.Build;
    } else if (group === 'test') {
      task.group = vscode.TaskGroup.Test;
    }
    return task;
  }
}
