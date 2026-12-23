import { describe, expect, it } from 'vitest';

import { parseDsl } from './dsl-parser';
import {
  applyDslLineInsertions,
  getDslLogInsertions,
  getDslLogText,
  hasDslLog,
  supplyDslLogs,
} from './dsl-logs';

function logOf(line: string): string {
  const doc = parseDsl(line);
  expect(doc.hasErrors).toBe(false);
  return getDslLogText(doc.operations[0]);
}

describe('DSL logs', () => {
  describe('getDslLogText', () => {
    it('should quote and trim literal texts, capitalize, and end with a dot', () => {
      expect(logOf('add "the " before "red"')).toBe("Add 'the' before 'red'.");
      expect(logOf('add " x" after red')).toBe("Add 'x' after 'red'.");
    });

    it('should write each operation type', () => {
      expect(logOf('replace "the" with his')).toBe("Replace 'the' with 'his'.");
      expect(logOf('delete red')).toBe("Delete 'red'.");
      expect(logOf('move red before blue')).toBe("Move 'red' before 'blue'.");
      expect(logOf('move red after blue')).toBe("Move 'red' after 'blue'.");
      expect(logOf('swap red with blue')).toBe("Swap 'red' with 'blue'.");
      expect(logOf('annotate red')).toBe("Annotate 'red'.");
      expect(logOf('annotate')).toBe('Annotate.');
    });

    it('should keep ordinals, containers, lines, and from end', () => {
      expect(logOf('delete 2 "a" in 1 "a red" at 3 from end')).toBe(
        "Delete 2 'a' in 1 'a red' at 3 from end.",
      );
      expect(logOf('delete "a" from 2')).toBe("Delete 'a' from 2.");
    });

    it('should keep keywords used as text quoted', () => {
      expect(logOf('delete "with"')).toBe("Delete 'with'.");
    });

    it('should keep coordinates', () => {
      expect(logOf('delete [12x3]')).toBe('Delete [12x3].');
      expect(logOf('delete [@4]')).toBe('Delete [@4].');
    });

    it('should omit version tags and rank', () => {
      expect(logOf('(v1:x) delete red ^2')).toBe("Delete 'red'.");
    });
  });

  describe('hasDslLog', () => {
    it('should detect a global log feature only', () => {
      const doc = parseDsl(
        'delete a\n  - *log:="x"\ndelete b\n  - log=x\ndelete c\n  - *log',
      );
      expect(doc.operations.map(hasDslLog)).toEqual([true, false, true]);
    });
  });

  describe('getDslLogInsertions', () => {
    it('should insert after a group line following the operation', () => {
      const text = [
        'add "the " before "red"',
        '  @my-group',
        '  - r_fore-color=brown',
        '  - *version:=AS3',
      ].join('\n');
      expect(getDslLogInsertions(text)).toEqual([
        { afterLine: 2, text: `  - *log:="Add 'the' before 'red'."` },
      ]);
      expect(supplyDslLogs(text).text).toBe(
        [
          'add "the " before "red"',
          '  @my-group',
          `  - *log:="Add 'the' before 'red'."`,
          '  - r_fore-color=brown',
          '  - *version:=AS3',
        ].join('\n'),
      );
    });

    it('should insert right after the operation line otherwise', () => {
      const text = 'delete red\n  - x=1\n  @g';
      expect(supplyDslLogs(text)).toEqual({
        text: `delete red\n  - *log:="Delete 'red'."\n  - x=1\n  @g`,
        count: 1,
      });
    });

    it('should insert into operations without features, with the default indent', () => {
      const text = '# c\n$a:b\ndelete red\n\ndelete blue';
      expect(supplyDslLogs(text).text).toBe(
        [
          '# c',
          '$a:b',
          'delete red',
          `  - *log:="Delete 'red'."`,
          '',
          'delete blue',
          `  - *log:="Delete 'blue'."`,
        ].join('\n'),
      );
    });

    it('should follow the indentation of the operation lines', () => {
      const text = 'delete red\n    - x=1';
      expect(getDslLogInsertions(text)[0].text).toBe(
        `    - *log:="Delete 'red'."`,
      );
    });

    it('should skip operations with a log, or with errors', () => {
      const text = 'delete red\n  - *log:="mine"\ndelete\ndelete blue';
      expect(getDslLogInsertions(text)).toEqual([
        { afterLine: 4, text: `  - *log:="Delete 'blue'."` },
      ]);
    });

    it('should escape quotes in the log', () => {
      const text = 'delete "say \\"hi\\""';
      const result = supplyDslLogs(text);
      expect(result.text.split('\n')[1]).toBe(
        `  - *log:="Delete 'say \\"hi\\"'."`,
      );
      // the log reads back as the same text
      const doc = parseDsl(result.text);
      expect(doc.hasErrors).toBe(false);
      expect(doc.operations[0].features[0].feature.value).toBe(
        `Delete 'say "hi"'.`,
      );
    });

    it('should do nothing when every operation has a log', () => {
      const text = 'delete red\n  - *log:="x"';
      expect(supplyDslLogs(text)).toEqual({ text, count: 0 });
    });
  });

  describe('applyDslLineInsertions', () => {
    it('should insert lines referring to the original text', () => {
      expect(
        applyDslLineInsertions('a\nb\nc', [
          { afterLine: 1, text: 'x' },
          { afterLine: 3, text: 'y' },
          { afterLine: 0, text: 'z' },
        ]),
      ).toBe('z\na\nx\nb\nc\ny');
    });
  });
});
