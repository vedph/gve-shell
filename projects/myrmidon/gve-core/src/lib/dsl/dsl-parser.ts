import {
  FeatureSetPolicy,
  OperationFeature,
  OperationSource,
  OperationType,
} from '../models';
import { TextRef } from '../services/text-ref.service';
import {
  DSL_KEYWORDS,
  DslDiagnostic,
  DslDocument,
  DslLineInfo,
  DslOperation,
  DslRef,
  DslSpan,
} from './dsl-model';
import {
  DslToken,
  scanQuoted,
  tokenizeDslLine,
  unescapeDslString,
} from './dsl-tokenizer';

const KEYWORDS = new Set(DSL_KEYWORDS);
const RANK_RE = /^\^(\d+)$/;
const COORDS_RE = /^\[(@)?(\d+)(?:[x×](\d+))?\]$/;
const TAGS_RE = /^\(([^:()\s]*)(?::([^:()\s]*))?\)$/;
const INT_RE = /^\d+$/;

/**
 * An error found while parsing an operation line, which stops its parsing.
 */
class DslLineError extends Error {
  constructor(
    message: string,
    public readonly span: DslSpan,
  ) {
    super(message);
  }
}

/**
 * The parser of an operation line.
 */
class OperationLineParser {
  private _i = 0;

  constructor(
    private readonly _tokens: DslToken[],
    private readonly _line: number,
    private readonly _lineLength: number,
  ) {}

  private spanOf(token: DslToken): DslSpan {
    return { line: this._line, start: token.start, end: token.end };
  }

  // the span past the last token, for errors about missing tokens
  private endSpan(): DslSpan {
    const last = this._tokens[this._tokens.length - 1];
    const col = last ? last.end : this._lineLength + 1;
    return { line: this._line, start: col, end: col + 1 };
  }

  private peek(offset = 0): DslToken | undefined {
    return this._tokens[this._i + offset];
  }

  private next(): DslToken | undefined {
    return this._tokens[this._i++];
  }

  public get atEnd(): boolean {
    return this._i >= this._tokens.length;
  }

  private fail(message: string, token?: DslToken): never {
    throw new DslLineError(
      message,
      token ? this.spanOf(token) : this.endSpan(),
    );
  }

  private isKeyword(token: DslToken | undefined, ...words: string[]): boolean {
    return (
      !!token &&
      !token.quoted &&
      (words.length ? words.includes(token.value) : KEYWORDS.has(token.value))
    );
  }

  // true if the token can be used as text: quoted, or a bare word which
  // is not a keyword
  private isText(token: DslToken | undefined): boolean {
    return !!token && (token.quoted || !KEYWORDS.has(token.value));
  }

  private checkToken(token: DslToken): void {
    if (token.error) {
      this.fail(token.error, token);
    }
  }

  /**
   * Read a text token.
   * @param what The description of the expected text, for errors.
   * @param allowEmpty True to allow an empty quoted string.
   */
  public readText(what: string, allowEmpty = false): string {
    const token = this.peek();
    if (!token) {
      this.fail(`Expected ${what}`);
    }
    this.checkToken(token);
    if (!this.isText(token)) {
      this.fail(
        `Expected ${what}, found keyword "${token.value}" ` +
          '(quote it to use it as text)',
        token,
      );
    }
    if (!token.value && !allowEmpty) {
      this.fail(`${what[0].toUpperCase()}${what.substring(1)} is empty`, token);
    }
    this.next();
    return token.value;
  }

  /**
   * Read the specified keyword, returning it.
   */
  public readKeyword(...words: string[]): string {
    const token = this.peek();
    if (!this.isKeyword(token, ...words)) {
      this.fail(`Expected ${words.map((w) => `"${w}"`).join(' or ')}`, token);
    }
    this.next();
    return token!.value;
  }

