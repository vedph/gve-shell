/**
 * A token of a DSL line: a bare word (any sequence of non-whitespace
 * characters), or a quoted string.
 */
export interface DslToken {
  /**
   * True for a quoted string.
   */
  quoted: boolean;
  /**
   * The raw text of the token, as in the line (quotes included).
   */
  raw: string;
  /**
   * The value of the token: the raw text for a word; the unescaped text
   * between quotes for a quoted string.
   */
  value: string;
  /**
   * The start column (1-N).
   */
  start: number;
  /**
   * The end column (exclusive).
   */
  end: number;
  /**
   * The error in the token, if any (e.g. an unterminated string).
   */
  error?: string;
}

/**
 * Unescape the body of a quoted DSL string: `\"` is a quote, `\\` a
 * backslash, `\n` a line feed, `\t` a tab. Any other backslash is kept
 * as it is.
 */
export function unescapeDslString(body: string): string {
  if (!body.includes('\\')) {
    return body;
  }
  let result = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\' && i + 1 < body.length) {
      const next = body[i + 1];
      switch (next) {
        case '"':
        case '\\':
          result += next;
          i++;
          continue;
        case 'n':
          result += '\n';
          i++;
          continue;
        case 't':
          result += '\t';
          i++;
          continue;
      }
    }
    result += c;
  }
  return result;
}

/**
 * Scan a quoted string starting at the specified index of the line (which
 * must be a quote).
 * @param line The line.
 * @param index The index of the opening quote.
 * @returns The index past the closing quote (or the line length if
 * unterminated), and whether it was terminated.
 */
export function scanQuoted(
  line: string,
  index: number,
): { end: number; terminated: boolean } {
  let i = index + 1;
  while (i < line.length) {
    if (line[i] === '\\') {
      i += 2;
      continue;
    }
    if (line[i] === '"') {
      return { end: i + 1, terminated: true };
    }
    i++;
  }
  return { end: line.length, terminated: false };
}

/**
 * Tokenize the specified portion of a DSL line. Tokens are separated by
 * whitespace; a quoted string can include whitespace.
 * @param line The line.
 * @param from The index to start from (default 0).
 * @returns The tokens.
 */
export function tokenizeDslLine(line: string, from = 0): DslToken[] {
  const tokens: DslToken[] = [];
  let i = from;
  while (i < line.length) {
    // skip whitespace
    if (/\s/.test(line[i])) {
      i++;
      continue;
    }
    const start = i;
    if (line[i] === '"') {
      const { end, terminated } = scanQuoted(line, i);
      const raw = line.substring(start, end);
      const token: DslToken = {
        quoted: true,
        raw,
        value: unescapeDslString(
          raw.substring(1, terminated ? raw.length - 1 : raw.length),
        ),
        start: start + 1,
        end: end + 1,
      };
      if (!terminated) {
        token.error = 'Unterminated quoted string';
      } else if (end < line.length && !/\s/.test(line[end])) {
        // text glued to the closing quote: consume it into the error token
        let j = end;
        while (j < line.length && !/\s/.test(line[j])) {
          j++;
        }
        token.raw = line.substring(start, j);
        token.end = j + 1;
        token.error = 'Unexpected text after quoted string';
        i = j;
        tokens.push(token);
        continue;
      }
      tokens.push(token);
      i = end;
      continue;
    }
    // bare word
    while (i < line.length && !/\s/.test(line[i])) {
      i++;
    }
    const raw = line.substring(start, i);
    const token: DslToken = {
      quoted: false,
      raw,
      value: raw,
      start: start + 1,
      end: i + 1,
    };
    if (raw.includes('"')) {
      token.error = 'A string with quotes must be wrapped in quotes';
    }
    tokens.push(token);
  }
  return tokens;
}
