import { OperationFeature, OperationSource, OperationType } from '../models';
import { TextRef } from '../services/text-ref.service';

/**
 * A span of the DSL text, inside a single line: line number and columns
 * start from 1, and the end column is exclusive (as in Monaco).
 */
export interface DslSpan {
  line: number;
  start: number;
  end: number;
}

/**
 * The severity of a DSL diagnostic.
 */
export type DslSeverity = 'error' | 'warning';

/**
 * A diagnostic about the DSL text.
 */
export interface DslDiagnostic {
  severity: DslSeverity;
  message: string;
  span: DslSpan;
}

/**
 * A reference to a span of the input text of an operation, either by
 * searching for it, or by its numeric coordinates (`[ATxRUN]` for node
 * IDs, `[@ATxRUN]` for indexes).
 */
export type DslRef =
  | { kind: 'search'; ref: TextRef; span: DslSpan }
  | {
      kind: 'coords';
      at: number;
      run?: number;
      asIndex: boolean;
      span: DslSpan;
    };

/**
 * A feature of an operation.
 */
export interface DslFeature {
  feature: OperationFeature;
  span: DslSpan;
}

/**
 * An operation parsed from the DSL. Its references are still to be
 * resolved against its input text (see the DSL converter).
 */
export interface DslOperation {
  /**
   * The operation type.
   */
  type: OperationType;
  /**
   * The explicit input tag, if any.
   */
  inputTag?: string;
  /**
   * The explicit output tag, if any.
   */
  outputTag?: string;
  /**
   * The reference to the target text. This is undefined only for an
   * annotation of the whole text.
   */
  ref?: DslRef;
  /**
   * The reference to the second text: the move target, or the text to
   * swap with.
   */
  toRef?: DslRef;
  /**
   * The text to add or replace with.
   */
  value?: string;
  /**
   * The rank.
   */
  rank?: number;
  /**
   * The group ID.
   */
  groupId?: string;
  /**
   * The features.
   */
  features: DslFeature[];
  /**
   * The sources (from the preceding source lines).
   */
  sources: OperationSource[];
  /**
   * The number of the line with the operation.
   */
  headLine: number;
  /**
   * The span of the content of the operation line.
   */
  span: DslSpan;
  /**
   * The number of the last line of the operation (its last feature or group
   * line, if any; else the head line).
   */
  endLine: number;
  /**
   * False when the operation has syntax errors.
   */
  valid: boolean;
}

/**
 * The kind of a DSL line.
 */
export type DslLineKind =
  | 'blank'
  | 'comment'
  | 'source'
  | 'operation'
  | 'feature'
  | 'group';

/**
 * Information about a DSL line.
 */
export interface DslLineInfo {
  kind: DslLineKind;
  /**
   * The index of the operation this line belongs to (for operation,
   * feature and group lines), or -1.
   */
  operationIndex: number;
}

/**
 * A parsed DSL document.
 */
export interface DslDocument {
  /**
   * The operations, in their order.
   */
  operations: DslOperation[];
  /**
   * Information about each line (index 0 = line 1).
   */
  lines: DslLineInfo[];
  /**
   * The syntax diagnostics.
   */
  diagnostics: DslDiagnostic[];
  /**
   * True if there are syntax errors.
   */
  hasErrors: boolean;
}

/**
 * The operation keywords (verbs).
 */
export const DSL_VERBS = [
  'annotate',
  'add',
  'replace',
  'delete',
  'move',
  'swap',
] as const;

/**
 * All the DSL keywords. To be used as text, they must be quoted.
 */
export const DSL_KEYWORDS: readonly string[] = [
  ...DSL_VERBS,
  'before',
  'after',
  'with',
  'in',
  'at',
  'from',
  'end',
];