  /**
   * Read the optional input and output tags at the start of the line.
   */
  public readTags(): { inputTag?: string; outputTag?: string } {
    const token = this.peek();
    if (!token || token.quoted || !token.value.startsWith('(')) {
      return {};
    }
    const m = TAGS_RE.exec(token.value);
    if (!m) {
      this.fail(
        'Invalid version tags: expected (INPUT), (INPUT:OUTPUT) or (:OUTPUT)',
        token,
      );
    }
    this.next();
    return {
      inputTag: m[1] || undefined,
      outputTag: m[2] || undefined,
    };
  }

  /**
   * Read the optional rank at the end of the line (`^N`), removing it
   * from the tokens.
   */
  public readRank(): number | undefined {
    const last = this._tokens[this._tokens.length - 1];
    if (!last || last.quoted) {
      return undefined;
    }
    const m = RANK_RE.exec(last.value);
    if (!m) {
      return undefined;
    }
    this._tokens.pop();
    return parseInt(m[1], 10);
  }

  // read an optional ordinal: a number followed by text
  private readOrdinal(): number | undefined {
    const token = this.peek();
    if (
      token &&
      !token.quoted &&
      INT_RE.test(token.value) &&
      this.isText(this.peek(1))
    ) {
      const n = parseInt(token.value, 10);
      if (n < 1) {
        this.fail('An ordinal number must be greater than 0', token);
      }
      this.next();
      return n;
    }
    return undefined;
  }

  private readInt(what: string): number {
    const token = this.peek();
    if (!token || token.quoted || !INT_RE.test(token.value)) {
      this.fail(`Expected ${what}`, token);
    }
    this.next();
    return parseInt(token!.value, 10);
  }

  /**
   * Read a reference.
   * @param what The description of the reference, for errors.
   */
  public readRef(what = 'the text to refer to'): DslRef {
    const first = this.peek();
    if (!first) {
      this.fail(`Expected ${what}`);
    }
    this.checkToken(first);

    // coordinates
    const coords = first.quoted ? null : COORDS_RE.exec(first.value);
    if (coords) {
      this.next();
      return {
        kind: 'coords',
        asIndex: !!coords[1],
        at: parseInt(coords[2], 10),
        run: coords[3] !== undefined ? parseInt(coords[3], 10) : undefined,
        span: this.spanOf(first),
      };
    }

    // search: [ORD] TEXT [in [ORD] TEXT] [at|from LINE] [from end]
    const ref: TextRef = { text: '' };
    ref.ordinal = this.readOrdinal();
    ref.text = this.readText(what);
    if (this.isKeyword(this.peek(), 'in')) {
      this.next();
      const ordinal = this.readOrdinal();
      ref.within = { text: this.readText('the container text') };
      if (ordinal !== undefined) {
        ref.within.ordinal = ordinal;
      }
    }
    // qualifiers, in any order
    while (this.isKeyword(this.peek(), 'at', 'from')) {
      const keyword = this.next()!;
      if (keyword.value === 'from' && this.isKeyword(this.peek(), 'end')) {
        const end = this.next()!;
        if (ref.fromEnd) {
          this.fail('Duplicate "from end"', end);
        }
        ref.fromEnd = true;
        continue;
      }
      if (ref.line !== undefined) {
        this.fail('Duplicate line qualifier', keyword);
      }
      ref.line = this.readInt('a line number');
      if (ref.line < 1) {
        this.fail('A line number must be greater than 0', this.peek(-1));
      }
      ref.lineMode = keyword.value === 'from' ? 'from' : 'at';
    }
    if (ref.ordinal === undefined) {
      delete ref.ordinal;
    }

    const last = this._tokens[this._i - 1];
    return {
      kind: 'search',
      ref,
      span: { line: this._line, start: first.start, end: last.end },
    };
  }

  /**
   * Check that there are no more tokens.
   */
  public readEnd(): void {
    const token = this.peek();
    if (token) {
      this.fail(`Unexpected "${token.raw}"`, token);
    }
  }

