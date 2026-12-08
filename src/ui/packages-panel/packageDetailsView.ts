export interface PackageDetailsViewModel {
  nonce: string;
}

/**
 * The details page of one package, shown in an editor tab. It holds no package text: the
 * extension posts the state and the script writes it with `textContent` only, so text
 * written by an author is never read as HTML. No remote resource, no inline handler.
 */
export function renderPackageDetails(model: PackageDetailsViewModel): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${model.nonce}'; script-src 'nonce-${model.nonce}';">
    <style nonce="${model.nonce}">${DETAILS_CSS}</style>
  </head>
  <body>
    <main id="page" hidden>
      <header>
        <h1><span id="name"></span> <span id="version"></span></h1>
        <p id="description"></p>
        <div class="actions"><button id="add"></button><button id="repository" class="secondary">Repository</button></div>
        <p id="note"></p>
      </header>
      <section><h2>Versions</h2><p id="versions"></p></section>
      <section><h2>Runtime</h2><p id="runtime"></p></section>
      <section><h2>Effects</h2><p id="effects"></p></section>
      <section><h2>README</h2><p id="readmeMessage"></p><article id="readme" class="markdown"></article></section>
    </main>
    <script nonce="${model.nonce}">${DETAILS_SCRIPT}</script>
  </body>
</html>`;
}

const DETAILS_CSS = `
body { margin: 0; padding: 16px 24px; color: var(--vscode-foreground); background: var(--vscode-editor-background); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
main { max-width: 900px; margin: 0 auto; }
h1 { margin: 0 0 8px; font-size: 1.6em; } #version { opacity: .7; font-weight: normal; }
h2 { margin: 20px 0 4px; font-size: 1.1em; border-bottom: 1px solid var(--vscode-panel-border, transparent); padding-bottom: 2px; }
p { margin: 4px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
#note { opacity: .85; }
.actions { display: flex; gap: 8px; margin-top: 12px; }
button { padding: 4px 12px; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 0; cursor: pointer; }
button.secondary { color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); }
button:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
button.secondary:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground); }
button:disabled { opacity: .55; cursor: default; }
pre { margin: 8px 0; padding: 10px; overflow: auto; background: var(--vscode-textCodeBlock-background); font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size); }
code { font-family: var(--vscode-editor-font-family); background: var(--vscode-textCodeBlock-background); padding: 0 3px; border-radius: 3px; }
pre code { padding: 0; background: none; }
.markdown { overflow-wrap: anywhere; line-height: 1.5; }
.markdown h1, .markdown h2, .markdown h3, .markdown h4, .markdown h5, .markdown h6 { margin: 18px 0 6px; font-weight: 600; border: 0; }
.markdown h1 { font-size: 1.6em; border-bottom: 1px solid var(--vscode-panel-border, transparent); } .markdown h2 { font-size: 1.35em; } .markdown h3 { font-size: 1.15em; }
.markdown p { margin: 8px 0; white-space: normal; }
.markdown ul, .markdown ol { margin: 8px 0; padding-left: 24px; }
.markdown blockquote { margin: 8px 0; padding: 0 12px; border-left: 3px solid var(--vscode-textBlockQuote-border, var(--vscode-panel-border)); background: var(--vscode-textBlockQuote-background); }
.markdown hr { border: 0; border-top: 1px solid var(--vscode-panel-border, currentColor); margin: 16px 0; }
.markdown a { color: var(--vscode-textLink-foreground); text-decoration: underline; cursor: pointer; }
`;

const DETAILS_SCRIPT = `
const vscode = acquireVsCodeApi();
const $ = id => document.getElementById(id);
$('add').addEventListener('click', () => vscode.postMessage({ type: 'add' }));
$('repository').addEventListener('click', () => vscode.postMessage({ type: 'openRepository' }));
const el = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };
function inline(parent, nodes) {
  for (const n of nodes) {
    if (n.t === 'text') parent.append(document.createTextNode(n.text));
    else if (n.t === 'code') parent.append(el('code', n.text));
    else if (n.t === 'link') {
      const a = el('a'); a.tabIndex = 0; a.setAttribute('role', 'link'); a.title = n.url;
      a.addEventListener('click', () => vscode.postMessage({ type: 'openLink', url: n.url }));
      a.addEventListener('keydown', e => { if (e.key === 'Enter') vscode.postMessage({ type: 'openLink', url: n.url }); });
      inline(a, n.children); parent.append(a);
    } else { const t = el(n.t === 'strong' ? 'strong' : 'em'); inline(t, n.children); parent.append(t); }
  }
}
function list(parent, b) {
  const l = el(b.ordered ? 'ol' : 'ul');
  for (const item of b.items) { const li = el('li'); inline(li, item.inline); for (const c of item.children) list(li, c); l.append(li); }
  parent.append(l);
}
function blocks(parent, bs) {
  for (const b of bs) {
    if (b.t === 'heading') { const h = el('h' + Math.min(6, Math.max(1, b.level))); inline(h, b.inline); parent.append(h); }
    else if (b.t === 'paragraph') { const p = el('p'); inline(p, b.inline); parent.append(p); }
    else if (b.t === 'code') { const pre = el('pre'); const code = el('code', b.text); if (b.info) code.dataset.language = b.info; pre.append(code); parent.append(pre); }
    else if (b.t === 'list') list(parent, b);
    else if (b.t === 'quote') { const q = el('blockquote'); blocks(q, b.blocks); parent.append(q); }
    else if (b.t === 'rule') parent.append(el('hr'));
  }
}
window.addEventListener('message', event => {
  const d = event.data; if (!d || d.type !== 'detail') return;
  $('page').hidden = false;
  $('name').textContent = d.name; $('version').textContent = d.version;
  $('description').textContent = d.description;
  $('add').textContent = d.added ? 'Added to project' : 'Add to project';
  $('add').disabled = !d.canAdd;
  $('repository').disabled = !d.repositoryOpenable;
  $('note').textContent = d.addNote;
  $('versions').textContent = d.version + (d.otherVersions ? ' (newest), ' + d.otherVersions : ' (newest)');
  $('runtime').textContent = d.runtime || 'unknown';
  $('effects').textContent = d.effects;
  $('readmeMessage').textContent = d.readmeMessage;
  $('readme').replaceChildren(); blocks($('readme'), d.readmeBlocks); $('readme').hidden = !d.readme;
});
vscode.postMessage({ type: 'ready' });
`;
