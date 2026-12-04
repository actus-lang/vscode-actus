import {
  buildCleanupActionRow,
  buildTransitionRow,
  formatCompilerState,
  readLspRange,
  resolveBindingReference,
} from './ownershipTransitions';

export type OwnershipRole = 'verb' | 'erg' | 'abs' | 'ins' | 'dat' | 'drop';
export type OwnershipEventKind =
  | 'verb'
  | 'bind'
  | 'value'
  | 'view'
  | 'loan'
  | 'transfer'
  | 'transition'
  | 'cleanup';

export const SUPPORTED_MEMORY_GRAPH_SCHEMA_VERSION = 1;

const SCALAR_NAMED_TYPES = new Set(['Int', 'Bool', 'Usize', 'f32', 'f64']);
const SCALAR_INT_PATTERN = /^[ui](?:[1-9]|[1-9][0-9]|1[01][0-9]|12[0-8])$/;

/**
 * REQ-COPY-0017: The scalar types are `Int`, `Bool`, `Usize`, `u1..u128`,
 * `i1..i128`, `f32`, and `f64`. Unknown or omitted types return `false`.
 */
export function isScalarType(typeName: string | undefined): boolean {
  if (!typeName) {
    return false;
  }
  const trimmed = typeName.trim();
  return SCALAR_NAMED_TYPES.has(trimmed) || SCALAR_INT_PATTERN.test(trimmed);
}

export interface LspPosition {
  line: number;
  character: number;
}

export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}

export interface RawMemoryGraph {
  schemaVersion?: number;
  state?: string;
  complete?: boolean;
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
  scalar: boolean;
  state: string;
  lane: number;
  range: LspRange;
}

export interface LaneRail {
  lane: number;
  color: string;
  bindingId?: string;
}

