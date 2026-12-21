import { FeatureSetPolicy, LabeledId } from '../models';
import type {
  FeatureMap,
  FeaturePropMap,
  FeatureValueSvgMap,
} from '../components/feature-editor/feature-editor.component';
import { DSL_KEYWORDS, DSL_VERBS } from './dsl-model';
import { DslToken, tokenizeDslLine } from './dsl-tokenizer';
import { formatDslString } from './dsl-writer';

/**
 * The context of the DSL language services: the data used to suggest
 * values and describe them. All its members are optional.
 */
export interface DslLanguageContext {
  /**
   * The features (ID=name and label), when using a closed list.
   */
  featureNames?: readonly LabeledId[];
  /**
   * The values of the features with a closed set of values, keyed by
   * feature name.
   */
  featureValues?: FeatureMap;
  /**
   * The preset properties of features, keyed by feature name: their set
   * policy defines the operator inserted with their name.
   */
  featureProps?: FeaturePropMap;
  /**
   * The SVG codes of feature values, keyed by `name:value`.
   */
  valueSvgs?: FeatureValueSvgMap;
  /**
   * The names of the multi-valued features, whose value is a list of
   * values separated by spaces.
   */
  multiValuedFeatureIds?: readonly string[];
  /**
   * The source IDs, when using a closed list.
   */
  sourceIds?: readonly LabeledId[];
  /**
   * The source types, when using a closed list.
   */
  sourceTypes?: readonly LabeledId[];
  /**
   * The tags of the versions, for input tags.
   */
  versionTags?: readonly string[];
  /**
   * The group IDs already used, for group lines.
   */
  groupIds?: readonly string[];
  /**
   * A function returning the input text of the operation at the specified
   * line (1-N), if known: its words are suggested for references.
   */
  getInputText?: (line: number) => string | undefined;
}

/**
 * The kind of a DSL suggestion.
 */
export type DslSuggestionKind =
  | 'verb'
  | 'keyword'
  | 'operator'
  | 'tag'
  | 'text'
  | 'feature'
  | 'value'
  | 'source-id'
  | 'source-type'
  | 'group'
  | 'line';

/**
 * A suggestion for completing the DSL text.
 */
export interface DslSuggestion {
  /**
   * The label shown to users.
   */
  label: string;
  /**
   * The text to insert. When it includes `$0`, this marks where the caret
   * goes after inserting it (`$0` itself is not inserted).
   */
  insertText: string;
  /**
   * The kind of suggestion.
   */
  kind: DslSuggestionKind;
  /**
   * A short detail, e.g. the ID inserted for a label.
   */
  detail?: string;
  /**
   * A longer description (Markdown).
   */
  documentation?: string;
  /**
   * The SVG code of a feature value, to show as a preview.
   */
  svg?: string;
  /**
   * True to suggest again after inserting this suggestion, as it is
   * followed by other suggestions (e.g. the value after a feature name).
   */
  retrigger?: boolean;
}

/**
 * The suggestions at a position of a DSL line.
 */
export interface DslSuggestions {
  /**
   * The start column (1-N) of the text to be replaced by a suggestion,
   * i.e. the partial token before the caret.
   */
  start: number;
  /**
   * The end column (exclusive) of the text to be replaced.
   */
  end: number;
  /**
   * The text typed before the caret, which suggestions replace.
   */
  prefix: string;
  /**
   * The suggestions.
   */
  items: DslSuggestion[];
  /**
   * The hints about what can follow, for users: each is either a
   * suggestion to insert, or a placeholder for text to type (with
   * `insertText` like `"$0"`).
   */
  hints: DslSuggestion[];
}

/**
 * A description of a portion of a DSL line, for users hovering it.
 */
export interface DslHover {
  /**
   * The start column (1-N).
   */
  start: number;
  /**
   * The end column (exclusive).
   */
  end: number;
  /**
   * The description (Markdown).
   */
  contents: string;
  /**
   * The SVG code of a feature value, to show as a preview.
   */
  svg?: string;
}

