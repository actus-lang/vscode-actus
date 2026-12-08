/** The state of the Packages list and of a package details page, built from plain data. No `vscode` import. */

import { CatalogPackage, effectsText, otherVersions, searchPackages } from './catalogModel';
import { MarkdownBlock, parseMarkdown } from './markdownModel';
import { safeRepositoryUrl } from './registryUrlModel';
import { ReadmeText } from './tarReadmeModel';

export type ReadmeState =
  | { kind: 'loading' }
  | { kind: 'failed'; reason: string }
  | { kind: 'missing' }
  | { kind: 'ready'; readme: ReadmeText };

export interface PackagesListInput {
  catalog: CatalogPackage[] | undefined;
  loading: boolean;
  error: string | undefined;
  query: string;
  added: Set<string>;
}

export interface PackagesListState {
  type: 'state';
  query: string;
  loading: boolean;
  message: string;
  results: { name: string; version: string; description: string; added: boolean }[];
}

function listMessage(input: PackagesListInput, shown: number): string {
  if (input.loading) return 'Loading the package catalog...';
  if (input.error) return input.error;
  if (!input.catalog) return '';
  if (shown === 0) return input.query.trim() ? 'No package matches.' : 'The catalog has no packages.';
  return `${shown} package${shown === 1 ? '' : 's'}`;
}

export function buildListState(input: PackagesListInput): PackagesListState {
  const results = input.catalog ? searchPackages(input.catalog, input.query) : [];
  return {
    type: 'state',
    query: input.query,
    loading: input.loading,
    message: listMessage(input, results.length),
    results: results.map(entry => ({
      name: entry.name,
      version: entry.version,
      description: entry.description,
      added: input.added.has(entry.name),
    })),
  };
}

export interface PackageDetailInput {
  added: Set<string>;
  readme: ReadmeState | undefined;
  trustedProject: boolean;
  ownPackage: boolean;
  busy: boolean;
}

export interface PackageDetailState {
  type: 'detail';
  name: string;
  version: string;
  otherVersions: string;
  description: string;
  runtime: string;
  effects: string;
  repository: string;
  repositoryOpenable: boolean;
  added: boolean;
  canAdd: boolean;
  addNote: string;
  readme: string;
  readmeBlocks: MarkdownBlock[];
  readmeMessage: string;
}

function readmeParts(readme: ReadmeState | undefined): { readme: string; readmeBlocks: MarkdownBlock[]; readmeMessage: string } {
  const none = { readme: '', readmeBlocks: [] };
  if (!readme || readme.kind === 'loading') return { ...none, readmeMessage: 'Loading the README...' };
  if (readme.kind === 'failed') return { ...none, readmeMessage: `The README could not be read: ${readme.reason}` };
  if (readme.kind === 'missing') return { ...none, readmeMessage: 'This version has no README.' };
  return {
    readme: readme.readme.text,
    readmeBlocks: parseMarkdown(readme.readme.text),
    readmeMessage: readme.readme.truncated ? 'The README is shown cut at its size limit.' : '',
  };
}

/** Why Add to project is unavailable; empty when it is available. */
export function addNote(added: boolean, input: PackageDetailInput): string {
  if (!input.trustedProject) return 'Open a trusted folder with an Actus.toml to add packages.';
  if (input.ownPackage) return 'This project is this package.';
  if (added) return 'Already in this project.';
  return '';
}

export function buildDetailState(entry: CatalogPackage, input: PackageDetailInput): PackageDetailState {
  const added = input.added.has(entry.name);
  const note = addNote(added, input);
  return {
    type: 'detail',
    name: entry.name,
    version: entry.version,
    otherVersions: otherVersions(entry).join(', '),
    description: entry.description,
    runtime: entry.runtime,
    effects: effectsText(entry),
    repository: entry.repository,
    repositoryOpenable: safeRepositoryUrl(entry.repository) !== undefined,
    added,
    canAdd: note === '' && !input.busy,
    addNote: note,
    ...readmeParts(input.readme),
  };
}