  /**
   * Parse the operation.
   */
  public parse(op: DslOperation): void {
    op.rank = this.readRank();
    const tags = this.readTags();
    op.inputTag = tags.inputTag;
    op.outputTag = tags.outputTag;

    const verb = this.peek();
    if (!verb || !this.isKeyword(verb, 'annotate', 'add', 'replace', 'delete', 'move', 'swap')) {
      this.fail(
        'Expected an operation: annotate, add, replace, delete, move, or swap',
        verb,
      );
    }
    this.next();

    switch (verb.value) {
      case 'annotate':
        op.type = OperationType.annotate;
        if (!this.atEnd) {
          op.ref = this.readRef();
        }
        break;
      case 'add': {
        op.value = this.readText('the text to add');
        const where = this.readKeyword('before', 'after');
        op.type =
          where === 'before' ? OperationType.addBefore : OperationType.addAfter;
        op.ref = this.readRef();
        break;
      }
      case 'replace':
        op.type = OperationType.replace;
        op.ref = this.readRef('the text to replace');
        this.readKeyword('with');
        op.value = this.readText('the replacement text', true);
        break;
      case 'delete':
        op.type = OperationType.delete;
        op.ref = this.readRef('the text to delete');
        break;
      case 'move': {
        op.ref = this.readRef('the text to move');
        const where = this.readKeyword('before', 'after');
        op.type =
          where === 'before' ? OperationType.moveBefore : OperationType.moveAfter;
        op.toRef = this.readRef('the target text');
        break;
      }
      case 'swap':
        op.type = OperationType.swap;
        op.ref = this.readRef('the first text to swap');
        this.readKeyword('with');
        op.toRef = this.readRef('the second text to swap');
        break;
    }
    this.readEnd();
  }
}

/**
 * Parse a feature line (without its leading dash).
 * @param line The line.
 * @param from The index past the dash.
 * @param lineNumber The line number.
 */
function parseFeature(
  line: string,
  from: number,
  lineNumber: number,
): OperationFeature {
  const span = (start: number, end: number): DslSpan => ({
    line: lineNumber,
    start: start + 1,
    end: end + 1,
  });
  let i = from;
  while (i < line.length && /\s/.test(line[i])) i++;

  // flags
  let isNegated = false;
  let isGlobal = false;
  while (i < line.length && (line[i] === '!' || line[i] === '*')) {
    if (line[i] === '!') {
      if (isNegated) throw new DslLineError('Duplicate "!"', span(i, i + 1));
      isNegated = true;
    } else {
      if (isGlobal) throw new DslLineError('Duplicate "*"', span(i, i + 1));
      isGlobal = true;
    }
    i++;
  }

  // name
  const start = i;
  while (i < line.length && !/[\s=:^]/.test(line[i])) i++;
  const name = line.substring(start, i);
  if (!name) {
    throw new DslLineError(
      'Expected a feature name',
      span(start, Math.max(start + 1, i)),
    );
  }
  let isShortLived = false;
  if (line[i] === '^') {
    isShortLived = true;
    i++;
  }
  while (i < line.length && /\s/.test(line[i])) i++;

  const feature: OperationFeature = {
    name,
    value: '',
    setPolicy: FeatureSetPolicy.multiple,
  };
  if (isNegated) feature.isNegated = true;
  if (isGlobal) feature.isGlobal = true;
  if (isShortLived) feature.isShortLived = true;
  if (i >= line.length) {
    return feature;
  }

  // operator
  const opStart = i;
  if (line.startsWith(':=', i)) {
    feature.setPolicy = FeatureSetPolicy.single;
    i += 2;
  } else if (line.startsWith('==', i)) {
    feature.setPolicy = FeatureSetPolicy.singleFirst;
    i += 2;
  } else if (line[i] === '=') {
    i++;
  } else {
    throw new DslLineError(
      'Expected "=", ":=" or "==" after the feature name',
      span(opStart, opStart + 1),
    );
  }

  // value: a single text token
  const tokens = tokenizeDslLine(line, i);
  if (!tokens.length) {
    throw new DslLineError(
      'Expected a feature value',
      span(opStart, i),
    );
  }
  if (tokens[0].error) {
    throw new DslLineError(tokens[0].error, {
      line: lineNumber,
      start: tokens[0].start,
      end: tokens[0].end,
    });
  }
  if (tokens.length > 1) {
    throw new DslLineError(
      'Unexpected text after the feature value (quote values with spaces)',
      { line: lineNumber, start: tokens[1].start, end: tokens[1].end },
    );
  }
  feature.value = tokens[0].value;
  return feature;
}

