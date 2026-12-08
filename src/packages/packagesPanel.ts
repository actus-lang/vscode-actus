import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import * as path from 'node:path';
import * as vscode from 'vscode';

import { readActusConfiguration } from '../extensionConfiguration';
import { renderPackagesPanel } from '../ui/packages-panel/packagesView';
import { addPackageToProject } from './addPackage';
import { CatalogPackage, findPackage } from './catalogModel';
import { dependencyPackages, isPackageOfProject } from './manifestModel';
import { PackageDetailsPanels } from './packageDetailsPanels';
import { buildDetailState, buildListState, ReadmeState } from './packagesStateModel';
import { fetchCatalog, fetchReadme } from './registryClient';
import { DEFAULT_REGISTRY_URL, safeRepositoryUrl } from './registryUrlModel';

export const PACKAGES_VIEW_ID = 'actus.packages';

/** The Packages list in the sidebar; a package's details open in an editor tab. */
export class ActusPackagesPanel implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private catalog: CatalogPackage[] | undefined;
  private loading = false;
  private error: string | undefined;
  private query = '';
  private readmes = new Map<string, ReadmeState>();
  private added = new Set<string>();
  private manifest = '';
  private busy = false;
  private hasProject = false;
  private readonly details = new PackageDetailsPanels((name, message) => void this.handleDetailsMessage(name, message));

  constructor(
    private readonly compilerCommand: () => string,
    private readonly output: vscode.OutputChannel,
    private readonly onAdded: () => void,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.html = renderPackagesPanel({ cspSource: view.webview.cspSource, nonce: randomBytes(16).toString('hex') });
    view.webview.onDidReceiveMessage(message => void this.handleMessage(message));
    const watcher = vscode.workspace.createFileSystemWatcher('**/Actus.toml');
    const refresh = () => void this.refreshAdded();
    watcher.onDidChange(refresh);
    watcher.onDidCreate(refresh);
    watcher.onDidDelete(refresh);
    view.onDidDispose(() => {
      watcher.dispose();
      this.view = undefined;
    });
  }

  dispose(): void {
    this.view = undefined;
    this.details.dispose();
  }

  /** Re-reads the manifest of the open project to refresh the "added" marks. */
  async refreshAdded(): Promise<void> {
    const folder = readActusConfiguration().workspaceFolder;
    this.added = new Set<string>();
    this.manifest = '';
    this.hasProject = false;
    if (folder) {
      try {
        this.manifest = await readFile(path.join(folder.uri.fsPath, 'Actus.toml'), 'utf8');
        this.added = dependencyPackages(this.manifest);
        this.hasProject = true;
      } catch {
        this.manifest = '';
      }
    }
    this.post();
  }

  private async handleMessage(message: unknown): Promise<void> {
    if (!message || typeof message !== 'object') return;
    const body = message as { type?: unknown; query?: unknown; name?: unknown };
    const name = typeof body.name === 'string' ? body.name : '';
    if (body.type === 'ready') await this.ensureCatalog(false);
    else if (body.type === 'refresh') await this.ensureCatalog(true);
    else if (body.type === 'search' && typeof body.query === 'string') {
      this.query = body.query;
      this.post();
    } else if (body.type === 'select') await this.select(name);
  }

  private async handleDetailsMessage(name: string, message: unknown): Promise<void> {
    const type = message && typeof message === 'object' ? (message as { type?: unknown }).type : undefined;
    if (type === 'ready') {
      this.postDetail(name);
      await this.loadReadme(name);
    } else if (type === 'add') await this.add(name);
    else if (type === 'openRepository') await this.openRepository(name);
    else if (type === 'openLink') {
      const url = (message as { url?: unknown }).url;
      // The same rule as the Repository link: only an https URL is opened.
      const safe = typeof url === 'string' ? safeRepositoryUrl(url) : undefined;
      if (safe) await vscode.env.openExternal(vscode.Uri.parse(safe));
    }
  }

  private async ensureCatalog(force: boolean): Promise<void> {
    if (this.catalog && !force) {
      await this.refreshAdded();
      return;
    }
    this.loading = true;
    this.post();
    try {
      this.catalog = await fetchCatalog(DEFAULT_REGISTRY_URL);
      this.error = undefined;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    }
    this.loading = false;
    await this.refreshAdded();
  }

  private async select(name: string): Promise<void> {
    if (!this.catalog || !findPackage(this.catalog, name)) return;
    if (!this.details.open(name)) this.postDetail(name);
  }

  private async loadReadme(name: string): Promise<void> {
    const entry = this.catalog && findPackage(this.catalog, name);
    if (!entry || this.readmes.has(name)) return;
    this.readmes.set(name, { kind: 'loading' });
    this.postDetail(name);
    try {
      const readme = await fetchReadme(DEFAULT_REGISTRY_URL, entry.name, entry.version);
      this.readmes.set(name, readme ? { kind: 'ready', readme } : { kind: 'missing' });
    } catch (error) {
      this.readmes.set(name, { kind: 'failed', reason: error instanceof Error ? error.message : String(error) });
    }
    this.postDetail(name);
  }

  private async add(name: string): Promise<void> {
    const entry = this.catalog && findPackage(this.catalog, name);
    const folder = readActusConfiguration().workspaceFolder;
    if (!entry || !folder || !this.hasProject || !vscode.workspace.isTrusted || this.busy) return;
    if (this.added.has(name) || isPackageOfProject(this.manifest, name)) return;
    this.busy = true;
    this.post();
    try {
      await addPackageToProject(entry, folder, this.compilerCommand(), this.output);
    } finally {
      this.busy = false;
      await this.refreshAdded();
      this.onAdded();
    }
  }

  private async openRepository(name: string): Promise<void> {
    const entry = this.catalog && findPackage(this.catalog, name);
    const url = entry && safeRepositoryUrl(entry.repository);
    if (url) await vscode.env.openExternal(vscode.Uri.parse(url));
  }

  private postDetail(name: string): void {
    const entry = this.catalog && findPackage(this.catalog, name);
    if (!entry) return;
    this.details.post(name, buildDetailState(entry, {
      added: this.added,
      readme: this.readmes.get(name),
      trustedProject: vscode.workspace.isTrusted && this.hasProject,
      ownPackage: isPackageOfProject(this.manifest, name),
      busy: this.busy,
    }));
  }

  /** Posts the list and the state of every open details tab. */
  private post(): void {
    void this.view?.webview.postMessage(buildListState({
      catalog: this.catalog,
      loading: this.loading,
      error: this.error,
      query: this.query,
      added: this.added,
    }));
    for (const name of this.details.names()) this.postDetail(name);
  }
}
