import * as crypto from 'node:crypto';

export function renderOwnershipGraphHtml(cspSource: string): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}';" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Actus Ownership Graph</title>
<style nonce="${nonce}">
  :root {
    --erg: #4ADE80;
    --abs: #60A5FA;
    --ins: #FACC15;
    --dat: #F472B6;
    --drop: #94A3B8;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size, 12px);
    color: var(--vscode-foreground);
    background: var(--vscode-panel-background, var(--vscode-editor-background));
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.2));
    flex-wrap: wrap;
    background: var(--vscode-editorWidget-background, transparent);
  }
  .file-badge {
    font-weight: 600;
    font-size: 11px;
    padding: 2px 7px;
    border-radius: 4px;
    background: var(--vscode-badge-background);
    color: var(--vscode-badge-foreground);
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .search {
    background: var(--vscode-input-background);
    color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, rgba(128,128,128,0.3));
    border-radius: 4px;
    padding: 3px 8px;
    font-size: 11px;
    min-width: 150px;
    outline: none;
  }
  .search:focus { border-color: var(--vscode-focusBorder); }
  .chips { display: flex; gap: 4px; align-items: center; }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.3));
    background: transparent;
    color: var(--vscode-foreground);
    font-size: 11px;
    cursor: pointer;
    opacity: 0.78;
    transition: opacity 0.12s, background 0.12s;
  }
  .chip:hover { opacity: 1; background: var(--vscode-list-hoverBackground); }
  .chip.active {
    opacity: 1;
    border-color: var(--vscode-focusBorder);
    background: var(--vscode-list-activeSelectionBackground, rgba(96,165,250,0.18));
  }
  .dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
  .spacer { flex: 1; }
  .btn {
    padding: 2px 8px;
    border-radius: 4px;
    border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.3));
    background: var(--vscode-button-secondaryBackground, transparent);
    color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
    font-size: 11px;
    cursor: pointer;
  }
  .btn:hover { background: var(--vscode-button-secondaryHoverBackground, var(--vscode-list-hoverBackground)); }
  .btn.active {
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
    border-color: transparent;
  }
  .list {
    flex: 1;
    overflow-y: auto;
    overflow-x: hidden;
  }
  .row {
    display: grid;
    grid-template-columns: var(--graph-width, 96px) 52px minmax(180px, 1.4fr) minmax(140px, 1fr) 92px 68px;
    align-items: center;
    height: 28px;
    padding: 0 10px 0 4px;
    border-bottom: 1px solid rgba(128,128,128,0.08);
    cursor: pointer;
    transition: background 0.08s;
  }
  .row:hover { background: var(--vscode-list-hoverBackground); }
  .row.focused { background: rgba(74, 222, 128, 0.10); }
  .row.dimmed { opacity: 0.42; }
  .graph-cell { height: 28px; display: flex; align-items: center; }
  .role-pill {
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 10px;
    font-weight: 700;
    text-transform: lowercase;
    padding: 1px 6px;
    border-radius: 4px;
    text-align: center;
    width: 42px;
    letter-spacing: 0.02em;
  }
  .role-erg { color: var(--erg); background: rgba(74,222,128,0.14); border: 1px solid rgba(74,222,128,0.35); }
  .role-abs { color: var(--abs); background: rgba(96,165,250,0.14); border: 1px solid rgba(96,165,250,0.35); }
  .role-ins { color: var(--ins); background: rgba(250,204,21,0.14); border: 1px solid rgba(250,204,21,0.35); }
  .role-dat { color: var(--dat); background: rgba(244,114,182,0.14); border: 1px solid rgba(244,114,182,0.35); }
  .role-drop { color: var(--drop); background: rgba(148,163,184,0.14); border: 1px solid rgba(148,163,184,0.35); }
  .summary {
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-right: 8px;
  }
  .detail {
    font-size: 11px;
    opacity: 0.72;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-right: 8px;
  }
  .state-pill {
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 999px;
    text-align: center;
    border: 1px solid rgba(128,128,128,0.28);
    opacity: 0.9;
    white-space: nowrap;
  }
  .loc {
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 11px;
    opacity: 0.65;
    text-align: right;
  }
  .empty {
    padding: 24px 16px;
    text-align: center;
    opacity: 0.75;
    font-size: 12px;
  }
