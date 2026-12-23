import { FeatureSetPolicy, OperationType } from '../models';
import { TextRef } from '../services/text-ref.service';
import { DslDocument, DslOperation, DslRef } from './dsl-model';
import { parseDsl } from './dsl-parser';
import { formatDslCoords, formatDslFeature } from './dsl-writer';

/**
 * The name of the log feature, which is global (`*log`).
 */
export const DSL_LOG_FEATURE = 'log';

// the default indentation of feature lines, as written by the converter
const DEFAULT_INDENT = '  ';

/**
 * A line to insert into the DSL text.
 */
export interface DslLineInsertion {
  /**
   * The number of the line (1-N) after which the line is inserted, in the
   * text before any insertion.
   */
  afterLine: number;
  /**
   * The text of the line to insert.
   */
  text: string;
}

// quote a literal text of a log
function quoteLogText(text: string): string {
  return `'${text.trim()}'`;
}

function formatLogTextRef(ref: TextRef): string {
  const parts: string[] = [];
  if (ref.ordinal !== undefined) {
    parts.push(`${ref.ordinal}`);
  }
  parts.push(quoteLogText(ref.text));
  if (ref.within) {
    parts.push('in');
    if (ref.within.ordinal !== undefined) {
      parts.push(`${ref.within.ordinal}`);
    }
    parts.push(quoteLogText(ref.within.text));
  }
  if (ref.line !== undefined) {
    parts.push(ref.lineMode === 'from' ? 'from' : 'at', `${ref.line}`);
  }
  if (ref.fromEnd) {
    parts.push('from', 'end');
  }
  return parts.join(' ');
}

function formatLogRef(ref?: DslRef): string {
  if (!ref) {
    return '';
  }
  return ref.kind === 'search'
    ? formatLogTextRef(ref.ref)
    : formatDslCoords(ref.at, ref.run, ref.asIndex);
}

/**
 * Get the text of the log of an operation: its operation line as text,
 * with the literal texts (of references and values) trimmed and wrapped in
 * single quotes, the first letter uppercase, and a final dot; version tags
 * and rank are omitted. E.g. `add "the " before "red"` gives
 * `Add 'the' before 'red'.`
 * @param op The parsed operation.
 * @returns The log text.
 */
export function getDslLogText(op: DslOperation): string {
  const ref = formatLogRef(op.ref);
  const toRef = formatLogRef(op.toRef);
  const value = quoteLogText(op.value ?? '');
  let parts: string[];
  switch (op.type) {
    case OperationType.annotate:
      parts = ['annotate', ref];
      break;
    case OperationType.addBefore:
    case OperationType.addAfter:
      parts = [
        'add',
        value,
        op.type === OperationType.addBefore ? 'before' : 'after',
        ref,
      ];
      break;
    case OperationType.replace:
      parts = ['replace', ref, 'with', value];
      break;
    case OperationType.delete:
      parts = ['delete', ref];
      break;
    case OperationType.moveBefore:
    case OperationType.moveAfter:
      parts = [
        'move',
        ref,
        op.type === OperationType.moveBefore ? 'before' : 'after',
        toRef,
      ];
      break;
    case OperationType.swap:
      parts = ['swap', ref, 'with', toRef];
      break;
    default:
      parts = [];
      break;
  }
  const text = parts.filter(Boolean).join(' ');
  return text ? text.charAt(0).toUpperCase() + text.substring(1) + '.' : '';
}

/**
 * True if the operation has a log feature (`*log`, with any value).
 */
export function hasDslLog(op: DslOperation): boolean {
  return op.features.some(
    (f) => f.feature.isGlobal && f.feature.name === DSL_LOG_FEATURE,
  );
}

/**
 * Get the lines to insert into a DSL text to supply a log feature
 * (`- *log:="..."`) to each valid operation which has none (see
 * `getDslLogText`). The log line is inserted as the first line after the
 * operation line, unless that is a group line: then it comes after it.
 * It is indented like the line following the operation, when this is a
 * feature or group line of it.
 * @param text The DSL text.
 * @param doc The parsed text, when already available.
 * @returns The insertions, in the order of their lines.
 */
export function getDslLogInsertions(
  text: string,
  doc?: DslDocument,
): DslLineInsertion[] {
  const parsed = doc ?? parseDsl(text);
  const lines = text.split('\n');
  const insertions: DslLineInsertion[] = [];

  for (let i = 0; i < parsed.operations.length; i++) {
    const op = parsed.operations[i];
    if (!op.valid || hasDslLog(op)) {
      continue;
    }
    const log = getDslLogText(op);
    if (!log) {
      continue;
    }
    // the line following the operation line, if it belongs to it
    const next = parsed.lines[op.headLine];
    const nextOwn =
      next?.operationIndex === i &&
      (next.kind === 'feature' || next.kind === 'group');
    const afterLine =
      nextOwn && next.kind === 'group' ? op.headLine + 1 : op.headLine;
    const indent = nextOwn
      ? (/^\s*/.exec(lines[op.headLine])?.[0] ?? DEFAULT_INDENT)
      : DEFAULT_INDENT;
    insertions.push({
      afterLine,
      text:
        (indent || DEFAULT_INDENT) +
        formatDslFeature({
          name: DSL_LOG_FEATURE,
          value: log,
          isGlobal: true,
          setPolicy: FeatureSetPolicy.single,
        }),
    });
  }
  return insertions;
}

/**
 * Apply line insertions to a text.
 * @param text The text.
 * @param insertions The insertions, referring to the lines of the text.
 * @returns The text with the inserted lines.
 */
export function applyDslLineInsertions(
  text: string,
  insertions: readonly DslLineInsertion[],
): string {
  const lines = text.split('\n');
  const sorted = [...insertions].sort((a, b) => b.afterLine - a.afterLine);
  for (const ins of sorted) {
    lines.splice(ins.afterLine, 0, ins.text);
  }
  return lines.join('\n');
}

/**
 * Supply a log feature to each valid operation of a DSL text which has
 * none (see `getDslLogInsertions`).
 * @param text The DSL text.
 * @returns The new text, and the count of logs added.
 */
export function supplyDslLogs(text: string): { text: string; count: number } {
  const insertions = getDslLogInsertions(text);
  return {
    text: applyDslLineInsertions(text, insertions),
    count: insertions.length,
  };
}