/**
 * Read a source part (ID or type) at the specified index: a quoted string,
 * or bare text up to a colon. Bare text cannot include whitespace.
 */
function readSourcePart(
  line: string,
  i: number,
  lineNumber: number,
  what: string,
): { value: string; end: number } {
  const span = (start: number, end: number): DslSpan => ({
    line: lineNumber,
    start: start + 1,
    end: end + 1,
  });
  if (line[i] === '"') {
    const { end, terminated } = scanQuoted(line, i);
    if (!terminated) {
      throw new DslLineError('Unterminated quoted string', span(i, end));
    }
    return { value: unescapeDslString(line.substring(i + 1, end - 1)), end };
  }
  let j = i;
  while (j < line.length && line[j] !== ':') {
    if (/\s/.test(line[j])) {
      throw new DslLineError(
        `Whitespace in the source ${what} (quote it)`,
        span(j, j + 1),
      );
    }
    j++;
  }
  return { value: line.substring(i, j), end: j };
}

/**
 * Parse a source line, `$ID:TYPE[:RANK][:NOTE]`.
 * @param line The line.
 * @param from The index past the dollar.
 * @param lineNumber The line number.
 * @returns The source, or null for a reset line (`$` alone).
 */
function parseSource(
  line: string,
  from: number,
  lineNumber: number,
): OperationSource | null {
  const span = (start: number, end: number): DslSpan => ({
    line: lineNumber,
    start: start + 1,
    end: end + 1,
  });
  const rest = line.substring(from).trimEnd();
  if (!rest.trim()) {
    return null;
  }
  let i = from;
  const id = readSourcePart(line, i, lineNumber, 'ID');
  if (!id.value) {
    throw new DslLineError('Expected a source ID', span(i, i + 1));
  }
  i = id.end;
  if (line[i] !== ':') {
    throw new DslLineError(
      'Expected ":" and the source type after the source ID',
      span(i, i + 1),
    );
  }
  i++;
  const type = readSourcePart(line, i, lineNumber, 'type');
  if (!type.value) {
    throw new DslLineError('Expected a source type', span(i, i + 1));
  }
  i = type.end;
  const source: OperationSource = { id: id.value, type: type.value };
  if (i >= line.trimEnd().length) {
    return source;
  }
  if (line[i] !== ':') {
    throw new DslLineError(
      'Expected ":" after the source type',
      span(i, i + 1),
    );
  }
  i++;

  // rank and/or note
  let tail = line.substring(i).trimEnd();
  const m = /^(\d+)(?::|$)/.exec(tail);
  if (m) {
    const rank = parseInt(m[1], 10);
    if (rank) {
      source.rank = rank;
    }
    tail = tail.substring(m[0].length);
    i += m[0].length;
  }
  const note = tail.trim();
  if (note) {
    if (note.startsWith('"')) {
      const start = i + tail.indexOf('"');
      const { end, terminated } = scanQuoted(line, start);
      if (!terminated) {
        throw new DslLineError('Unterminated quoted string', span(start, end));
      }
      if (line.substring(end).trim()) {
        throw new DslLineError(
          'Unexpected text after the quoted note',
          span(end, line.length),
        );
      }
      source.note = unescapeDslString(line.substring(start + 1, end - 1));
    } else {
      source.note = note;
    }
  }
  return source;
}

/**
 * Parse the specified DSL text into operations, collecting syntax
 * diagnostics. Each line is parsed independently, so that an error does
 * not affect the other lines.
 *
 * @param text The DSL text.
 * @returns The parsed document.
 */