const VERBS = new Set<string>(DSL_VERBS);
const KEYWORDS = new Set(DSL_KEYWORDS);
const COORDS_RE = /^\[@?\d+(?:[x×]\d+)?\]$/;
const TAGS_RE = /^\([^()\s]*\)$/;
const RANK_RE = /^\^\d+$/;
const INT_RE = /^\d+$/;
// a word of a text: letters/digits/marks, or any single other character
const WORD_RE = /[\p{L}\p{N}\p{M}]+|[^\s\p{L}\p{N}\p{M}]/gu;
const MAX_WORDS = 500;

/**
 * Short descriptions of the verbs and keywords.
 */
export const DSL_KEYWORD_DOCS: Readonly<Record<string, string>> = Object.freeze(
  {
    annotate:
      '`annotate [REF]`: add features to the referenced text, or to the ' +
      'whole text when there is no reference.',
    add: '`add TEXT before|after REF`: add a text before or after the referenced text.',
    replace: '`replace REF with TEXT`: replace the referenced text.',
    delete: '`delete REF`: delete the referenced text.',
    move: '`move REF before|after REF`: move the first text before or after the second one.',
    swap: '`swap REF with REF`: swap two texts.',
    before: 'before the referenced text',
    after: 'after the referenced text',
    with: 'introduces the replacement text, or the text to swap with',
    in: '`in [N] TEXT`: find the text inside its N-th container text',
    at: '`at N`: find the text in line N',
    from: '`from N`: find the text from line N; `from end`: count from the end',
    end: '`from end`: count matches from the end of the text',
  },
);

// what can come next at a position of an operation line
interface Expectation {
  keywords: Set<string>;
  verbs?: boolean;
  tags?: boolean;
  rank?: boolean;
  // text to search (ref), its container, or new text
  text?: 'ref' | 'container' | 'new';
  coords?: boolean;
  line?: boolean;
}

const newExpectation = (...keywords: string[]): Expectation => ({
  keywords: new Set(keywords),
});

function mergeExpectations(a: Expectation, b: Expectation): Expectation {
  return {
    keywords: new Set([...a.keywords, ...b.keywords]),
    verbs: a.verbs || b.verbs,
    tags: a.tags || b.tags,
    rank: a.rank || b.rank,
    text: a.text ?? b.text,
    coords: a.coords || b.coords,
    line: a.line || b.line,
  };
}

// an element of the syntax of an operation, after its verb
type OpElement =
  | { kind: 'ref'; optional?: boolean }
  | { kind: 'keyword'; words: string[] }
  | { kind: 'text' };

const OP_SYNTAX: Readonly<Record<string, OpElement[]>> = {
  annotate: [{ kind: 'ref', optional: true }],
  add: [
    { kind: 'text' },
    { kind: 'keyword', words: ['before', 'after'] },
    { kind: 'ref' },
  ],
  replace: [
    { kind: 'ref' },
    { kind: 'keyword', words: ['with'] },
    { kind: 'text' },
  ],
  delete: [{ kind: 'ref' }],
  move: [
    { kind: 'ref' },
    { kind: 'keyword', words: ['before', 'after'] },
    { kind: 'ref' },
  ],
  swap: [
    { kind: 'ref' },
    { kind: 'keyword', words: ['with'] },
    { kind: 'ref' },
  ],
};

const isText = (t: DslToken | undefined): boolean =>
  !!t && !t.error && (t.quoted || !KEYWORDS.has(t.value));

const isKeyword = (t: DslToken | undefined, ...words: string[]): boolean =>
  !!t && !t.quoted && words.includes(t.value);

// the result of walking a part of an operation: either the index of the
// next token, or the expectation when the tokens end inside it (complete
// is true when what was read is complete, so that what follows it is
// expected too), or null for a syntax error
type WalkResult =
  | { i: number; expect?: undefined }
  | { expect: Expectation; complete: boolean }
  | null;

