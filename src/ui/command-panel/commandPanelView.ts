import { ActusCommandEntry, ActusCommandId } from '../../commands/commandModel';

export interface CommandPanelViewModel {
  entries: ActusCommandEntry[];
  enabled: (id: ActusCommandId) => boolean;
  running?: ActusCommandId;
  cspSource: string;
  nonce: string;
  stylesheetUri: string;
}

export function renderCommandPanel(model: CommandPanelViewModel): string {
  const buttons = model.entries.map(entry => renderButton(entry, model)).join('');
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${model.cspSource}; script-src 'nonce-${model.nonce}';">
    <link rel="stylesheet" href="${model.stylesheetUri}">
  </head>
  <body class="m-0 bg-[var(--vscode-sideBar-background)] p-3 font-sans text-[var(--vscode-foreground)]">
    <main class="grid grid-cols-2 gap-1.5" aria-label="Actus commands">${buttons}</main>
    <script nonce="${model.nonce}">
      const vscode = acquireVsCodeApi();
      document.querySelectorAll('button[data-command]').forEach(button => {
        button.addEventListener('click', () => vscode.postMessage({ type: 'run', id: button.dataset.command }));
      });
    </script>
  </body>
</html>`;
}

function renderButton(entry: ActusCommandEntry, model: CommandPanelViewModel): string {
  const enabled = model.enabled(entry.id);
  const running = model.running === entry.id;
  const label = running ? `Running ${entry.label}...` : entry.label;
  return `<button class="actus-command-button" data-command="${entry.id}" ${enabled ? '' : 'disabled'} aria-label="${entry.label}" title="${entry.label}">
    ${commandIcon(entry.id)}
    <span class="actus-command-label text-xs font-medium leading-tight">${label}</span>
    <span class="actus-command-description text-[10px] leading-tight opacity-80">${entry.description}</span>
  </button>`;
}

function commandIcon(id: ActusCommandId): string {
  const paths: Record<ActusCommandId, string> = {
    new: '<path d="M12 22H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"/><path d="M16 2v6h6"/><path d="m16 2 6 6"/><path d="M18 13v6"/><path d="M15 16h6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    build: '<path d="m15 6 3 3"/><path d="M8 21 3 16l10-10 5 5Z"/><path d="m16 3 5 5"/>',
    run: '<path d="m6 3 14 9-14 9Z"/>',
    test: '<path d="M9 3h6"/><path d="M10 3v5l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M8 14h8"/>',
    fix: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>',
    fmt: '<path d="m15 4 5 5"/><path d="M13 6 4 15l-1 5 5-1 9-9"/><path d="M3 3h6"/><path d="M3 7h4"/>',
    'fmt-check': '<path d="m5 12 4 4L19 6"/><path d="M3 3h18v18H3z"/>',
    watch: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    lock: '<rect width="16" height="12" x="4" y="10" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>',
    conformance: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    publish: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    version: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  };
  return `<svg class="actus-command-icon" viewBox="0 0 24 24" aria-hidden="true">${paths[id]}</svg>`;
}