export function parseDsl(text: string): DslDocument {
  const lines = text.replace(/\r/g, '').split('\n');
  const doc: DslDocument = {
    operations: [],
    lines: [],
    diagnostics: [],
    hasErrors: false,
  };
  const error = (message: string, span: DslSpan) =>
    doc.diagnostics.push({ severity: 'error', message, span });

  let sources: OperationSource[] = [];
  let lastWasSource = false;
  // the current operation, which can get features and group lines (none
  // after a source line)
  let current: DslOperation | undefined;

  lines.forEach((line, index) => {
    const n = index + 1;
    const info: DslLineInfo = { kind: 'blank', operationIndex: -1 };
    doc.lines.push(info);
    const start = line.search(/\S/);
    if (start === -1) {
      return;
    }
    const lineSpan: DslSpan = {
      line: n,
      start: start + 1,
      end: line.trimEnd().length + 1,
    };
    const c = line[start];

    try {
      switch (c) {
        case '#':
          info.kind = 'comment';
          return;

        case '$': {
          info.kind = 'source';
          current = undefined;
          if (!lastWasSource) {
            sources = [];
          }
          lastWasSource = true;
          const source = parseSource(line, start + 1, n);
          if (source) {
            sources.push(source);
          } else {
            sources = [];
          }
          return;
        }

        case '-':
        case '@': {
          info.kind = c === '-' ? 'feature' : 'group';
          if (!current) {
            error(
              `A ${info.kind} line must follow an operation`,
              lineSpan,
            );
            return;
          }
          info.operationIndex = doc.operations.length - 1;
          current.endLine = n;
          if (c === '-') {
            const feature = parseFeature(line, start + 1, n);
            current.features.push({ feature, span: lineSpan });
          } else {
            const tokens = tokenizeDslLine(line, start + 1);
            if (!tokens.length) {
              throw new DslLineError('Expected a group ID', lineSpan);
            }
            if (tokens[0].error) {
              throw new DslLineError(tokens[0].error, {
                line: n,
                start: tokens[0].start,
                end: tokens[0].end,
              });
            }
            if (tokens.length > 1) {
              throw new DslLineError(
                'Unexpected text after the group ID (quote IDs with spaces)',
                { line: n, start: tokens[1].start, end: tokens[1].end },
              );
            }
            if (current.groupId !== undefined) {
              throw new DslLineError(
                'The operation already has a group',
                lineSpan,
              );
            }
            current.groupId = tokens[0].value;
          }
          return;
        }

        default: {
          info.kind = 'operation';
          info.operationIndex = doc.operations.length;
          lastWasSource = false;
          const op: DslOperation = {
            type: OperationType.annotate,
            features: [],
            sources: [...sources],
            headLine: n,
            span: lineSpan,
            endLine: n,
            valid: true,
          };
          doc.operations.push(op);
          current = op;
          try {
            new OperationLineParser(
              tokenizeDslLine(line),
              n,
              line.length,
            ).parse(op);
          } catch (e) {
            op.valid = false;
            throw e;
          }
          return;
        }
      }
    } catch (e) {
      if (e instanceof DslLineError) {
        error(e.message, e.span);
      } else {
        throw e;
      }
    }
  });

  doc.hasErrors = doc.diagnostics.some((d) => d.severity === 'error');
  return doc;
}

/**
 * Get the index of the operation including the specified line, i.e. whose
 * head, feature or group line it is.
 * @param doc The parsed document.
 * @param line The line number (1-N).
 * @returns The operation index, or -1.
 */
export function getDslOperationAtLine(doc: DslDocument, line: number): number {
  const info = doc.lines[line - 1];
  if (!info) {
    return -1;
  }
  if (info.operationIndex > -1) {
    return info.operationIndex;
  }
  // a blank or comment line inside an operation block
  const op = doc.operations.find((o) => o.headLine < line && line < o.endLine);
  return op ? doc.operations.indexOf(op) : -1;
}
