import type {
  BindingSummary,
  LspRange,
  OwnershipEventKind,
  OwnershipEventRow,
  OwnershipRole,
} from './ownershipGraphModel';
import { isScalarType } from './ownershipGraphModel';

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
 * Resolves a compiler binding reference to its BindingSummary.
 * Supports both indexed ids ("binding:4") and quoted/unquoted name ids emitted
 * by actus 0.3.0 ("binding:\"buf\""), picking the closest preceding binding in
 * source order when disambiguating by name.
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
): OwnershipEventRow | undefined {
  // Cleanup runs at scope exit (range.end), not scope entry (range.start).
  const exitPos = scopeRange.end;
  const exitRange: LspRange = { start: exitPos, end: exitPos };
  const line = exitPos.line + 1;
  const character = exitPos.character + 1;

  if (action.kind === 'dropBinding' && typeof action.bindingIndex === 'number') {
    const owner = bindingById.get(`binding:${action.bindingIndex}`);
    if (!owner || isScalarType(owner.typeName)) {
      return undefined;
    }
    return {
      id: `${cleanupNodeId}:drop:${actionIdx}`,
      bindingId: owner.id,
      bindingName: owner.name,
      bindingType: owner.typeName,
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
    const owner = borrowOwners.get(action.borrowId);
    if (!owner) {
      return undefined;
    }
    return {
      id: `${cleanupNodeId}:endBorrow:${actionIdx}`,
      bindingId: owner.id,
      bindingName: owner.name,
      bindingType: owner.typeName,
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

function readCauseCall(entry: Record<string, unknown>): { callee?: string; parameter?: string } {
  const cause = entry.cause && typeof entry.cause === 'object'
    ? (entry.cause as Record<string, unknown>)
    : undefined;
  const callee = typeof cause?.callee === 'string'
    ? cause.callee
    : typeof entry.callee === 'string'
      ? entry.callee
      : undefined;
  const parameter = typeof cause?.parameter === 'string'
    ? cause.parameter
    : typeof entry.parameter === 'string'
      ? entry.parameter
      : undefined;
  return { callee, parameter };
}

/**
 * Maps an ADR-0128 transition entry into an OwnershipEventRow.
 * Skips declaration-only entries (`from === null` with no event `kind`), which
 * are already represented by the binding's declaration row. Unknown event kinds
 * are preserved by name and never dropped.
 */
export function buildTransitionRow(
  idx: number,
  entry: Record<string, unknown>,
  bindingById: ReadonlyMap<string, BindingSummary>,
  bindings: readonly BindingSummary[],
  fallbackRange: LspRange,
): OwnershipEventRow | undefined {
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
  const stateAfter = formatCompilerState(
    entry.to ?? entry.state ?? entry.ownership,
    owner.state,
  );
  const { callee, parameter } = readCauseCall(entry);
  const callSuffix = callee ? ` -> ${callee}(${parameter ? `${parameter}:` : ''})` : '';

  let role: OwnershipRole = owner.role;
  let kind: OwnershipEventKind = 'transition';
  let summary = `${eventKind} ${owner.name}${callSuffix}`;
  let detail = `Transition: ${eventKind}`;

  switch (normalized) {
    case 'moved':
      role = 'dat';
      kind = 'transfer';
      summary = callee ? `dat ${owner.name}${callSuffix}` : `moved ${owner.name}`;
      detail = 'Ownership transferred';
      break;
    case 'dropped':
      role = 'drop';
      kind = 'cleanup';
      summary = `dropped ${owner.name}`;
      detail = 'Released by explicit drop or replacement';
      break;
    case 'reinitialized':
      role = 'erg';
      kind = 'transition';
      summary = `reinitialized ${owner.name}`;
      detail = 'Moved field path received a new value';
      break;
    case 'frozen':
      role = 'abs';
      kind = 'view';
      summary = `frozen ${owner.name}`;
      detail = 'Owner frozen by abs view';
      break;
    case 'released':
      role = 'abs';
      kind = 'transition';
      summary = `released ${owner.name}`;
      detail = 'abs view ended; owner unfrozen';
      break;
    case 'loaned':
      role = 'ins';
      kind = 'loan';
      summary = callee ? `ins ${owner.name}${callSuffix}` : `loaned ${owner.name}`;
      detail = 'Exclusive ins loan started';
      break;
    case 'returned':
      role = 'ins';
      kind = 'transition';
      summary = `returned ${owner.name}`;
      detail = 'Exclusive ins loan returned to owner';
      break;
    case 'restored':
      role = owner.role;
      kind = 'transition';
      summary = `restored ${owner.name}`;
      detail = 'Branch entry restored prior participant state';
      break;
    case 'joined':
      role = owner.role;
      kind = 'transition';
      summary = `joined ${owner.name}`;
      detail = 'Joined participant state after control-flow paths';
      break;
    default:
      role = owner.role;
      kind = 'transition';
      summary = `${eventKind} ${owner.name}${callSuffix}`;
      detail = `Transition: ${eventKind}`;
      break;
  }

  return {
    id: `transition:${idx}:${eventKind}`,
    bindingId: owner.id,
    bindingName: owner.name,
    bindingType: owner.typeName,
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
  };
}
