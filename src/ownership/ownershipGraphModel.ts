export type OwnershipRole = 'verb' | 'erg' | 'abs' | 'ins' | 'dat' | 'drop';
export type OwnershipEventKind = 'verb' | 'bind' | 'view' | 'loan' | 'transfer' | 'cleanup';

export interface LspPosition {
  line: number;
  character: number;
}

export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}

export interface RawMemoryGraph {
  state?: string;
  reason?: string;
  document?: { uri?: string; version?: number };
  nodes?: Array<Record<string, unknown>>;
  edges?: Array<Record<string, unknown>>;
  transitions?: Array<Record<string, unknown>>;
}

export interface RawSemanticModel {
  state?: string;
  bindings?: Array<Record<string, unknown>>;
  borrows?: Array<Record<string, unknown>>;
  loans?: Array<Record<string, unknown>>;
  argumentRoles?: Array<Record<string, unknown>>;
  cleanup?: Array<Record<string, unknown>>;
}

export interface BindingSummary {
  id: string;
  index: number;
  name: string;
  role: OwnershipRole;
  typeName?: string;
  state: string;
  lane: number;
  range: LspRange;
}

export interface LaneRail {
  lane: number;
  color: string;
}

export interface OwnershipEventRow {
  id: string;
  bindingId: string;
  parentBindingId?: string;
  bindingName: string;
  bindingType?: string;
  verbName?: string;
  role: OwnershipRole;
  kind: OwnershipEventKind;
  state: string;
  summary: string;
  detail?: string;
  lane: number;
  parentLane: number;
  mergeToLane?: number;
  laneColor?: string;
  railsAbove?: LaneRail[];
  railsBelow?: LaneRail[];
  line: number;
  character: number;
  range: LspRange;
}

export interface OwnershipGraphSnapshot {
  state: 'available' | 'partial' | 'invalid' | 'unavailable';
  reason?: string;
  fileName?: string;
  bindings: BindingSummary[];
  rows: OwnershipEventRow[];
  laneCount: number;
}

export interface OwnershipFilter {
  search?: string;
  role?: OwnershipRole | 'all';
  focusedBindingId?: string;
  onlyFocused?: boolean;
}

const ZERO_RANGE: LspRange = {
  start: { line: 0, character: 0 },
  end: { line: 0, character: 0 },
};

const TRUNK_COLOR = '#38BDF8';
const BRANCH_PALETTE = [
  '#4ADE80',
  '#FACC15',
  '#F472B6',
  '#60A5FA',
  '#C084FC',
  '#FB923C',
  '#2DD4BF',
  '#A3E635',
];

export function normalizeRole(value: unknown): OwnershipRole {
  const lowered = typeof value === 'string' ? value.toLowerCase() : '';
  if (lowered === 'erg' || lowered === 'abs' || lowered === 'ins' || lowered === 'dat') {
    return lowered;
  }
  return 'erg';
}

function readRange(value: unknown): LspRange {
  const candidate = value as Partial<LspRange> | undefined;
  if (
    candidate?.start &&
    candidate?.end &&
    typeof candidate.start.line === 'number' &&
    typeof candidate.start.character === 'number' &&
    typeof candidate.end.line === 'number' &&
    typeof candidate.end.character === 'number'
  ) {
    return {
      start: { line: candidate.start.line, character: candidate.start.character },
      end: { line: candidate.end.line, character: candidate.end.character },
    };
  }
  return ZERO_RANGE;
}

