import type {
  BindingSummary,
  LspRange,
  OwnershipEventKind,
  OwnershipEventRow,
  OwnershipRole,
} from './ownershipGraphModel';

export function readLspRange(value: unknown): LspRange | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const candidate = value as Record<string, unknown>;
  // Unwrap compiler span_range objects: { startByte, endByte, range: { start, end } }.
  if (candidate.range && typeof candidate.range === 'object') {
    const nested = readLspRange(candidate.range);
    if (nested) {
      return nested;
    }
  }
  const start = candidate.start as Partial<{ line: number; character: number }> | undefined;
  const end = candidate.end as Partial<{ line: number; character: number }> | undefined;
  if (
    start &&
    end &&
    typeof start.line === 'number' &&
    typeof start.character === 'number' &&
    typeof end.line === 'number' &&
    typeof end.character === 'number'
  ) {
    return {
      start: { line: start.line, character: start.character },
      end: { line: end.line, character: end.character },
    };
  }
  return undefined;
}

export function formatCompilerState(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj.state === 'string' && obj.state.trim()) {
      return obj.state;
    }
  }
  return fallback;
}

/**
 * Formats a compiler `{ ownership, access }` snapshot into a single participant
 * state name: `Frozen` or `Suspended` when access is restricted, otherwise the
 * ownership state (`Active`, `Moved`, `Dropped`, `PartiallyMoved`).
 */
export function formatParticipantState(value: unknown, fallback: string): string {
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if ('ownership' in obj || 'access' in obj) {
      const access = formatCompilerState(obj.access, 'Mutable');
      if (access === 'Frozen' || access === 'Suspended') {
        return access;
      }
      return formatCompilerState(obj.ownership, fallback);
    }
  }
  return formatCompilerState(value, fallback);
}

/**
 * Temporary filter for Actus compiler bug #182: the cleanup plan still lists a
 * `dropBinding` action for scalar bindings (`scalar: true`). Remove this filter
 * once the compiler stops emitting `dropBinding` for scalars.
 */
export function shouldSkipScalarCleanupBug182(owner: BindingSummary): boolean {
  return owner.scalar;
}

/**
 * Resolves a compiler binding reference to its BindingSummary.
 * Supports both indexed ids ("binding:4") and quoted/unquoted name ids
 * ("binding:\"buf\""), picking the closest preceding binding in source order
 * when disambiguating by name.
 */
export function resolveBindingReference(
  ref: unknown,
  eventRange: LspRange,
  bindingById: ReadonlyMap<string, BindingSummary>,
  bindings: readonly BindingSummary[],
): BindingSummary | undefined {
  if (typeof ref === 'number') {
    return bindingById.get(`binding:${ref}`);
  }
  if (typeof ref !== 'string' || !ref) {
    return undefined;
  }
  const direct = bindingById.get(ref);
  if (direct) {
    return direct;
  }
  const rawName = ref.startsWith('binding:') ? ref.slice('binding:'.length) : ref;
  const unquoted = rawName.replace(/^"(.*)"$/, '$1');
  if (/^\d+$/.test(unquoted)) {
    return bindingById.get(`binding:${unquoted}`);
  }

  let best: BindingSummary | undefined;
  for (const binding of bindings) {
    if (binding.name !== unquoted) {
      continue;
    }
    const startsBeforeOrAt =
      binding.range.start.line < eventRange.start.line ||
      (binding.range.start.line === eventRange.start.line &&
        binding.range.start.character <= eventRange.start.character);
    if (startsBeforeOrAt) {
      if (
        !best ||
        binding.range.start.line > best.range.start.line ||
        (binding.range.start.line === best.range.start.line &&
          binding.range.start.character > best.range.start.character)
      ) {
        best = binding;
      }
    }
  }
  return best ?? bindings.find(b => b.name === unquoted);
}

