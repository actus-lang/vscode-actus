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
    --verb: #21F1A8;
    --erg: #4ADE80;
    --abs: #60A5FA;
    --ins: #FACC15;
    --dat: #F472B6;
    --drop: #94A3B8;
    --rail: var(--vscode-scrollbarSlider-hoverBackground, rgba(128, 128, 134, 0.45));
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
    max-width: 200px;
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
    grid-template-columns: var(--graph-width, 110px) 48px minmax(180px, 1.4fr) minmax(140px, 1fr) 88px 68px;
    align-items: center;
    height: 28px;
    padding: 0 10px 0 6px;
    cursor: pointer;
    transition: background 0.08s;
  }
  .row:hover { background: var(--vscode-list-hoverBackground); }
  .row.verb-row {
    background: var(--vscode-sideBarSectionHeader-background, rgba(128, 128, 128, 0.12));
    border-top: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.22));
    border-bottom: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.12));
    font-weight: 600;
  }
  .verb-header {
    grid-column: 1 / 4;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding-left: 6px;
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 12px;
    color: var(--vscode-foreground);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .verb-keyword {
    color: var(--verb);
    font-weight: 700;
    font-size: 11px;
  }
  .row.focused { background: rgba(74, 222, 128, 0.10); }
  .row.dimmed { opacity: 0.48; }
  .graph-cell { height: 28px; display: flex; align-items: center; overflow: visible; }
  .role-pill {
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 10px;
    font-weight: 700;
    text-transform: lowercase;
    padding: 1px 6px;
    border-radius: 4px;
    text-align: center;
    width: 44px;
    letter-spacing: 0.02em;
    margin-left: 0;
  }
  .role-verb { color: var(--verb); background: rgba(56,189,248,0.14); border: 1px solid rgba(56,189,248,0.35); }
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
    <button id="collapseAllBtn" class="btn" title="Collapse or expand all verbs">Collapse All</button>
    <button id="focusToggle" class="btn" title="Filter to the variable under your editor cursor">Focus Cursor</button>
    <button id="refreshBtn" class="btn" title="Refresh ownership graph">Refresh</button>
  </div>
  <div id="list" class="list">
    <div class="empty">Open an <code>.act</code> file to inspect ergative ownership chains.</div>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const ROLE_COLORS = {
      verb: '#21F1A8',
      erg: '#4ADE80',
      abs: '#60A5FA',
      ins: '#FACC15',
      dat: '#F472B6',
      drop: '#94A3B8',
    };

    let snapshot = null;
    let roleFilter = 'all';
    let searchQuery = '';
    let focusedBindingId = undefined;
    let hoveredBindingId = undefined;
    let onlyFocused = false;
    const collapsedVerbs = new Set();

    const listEl = document.getElementById('list');
    const fileBadgeEl = document.getElementById('fileBadge');
    const searchEl = document.getElementById('searchInput');
    const collapseAllBtnEl = document.getElementById('collapseAllBtn');
    const focusToggleEl = document.getElementById('focusToggle');
    const refreshBtnEl = document.getElementById('refreshBtn');

    searchEl.addEventListener('input', () => { searchQuery = searchEl.value.trim().toLowerCase(); render(); });
    collapseAllBtnEl.addEventListener('click', () => {
      if (!snapshot) return;
      const allVerbIds = snapshot.rows.filter(r => r.kind === 'verb').map(r => r.id);
      if (collapsedVerbs.size >= allVerbIds.length && allVerbIds.length > 0) {
        collapsedVerbs.clear();
        collapseAllBtnEl.textContent = 'Collapse All';
      } else {
        for (const id of allVerbIds) collapsedVerbs.add(id);
        collapseAllBtnEl.textContent = 'Expand All';
      }
      render();
    });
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

    function laneX(lane) {
      return lane * 16 + 10;
    }

    function renderGitLensSvg(row, width) {
      if (row.kind === 'verb') {
        return '';
      }
      const cx = laneX(row.lane);
      const incomingColor = row.laneColor || ROLE_COLORS[row.role] || '#4ADE80';
      const outgoingColor = ROLE_COLORS[row.role] || incomingColor;
      const railColor = 'var(--rail)';
      const bid = escapeHtml(row.bindingId || '');
      let shapes = '';

      const above = row.railsAbove || [];
      const below = row.railsBelow || [];
      const aboveMap = new Map(above.map(r => [r.lane, r]));
      const belowMap = new Map(below.map(r => [r.lane, r]));
      const allLanes = new Set([...aboveMap.keys(), ...belowMap.keys()]);

      const hasOwnAbove = aboveMap.has(row.lane);
      const hasOwnBelow = belowMap.has(row.lane);

      for (const lane of allLanes) {
        if (lane === row.lane) {
          continue;
        }
        const x = laneX(lane);
        const aRail = aboveMap.get(lane);
        const bRail = belowMap.get(lane);
        if (aRail) {
          const aBid = escapeHtml(aRail.bindingId || '');
          const aAttrs = aBid ? ' data-bid="' + aBid + '" data-active="' + aRail.color + '"' : '';
          shapes += '<line class="wire" x1="' + x + '" y1="0" x2="' + x + '" y2="14" stroke="' + railColor + '" stroke-width="1.8"' + aAttrs + ' />';
        }
        if (bRail) {
          const bBid = escapeHtml(bRail.bindingId || '');
          const bAttrs = bBid ? ' data-bid="' + bBid + '" data-active="' + bRail.color + '"' : '';
          shapes += '<line class="wire" x1="' + x + '" y1="14" x2="' + x + '" y2="28" stroke="' + railColor + '" stroke-width="1.8"' + bAttrs + ' />';
        }
      }

      // Draw this row's own clean bracket connection directly into the colored role badge:
      // - Top of chain (erg/bind): rounded ┌── corner going down to next use
      // - Middle of chain (abs/ins): T-junction ├── incoming color on top/elbow, outgoing color going down
      // - End of chain (drop/dat): rounded └── corner ending cleanly at the badge (no tail below!)
      const r = 6;
      if (hasOwnAbove && hasOwnBelow) {
        shapes += '<line class="wire" x1="' + cx + '" y1="0" x2="' + cx + '" y2="14" stroke="' + railColor + '" stroke-width="1.8" data-bid="' + bid + '" data-active="' + incomingColor + '" />';
        shapes += '<line class="wire" x1="' + cx + '" y1="14" x2="' + width + '" y2="14" stroke="' + railColor + '" stroke-width="1.8" data-bid="' + bid + '" data-active="' + incomingColor + '" />';
        shapes += '<line class="wire" x1="' + cx + '" y1="14" x2="' + cx + '" y2="28" stroke="' + railColor + '" stroke-width="1.8" data-bid="' + bid + '" data-active="' + outgoingColor + '" />';
      } else if (!hasOwnAbove && hasOwnBelow) {
        shapes += '<path class="wire" d="M ' + width + ' 14 L ' + (cx + r) + ' 14 Q ' + cx + ' 14 ' + cx + ' ' + (14 + r) + ' L ' + cx + ' 28" fill="none" stroke="' + railColor + '" stroke-width="1.8" data-bid="' + bid + '" data-active="' + outgoingColor + '" />';
      } else if (hasOwnAbove && !hasOwnBelow) {
        shapes += '<path class="wire" d="M ' + cx + ' 0 L ' + cx + ' ' + (14 - r) + ' Q ' + cx + ' 14 ' + (cx + r) + ' 14 L ' + width + ' 14" fill="none" stroke="' + railColor + '" stroke-width="1.8" data-bid="' + bid + '" data-active="' + incomingColor + '" />';
      }

      return '<svg width="' + width + '" height="28" viewBox="0 0 ' + width + ' 28">' + shapes + '</svg>';
    }

    function applyHighlight() {
      const activeId = hoveredBindingId || focusedBindingId;
      for (const wire of listEl.querySelectorAll('.wire')) {
        const bid = wire.getAttribute('data-bid');
        const isActive = Boolean(activeId && bid && bid === activeId);
        if (isActive) {
          wire.setAttribute('stroke', wire.getAttribute('data-active') || '#4ADE80');
          wire.setAttribute('stroke-width', '2.4');
        } else {
          wire.setAttribute('stroke', 'var(--rail)');
          wire.setAttribute('stroke-width', '1.8');
        }
      }
    }

    function render() {
      if (!snapshot || snapshot.state !== 'available') {
        fileBadgeEl.textContent = snapshot?.fileName || 'Actus Ownership';
        const reason = snapshot?.reason || 'Open an .act file to inspect ergative ownership chains.';
        listEl.innerHTML = '<div class="empty">' + escapeHtml(reason) + '</div>';
        return;
      }
      fileBadgeEl.textContent = (snapshot.fileName || 'Active file') + ' · ' + snapshot.bindings.length + ' bindings';
      const isFiltered = onlyFocused || roleFilter !== 'all' || Boolean(searchQuery);

      const childCounts = new Map();
      let currentVerbId = undefined;
      for (const row of snapshot.rows) {
        if (row.kind === 'verb') {
          currentVerbId = row.id;
          childCounts.set(row.id, 0);
        } else if (currentVerbId) {
          childCounts.set(currentVerbId, (childCounts.get(currentVerbId) || 0) + 1);
        }
      }

      currentVerbId = undefined;
      const filtered = [];
      for (const row of snapshot.rows) {
        if (row.kind === 'verb') {
          currentVerbId = row.id;
          if (!isFiltered) {
            filtered.push(row);
          }
          continue;
        }
        if (!isFiltered && currentVerbId && collapsedVerbs.has(currentVerbId)) {
          continue;
        }
        if (onlyFocused && focusedBindingId && row.bindingId !== focusedBindingId) continue;
        if (roleFilter !== 'all' && row.role !== roleFilter) continue;
        if (searchQuery) {
          const text = (row.bindingName + ' ' + (row.bindingType || '') + ' ' + row.summary + ' ' + (row.detail || '') + ' ' + row.state + ' ' + row.role).toLowerCase();
          if (!text.includes(searchQuery)) continue;
        }
        filtered.push(row);
      }

      if (filtered.length === 0) {
        listEl.innerHTML = '<div class="empty">No ownership transitions match the current filter.</div>';
        return;
      }
      const maxLane = Math.max(1, snapshot.laneCount);
      const graphWidth = Math.max(76, maxLane * 16 + 16);
      listEl.style.setProperty('--graph-width', graphWidth + 'px');
      listEl.innerHTML = filtered.map((row, idx) => {
        const isVerb = row.kind === 'verb';
        const isCollapsed = isVerb && collapsedVerbs.has(row.id);
        const isFocused = !isVerb && focusedBindingId && row.bindingId === focusedBindingId;
        const isDimmed = !isVerb && focusedBindingId && !onlyFocused && row.bindingId !== focusedBindingId;
        const cls = 'row' + (isVerb ? ' verb-row' : '') + (isFocused ? ' focused' : '') + (isDimmed ? ' dimmed' : '');
        if (isVerb) {
          const chevron = '<span data-toggle="' + escapeHtml(row.id) + '" style="display:inline-block;width:12px;cursor:pointer;opacity:0.85">' + (isCollapsed ? '▸' : '▾') + '</span>';
          const count = (childCounts.get(row.id) || 0) + ' events';
          return '<div class="' + cls + '" data-idx="' + idx + '">'
            + '<span class="verb-header" title="' + escapeHtml(row.summary) + '">' + chevron + '<span class="verb-keyword">verb</span><span>' + escapeHtml(row.bindingName) + '</span></span>'
            + '<span class="detail">' + escapeHtml(count) + '</span>'
            + '<span class="state-pill">' + escapeHtml(row.state) + '</span>'
            + '<span class="loc">Ln ' + row.line + ':' + row.character + '</span>'
            + '</div>';
        }
        const svg = renderGitLensSvg(row, graphWidth);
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
        const row = filtered[Number(el.dataset.idx)];
        if (row && row.kind !== 'verb') {
          el.addEventListener('mouseenter', () => {
            hoveredBindingId = row.bindingId;
            applyHighlight();
          });
          el.addEventListener('mouseleave', () => {
            hoveredBindingId = undefined;
            applyHighlight();
          });
        }
        el.addEventListener('click', event => {
          const toggleEl = event.target.closest('[data-toggle]');
          if (toggleEl) {
            event.stopPropagation();
            const verbId = toggleEl.dataset.toggle;
            if (collapsedVerbs.has(verbId)) {
              collapsedVerbs.delete(verbId);
            } else {
              collapsedVerbs.add(verbId);
            }
            render();
            return;
          }
          if (!row) return;
          if (row.kind === 'verb') {
            if (collapsedVerbs.has(row.id)) {
              collapsedVerbs.delete(row.id);
            } else {
              collapsedVerbs.add(row.id);
            }
          } else {
            focusedBindingId = row.bindingId;
          }
          vscode.postMessage({ type: 'reveal', range: row.range });
          render();
        });
      }
      applyHighlight();
    }

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
}