function walkRef(tokens: DslToken[], i: number): WalkResult {
  const n = tokens.length;
  if (i >= n) {
    return {
      expect: { ...newExpectation(), text: 'ref', coords: true },
      complete: false,
    };
  }
  if (!tokens[i].quoted && COORDS_RE.test(tokens[i].value)) {
    return i + 1 >= n
      ? { expect: newExpectation(), complete: true }
      : { i: i + 1 };
  }

  // [ORD] TEXT
  const readText = (
    j: number,
    what: 'ref' | 'container',
  ): { j: number } | WalkResult => {
    if (!tokens[j].quoted && INT_RE.test(tokens[j].value)) {
      if (j + 1 >= n) {
        // either an ordinal or the text itself
        const words = what === 'ref' ? ['in', 'at', 'from'] : ['at', 'from'];
        return {
          expect: { ...newExpectation(...words), text: what },
          complete: true,
        };
      }
      if (isText(tokens[j + 1])) {
        j++;
      }
    }
    if (!isText(tokens[j])) {
      return null;
    }
    return { j: j + 1 };
  };

  let r = readText(i, 'ref');
  if (!r || !('j' in r)) {
    return r as WalkResult;
  }
  i = r.j;
  let hasIn = false;
  for (;;) {
    if (i >= n) {
      const words = hasIn ? ['at', 'from'] : ['in', 'at', 'from'];
      return { expect: newExpectation(...words), complete: true };
    }
    const t = tokens[i];
    if (isKeyword(t, 'in') && !hasIn) {
      hasIn = true;
      if (i + 1 >= n) {
        return {
          expect: { ...newExpectation(), text: 'container' },
          complete: false,
        };
      }
      r = readText(i + 1, 'container');
      if (!r || !('j' in r)) {
        return r as WalkResult;
      }
      i = r.j;
      continue;
    }
    if (isKeyword(t, 'at', 'from')) {
      if (i + 1 >= n) {
        return {
          expect: {
            ...newExpectation(...(t.value === 'from' ? ['end'] : [])),
            line: true,
          },
          complete: false,
        };
      }
      const next = tokens[i + 1];
      if (
        !(t.value === 'from' && isKeyword(next, 'end')) &&
        (next.quoted || !INT_RE.test(next.value))
      ) {
        return null;
      }
      i += 2;
      continue;
    }
    return { i };
  }
}

// get what is expected after the specified complete tokens of an
// operation line, or null on syntax errors
function analyzeOperation(tokens: DslToken[]): Expectation | null {
  const n = tokens.length;
  let i = 0;
  let hasRank = false;
  let hasTags = false;
  if (i < n && !tokens[i].quoted && RANK_RE.test(tokens[i].value)) {
    hasRank = true;
    i++;
  }
  if (i < n && !tokens[i].quoted && TAGS_RE.test(tokens[i].value)) {
    hasTags = true;
    i++;
  }
  if (i >= n) {
    return {
      ...newExpectation(),
      verbs: true,
      tags: !hasTags,
      rank: !hasRank && !hasTags,
    };
  }
  const verb = tokens[i];
  if (verb.quoted || !VERBS.has(verb.value)) {
    return null;
  }
  i++;
  const syntax = OP_SYNTAX[verb.value];
  // the expectation of a complete reference, pending the next element
  let pending: Expectation | undefined;

  for (let e = 0; e < syntax.length; e++) {
    const element = syntax[e];
    if (i >= n) {
      let expect: Expectation;
      switch (element.kind) {
        case 'keyword':
          expect = newExpectation(...element.words);
          break;
        case 'text':
          expect = { ...newExpectation(), text: 'new' };
          break;
        default:
          expect = { ...newExpectation(), text: 'ref', coords: true };
          break;
      }
      return pending ? mergeExpectations(pending, expect) : expect;
    }
    pending = undefined;
    switch (element.kind) {
      case 'keyword':
        if (!isKeyword(tokens[i], ...element.words)) {
          return null;
        }
        i++;
        break;
      case 'text':
        if (!isText(tokens[i])) {
          return null;
        }
        i++;
        break;
      case 'ref': {
        const r = walkRef(tokens, i);
        if (!r) {
          return null;
        }
        if (r.expect) {
          if (!r.complete || e === syntax.length - 1) {
            return r.expect;
          }
          // the reference may go on, or be followed by the next element
          pending = r.expect;
          i = n;
          break;
        }
        i = r.i;
        break;
      }
    }
  }
  return i >= n ? (pending ?? newExpectation()) : null;
}