export function buildCleanupActionRow(
  cleanupNodeId: string,
  actionIdx: number,
  action: Record<string, unknown>,
  scopeRange: LspRange,
  bindingById: ReadonlyMap<string, BindingSummary>,
  borrowOwners: ReadonlyMap<number, BindingSummary>,
  releasedBorrowIds: ReadonlySet<number>,
): OwnershipEventRow | undefined {
  const exitPos = scopeRange.end;
  const exitRange: LspRange = { start: exitPos, end: exitPos };
  const line = exitPos.line + 1;
  const character = exitPos.character + 1;

  if (action.kind === 'dropBinding' && typeof action.bindingIndex === 'number') {
    const owner = bindingById.get(`binding:${action.bindingIndex}`);
    if (!owner || shouldSkipScalarCleanupBug182(owner)) {
      return undefined;
    }
    return {
      id: `${cleanupNodeId}:drop:${actionIdx}`,
      bindingId: owner.id,
      bindingName: owner.name,
      bindingType: owner.typeName,
      isScalar: owner.scalar,
      role: 'drop',
      kind: 'cleanup',
      state: 'Dropped',
      summary: `drop ${owner.name}`,
      detail: 'Compiler cleanup plan (LIFO)',
      lane: owner.lane,
      parentLane: owner.lane,
      line,
      character,
      range: exitRange,
    };
  }

  if (action.kind === 'endBorrow' && typeof action.borrowId === 'number') {
    if (releasedBorrowIds.has(action.borrowId)) {
      return undefined;
    }
    const owner = borrowOwners.get(action.borrowId);
    if (!owner) {
      return undefined;
    }
    return {
      id: `${cleanupNodeId}:endBorrow:${actionIdx}`,
      bindingId: owner.id,
      bindingName: owner.name,
      bindingType: owner.typeName,
      isScalar: owner.scalar,
      role: 'abs',
      kind: 'cleanup',
      state: 'Active',
      summary: `end view on ${owner.name}`,
      detail: 'abs view ended (owner unfrozen)',
      lane: owner.lane,
      parentLane: owner.lane,
      line,
      character,
      range: exitRange,
    };
  }

  if (action.kind === 'dropRemainingFields' && typeof action.bindingIndex === 'number') {
    const owner = bindingById.get(`binding:${action.bindingIndex}`);
    if (!owner) {
      return undefined;
    }
    const moved = Array.isArray(action.movedFields) ? action.movedFields.join(', ') : '';
    return {
      id: `${cleanupNodeId}:dropRemaining:${actionIdx}`,
      bindingId: owner.id,
      bindingName: owner.name,
      bindingType: owner.typeName,
      isScalar: owner.scalar,
      role: 'drop',
      kind: 'cleanup',
      state: 'Dropped',
      summary: `drop remaining fields of ${owner.name}`,
      detail: moved ? `Compiler cleanup plan (moved: ${moved})` : 'Compiler cleanup plan',
      lane: owner.lane,
      parentLane: owner.lane,
      line,
      character,
      range: exitRange,
    };
  }

  if (action.kind === 'resetArena' && typeof action.bindingIndex === 'number') {
    const owner = bindingById.get(`binding:${action.bindingIndex}`);
    if (!owner) {
      return undefined;
    }
    return {
      id: `${cleanupNodeId}:resetArena:${actionIdx}`,
      bindingId: owner.id,
      bindingName: owner.name,
      bindingType: owner.typeName,
      isScalar: owner.scalar,
      role: 'drop',
      kind: 'cleanup',
      state: 'Dropped',
      summary: `reset arena ${owner.name}`,
      detail: 'Compiler cleanup plan (arena reset)',
      lane: owner.lane,
      parentLane: owner.lane,
      line,
      character,
      range: exitRange,
    };
  }

  if (action.kind === 'dropPayloadField' && typeof action.bindingIndex === 'number') {
    const owner = bindingById.get(`binding:${action.bindingIndex}`);
    if (!owner) {
      return undefined;
    }
    const enumName = typeof action.enum === 'string' ? action.enum : 'Enum';
    const variant = typeof action.variant === 'string' ? action.variant : 'Variant';
    const field = typeof action.field === 'string' ? action.field : 'field';
    return {
      id: `${cleanupNodeId}:dropPayload:${actionIdx}`,
      bindingId: owner.id,
      bindingName: owner.name,
      bindingType: owner.typeName,
      isScalar: owner.scalar,
      role: 'drop',
      kind: 'cleanup',
      state: 'Dropped',
      summary: `drop ${owner.name} (${enumName}.${variant}.${field})`,
      detail: 'Compiler cleanup plan (enum payload)',
      lane: owner.lane,
      parentLane: owner.lane,
      line,
      character,
      range: exitRange,
    };
  }

  return undefined;
}