export function buildOwnershipGraph(
  memoryGraph: RawMemoryGraph | null | undefined,
  semanticModel?: RawSemanticModel | null,
  fileName?: string,
): OwnershipGraphSnapshot {
  if (!memoryGraph || memoryGraph.state !== 'available') {
    const rawState = memoryGraph?.state;
    const state =
      rawState === 'partial' || rawState === 'invalid' ? rawState : 'unavailable';
    return {
      state,
      reason: memoryGraph?.reason ?? 'Open a valid Actus file with the language server running.',
      fileName,
      bindings: [],
      rows: [],
      laneCount: 0,
    };
  }

  const semanticTypes = new Map<string, string>();
  for (const binding of semanticModel?.bindings ?? []) {
    if (typeof binding.index === 'number' && typeof binding.type === 'string') {
      semanticTypes.set(`binding:${binding.index}`, binding.type);
    }
  }

  const bindings: BindingSummary[] = [];
  const bindingById = new Map<string, BindingSummary>();
  const nodes = memoryGraph.nodes ?? [];
  const edges = memoryGraph.edges ?? [];
  const rows: OwnershipEventRow[] = [];

  for (const node of nodes) {
    if (node.kind === 'declaration' && typeof node.name === 'string') {
      const range = readRange(node.range);
      rows.push({
        id: `verb:${node.name}:${range.start.line}`,
        bindingId: `verb:${node.name}`,
        bindingName: node.name,
        verbName: node.name,
        role: 'verb',
        kind: 'verb',
        state: node.active === false ? 'Inactive' : 'Scope',
        summary: `verb ${node.name}`,
        detail: 'Action scope trunk',
        lane: 0,
        parentLane: 0,
        line: range.start.line + 1,
        character: range.start.character + 1,
        range,
      });
      continue;
    }
    if (node.kind !== 'binding' || typeof node.id !== 'string') {
      continue;
    }
    const index = Number(node.id.replace('binding:', ''));
    const lane = bindings.length + 1;
    const summary: BindingSummary = {
      id: node.id,
      index: Number.isFinite(index) ? index : lane,
      name: typeof node.name === 'string' ? node.name : node.id,
      role: normalizeRole(node.role),
      typeName: semanticTypes.get(node.id),
      state: typeof node.state === 'string' ? node.state : 'Active',
      lane,
      range: readRange(node.range),
    };
    bindings.push(summary);
    bindingById.set(summary.id, summary);
  }

  for (const binding of bindings) {
    rows.push({
      id: `${binding.id}:bind`,
      bindingId: binding.id,
      bindingName: binding.name,
      bindingType: binding.typeName,
      role: binding.role,
      kind: 'bind',
      state: binding.state,
      summary: `${binding.name}${binding.typeName ? `: ${binding.typeName}` : ''}`,
      detail: `Declared as ${binding.role}`,
      lane: binding.lane,
      parentLane: 0,
      line: binding.range.start.line + 1,
      character: binding.range.start.character + 1,
      range: binding.range,
    });
  }

  const ownerByTarget = new Map<string, string>();
  for (const edge of edges) {
    if (typeof edge.from === 'string' && typeof edge.to === 'string') {
      ownerByTarget.set(edge.to, edge.from);
    }
  }

  const borrowOwners = new Map<number, BindingSummary>();
  for (const node of nodes) {
    if (typeof node.id !== 'string') {
      continue;
    }
    if (node.kind === 'view') {
      const owner = bindingById.get(ownerByTarget.get(node.id) ?? '');
      if (!owner) continue;
      const borrowId = Number(node.id.replace('borrow:', ''));
      if (Number.isFinite(borrowId)) borrowOwners.set(borrowId, owner);
      const range = readRange(node.range);
      rows.push({
        id: node.id,
        bindingId: owner.id,
        bindingName: owner.name,
        bindingType: owner.typeName,
        role: 'abs',
        kind: 'view',
        state: typeof node.state === 'string' ? node.state : 'Frozen',
        summary: `abs view of ${owner.name}`,
        detail: 'Read-only borrow (owner frozen)',
        lane: owner.lane,
        parentLane: owner.lane,
        line: range.start.line + 1,
        character: range.start.character + 1,
        range,
      });
    } else if (node.kind === 'loan') {
      const owner = bindingById.get(ownerByTarget.get(node.id) ?? '');
      if (!owner) continue;
      const callee = typeof node.callee === 'string' ? node.callee : 'call';
      const param = typeof node.parameter === 'string' ? node.parameter : 'arg';
      const range = readRange(node.range);
      rows.push({
        id: node.id,
        bindingId: owner.id,
        bindingName: owner.name,
        bindingType: owner.typeName,
        role: 'ins',
        kind: 'loan',
        state: typeof node.state === 'string' ? node.state : 'Suspended',
        summary: `ins ${owner.name} -> ${callee}(${param}:)`,
        detail: 'Exclusive call-scope loan (restored after call)',
        lane: owner.lane,
        parentLane: owner.lane,
        line: range.start.line + 1,
        character: range.start.character + 1,
        range,
      });
    } else if (node.kind === 'cleanup') {
      const range = readRange(node.range);
      const actions = Array.isArray(node.actions) ? node.actions : [];
      actions.forEach((rawAction, actionIdx) => {
        const action = rawAction as Record<string, unknown>;
        if (action.kind === 'dropBinding' && typeof action.bindingIndex === 'number') {
          const owner = bindingById.get(`binding:${action.bindingIndex}`);
          if (!owner) return;
          rows.push({
            id: `${node.id}:drop:${actionIdx}`,
            bindingId: owner.id,
            bindingName: owner.name,
            bindingType: owner.typeName,
            role: 'drop',
            kind: 'cleanup',
            state: 'Dropped',
            summary: `drop ${owner.name}`,
            detail: 'Deterministic LIFO scope cleanup',
            lane: owner.lane,
            parentLane: owner.lane,
            line: range.start.line + 1,
            character: range.start.character + 1,
            range,
          });
        } else if (action.kind === 'endBorrow' && typeof action.borrowId === 'number') {
          const owner = borrowOwners.get(action.borrowId);
          if (!owner) return;
          rows.push({
            id: `${node.id}:endBorrow:${actionIdx}`,
            bindingId: owner.id,
            bindingName: owner.name,
            bindingType: owner.typeName,
            role: 'abs',
            kind: 'cleanup',
            state: 'Active',
            summary: `end view on ${owner.name}`,
            detail: 'Owner unfrozen after view ends',
            lane: owner.lane,
            parentLane: owner.lane,
            line: range.start.line + 1,
            character: range.start.character + 1,
            range,
          });
        }
      });
    }
  }

  for (const [idx, argRole] of (semanticModel?.argumentRoles ?? []).entries()) {
    const role = normalizeRole(argRole.role);
    if (role !== 'dat') continue;
    const callee = typeof argRole.callee === 'string' ? argRole.callee : 'call';
    const param = typeof argRole.parameter === 'string' ? argRole.parameter : 'arg';
    const range = readRange(argRole.argumentRange ?? argRole.callRange);
    const movedOwner = bindings.find(b => b.state.toLowerCase() === 'moved') ?? bindings[0];
    if (!movedOwner) continue;
    rows.push({
      id: `argRole:${idx}`,
      bindingId: movedOwner.id,
      bindingName: movedOwner.name,
      bindingType: movedOwner.typeName,
      role: 'dat',
      kind: 'transfer',
      state: 'Moved',
      summary: `dat ${movedOwner.name} -> ${callee}(${param}:)`,
      detail: 'Terminal ownership transfer to callee',
      lane: movedOwner.lane,
      parentLane: movedOwner.lane,
      line: range.start.line + 1,
      character: range.start.character + 1,
      range,
    });
  }

  rows.sort((a, b) => {
    if (a.line !== b.line) return a.line - b.line;
    if (a.character !== b.character) return a.character - b.character;
    return eventOrder(a.kind) - eventOrder(b.kind);
  });

  const laneCount = layoutOwnershipLanes(rows);
  return {
    state: 'available',
    fileName,
    bindings,
    rows,
    laneCount,
  };
}