// the partial token before the caret, if any, and the complete tokens
// before it
function splitAtCaret(
  line: string,
  column: number,
): { tokens: DslToken[]; partial?: DslToken; start: number } {
  const before = line.substring(0, column - 1);
  const tokens = tokenizeDslLine(before);
  const last = tokens[tokens.length - 1];
  // the last token is partial when the caret touches it (an unterminated
  // string is partial even after whitespace)
  if (
    last &&
    (last.end === column ||
      (last.quoted && last.error === 'Unterminated quoted string'))
  ) {
    tokens.pop();
    return { tokens, partial: last, start: last.start };
  }
  return { tokens, start: column };
}

const startsWithCi = (text: string, prefix: string): boolean =>
  !prefix || text.toLowerCase().startsWith(prefix.toLowerCase());

// filter by prefix, matching either the label or the inserted text
function filterItems(items: DslSuggestion[], prefix: string): DslSuggestion[] {
  if (!prefix) {
    return items;
  }
  const p = prefix.toLowerCase();
  return items.filter(
    (s) =>
      s.label.toLowerCase().includes(p) ||
      s.insertText.toLowerCase().startsWith(p),
  );
}

function labeledItems(
  ids: readonly LabeledId[] | undefined,
  kind: DslSuggestionKind,
  insert: (id: string) => string,
  retrigger = false,
): DslSuggestion[] {
  return (ids ?? []).map((l) => ({
    label: l.label || l.id,
    insertText: insert(l.id),
    kind,
    detail: l.label && l.label !== l.id ? l.id : undefined,
    retrigger: retrigger || undefined,
  }));
}

/**
 * Get the distinct words of a text, in their order, for suggesting
 * references: sequences of letters, digits and marks, and any other single
 * character (e.g. punctuation).
 * @param text The text.
 * @param max The maximum number of words to get.
 */
export function getDslTextWords(text: string, max = MAX_WORDS): string[] {
  const words = new Set<string>();
  for (const m of text.matchAll(WORD_RE)) {
    words.add(m[0]);
    if (words.size >= max) {
      break;
    }
  }
  return [...words];
}

// suggestions for the expectations of an operation line
function getOperationSuggestions(
  expect: Expectation,
  partial: DslToken | undefined,
  lineNumber: number,
  context: DslLanguageContext,
): { items: DslSuggestion[]; hints: DslSuggestion[] } {
  const items: DslSuggestion[] = [];
  const hints: DslSuggestion[] = [];
  const quoted = partial?.quoted;

  if (!quoted) {
    if (expect.verbs) {
      for (const verb of DSL_VERBS) {
        const s: DslSuggestion = {
          label: verb,
          insertText: verb + ' ',
          kind: 'verb',
          documentation: DSL_KEYWORD_DOCS[verb],
          retrigger: true,
        };
        items.push(s);
        hints.push(s);
      }
    }
    if (expect.tags) {
      for (const tag of context.versionTags ?? []) {
        items.push({
          label: `(${tag})`,
          insertText: `(${tag}) `,
          kind: 'tag',
          detail: 'input version',
          retrigger: true,
        });
      }
      hints.push({
        label: '(vN)',
        insertText: '($0)',
        kind: 'tag',
        documentation: 'input version tag: `(vIN)`, `(vIN:vOUT)`, or `(:vOUT)`',
      });
    }
    if (expect.rank) {
      hints.push({
        label: '^N',
        insertText: '^$0',
        kind: 'operator',
        documentation: 'the rank of the operation',
      });
    }
    for (const word of expect.keywords) {
      const s: DslSuggestion = {
        label: word,
        insertText: word + ' ',
        kind: 'keyword',
        documentation: DSL_KEYWORD_DOCS[word],
        retrigger: true,
      };
      items.push(s);
      hints.push(s);
    }
    if (expect.coords) {
      hints.push({
        label: '[IDxN]',
        insertText: '[$0]',
        kind: 'text',
        documentation:
          'coordinates: `[ID]` or `[IDxRUN]` by node ID, `[@INDEX]` or ' +
          '`[@INDEXxRUN]` by index',
      });
    }
    if (expect.line) {
      hints.push({
        label: 'N',
        insertText: '',
        kind: 'text',
        documentation: 'a line number',
      });
    }
  }

  if (expect.text) {
    const what =
      expect.text === 'new'
        ? 'the new text'
        : expect.text === 'container'
          ? 'the container text'
          : 'the text to refer to';
    hints.push({
      label: '"text"',
      insertText: '"$0"',
      kind: 'text',
      documentation: `${what} (quotes are needed only with spaces, quotes, keywords, or numbers)`,
    });
    if (expect.text !== 'new') {
      const text = context.getInputText?.(lineNumber);
      if (text) {
        for (const word of getDslTextWords(text)) {
          items.push({
            label: word,
            insertText: quoted
              ? `"${formatDslString(word).replace(/^"|"$/g, '')}"`
              : formatDslString(word),
            kind: 'text',
            detail: 'text',
          });
        }
      }
    }
  }
  return { items, hints };
}