</style>
</head>
<body>
  <div class="toolbar">
    <span id="fileBadge" class="file-badge">No Actus file</span>
    <input id="searchInput" class="search" type="search" placeholder="Filter variable, verb, state..." />
    <div class="chips" id="roleChips">
      <button class="chip active" data-role="all">All</button>
      <button class="chip" data-role="erg"><span class="dot" style="background:var(--erg)"></span>erg</button>
      <button class="chip" data-role="abs"><span class="dot" style="background:var(--abs)"></span>abs</button>
      <button class="chip" data-role="ins"><span class="dot" style="background:var(--ins)"></span>ins</button>
      <button class="chip" data-role="dat"><span class="dot" style="background:var(--dat)"></span>dat</button>
      <button class="chip" data-role="drop"><span class="dot" style="background:var(--drop)"></span>drop</button>
    </div>
    <div class="spacer"></div>
    <button id="focusToggle" class="btn" title="Filter to the variable under your editor cursor">Focus Cursor</button>
    <button id="refreshBtn" class="btn" title="Refresh ownership graph">Refresh</button>
  </div>
  <div id="list" class="list">
    <div class="empty">Open an <code>.act</code> file to inspect ergative ownership chains.</div>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const ROLE_COLORS = { erg: '#4ADE80', abs: '#60A5FA', ins: '#FACC15', dat: '#F472B6', drop: '#94A3B8' };
    const LANE_COLORS = ['#4ADE80', '#60A5FA', '#FACC15', '#F472B6', '#C084FC', '#38BDF8', '#FB923C', '#2DD4BF'];

    let snapshot = null;
    let roleFilter = 'all';
    let searchQuery = '';
    let focusedBindingId = undefined;
    let onlyFocused = false;

    const listEl = document.getElementById('list');
    const fileBadgeEl = document.getElementById('fileBadge');
    const searchEl = document.getElementById('searchInput');
    const focusToggleEl = document.getElementById('focusToggle');
    const refreshBtnEl = document.getElementById('refreshBtn');

    searchEl.addEventListener('input', () => { searchQuery = searchEl.value.trim().toLowerCase(); render(); });
    focusToggleEl.addEventListener('click', () => {
      onlyFocused = !onlyFocused;
      focusToggleEl.classList.toggle('active', onlyFocused);
      render();
    });
    refreshBtnEl.addEventListener('click', () => vscode.postMessage({ type: 'refresh' }));
    document.getElementById('roleChips').addEventListener('click', event => {
      const btn = event.target.closest('button[data-role]');
      if (!btn) return;
      roleFilter = btn.dataset.role;
      for (const el of document.querySelectorAll('#roleChips .chip')) {
        el.classList.toggle('active', el.dataset.role === roleFilter);
      }
      render();
    });

    window.addEventListener('message', event => {
      const msg = event.data;
      if (msg.type === 'snapshot') {
        snapshot = msg.snapshot;
        focusedBindingId = msg.focusedBindingId;
        render();
      } else if (msg.type === 'focus') {
        focusedBindingId = msg.focusedBindingId;
        render();
      }
    });

    function escapeHtml(text) {
      return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function renderLaneSvg(row, rowIndex, rows, laneCount) {
      const colW = 14;
      const clampedLanes = Math.max(1, Math.min(laneCount, 8));
      const width = clampedLanes * colW + 12;
      const laneIdx = row.lane % clampedLanes;
      const cx = laneIdx * colW + 10;
      const color = ROLE_COLORS[row.role] || LANE_COLORS[laneIdx % LANE_COLORS.length];
      let lines = '';
      for (let l = 0; l < clampedLanes; l++) {
        const x = l * colW + 10;
        const hasAbove = rows.slice(0, rowIndex).some(r => (r.lane % clampedLanes) === l);
        const hasBelow = rows.slice(rowIndex + 1).some(r => (r.lane % clampedLanes) === l);
        const laneColor = LANE_COLORS[l % LANE_COLORS.length];
        if (hasAbove) {
          lines += '<line x1="' + x + '" y1="0" x2="' + x + '" y2="14" stroke="' + laneColor + '" stroke-width="1.8" stroke-opacity="0.55" />';
        }
        if (hasBelow) {
          lines += '<line x1="' + x + '" y1="14" x2="' + x + '" y2="28" stroke="' + laneColor + '" stroke-width="1.8" stroke-opacity="0.55" />';
        }
      }
      const isHollow = row.kind === 'view' || row.kind === 'cleanup';
      const circle = isHollow
        ? '<circle cx="' + cx + '" cy="14" r="4.2" fill="var(--vscode-panel-background, #1e1e1e)" stroke="' + color + '" stroke-width="2" />'
        : '<circle cx="' + cx + '" cy="14" r="4.5" fill="' + color + '" />';
      return '<svg width="' + width + '" height="28" viewBox="0 0 ' + width + ' 28">' + lines + circle + '</svg>';
    }

    function render() {
      if (!snapshot || snapshot.state !== 'available') {
        fileBadgeEl.textContent = snapshot?.fileName || 'Actus Ownership';
        const reason = snapshot?.reason || 'Open an .act file to inspect ergative ownership chains.';
        listEl.innerHTML = '<div class="empty">' + escapeHtml(reason) + '</div>';
        return;
      }
      fileBadgeEl.textContent = (snapshot.fileName || 'Active file') + ' · ' + snapshot.bindings.length + ' bindings';
      const filtered = snapshot.rows.filter(row => {
        if (onlyFocused && focusedBindingId && row.bindingId !== focusedBindingId) return false;
        if (roleFilter !== 'all' && row.role !== roleFilter) return false;
        if (searchQuery) {
          const text = (row.bindingName + ' ' + (row.bindingType || '') + ' ' + row.summary + ' ' + (row.detail || '') + ' ' + row.state + ' ' + row.role).toLowerCase();
          if (!text.includes(searchQuery)) return false;
        }
        return true;
      });
      if (filtered.length === 0) {
        listEl.innerHTML = '<div class="empty">No ownership transitions match the current filter.</div>';
        return;
      }
      const clampedLanes = Math.max(1, Math.min(snapshot.laneCount, 8));
      const graphWidth = clampedLanes * 14 + 18;
      listEl.style.setProperty('--graph-width', graphWidth + 'px');
      listEl.innerHTML = filtered.map((row, idx) => {
        const isFocused = focusedBindingId && row.bindingId === focusedBindingId;
        const isDimmed = focusedBindingId && !onlyFocused && row.bindingId !== focusedBindingId;
        const cls = 'row' + (isFocused ? ' focused' : '') + (isDimmed ? ' dimmed' : '');
        const svg = renderLaneSvg(row, idx, filtered, snapshot.laneCount);
        return '<div class="' + cls + '" data-idx="' + idx + '">'
          + '<div class="graph-cell">' + svg + '</div>'
          + '<span class="role-pill role-' + escapeHtml(row.role) + '">' + escapeHtml(row.role) + '</span>'
          + '<span class="summary" title="' + escapeHtml(row.summary) + '">' + escapeHtml(row.summary) + '</span>'
          + '<span class="detail" title="' + escapeHtml(row.detail || '') + '">' + escapeHtml(row.detail || '') + '</span>'
          + '<span class="state-pill">' + escapeHtml(row.state) + '</span>'
          + '<span class="loc">Ln ' + row.line + ':' + row.character + '</span>'
          + '</div>';
      }).join('');

      for (const el of listEl.querySelectorAll('.row')) {
        el.addEventListener('click', () => {
          const row = filtered[Number(el.dataset.idx)];
          if (!row) return;
          focusedBindingId = row.bindingId;
          vscode.postMessage({ type: 'reveal', range: row.range });
          render();
        });
      }
    }

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
}
