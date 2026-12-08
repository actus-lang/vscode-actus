export interface PackagesViewModel {
  cspSource: string;
  nonce: string;
}

/**
 * The page of the Packages view. It holds no package text: the extension posts the state
 * and the script writes it with `textContent` only, so text written by an author is never
 * read as HTML. The CSP allows no remote resource and no inline handler.
 */
export function renderPackagesPanel(model: PackagesViewModel): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${model.nonce}'; script-src 'nonce-${model.nonce}';">
    <style nonce="${model.nonce}">${PACKAGES_CSS}</style>
  </head>
  <body>
    <div class="bar"><input id="query" type="search" placeholder="Search packages" aria-label="Search packages"><button id="refresh" title="Refresh the catalog" aria-label="Refresh the catalog">Refresh</button></div>
    <p id="message" role="status"></p>
    <ul id="list"></ul>
    <script nonce="${model.nonce}">${PACKAGES_SCRIPT}</script>
  </body>
</html>`;
}

const PACKAGES_CSS = `
body { margin: 0; padding: 8px; color: var(--vscode-foreground); background: var(--vscode-sideBar-background); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
.bar { display: flex; gap: 4px; }
input { flex: 1; min-width: 0; padding: 3px 6px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); }
button { padding: 3px 8px; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 0; cursor: pointer; }
button:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
button:disabled { opacity: .55; cursor: default; }
ul { list-style: none; margin: 8px 0 0; padding: 0; }
li { padding: 4px 6px; cursor: pointer; border-radius: 3px; }
li:hover { background: var(--vscode-list-hoverBackground); }
li .name { font-weight: 600; } li .version, li .description, .mark { opacity: .8; font-size: .9em; }
li .description { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mark { margin-left: 6px; padding: 0 4px; border: 1px solid var(--vscode-focusBorder); border-radius: 3px; }
#message { margin: 8px 0 0; opacity: .85; }
`;

const PACKAGES_SCRIPT = `
const vscode = acquireVsCodeApi();
const $ = id => document.getElementById(id);
const el = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
let timer;
$('query').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => vscode.postMessage({ type: 'search', query: $('query').value }), 120); });
$('refresh').addEventListener('click', () => vscode.postMessage({ type: 'refresh' }));
function renderList(state) {
  const list = $('list'); list.replaceChildren();
  for (const entry of state.results) {
    const item = el('li');
    const head = el('div'); head.append(el('span', entry.name, 'name'), el('span', ' ' + entry.version, 'version'));
    if (entry.added) head.append(el('span', 'added', 'mark'));
    item.append(head, el('span', entry.description, 'description'));
    item.addEventListener('click', () => vscode.postMessage({ type: 'select', name: entry.name }));
    list.append(item);
  }
}
window.addEventListener('message', event => {
  const state = event.data; if (!state || state.type !== 'state') return;
  if (document.activeElement !== $('query')) $('query').value = state.query;
  $('refresh').disabled = state.loading;
  $('message').textContent = state.message;
  renderList(state);
});
vscode.postMessage({ type: 'ready' });
`;