/**
 * Computes GitLens-style dynamic lanes, branch-out curves, and merge-back rails.
 * Lane 0 is the verb scope trunk. Each active binding allocates the lowest free
 * lane >= 1 and frees it on its last event, keeping the graph compact and clear.
 */
export function layoutOwnershipLanes(rows: OwnershipEventRow[]): number {
  const lastIndexByBinding = new Map<string, number>();
  rows.forEach((row, index) => {
    if (row.kind !== 'verb') {
      lastIndexByBinding.set(row.bindingId, index);
    }
  });

  const activeSlots = new Map<number, { bindingId: string; color: string }>();
  const bindingLane = new Map<string, number>();
  const bindingColor = new Map<string, string>();
  let colorCursor = 0;
  let maxLane = 0;

  const allocateLane = (minLane = 1): number => {
    let lane = minLane;
    while (activeSlots.has(lane)) {
      lane += 1;
    }
    return lane;
  };

  const snapshotRails = (includeTrunk: boolean): LaneRail[] => {
    const rails: LaneRail[] = [];
    if (includeTrunk) {
      rails.push({ lane: 0, color: TRUNK_COLOR });
    }
    for (const [lane, info] of activeSlots.entries()) {
      rails.push({ lane, color: info.color });
    }
    return rails.sort((a, b) => a.lane - b.lane);
  };

  let inVerbScope = false;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const nextRow = rows[i + 1];
    const hasMoreInScope = Boolean(nextRow && nextRow.kind !== 'verb');

    if (row.kind === 'verb') {
      activeSlots.clear();
      bindingLane.clear();
      inVerbScope = true;
      row.lane = 0;
      row.parentLane = 0;
      row.mergeToLane = undefined;
      row.laneColor = TRUNK_COLOR;
      row.railsAbove = [];
      row.railsBelow = hasMoreInScope ? [{ lane: 0, color: TRUNK_COLOR }] : [];
      continue;
    }

    const railsAbove = snapshotRails(inVerbScope);

    if (row.kind === 'bind') {
      const lane = allocateLane(1);
      const color = BRANCH_PALETTE[colorCursor % BRANCH_PALETTE.length];
      colorCursor += 1;
      const parentLane = row.parentBindingId && bindingLane.has(row.parentBindingId)
        ? bindingLane.get(row.parentBindingId)!
        : 0;
      bindingLane.set(row.bindingId, lane);
      bindingColor.set(row.bindingId, color);
      row.lane = lane;
      row.parentLane = parentLane;
      row.laneColor = color;
      row.railsAbove = railsAbove;

      const isLast = lastIndexByBinding.get(row.bindingId) === i;
      if (!isLast) {
        activeSlots.set(lane, { bindingId: row.bindingId, color });
      }
      maxLane = Math.max(maxLane, lane);
      row.railsBelow = snapshotRails(inVerbScope && hasMoreInScope);
      continue;
    }

    let ownerLane = bindingLane.get(row.bindingId);
    let ownerColor = bindingColor.get(row.bindingId);
    if (ownerLane === undefined || !ownerColor) {
      ownerLane = allocateLane(1);
      ownerColor = BRANCH_PALETTE[colorCursor % BRANCH_PALETTE.length];
      colorCursor += 1;
      bindingLane.set(row.bindingId, ownerLane);
      bindingColor.set(row.bindingId, ownerColor);
    }
    const isLast = lastIndexByBinding.get(row.bindingId) === i;

    if (row.kind === 'view' || row.kind === 'loan') {
      // Keep views and loans directly on the owner's own lane (like commits on a Git branch)
      // so lines never cross over neighboring variable lanes.
      row.lane = ownerLane;
      row.parentLane = ownerLane;
      row.mergeToLane = undefined;
      row.laneColor = row.kind === 'view' ? '#60A5FA' : '#FACC15';
      row.railsAbove = railsAbove;
      if (isLast) {
        activeSlots.delete(ownerLane);
      }
      maxLane = Math.max(maxLane, ownerLane);
      row.railsBelow = snapshotRails(inVerbScope && hasMoreInScope);
      continue;
    }

    if (row.kind === 'transfer' && row.role === 'dat') {
      // Terminal move: curves out to a rose-pink node and closes the owner lane.
      row.lane = ownerLane;
      row.parentLane = ownerLane;
      row.mergeToLane = undefined;
      row.laneColor = '#F472B6';
      row.railsAbove = railsAbove;
      if (isLast) {
        activeSlots.delete(ownerLane);
      }
      maxLane = Math.max(maxLane, ownerLane);
      row.railsBelow = snapshotRails(inVerbScope && hasMoreInScope);
      continue;
    }

    if (row.kind === 'cleanup' && row.role === 'drop') {
      // Drop / scope exit: merges back into trunk (lane 0) and frees the lane!
      row.lane = ownerLane;
      row.parentLane = ownerLane;
      row.mergeToLane = inVerbScope ? 0 : undefined;
      row.laneColor = '#94A3B8';
      row.railsAbove = railsAbove;
      if (isLast) {
        activeSlots.delete(ownerLane);
      }
      maxLane = Math.max(maxLane, ownerLane);
      row.railsBelow = snapshotRails(inVerbScope && hasMoreInScope);
      continue;
    }

    // Default event on owner's own lane (e.g. erg pass or endBorrow)
    row.lane = ownerLane;
    row.parentLane = ownerLane;
    row.mergeToLane = undefined;
    row.laneColor = ownerColor;
    row.railsAbove = railsAbove;
    if (isLast) {
      activeSlots.delete(ownerLane);
    }
    maxLane = Math.max(maxLane, ownerLane);
    row.railsBelow = snapshotRails(inVerbScope && hasMoreInScope);
  }

  return Math.max(1, maxLane + 1);
}