// the parts of a feature line: flags, name, operator, value (columns 1-N)
interface FeatureLineParts {
  nameStart: number;
  nameEnd: number;
  name: string;
  opStart: number;
  operator: string;
  valueStart: number;
  value: string;
}

function parseFeatureLine(line: string, dash: number): FeatureLineParts {
  let i = dash + 1;
  while (i < line.length && /\s/.test(line[i])) i++;
  while (i < line.length && (line[i] === '!' || line[i] === '*')) i++;
  const nameStart = i;
  while (i < line.length && !/[\s=:^]/.test(line[i])) i++;
  const nameEnd = i;
  if (line[i] === '^') i++;
  while (i < line.length && /\s/.test(line[i])) i++;
  const opStart = i;
  let operator = '';
  if (line.startsWith(':=', i) || line.startsWith('==', i)) {
    operator = line.substring(i, i + 2);
  } else if (line[i] === '=') {
    operator = '=';
  }
  i += operator.length;
  while (i < line.length && /\s/.test(line[i])) i++;
  return {
    nameStart: nameStart + 1,
    nameEnd: nameEnd + 1,
    name: line.substring(nameStart, nameEnd),
    opStart: opStart + 1,
    operator,
    valueStart: i + 1,
    value: line.substring(i),
  };
}

const POLICY_OPERATORS: Record<number, string> = {
  [FeatureSetPolicy.multiple]: '=',
  [FeatureSetPolicy.single]: ':=',
  [FeatureSetPolicy.singleFirst]: '==',
};

// strip the optional prefix of a closed value (up to its first colon)
function stripValuePrefix(value: string): string {
  const i = value.indexOf(':');
  return i > -1 ? value.substring(i + 1) : value;
}

function getValueSvg(
  context: DslLanguageContext,
  name: string,
  value: string,
): string | undefined {
  return context.valueSvgs?.[`${name}:${value}`];
}