interface ParsedCause {
  kind?: string;
  callee?: string;
  parameter?: string;
  construct?: string;
  borrowId?: number;
  loanId?: number;
  holder?: string;
  field?: string;
  structName?: string;
}

function parseCause(entry: Record<string, unknown>): ParsedCause {
  const cause = entry.cause && typeof entry.cause === 'object'
    ? (entry.cause as Record<string, unknown>)
    : undefined;
  return {
    kind: typeof cause?.kind === 'string' ? cause.kind : undefined,
    callee: typeof cause?.callee === 'string'
      ? cause.callee
      : typeof entry.callee === 'string'
        ? entry.callee
        : undefined,
    parameter: typeof cause?.parameter === 'string'
      ? cause.parameter
      : typeof entry.parameter === 'string'
        ? entry.parameter
        : undefined,
    construct: typeof cause?.construct === 'string' ? cause.construct : undefined,
    borrowId: typeof cause?.borrowId === 'number' ? cause.borrowId : undefined,
    loanId: typeof cause?.loanId === 'number' ? cause.loanId : undefined,
    holder: typeof cause?.holder === 'string' ? cause.holder : undefined,
    field: typeof cause?.field === 'string' ? cause.field : undefined,
    structName: typeof cause?.struct === 'string' ? cause.struct : undefined,
  };
}

function describeCause(cause: ParsedCause, defaultLabel: string): string {
  if (!cause.kind) {
    return defaultLabel;
  }
  switch (cause.kind) {
    case 'datArgument':
      return cause.callee
        ? `dat argument to ${cause.callee}(${cause.parameter ?? ''}:)`
        : 'dat argument transfer';
    case 'ergArgument':
      return cause.callee
        ? `erg argument to ${cause.callee}(${cause.parameter ?? ''}:)`
        : 'erg argument';
    case 'explicitDrop':
      return 'Explicit drop';
    case 'view':
      return cause.holder ? `abs view held by ${cause.holder}` : 'abs view started';
    case 'viewEnded':
      return 'abs view ended';
    case 'loan':
      return cause.callee
        ? `Exclusive ins loan to ${cause.callee}(${cause.parameter ?? ''}:)`
        : 'Exclusive ins loan started';
    case 'loanEnded':
      return 'Exclusive ins loan returned';
    case 'branchStart':
      return cause.construct ? `Branch start (${cause.construct})` : 'Branch start';
    case 'branchJoin':
      return cause.construct ? `Path join (${cause.construct})` : 'Path join';
    default:
      return cause.kind;
  }
}

export interface TransitionBuildResult {
  row: OwnershipEventRow;
  frozenBorrowId?: number;
  releasedBorrowId?: number;
  loanedId?: number;
}

/**
 * Maps an ADR-0128 transition entry (`source: "ownership-history"`) into an
 * OwnershipEventRow. Skips declaration-only entries (`from === null` with no
 * event `kind`), which are already represented by the binding declaration row.
 * Unknown event kinds and unknown cause kinds are preserved by name.
 */
