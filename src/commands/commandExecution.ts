import { spawn } from 'node:child_process';
import * as path from 'node:path';

export interface ActusDiagnostic {
  filePath: string;
  line: number;
  column: number;
  code: string;
  message: string;
}

export interface ActusCommandResult {
  command: string;
  args: string[];
  exitCode: number | undefined;
  stdout: string;
  stderr: string;
  diagnostics: ActusDiagnostic[];
  durationMs: number;
}

export interface ActusCommandExecution {
  command: string;
  args: string[];
  cwd?: string;
  onOutput?: (stream: 'stdout' | 'stderr', chunk: string) => void;
}

export function runActusCommand(execution: ActusCommandExecution): Promise<ActusCommandResult> {
  const startedAt = Date.now();
  return new Promise(resolve => {
    const child = spawn(execution.command, execution.args, {
      cwd: execution.cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', data => {
      const chunk = data.toString();
      stdout += chunk;
      execution.onOutput?.('stdout', chunk);
    });
    child.stderr?.on('data', data => {
      const chunk = data.toString();
      stderr += chunk;
      execution.onOutput?.('stderr', chunk);
    });
    child.on('error', error => {
      stderr += error.message;
      execution.onOutput?.('stderr', error.message);
      resolve(createResult(execution, undefined, stdout, stderr, startedAt));
    });
    child.on('close', exitCode => {
      resolve(createResult(execution, exitCode ?? undefined, stdout, stderr, startedAt));
    });
  });
}

function createResult(
  execution: ActusCommandExecution,
  exitCode: number | undefined,
  stdout: string,
  stderr: string,
  startedAt: number,
): ActusCommandResult {
  return {
    command: execution.command,
    args: execution.args,
    exitCode,
    stdout,
    stderr,
    diagnostics: parseActusDiagnostics(`${stdout}${stderr}`, execution.cwd),
    durationMs: Date.now() - startedAt,
  };
}

export function parseActusDiagnostics(output: string, cwd?: string): ActusDiagnostic[] {
  const diagnostics: ActusDiagnostic[] = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^(.*): error\[(E\d{4})\] at (\d+):(\d+): (.*)$/.exec(line.trim());
    if (!match) continue;
    diagnostics.push({
      filePath: path.resolve(cwd ?? process.cwd(), match[1]),
      code: match[2],
      line: Number(match[3]),
      column: Number(match[4]),
      message: match[5],
    });
  }
  return diagnostics;
}
