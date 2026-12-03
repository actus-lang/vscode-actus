import {
  type BindingSummary,
  type OwnershipEventRow,
  type OwnershipGraphSnapshot,
  type OwnershipRole,
} from './ownershipGraphModel';

interface LineRange {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

interface MaskedLine {
  line: number;
  raw: string;
  code: string;
}

export function analyzeActusSourceOwnership(
  source: string,
  fileName?: string,
): OwnershipGraphSnapshot {
  const lines = maskCommentsAndStrings(source);
  const bindings: BindingSummary[] = [];
  const rows: OwnershipEventRow[] = [];
  let currentVerbScope: Map<string, BindingSummary> = new Map();
  let braceDepth = 0;
  let inVerbHeader = false;
  let currentVerbName = '';
  let currentCallee = '';

  const registerBinding = (
    name: string,
    role: OwnershipRole,
    typeName: string | undefined,
    line: number,
    col: number,
    length: number,
    detail: string,
  ): BindingSummary => {
    const lane = bindings.length;
    const id = `binding:${lane}`;
    const range: LineRange = {
      start: { line, character: col },
      end: { line, character: col + Math.max(1, length) },
    };
    const summary: BindingSummary = {
      id,
      index: lane,
      name,
      role,
      typeName: typeName?.trim() || undefined,
      state: 'Active',
      lane,
      range,
    };
    bindings.push(summary);
    currentVerbScope.set(name, summary);
    rows.push({
      id: `${id}:bind`,
      bindingId: id,
      bindingName: name,
      bindingType: summary.typeName,
      role,
      kind: 'bind',
      state: 'Active',
      summary: `${name}${summary.typeName ? `: ${summary.typeName}` : ''}`,
      detail,
      lane,
      parentLane: lane,
      line: line + 1,
      character: col + 1,
      range,
    });
    return summary;
  };

  for (const { line, code } of lines) {
    const verbMatch = /\bverb\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/.exec(code);
    if (verbMatch) {
      currentVerbScope = new Map();
      currentVerbName = verbMatch[1];
      inVerbHeader = true;
    }

    if (inVerbHeader) {
      const paramRegex = /\b(erg|abs|ins|dat)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([^,)\n{]+)/g;
      let match: RegExpExecArray | null;
      while ((match = paramRegex.exec(code)) !== null) {
        const role = match[1] as OwnershipRole;
        const name = match[2];
        const typeName = match[3].trim();
        registerBinding(
          name,
          role,
          typeName,
          line,
          match.index,
          match[0].length,
          `Parameter of verb ${currentVerbName}`,
        );
      }
      if (code.includes('{')) {
        inVerbHeader = false;
      }
    } else {
      const localBindRegex = /\b(erg)\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s*:\s*([^=;\n]+))?\s*=/g;
      let match: RegExpExecArray | null;
      while ((match = localBindRegex.exec(code)) !== null) {
        const name = match[2];
        const typeName = match[3]?.trim();
        registerBinding(
          name,
          'erg',
          typeName,
          line,
          match.index,
          match[0].length,
          currentVerbName ? `Owned binding in ${currentVerbName}` : 'Owned binding',
        );
      }

      const callMatch = /\b([a-zA-Z_][a-zA-Z0-9_:]*)\s*\(/.exec(code);
      if (callMatch && !['if', 'case', 'return', 'drop', 'verb', 'for', 'repeat'].includes(callMatch[1])) {
        currentCallee = callMatch[1];
      }

      const argRoleRegex = /\b([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*(erg|abs|ins|dat)\s+([a-zA-Z_][a-zA-Z0-9_]*)/g;
      while ((match = argRoleRegex.exec(code)) !== null) {
        const param = match[1];
        const role = match[2] as OwnershipRole;
        const varName = match[3];
        const owner = currentVerbScope.get(varName);
        if (!owner) {
          continue;
        }
        const range: LineRange = {
          start: { line, character: match.index },
          end: { line, character: match.index + match[0].length },
        };
        const calleeLabel = currentCallee || 'call';
        if (role === 'abs') {
          rows.push({
            id: `${owner.id}:abs:${line}:${match.index}`,
            bindingId: owner.id,
            bindingName: owner.name,
            bindingType: owner.typeName,
            role: 'abs',
            kind: 'view',
            state: 'Frozen',
            summary: `abs ${owner.name} -> ${calleeLabel}(${param}:)`,
            detail: 'Read-only view (owner unchanged)',
            lane: owner.lane,
            parentLane: owner.lane,
            line: line + 1,
            character: match.index + 1,
            range,
          });
        } else if (role === 'ins') {
          rows.push({
            id: `${owner.id}:ins:${line}:${match.index}`,
            bindingId: owner.id,
            bindingName: owner.name,
            bindingType: owner.typeName,
            role: 'ins',
            kind: 'loan',
            state: 'Suspended',
            summary: `ins ${owner.name} -> ${calleeLabel}(${param}:)`,
            detail: 'Exclusive call-scope loan (restored after call)',
            lane: owner.lane,
            parentLane: owner.lane,
            line: line + 1,
            character: match.index + 1,
            range,
          });
        } else if (role === 'dat') {
          owner.state = 'Moved';
          rows.push({
            id: `${owner.id}:dat:${line}:${match.index}`,
            bindingId: owner.id,
            bindingName: owner.name,
            bindingType: owner.typeName,
            role: 'dat',
            kind: 'transfer',
            state: 'Moved',
            summary: `dat ${owner.name} -> ${calleeLabel}(${param}:)`,
            detail: 'Terminal ownership transfer to callee',
            lane: owner.lane,
            parentLane: owner.lane,
            line: line + 1,
            character: match.index + 1,
            range,
          });
        } else if (role === 'erg') {
          rows.push({
            id: `${owner.id}:erg:${line}:${match.index}`,
            bindingId: owner.id,
            bindingName: owner.name,
            bindingType: owner.typeName,
            role: 'erg',
            kind: 'transfer',
            state: 'Active',
            summary: `erg ${owner.name} -> ${calleeLabel}(${param}:)`,
            detail: 'Passed as erg value',
            lane: owner.lane,
            parentLane: owner.lane,
            line: line + 1,
            character: match.index + 1,
            range,
          });
        }
      }

      const caseDatRegex = /\bcase\s+dat\s+([a-zA-Z_][a-zA-Z0-9_]*)/g;
      while ((match = caseDatRegex.exec(code)) !== null) {
        const owner = currentVerbScope.get(match[1]);
        if (!owner) {
          continue;
        }
        owner.state = 'Moved';
        const range: LineRange = {
          start: { line, character: match.index },
          end: { line, character: match.index + match[0].length },
        };
        rows.push({
          id: `${owner.id}:casedat:${line}:${match.index}`,
          bindingId: owner.id,
          bindingName: owner.name,
          bindingType: owner.typeName,
          role: 'dat',
          kind: 'transfer',
          state: 'Moved',
          summary: `case dat ${owner.name}`,
          detail: 'Consumed by pattern match',
          lane: owner.lane,
          parentLane: owner.lane,
          line: line + 1,
          character: match.index + 1,
          range,
        });
      }

      const dropRegex = /\bdrop\s*\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\)/g;
      while ((match = dropRegex.exec(code)) !== null) {
        const owner = currentVerbScope.get(match[1]);
        if (!owner) {
          continue;
        }
        owner.state = 'Dropped';
        const range: LineRange = {
          start: { line, character: match.index },
          end: { line, character: match.index + match[0].length },
        };
        rows.push({
          id: `${owner.id}:drop:${line}:${match.index}`,
          bindingId: owner.id,
          bindingName: owner.name,
          bindingType: owner.typeName,
          role: 'drop',
          kind: 'cleanup',
          state: 'Dropped',
          summary: `drop(${owner.name})`,
          detail: 'Explicit drop',
          lane: owner.lane,
          parentLane: owner.lane,
          line: line + 1,
          character: match.index + 1,
          range,
        });
      }
    }

    for (const ch of code) {
      if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        if (braceDepth === 0 && currentVerbScope.size > 0) {
          const closingCol = code.indexOf('}');
          const scopeBindings = [...currentVerbScope.values()].reverse();
          for (const binding of scopeBindings) {
            if ((binding.role === 'erg' || binding.role === 'dat') && binding.state === 'Active') {
              const range: LineRange = {
                start: { line, character: Math.max(0, closingCol) },
                end: { line, character: Math.max(1, closingCol + 1) },
              };
              rows.push({
                id: `${binding.id}:scopeDrop:${line}`,
                bindingId: binding.id,
                bindingName: binding.name,
                bindingType: binding.typeName,
                role: 'drop',
                kind: 'cleanup',
                state: 'Dropped',
                summary: `scope exit -> drop ${binding.name}`,
                detail: `LIFO cleanup at end of ${currentVerbName || 'scope'}`,
                lane: binding.lane,
                parentLane: binding.lane,
                line: line + 1,
                character: Math.max(1, closingCol + 1),
                range,
              });
            }
          }
          currentVerbScope = new Map();
          currentVerbName = '';
          currentCallee = '';
        }
      }
    }
  }

  return {
    state: 'available',
    fileName,
    bindings,
    rows,
    laneCount: Math.max(1, bindings.length),
  };
}

function maskCommentsAndStrings(source: string): MaskedLine[] {
  const rawLines = source.split(/\r?\n/);
  const result: MaskedLine[] = [];
  let inDocstring = false;

  for (let line = 0; line < rawLines.length; line += 1) {
    const raw = rawLines[line];
    let code = '';
    let i = 0;
    let inString = false;
    while (i < raw.length) {
      if (inDocstring) {
        if (raw.startsWith('"""', i)) {
          inDocstring = false;
          code += '   ';
          i += 3;
        } else {
          code += ' ';
          i += 1;
        }
        continue;
      }
      if (inString) {
        if (raw[i] === '\\' && i + 1 < raw.length) {
          code += '  ';
          i += 2;
          continue;
        }
        if (raw[i] === '"') {
          inString = false;
        }
        code += ' ';
        i += 1;
        continue;
      }
      if (raw.startsWith('"""', i)) {
        inDocstring = true;
        code += '   ';
        i += 3;
        continue;
      }
      if (raw[i] === '"') {
        inString = true;
        code += ' ';
        i += 1;
        continue;
      }
      if (raw[i] === '#' || raw.startsWith('//', i)) {
        code += ' '.repeat(raw.length - i);
        break;
      }
      code += raw[i];
      i += 1;
    }
    result.push({ line, raw, code });
  }
  return result;
}