function getFeatureSuggestions(
  line: string,
  column: number,
  dash: number,
  context: DslLanguageContext,
): DslSuggestions {
  const parts = parseFeatureLine(line, dash);
  const empty = (start = column): DslSuggestions => ({
    start,
    end: column,
    prefix: line.substring(start - 1, column - 1),
    items: [],
    hints: [],
  });

  // name
  if (column <= parts.nameEnd) {
    if (column < parts.nameStart) {
      return empty();
    }
    const result = empty(parts.nameStart);
    result.items = labeledItems(context.featureNames, 'feature', (id) => {
      // the operator, unless already present, from the preset policy
      if (parts.operator) {
        return id;
      }
      const policy = context.featureProps?.[id]?.setPolicy;
      return id + (POLICY_OPERATORS[policy ?? 0] ?? '=');
    }).map((s, i) => {
      // after the operator, suggest the values, if any
      const id = context.featureNames![i].id;
      return !parts.operator && context.featureValues?.[id]?.length
        ? { ...s, retrigger: true }
        : s;
    });
    result.items = filterItems(result.items, result.prefix);
    result.hints = [
      {
        label: 'NAME',
        insertText: '',
        kind: 'feature',
        documentation:
          'the feature name, optionally preceded by `!` (negated) and/or ' +
          '`*` (global), and followed by `^` (short-lived)',
      },
    ];
    return result;
  }

  // operator
  if (!parts.operator) {
    if (column < parts.opStart) {
      return empty();
    }
    const result = empty(parts.opStart);
    const ops: DslSuggestion[] = [
      {
        label: '=',
        insertText: '=',
        kind: 'operator',
        documentation: 'add the value (multiple values allowed)',
      },
      {
        label: ':=',
        insertText: ':=',
        kind: 'operator',
        documentation: 'set the value, replacing any other value',
      },
      {
        label: '==',
        insertText: '==',
        kind: 'operator',
        documentation: 'set the value only if there is none',
      },
    ];
    const retrigger = !!context.featureValues?.[parts.name]?.length;
    result.items = ops.map((o) => ({
      ...o,
      retrigger: retrigger || undefined,
    }));
    result.hints = result.items;
    return result;
  }

  // value
  if (column < parts.valueStart) {
    return empty();
  }
  const typed = line.substring(parts.valueStart - 1, column - 1);
  const multi = context.multiValuedFeatureIds?.includes(parts.name);
  let start = parts.valueStart;
  let inQuotes = false;
  if (typed.startsWith('"')) {
    inQuotes = true;
    // in a quoted list of values, complete the last one
    const lastSpace = multi ? typed.lastIndexOf(' ') : -1;
    start = parts.valueStart + (lastSpace > -1 ? lastSpace + 1 : 1);
  }
  const result = empty(start);
  const values = context.featureValues?.[parts.name];
  result.items = filterItems(
    labeledItems(values, 'value', (id) =>
      inQuotes ? id : formatDslString(id),
    ).map((s, i) => {
      const svg = getValueSvg(context, parts.name, values![i].id);
      return svg ? { ...s, svg } : s;
    }),
    result.prefix,
  );
  result.hints = [
    {
      label: '"value"',
      insertText: '"$0"',
      kind: 'value',
      documentation: multi
        ? 'the values, separated by spaces (quote them when more than one)'
        : 'the value (quoted when it has spaces)',
    },
  ];
  return result;
}

function getSourceSuggestions(
  line: string,
  column: number,
  dollar: number,
  context: DslLanguageContext,
): DslSuggestions {
  // find the colons outside quotes before the caret
  const colons: number[] = [];
  let quoted = false;
  for (let i = dollar + 1; i < column - 1; i++) {
    if (line[i] === '\\' && quoted) {
      i++;
    } else if (line[i] === '"') {
      quoted = !quoted;
    } else if (line[i] === ':' && !quoted) {
      colons.push(i);
    }
  }
  const start = (colons.length ? colons[colons.length - 1] : dollar) + 2;
  const result: DslSuggestions = {
    start,
    end: column,
    prefix: line.substring(start - 1, column - 1),
    items: [],
    hints: [],
  };
  switch (colons.length) {
    case 0:
      result.items = labeledItems(
        context.sourceIds,
        'source-id',
        (id) => formatDslString(id, ':') + ':',
        true,
      );
      result.hints = [
        {
          label: 'ID:TYPE',
          insertText: '',
          kind: 'source-id',
          documentation:
            '`$ID:TYPE[:RANK][:NOTE]`: a source of the following ' +
            'operations; `$` alone clears the sources',
        },
      ];
      break;
    case 1:
      result.items = labeledItems(context.sourceTypes, 'source-type', (id) =>
        formatDslString(id, ':'),
      );
      result.hints = [
        {
          label: 'TYPE',
          insertText: '',
          kind: 'source-type',
          documentation: 'the source type',
        },
      ];
      break;
    default:
      result.hints = [
        {
          label: ':RANK:NOTE',
          insertText: '',
          kind: 'source-type',
          documentation: 'the optional rank and note of the source',
        },
      ];
      break;
  }
  result.items = filterItems(result.items, result.prefix);
  return result;
}

