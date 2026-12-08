import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';

import { renderPackageDetails } from '../ui/packages-panel/packageDetailsView';

export const PACKAGE_DETAILS_VIEW_TYPE = 'actus.packageDetails';

/** One editor tab per package: opening the same package again reveals its tab. */
export class PackageDetailsPanels implements vscode.Disposable {
  private readonly panels = new Map<string, vscode.WebviewPanel>();

  constructor(
    private readonly onMessage: (name: string, message: unknown) => void,
  ) {}

  /** Returns true when a new tab was opened (its page will ask for the state). */
  open(name: string): boolean {
    const existing = this.panels.get(name);
    if (existing) {
      existing.reveal(existing.viewColumn);
      return false;
    }
    const panel = vscode.window.createWebviewPanel(
      PACKAGE_DETAILS_VIEW_TYPE,
      name,
      vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.Active,
      { enableScripts: true, localResourceRoots: [] },
    );
    panel.webview.html = renderPackageDetails({ nonce: randomBytes(16).toString('hex') });
    panel.webview.onDidReceiveMessage(message => this.onMessage(name, message));
    panel.onDidDispose(() => this.panels.delete(name));
    this.panels.set(name, panel);
    return true;
  }

  names(): string[] {
    return [...this.panels.keys()];
  }

  post(name: string, state: unknown): void {
    void this.panels.get(name)?.webview.postMessage(state);
  }

  dispose(): void {
    for (const panel of [...this.panels.values()]) panel.dispose();
    this.panels.clear();
  }
}