export interface OwnershipEventRow {
  id: string;
  bindingId: string;
  parentBindingId?: string;
  bindingName: string;
  bindingType?: string;
  isScalar?: boolean;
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

const TRUNK_COLOR = '#21F1A8';
const ROLE_HEX: Record<OwnershipRole, string> = {
  verb: '#21F1A8',
  erg: '#4ADE80',
  abs: '#60A5FA',
  ins: '#FACC15',
  dat: '#F472B6',
  drop: '#94A3B8',
};

export function normalizeRole(value: unknown): OwnershipRole {
  const lowered = typeof value === 'string' ? value.toLowerCase() : '';
  if (lowered === 'erg' || lowered === 'abs' || lowered === 'ins' || lowered === 'dat') {
    return lowered;
  }
  return 'erg';
}

function readRange(value: unknown): LspRange {
  return readLspRange(value) ?? ZERO_RANGE;
}

function formatUnavailableReason(serverReason: string | undefined): string {
  if (!serverReason || !serverReason.trim()) {
    return 'Open an Actus file that checks with the language server running.';
  }
  const trimmed = serverReason.trim();
  if (/file that checks/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed} — the Actus Ownership panel requires a file that checks.`;
}

export function buildOwnershipGraph(
  memoryGraph: RawMemoryGraph | null | undefined,
  semanticModel?: RawSemanticModel | null,
  fileName?: string,
): OwnershipGraphSnapshot {
  if (
    memoryGraph &&
    typeof memoryGraph.schemaVersion === 'number' &&
    memoryGraph.schemaVersion !== SUPPORTED_MEMORY_GRAPH_SCHEMA_VERSION
  ) {
    return {
      state: 'unavailable',
      reason: `Unsupported actus/memoryGraph schemaVersion ${memoryGraph.schemaVersion} (expected ${SUPPORTED_MEMORY_GRAPH_SCHEMA_VERSION}). Please update the Actus VS Code extension.`,
      fileName,
      bindings: [],
      rows: [],
      laneCount: 0,
    };
  }

  if (!memoryGraph || memoryGraph.state !== 'available') {
    const rawState = memoryGraph?.state;
    const state =
      rawState === 'partial' || rawState === 'invalid' ? rawState : 'unavailable';
    return {
      state,
      reason: formatUnavailableReason(memoryGraph?.reason),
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
  const declarations: Array<{ name: string; active: boolean; range: LspRange }> = [];
  const nodes = memoryGraph.nodes ?? [];
  const edges = memoryGraph.edges ?? [];
  const rows: OwnershipEventRow[] = [];

  for (const node of nodes) {
    if (node.kind === 'declaration' && typeof node.name === 'string') {
      declarations.push({
        name: node.name,
        active: node.active !== false,
        range: readRange(node.range),
      });
      continue;
    }
    if (node.kind !== 'binding' || typeof node.id !== 'string') {
      continue;
    }
    const index = Number(node.id.replace('binding:', ''));
    const lane = bindings.length + 1;
    const typeName = semanticTypes.get(node.id);
    const scalar = typeof node.scalar === 'boolean' ? node.scalar : isScalarType(typeName);
    const summary: BindingSummary = {
      id: node.id,
      index: Number.isFinite(index) ? index : lane,
      name: typeof node.name === 'string' ? node.name : node.id,
      role: normalizeRole(node.role),
      typeName,
      scalar,
      state: scalar ? 'Value' : formatCompilerState(node.state, 'Active'),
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
      isScalar: binding.scalar,
      role: binding.role,
      kind: binding.scalar ? 'value' : 'bind',
      state: binding.scalar ? 'Value' : binding.state,
      summary: `${binding.name}${binding.typeName ? `: ${binding.typeName}` : ''}`,
      detail: binding.scalar ? `Scalar value (${binding.role})` : `Declared as ${binding.role}`,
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

  const frozenBorrowIds = new Set<number>();
  const releasedBorrowIds = new Set<number>();
  const loanedIds = new Set<number>();
  let hasMovedTransition = false;

  for (const [idx, entry] of (memoryGraph.transitions ?? []).entries()) {
    const built = buildTransitionRow(idx, entry, bindingById, bindings, ZERO_RANGE);
    if (!built) {
      continue;
    }
    if (built.row.kind === 'transfer') {
      hasMovedTransition = true;
    }
    if (built.frozenBorrowId !== undefined) {
      frozenBorrowIds.add(built.frozenBorrowId);
    }
    if (built.releasedBorrowId !== undefined) {
      releasedBorrowIds.add(built.releasedBorrowId);
    }
    if (built.loanedId !== undefined) {
      loanedIds.add(built.loanedId);
    }
    rows.push(built.row);
  }

  const borrowOwners = new Map<number, BindingSummary>();
  for (const node of nodes) {
    if (typeof node.id !== 'string') {
      continue;
    }
    if (node.kind === 'view') {
      const range = readRange(node.range);
      const owner = resolveBindingReference(ownerByTarget.get(node.id), range, bindingById, bindings);
      if (!owner) continue;
      const borrowId = Number(node.id.replace('borrow:', ''));
      if (Number.isFinite(borrowId)) {
        borrowOwners.set(borrowId, owner);
        if (frozenBorrowIds.has(borrowId)) {
          continue;
        }
      }
      rows.push({
        id: node.id,
        bindingId: owner.id,
        bindingName: owner.name,
        bindingType: owner.typeName,
        isScalar: owner.scalar,
        role: 'abs',
        kind: 'view',
        state: formatCompilerState(node.state, 'Frozen'),
        summary: `abs view of ${owner.name}`,
        detail: 'Read-only abs view (owner frozen)',
        lane: owner.lane,
        parentLane: owner.lane,
        line: range.start.line + 1,
        character: range.start.character + 1,
        range,
      });
    } else if (node.kind === 'loan') {
      const range = readRange(node.range);
      const owner = resolveBindingReference(ownerByTarget.get(node.id), range, bindingById, bindings);
      if (!owner) continue;
      const loanId = Number(node.id.replace('loan:', ''));
      if (Number.isFinite(loanId) && loanedIds.has(loanId)) {
        continue;
      }
      const callee = typeof node.callee === 'string' ? node.callee : 'call';
      const param = typeof node.parameter === 'string' ? node.parameter : 'arg';
      rows.push({
        id: node.id,
        bindingId: owner.id,
        bindingName: owner.name,
        bindingType: owner.typeName,
        isScalar: owner.scalar,
        role: 'ins',
        kind: 'loan',
        state: formatCompilerState(node.state, 'Suspended'),
        summary: `ins ${owner.name} -> ${callee}(${param}:)`,
        detail: 'Exclusive ins loan (returned after call)',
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
        const row = buildCleanupActionRow(
          node.id as string,
          actionIdx,
          rawAction as Record<string, unknown>,
          range,
          bindingById,
          borrowOwners,
          releasedBorrowIds,
        );
        if (row) {
          rows.push(row);
        }
      });
    }
  }

  if (!hasMovedTransition) {
    const movedBindings = bindings.filter(b => !b.scalar && b.state.toLowerCase() === 'moved');
    for (const [idx, argRole] of (semanticModel?.argumentRoles ?? []).entries()) {
      const role = normalizeRole(argRole.role);
      if (role !== 'dat') continue;
      const range = readRange(argRole.argumentRange ?? argRole.callRange);
      const explicitOwner = resolveBindingReference(
        argRole.bindingIndex ?? argRole.owner ?? argRole.binding,
        range,
        bindingById,
        bindings,
      );
      const movedOwner = explicitOwner ?? (movedBindings.length === 1 ? movedBindings[0] : undefined);
      if (!movedOwner || movedOwner.scalar) continue;
      const callee = typeof argRole.callee === 'string' ? argRole.callee : 'call';
      const param = typeof argRole.parameter === 'string' ? argRole.parameter : 'arg';
      rows.push({
        id: `argRole:${idx}`,
        bindingId: movedOwner.id,
        bindingName: movedOwner.name,
        bindingType: movedOwner.typeName,
        isScalar: false,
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
  }

  // Only emit declaration headers that enclose at least one binding or event,
  // so struct/enum declarations without bindings are not shown as empty verbs.
  for (const decl of declarations) {
    const hasChild = rows.some(
      row =>
        row.range.start.line >= decl.range.start.line &&
        row.range.start.line <= decl.range.end.line,
    );
    if (!hasChild) {
      continue;
    }
    rows.push({
      id: `verb:${decl.name}:${decl.range.start.line}`,
      bindingId: `verb:${decl.name}`,
      bindingName: decl.name,
      verbName: decl.name,
      role: 'verb',
      kind: 'verb',
      state: decl.active ? 'Scope' : 'Inactive',
      summary: `verb ${decl.name}`,
      detail: 'Action scope trunk',
      lane: 0,
      parentLane: 0,
      line: decl.range.start.line + 1,
      character: decl.range.start.character + 1,
      range: decl.range,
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
    if (row.kind !== 'verb' && row.kind !== 'value' && !row.isScalar) {
      lastIndexByBinding.set(row.bindingId, index);
    }
  });

  const activeSlots = new Map<number, { bindingId: string; color: string }>();
  const bindingLane = new Map<string, number>();
  const bindingColor = new Map<string, string>();
  let maxLane = 0;

  const allocateLane = (minLane = 0): number => {
    let lane = minLane;
    while (activeSlots.has(lane)) {
      lane += 1;
    }
    return lane;
  };

  const snapshotRails = (): LaneRail[] => {
    const rails: LaneRail[] = [];
    for (const [lane, info] of activeSlots.entries()) {
      rails.push({ lane, color: info.color, bindingId: info.bindingId });
    }
    return rails.sort((a, b) => a.lane - b.lane);
  };

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];

    if (row.kind === 'verb') {
      activeSlots.clear();
      bindingLane.clear();
      row.lane = 0;
      row.parentLane = 0;
      row.mergeToLane = undefined;
      row.laneColor = TRUNK_COLOR;
      row.railsAbove = [];
      row.railsBelow = [];
      continue;
    }

    const railsAbove = snapshotRails();

    if (row.kind === 'value' || row.isScalar) {
      // REQ-COPY-0017 / REQ-COPY-0027: Scalars are values and carry no ownership lane or arcs.
      row.lane = 0;
      row.parentLane = 0;
      row.mergeToLane = undefined;
      row.laneColor = ROLE_HEX[row.role] || '#4ADE80';
      row.railsAbove = railsAbove;
      row.railsBelow = railsAbove;
      continue;
    }

    if (row.kind === 'bind') {
      const lane = allocateLane(0);
      const roleColor = ROLE_HEX[row.role] || '#4ADE80';
      const parentLane = row.parentBindingId && bindingLane.has(row.parentBindingId)
        ? bindingLane.get(row.parentBindingId)!
        : lane;
      const incomingColor = row.parentBindingId && bindingColor.has(row.parentBindingId)
        ? bindingColor.get(row.parentBindingId)!
        : roleColor;
      bindingLane.set(row.bindingId, lane);
      bindingColor.set(row.bindingId, roleColor);
      row.lane = lane;
      row.parentLane = parentLane;
      row.laneColor = incomingColor;
      row.railsAbove = railsAbove;

      const isLast = lastIndexByBinding.get(row.bindingId) === i;
      if (!isLast) {
        activeSlots.set(lane, { bindingId: row.bindingId, color: roleColor });
      }
      maxLane = Math.max(maxLane, lane);
      row.railsBelow = snapshotRails();
      continue;
    }

    let ownerLane = bindingLane.get(row.bindingId);
    let prevColor = bindingColor.get(row.bindingId);
    if (ownerLane === undefined || !prevColor) {
      ownerLane = allocateLane(0);
      prevColor = ROLE_HEX[row.role] || '#4ADE80';
      bindingLane.set(row.bindingId, ownerLane);
      bindingColor.set(row.bindingId, prevColor);
    }
    const nextColor = ROLE_HEX[row.role] || prevColor;
    const isLast = lastIndexByBinding.get(row.bindingId) === i;

    row.lane = ownerLane;
    row.parentLane = ownerLane;
    row.mergeToLane = undefined;
    row.laneColor = prevColor;
    row.railsAbove = railsAbove;

    bindingColor.set(row.bindingId, nextColor);
    if (isLast) {
      activeSlots.delete(ownerLane);
    } else {
      activeSlots.set(ownerLane, { bindingId: row.bindingId, color: nextColor });
    }
    maxLane = Math.max(maxLane, ownerLane);
    row.railsBelow = snapshotRails();
  }

  return Math.max(1, maxLane + 1);
}

function eventOrder(kind: OwnershipEventKind): number {
  switch (kind) {
    case 'verb':
      return -1;
    case 'bind':
    case 'value':
      return 0;
    case 'view':
      return 1;
    case 'loan':
      return 2;
    case 'transfer':
      return 3;
    case 'transition':
      return 4;
    case 'cleanup':
      return 5;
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