const LINE_STARTERS: DslSuggestion[] = [
  {
    label: '$',
    insertText: '$',
    kind: 'line',
    documentation:
      '`$ID:TYPE[:RANK][:NOTE]`: a source of the following operations',
    retrigger: true,
  },
  {
    label: '-',
    insertText: '- ',
    kind: 'line',
    documentation: '`- NAME=VALUE`: a feature of the preceding operation',
    retrigger: true,
  },
  {
    label: '@',
    insertText: '@',
    kind: 'line',
    documentation: '`@GROUP`: the group of the preceding operation',
    retrigger: true,
  },
  {
    label: '#',
    insertText: '# ',
    kind: 'line',
    documentation: 'a comment',
  },
];

/**
 * Get the suggestions for completing a DSL line at the specified caret
 * position, and the hints about what can follow it.
 * @param line The text of the line.
 * @param column The caret column (1-N).
 * @param lineNumber The line number (1-N), used to get the input text of
 * the operation.
 * @param context The language context.
 * @returns The suggestions.
 */
export function getDslSuggestions(
  line: string,
  column: number,
  lineNumber = 1,
  context: DslLanguageContext = {},
): DslSuggestions {
  column = Math.max(1, Math.min(column, line.length + 1));
  const first = line.search(/\S/);
  const result: DslSuggestions = {
    start: column,
    end: column,
    prefix: '',
    items: [],
    hints: [],
  };

  // special lines: only when the caret is past their first character
  if (first > -1 && column > first + 1) {
    switch (line[first]) {
      case '#':
        return result;
      case '-':
        return getFeatureSuggestions(line, column, first, context);
      case '$':
        return getSourceSuggestions(line, column, first, context);
      case '@': {
        const start = first + 2;
        const groups = labeledItems(
          (context.groupIds ?? []).map((id) => ({ id, label: id })),
          'group',
          (id) => formatDslString(id),
        );
        const prefix = line.substring(start - 1, column - 1);
        return {
          start,
          end: column,
          prefix,
          items: filterItems(groups, prefix),
          hints: [
            {
              label: 'GROUP',
              insertText: '',
              kind: 'group',
              documentation: 'the group ID',
            },
          ],
        };
      }
    }
  }

  // operation line
  const { tokens, partial, start } = splitAtCaret(line, column);
  result.start = start;
  result.prefix = line.substring(start - 1, column - 1);
  const expect = analyzeOperation(tokens);
  if (!expect) {
    return result;
  }
  const { items, hints } = getOperationSuggestions(
    expect,
    partial,
    lineNumber,
    context,
  );
  result.items = items;
  result.hints = hints;
  if (!tokens.length && !partial?.quoted) {
    result.items.push(...LINE_STARTERS);
    result.hints.push(...LINE_STARTERS);
  }
  result.items = filterItems(result.items, result.prefix);
  return result;
}

// the token of a line including the specified column
function tokenAt(line: string, column: number): DslToken | undefined {
  return tokenizeDslLine(line).find((t) => t.start <= column && column < t.end);
}

const describeLabeled = (
  list: readonly LabeledId[] | undefined,
  id: string,
  what: string,
): string => {
  const item = list?.find((l) => l.id === id);
  return item && item.label !== id
    ? `${what} **${item.label}** (\`${id}\`)`
    : `${what} \`${id}\``;
};

/**
 * Get the description of the portion of a DSL line at the specified
 * column, if any.
 * @param line The text of the line.
 * @param column The column (1-N).
 * @param context The language context.
 * @returns The description, or undefined.
 */
