import {
  FeatureSetPolicy,
  OperationFeature,
  OperationSource,
  OperationType,
} from '../models';
import { TextRef } from '../services/text-ref.service';
import { DSL_KEYWORDS, DslRef } from './dsl-model';

const KEYWORDS = new Set(DSL_KEYWORDS);

/**
 * Escape a text for a quoted DSL string: `\` becomes `\\`, `"` becomes
 * `\"`, LF `\n`, tab `\t`; CR is dropped.
 */
export function escapeDslString(value: string): string {
  return value
    .replace(/\r/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

/**
 * Format a text as a DSL string: bare when possible, else quoted. A text
 * is quoted when it is empty; includes whitespace, quotes, or backslashes;
 * is a keyword or a number (which would be read as an ordinal); or starts
 * with a character which could be read as tags, coordinates, or rank.
 *
 * @param value The text.
 * @param extraQuoted Additional characters requiring quotes (e.g. `:` for
 * source IDs).
 */
export function formatDslString(value: string, extraQuoted = ''): string {
  const needsQuotes =
    !value ||
    /[\s"\\]/.test(value) ||
    KEYWORDS.has(value) ||
    /^\d+$/.test(value) ||
    /^[([^]/.test(value) ||
    [...extraQuoted].some((c) => value.includes(c));
  return needsQuotes ? `"${escapeDslString(value)}"` : value;
}

/**
 * Format a text reference.
 */
export function formatTextRef(ref: TextRef): string {
  const parts: string[] = [];
  if (ref.ordinal !== undefined) {
    parts.push(`${ref.ordinal}`);
  }
  parts.push(formatDslString(ref.text));
  if (ref.within) {
    parts.push('in');
    if (ref.within.ordinal !== undefined) {
      parts.push(`${ref.within.ordinal}`);
    }
    parts.push(formatDslString(ref.within.text));
  }
  if (ref.line !== undefined) {
    parts.push(ref.lineMode === 'from' ? 'from' : 'at', `${ref.line}`);
  }
  if (ref.fromEnd) {
    parts.push('from', 'end');
  }
  return parts.join(' ');
}

/**
 * Format coordinates as a DSL reference: `[ATxRUN]` for node IDs,
 * `[@ATxRUN]` for indexes; the run is omitted when it is 0 or 1.
 */
export function formatDslCoords(
  at: number,
  run: number | undefined,
  asIndex = false,
): string {
  const r = run !== undefined && run > 1 ? `x${run}` : '';
  return `[${asIndex ? '@' : ''}${at}${r}]`;
}

/**
 * Format a DSL reference.
 */
export function formatDslRef(ref: DslRef): string {
  return ref.kind === 'search'
    ? formatTextRef(ref.ref)
    : formatDslCoords(ref.at, ref.run, ref.asIndex);
}

/**
 * Format a feature line (without indentation).
 */
export function formatDslFeature(feature: OperationFeature): string {
  let s = '- ';
  if (feature.isNegated) s += '!';
  if (feature.isGlobal) s += '*';
  s += feature.name;
  if (feature.isShortLived) s += '^';
  const policy = feature.setPolicy ?? FeatureSetPolicy.multiple;
  if (feature.value || policy !== FeatureSetPolicy.multiple) {
    s +=
      policy === FeatureSetPolicy.single
        ? ':='
        : policy === FeatureSetPolicy.singleFirst
          ? '=='
          : '=';
    s += formatDslString(feature.value ?? '');
  }
  return s;
}

/**
 * Format a group line.
 */
export function formatDslGroup(groupId: string): string {
  return '@' + formatDslString(groupId);
}

/**
 * Format a source line, `$ID:TYPE[:RANK][:NOTE]`.
 */
export function formatDslSource(source: OperationSource): string {
  let s =
    '$' +
    formatDslString(source.id, ':') +
    ':' +
    formatDslString(source.type, ':');
  const note = source.note ?? '';
  if (source.rank) {
    s += `:${source.rank}`;
  } else if (note && /^\d+(:|$)/.test(note.trim())) {
    // a note looking like a rank needs an explicit rank 0
    s += ':0';
  }
  if (note) {
    // a note is free text up to the end of the line, unless it needs
    // quotes to preserve its whitespace, line feeds, or leading quote
    const quoted =
      note !== note.trim() || /[\n\r\t]/.test(note) || note.startsWith('"');
    s += ':' + (quoted ? `"${escapeDslString(note)}"` : note);
  }
  return s;
}

/**
 * The parts of an operation line, with its references already formatted.
 */
export interface DslOperationHead {
  type: OperationType;
  inputTag?: string;
  outputTag?: string;
  ref?: string;
  toRef?: string;
  value?: string;
  rank?: number;
}

/**
 * Format an operation line.
 */
export function formatDslOperationHead(head: DslOperationHead): string {
  const parts: string[] = [];
  if (head.inputTag || head.outputTag) {
    parts.push(
      head.outputTag
        ? `(${head.inputTag ?? ''}:${head.outputTag})`
        : `(${head.inputTag})`,
    );
  }
  const value = formatDslString(head.value ?? '');
  switch (head.type) {
    case OperationType.annotate:
      parts.push('annotate');
      if (head.ref) {
        parts.push(head.ref);
      }
      break;
    case OperationType.addBefore:
    case OperationType.addAfter:
      parts.push(
        'add',
        value,
        head.type === OperationType.addBefore ? 'before' : 'after',
        head.ref ?? '',
      );
      break;
    case OperationType.replace:
      parts.push('replace', head.ref ?? '', 'with', value);
      break;
    case OperationType.delete:
      parts.push('delete', head.ref ?? '');
      break;
    case OperationType.moveBefore:
    case OperationType.moveAfter:
      parts.push(
        'move',
        head.ref ?? '',
        head.type === OperationType.moveBefore ? 'before' : 'after',
        head.toRef ?? '',
      );
      break;
    case OperationType.swap:
      parts.push('swap', head.ref ?? '', 'with', head.toRef ?? '');
      break;
  }
  if (head.rank) {
    parts.push(`^${head.rank}`);
  }
  return parts.join(' ');
}