function eventOrder(kind: OwnershipEventKind): number {
  switch (kind) {
    case 'verb':
      return -1;
    case 'bind':
      return 0;
    case 'view':
      return 1;
    case 'loan':
      return 2;
    case 'transfer':
      return 3;
    case 'cleanup':
      return 4;
  }
}

export function findBindingAtPosition(
  snapshot: OwnershipGraphSnapshot,
  line: number,
  character: number,
): string | undefined {
  for (const row of snapshot.rows) {
    if (row.kind !== 'verb' && rangeContains(row.range, line, character)) {
      return row.bindingId;
    }
  }
  const sameLine = snapshot.rows.find(row => row.kind !== 'verb' && row.range.start.line === line);
  return sameLine?.bindingId;
}

export function filterOwnershipRows(
  rows: readonly OwnershipEventRow[],
  filter: OwnershipFilter,
): OwnershipEventRow[] {
  const query = filter.search?.trim().toLowerCase() ?? '';
  return rows.filter(row => {
    if (filter.onlyFocused && filter.focusedBindingId && row.bindingId !== filter.focusedBindingId) {
      return false;
    }
    if (filter.role && filter.role !== 'all' && row.role !== filter.role) {
      return false;
    }
    if (query) {
      const haystack = `${row.bindingName} ${row.bindingType ?? ''} ${row.summary} ${row.detail ?? ''} ${row.state} ${row.role}`.toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

function rangeContains(range: LspRange, line: number, character: number): boolean {
  if (line < range.start.line || line > range.end.line) {
    return false;
  }
  if (line === range.start.line && character < range.start.character) {
    return false;
  }
  if (line === range.end.line && character > range.end.character) {
    return false;
  }
  return true;
}