export function getDslHover(
  line: string,
  column: number,
  context: DslLanguageContext = {},
): DslHover | undefined {
  const first = line.search(/\S/);
  if (first === -1 || column <= first) {
    return undefined;
  }
  switch (line[first]) {
    case '#':
      return undefined;

    case '-': {
      const parts = parseFeatureLine(line, first);
      if (column >= parts.nameStart && column < parts.nameEnd) {
        const props = context.featureProps?.[parts.name];
        let contents = describeLabeled(
          context.featureNames,
          parts.name,
          'feature',
        );
        if (context.multiValuedFeatureIds?.includes(parts.name)) {
          contents += ', multi-valued';
        }
        if (props) {
          contents += `, default operator \`${POLICY_OPERATORS[props.setPolicy] ?? '='}\``;
        }
        return { start: parts.nameStart, end: parts.nameEnd, contents };
      }
      if (parts.operator && column >= parts.valueStart && parts.value.trim()) {
        const token = tokenizeDslLine(parts.value)[0];
        if (!token) {
          return undefined;
        }
        const multi = context.multiValuedFeatureIds?.includes(parts.name);
        const values = multi
          ? token.value.split(/\s+/).filter(Boolean)
          : [token.value];
        const descriptions = values.map((v) =>
          describeLabeled(
            context.featureValues?.[parts.name],
            stripValuePrefix(v),
            'value',
          ),
        );
        const svg = values
          .map((v) => getValueSvg(context, parts.name, stripValuePrefix(v)))
          .find(Boolean);
        return {
          start: parts.valueStart,
          end: parts.valueStart + token.raw.length,
          contents: descriptions.join('; '),
          svg,
        };
      }
      return undefined;
    }

    case '$': {
      const rest = line.substring(first + 1);
      const m =
        /^("(?:[^"\\]|\\.)*"|[^:]*)(?::("(?:[^"\\]|\\.)*"|[^:]*))?/.exec(rest);
      if (!m) {
        return undefined;
      }
      const unquote = (s: string) =>
        s.startsWith('"') ? s.substring(1, s.length - 1) : s;
      const idStart = first + 2;
      const idEnd = idStart + m[1].length;
      if (column >= idStart && column < idEnd && m[1]) {
        return {
          start: idStart,
          end: idEnd,
          contents: describeLabeled(context.sourceIds, unquote(m[1]), 'source'),
        };
      }
      if (m[2] !== undefined) {
        const typeStart = idEnd + 1;
        const typeEnd = typeStart + m[2].length;
        if (column >= typeStart && column < typeEnd && m[2]) {
          return {
            start: typeStart,
            end: typeEnd,
            contents: describeLabeled(
              context.sourceTypes,
              unquote(m[2]),
              'source type',
            ),
          };
        }
      }
      return undefined;
    }

    case '@':
      return undefined;
  }

  const token = tokenAt(line, column);
  if (!token || token.quoted) {
    return undefined;
  }
  const doc = DSL_KEYWORD_DOCS[token.value];
  if (doc) {
    return { start: token.start, end: token.end, contents: doc };
  }
  if (TAGS_RE.test(token.value)) {
    return {
      start: token.start,
      end: token.end,
      contents:
        'version tags: `(vIN)` input, `(vIN:vOUT)` input and output, ' +
        '`(:vOUT)` output',
    };
  }
  if (RANK_RE.test(token.value)) {
    return {
      start: token.start,
      end: token.end,
      contents: 'the rank of the operation',
    };
  }
  if (COORDS_RE.test(token.value)) {
    return {
      start: token.start,
      end: token.end,
      contents: token.value.startsWith('[@')
        ? 'coordinates by index: `[@INDEX]` or `[@INDEXxRUN]`'
        : 'coordinates by node ID: `[ID]` or `[IDxRUN]`',
    };
  }
  return undefined;
}

/**
 * Get the distinct group IDs used in a DSL text.
 * @param text The DSL text.
 */
export function getDslGroupIds(text: string): string[] {
  const ids = new Set<string>();
  for (const line of text.split('\n')) {
    const m = /^\s*@\s*(.+?)\s*$/.exec(line);
    if (m) {
      const token = tokenizeDslLine(m[1])[0];
      if (token && !token.error) {
        ids.add(token.value);
      }
    }
  }
  return [...ids];
}
