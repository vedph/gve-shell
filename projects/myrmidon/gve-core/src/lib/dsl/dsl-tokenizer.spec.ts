import { describe, expect, it } from 'vitest';

import { scanQuoted, tokenizeDslLine, unescapeDslString } from './dsl-tokenizer';

describe('DSL tokenizer', () => {
  describe('unescapeDslString', () => {
    it('should unescape quotes, backslashes, LF and tab', () => {
      expect(unescapeDslString('a\\"b\\\\c\\nd\\te')).toBe('a"b\\c\nd\te');
    });

    it('should keep other backslashes', () => {
      expect(unescapeDslString('a\\xb\\')).toBe('a\\xb\\');
    });
  });

  describe('scanQuoted', () => {
    it('should find the closing quote, skipping escapes', () => {
      expect(scanQuoted('x "a\\"b" y', 2)).toEqual({ end: 8, terminated: true });
    });

    it('should detect an unterminated string', () => {
      expect(scanQuoted('"ab\\"', 0)).toEqual({ end: 5, terminated: false });
    });
  });

  describe('tokenizeDslLine', () => {
    it('should split words by whitespace, with 1-based columns', () => {
      const tokens = tokenizeDslLine('delete  "a b"\tx');
      expect(tokens.map((t) => [t.raw, t.value, t.quoted, t.start, t.end]))
        .toEqual([
          ['delete', 'delete', false, 1, 7],
          ['"a b"', 'a b', true, 9, 14],
          ['x', 'x', false, 15, 16],
        ]);
    });

    it('should unescape quoted strings', () => {
      expect(tokenizeDslLine('"say \\"hi\\"\\n"')[0].value).toBe('say "hi"\n');
    });

    it('should accept an empty quoted string', () => {
      const [token] = tokenizeDslLine('""');
      expect(token.value).toBe('');
      expect(token.error).toBeUndefined();
    });

    it('should start from the specified index', () => {
      const tokens = tokenizeDslLine('- name', 1);
      expect(tokens.map((t) => [t.value, t.start])).toEqual([['name', 3]]);
    });

    it('should report an unterminated string', () => {
      const [token] = tokenizeDslLine('"abc');
      expect(token.error).toBe('Unterminated quoted string');
      expect(token.value).toBe('abc');
    });

    it('should report text glued to a quoted string', () => {
      const tokens = tokenizeDslLine('"ab"cd e');
      expect(tokens.length).toBe(2);
      expect(tokens[0].raw).toBe('"ab"cd');
      expect(tokens[0].error).toBe('Unexpected text after quoted string');
    });

    it('should report a quote inside a bare word', () => {
      expect(tokenizeDslLine('a"b')[0].error).toBe(
        'A string with quotes must be wrapped in quotes',
      );
    });
  });
});