export function buildTransitionRow(
  idx: number,
  entry: Record<string, unknown>,
  bindingById: ReadonlyMap<string, BindingSummary>,
  bindings: readonly BindingSummary[],
  fallbackRange: LspRange,
): TransitionBuildResult | undefined {
  const rawKind = typeof entry.kind === 'string'
    ? entry.kind
    : typeof entry.event === 'string'
      ? entry.event
      : undefined;

  if (!rawKind && (entry.from === null || entry.from === undefined)) {
    return undefined;
  }

  const range = readLspRange(entry.causeRange ?? entry.range) ?? fallbackRange;
  const bindingRef = entry.node ?? entry.binding ?? entry.bindingIndex;
  const owner = resolveBindingReference(bindingRef, range, bindingById, bindings);
  if (!owner) {
    return undefined;
  }

  const eventKind = rawKind ?? 'transition';
  const normalized = eventKind.toLowerCase();
  const stateBefore = entry.from !== null && entry.from !== undefined
    ? formatParticipantState(entry.from, 'Active')
    : undefined;
  const stateAfter = formatParticipantState(
    entry.to ?? entry.state ?? entry.ownership,
    owner.state,
  );
  const transitionArrow = stateBefore ? `${stateBefore} -> ${stateAfter}` : stateAfter;
  const cause = parseCause(entry);
  const callSuffix = cause.callee
    ? ` -> ${cause.callee}(${cause.parameter ? `${cause.parameter}:` : ''})`
    : '';

  let role: OwnershipRole = owner.role;
  let kind: OwnershipEventKind = 'transition';
  let summary = `${eventKind} ${owner.name}${callSuffix}`;
  let defaultCauseLabel = `Transition: ${eventKind}`;
  let frozenBorrowId: number | undefined;
  let releasedBorrowId: number | undefined;
  let loanedId: number | undefined;

  switch (normalized) {
    case 'moved':
      role = 'dat';
      kind = 'transfer';
      summary = cause.callee ? `dat ${owner.name}${callSuffix}` : `moved ${owner.name}`;
      defaultCauseLabel = 'Ownership transferred';
      break;
    case 'dropped':
      role = 'drop';
      kind = 'cleanup';
      summary = `dropped ${owner.name}`;
      defaultCauseLabel = 'Released by explicit drop or replacement';
      break;
    case 'reinitialized':
      role = 'erg';
      kind = 'transition';
      summary = `reinitialized ${owner.name}`;
      defaultCauseLabel = 'Moved field path received a new value';
      break;
    case 'frozen':
      role = 'abs';
      kind = 'view';
      summary = `frozen ${owner.name}`;
      defaultCauseLabel = 'Owner frozen by abs view';
      frozenBorrowId = cause.borrowId;
      break;
    case 'released':
      role = 'abs';
      kind = 'transition';
      summary = `released ${owner.name}`;
      defaultCauseLabel = 'abs view ended';
      releasedBorrowId = cause.borrowId;
      break;
    case 'loaned':
      role = 'ins';
      kind = 'loan';
      summary = cause.callee ? `ins ${owner.name}${callSuffix}` : `loaned ${owner.name}`;
      defaultCauseLabel = 'Exclusive ins loan started';
      loanedId = cause.loanId;
      break;
    case 'returned':
      role = 'ins';
      kind = 'transition';
      summary = `returned ${owner.name}`;
      defaultCauseLabel = 'Exclusive ins loan returned';
      break;
    case 'restored':
      role = owner.role;
      kind = 'transition';
      summary = `restored ${owner.name}`;
      defaultCauseLabel = 'Branch entry restored state';
      break;
    case 'joined':
      role = owner.role;
      kind = 'transition';
      summary = `joined ${owner.name}`;
      defaultCauseLabel = 'Control-flow paths joined';
      break;
    default:
      role = owner.role;
      kind = 'transition';
      summary = `${eventKind} ${owner.name}${callSuffix}`;
      defaultCauseLabel = `Transition: ${eventKind}`;
      break;
  }

  const causeText = describeCause(cause, defaultCauseLabel);
  const detail = `${causeText} (${transitionArrow})`;

  return {
    row: {
      id: `transition:${idx}:${eventKind}`,
      bindingId: owner.id,
      bindingName: owner.name,
      bindingType: owner.typeName,
      isScalar: owner.scalar,
      role,
      kind,
      state: stateAfter,
      summary,
      detail,
      lane: owner.lane,
      parentLane: owner.lane,
      line: range.start.line + 1,
      character: range.start.character + 1,
      range,
    },
    frozenBorrowId,
    releasedBorrowId,
    loanedId,
  };
}
