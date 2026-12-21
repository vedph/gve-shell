import { describe, expect, it } from 'vitest';

import { FeatureSetPolicy, OperationType } from '../models';
import { DslOperation, DslRef } from './dsl-model';
import { getDslOperationAtLine, parseDsl } from './dsl-parser';

// the example from the specification of the DSL
const EXAMPLE = `# A comment
$goethe:hand:1:A note about the source.

replace "sample" with "test"
  - color=red
  - *log="Replace \\"sample\\" with \\"test\\"."
  @my-group
add "." after "lines"
  - color=blue

$
delete "," at 3
  - color=blue
  - *version^="alpha"`;

// parse a single operation line, expecting no diagnostics
function parseOne(line: string): DslOperation {
  const doc = parseDsl(line);
  expect(doc.diagnostics, line).toEqual([]);
  expect(doc.operations.length).toBe(1);
  return doc.operations[0];
}

// parse a single line, returning its first diagnostic message
function errorOf(line: string): string | undefined {
  return parseDsl(line).diagnostics[0]?.message;
}

function searchRef(ref?: DslRef) {
  expect(ref?.kind).toBe('search');
  return ref?.kind === 'search' ? ref.ref : undefined;
}

describe('parseDsl', () => {
  describe('the specification example', () => {
    const doc = parseDsl(EXAMPLE);

    it('should parse without diagnostics', () => {
      expect(doc.diagnostics).toEqual([]);
      expect(doc.hasErrors).toBe(false);
      expect(doc.operations.length).toBe(3);
    });

    it('should classify lines', () => {
      expect(doc.lines.map((l) => l.kind)).toEqual([
        'comment',
        'source',
        'blank',
        'operation',
        'feature',
        'feature',
        'group',
        'operation',
        'feature',
        'blank',
        'source',
        'operation',
        'feature',
        'feature',
      ]);
    });

    it('should parse the replace operation', () => {
      const op = doc.operations[0];
      expect(op.type).toBe(OperationType.replace);
      expect(searchRef(op.ref)).toEqual({ text: 'sample' });
      expect(op.value).toBe('test');
      expect(op.groupId).toBe('my-group');
      expect(op.headLine).toBe(4);
      expect(op.endLine).toBe(7);
      expect(op.features.map((f) => f.feature)).toEqual([
        { name: 'color', value: 'red', setPolicy: FeatureSetPolicy.multiple },
        {
          name: 'log',
          value: 'Replace "sample" with "test".',
          setPolicy: FeatureSetPolicy.multiple,
          isGlobal: true,
        },
      ]);
      expect(op.sources).toEqual([
        {
          id: 'goethe',
          type: 'hand',
          rank: 1,
          note: 'A note about the source.',
        },
      ]);
    });

    it('should parse the add operation with the same sources', () => {
      const op = doc.operations[1];
      expect(op.type).toBe(OperationType.addAfter);
      expect(op.value).toBe('.');
      expect(searchRef(op.ref)).toEqual({ text: 'lines' });
      expect(op.sources.length).toBe(1);
    });

    it('should reset sources with a bare $', () => {
      const op = doc.operations[2];
      expect(op.type).toBe(OperationType.delete);
      expect(searchRef(op.ref)).toEqual({
        text: ',',
        line: 3,
        lineMode: 'at',
      });
      expect(op.sources).toEqual([]);
      expect(op.features[1].feature).toEqual({
        name: 'version',
        value: 'alpha',
        setPolicy: FeatureSetPolicy.multiple,
        isGlobal: true,
        isShortLived: true,
      });
    });

    it('should map lines to operations', () => {
      expect(getDslOperationAtLine(doc, 1)).toBe(-1);
      expect(getDslOperationAtLine(doc, 4)).toBe(0);
      expect(getDslOperationAtLine(doc, 7)).toBe(0);
      expect(getDslOperationAtLine(doc, 8)).toBe(1);
      expect(getDslOperationAtLine(doc, 10)).toBe(-1);
      expect(getDslOperationAtLine(doc, 14)).toBe(2);
      expect(getDslOperationAtLine(doc, 99)).toBe(-1);
    });
  });

  describe('operations', () => {
    it('should parse a global annotation', () => {
      const op = parseOne('annotate');
      expect(op.type).toBe(OperationType.annotate);
      expect(op.ref).toBeUndefined();
    });

    it('should parse each verb', () => {
      expect(parseOne('annotate x').type).toBe(OperationType.annotate);
      expect(parseOne('add a before x').type).toBe(OperationType.addBefore);
      expect(parseOne('add a after x').type).toBe(OperationType.addAfter);
      expect(parseOne('replace x with ""').value).toBe('');
      expect(parseOne('delete x').type).toBe(OperationType.delete);
      const move = parseOne('move x before y');
      expect(move.type).toBe(OperationType.moveBefore);
      expect(searchRef(move.toRef)).toEqual({ text: 'y' });
      expect(parseOne('move x after y').type).toBe(OperationType.moveAfter);
      const swap = parseOne('swap x with y');
      expect(swap.type).toBe(OperationType.swap);
      expect(searchRef(swap.toRef)).toEqual({ text: 'y' });
    });

    it('should parse tags and rank', () => {
      const op = parseOne('(v2:v5) delete x ^3');
      expect(op.inputTag).toBe('v2');
      expect(op.outputTag).toBe('v5');
      expect(op.rank).toBe(3);
      expect(parseOne('(v2) delete x').outputTag).toBeUndefined();
      const out = parseOne('(:v5) delete x');
      expect(out.inputTag).toBeUndefined();
      expect(out.outputTag).toBe('v5');
    });

    it('should parse the specification references', () => {
      expect(searchRef(parseOne('delete 2 "and"').ref)).toEqual({
        text: 'and',
        ordinal: 2,
      });
      expect(searchRef(parseOne('delete 1 "and" from end').ref)).toEqual({
        text: 'and',
        ordinal: 1,
        fromEnd: true,
      });
      expect(searchRef(parseOne('delete e in "sample"').ref)).toEqual({
        text: 'e',
        within: { text: 'sample' },
      });
      expect(searchRef(parseOne('delete "and" at 4').ref)).toEqual({
        text: 'and',
        line: 4,
        lineMode: 'at',
      });
    });

    it('should parse a full reference with qualifiers in any order', () => {
      expect(
        searchRef(parseOne('delete 2 e in 3 sample from end from 2').ref),
      ).toEqual({
        text: 'e',
        ordinal: 2,
        within: { text: 'sample', ordinal: 3 },
        fromEnd: true,
        line: 2,
        lineMode: 'from',
      });
    });

    it('should read a number as text unless text follows', () => {
      expect(searchRef(parseOne('delete 12').ref)).toEqual({ text: '12' });
      expect(searchRef(parseOne('delete 12 at 2').ref)).toEqual({
        text: '12',
        line: 2,
        lineMode: 'at',
      });
      expect(searchRef(parseOne('delete 2 "12"').ref)).toEqual({
        text: '12',
        ordinal: 2,
      });
    });

    it('should accept quoted keywords as text', () => {
      expect(searchRef(parseOne('delete "with"').ref)).toEqual({ text: 'with' });
      expect(parseOne('add "after" after x').value).toBe('after');
    });

    it('should parse coordinates', () => {
      const ref = parseOne('delete [12x3]').ref;
      expect(ref).toMatchObject({ kind: 'coords', at: 12, run: 3, asIndex: false });
      expect(parseOne('swap [@0] with [@4×2]').toRef).toMatchObject({
        kind: 'coords',
        at: 4,
        run: 2,
        asIndex: true,
      });
      expect(parseOne('delete [5]').ref).toMatchObject({ at: 5, run: undefined });
    });

    it('should record the span of a reference', () => {
      expect(parseOne('delete 2 "and" at 4').ref?.span).toEqual({
        line: 1,
        start: 8,
        end: 20,
      });
    });
  });

  describe('syntax errors', () => {
    it('should report an unknown verb', () => {
      expect(errorOf('remove x')).toBe(
        'Expected an operation: annotate, add, replace, delete, move, or swap',
      );
    });

    it('should report a keyword used as text', () => {
      expect(errorOf('delete with')).toBe(
        'Expected the text to delete, found keyword "with" (quote it to use it as text)',
      );
    });

    it('should report missing and extra tokens', () => {
      expect(errorOf('add x')).toBe('Expected "before" or "after"');
      expect(errorOf('replace x')).toBe('Expected "with"');
      expect(errorOf('delete x y')).toBe('Unexpected "y"');
      expect(errorOf('add "" after x')).toBe('The text to add is empty');
    });

    it('should report invalid tags, ordinals and lines', () => {
      expect(errorOf('(v1:v2:v3) delete x')).toContain('Invalid version tags');
      expect(errorOf('delete 0 x')).toBe('An ordinal number must be greater than 0');
      expect(errorOf('delete x at 0')).toBe('A line number must be greater than 0');
      expect(errorOf('delete x at y')).toBe('Expected a line number');
      expect(errorOf('delete x at 1 at 2')).toBe('Duplicate line qualifier');
      expect(errorOf('delete x from end from end')).toBe('Duplicate "from end"');
    });

    it('should report token errors with their span', () => {
      const doc = parseDsl('delete "abc');
      expect(doc.diagnostics[0]).toEqual({
        severity: 'error',
        message: 'Unterminated quoted string',
        span: { line: 1, start: 8, end: 12 },
      });
      expect(doc.operations[0].valid).toBe(false);
      expect(doc.hasErrors).toBe(true);
    });

    it('should report features and groups without an operation', () => {
      expect(errorOf('- color=red')).toBe('A feature line must follow an operation');
      expect(errorOf('$a:b\n@g')).toBe('A group line must follow an operation');
    });

    it('should report invalid features', () => {
      expect(parseDsl('delete x\n- =a').diagnostics[0].message).toBe(
        'Expected a feature name',
      );
      expect(parseDsl('delete x\n- a b').diagnostics[0].message).toBe(
        'Expected "=", ":=" or "==" after the feature name',
      );
      expect(parseDsl('delete x\n- a=b c').diagnostics[0].message).toContain(
        'Unexpected text after the feature value',
      );
      expect(parseDsl('delete x\n- !!a').diagnostics[0].message).toBe(
        'Duplicate "!"',
      );
    });

    it('should report a second group', () => {
      expect(parseDsl('delete x\n@a\n@b').diagnostics[0].message).toBe(
        'The operation already has a group',
      );
    });

    it('should report invalid sources', () => {
      expect(errorOf('$goethe')).toBe(
        'Expected ":" and the source type after the source ID',
      );
      expect(errorOf('$a b:c')).toBe('Whitespace in the source ID (quote it)');
      expect(errorOf('$a:')).toBe('Expected a source type');
    });

    it('should keep parsing the other lines', () => {
      const doc = parseDsl('remove x\ndelete y');
      expect(doc.diagnostics.length).toBe(1);
      expect(doc.operations.map((o) => o.valid)).toEqual([false, true]);
    });
  });

  describe('features', () => {
    const features = (lines: string) =>
      parseDsl('delete x\n' + lines).operations[0].features.map(
        (f) => f.feature,
      );

    it('should parse set policies', () => {
      expect(features('- a=1\n- b:=2\n- c==3')).toEqual([
        { name: 'a', value: '1', setPolicy: FeatureSetPolicy.multiple },
        { name: 'b', value: '2', setPolicy: FeatureSetPolicy.single },
        { name: 'c', value: '3', setPolicy: FeatureSetPolicy.singleFirst },
      ]);
    });

    it('should parse a feature without value', () => {
      expect(features('- !a')).toEqual([
        {
          name: 'a',
          value: '',
          setPolicy: FeatureSetPolicy.multiple,
          isNegated: true,
        },
      ]);
    });

    it('should parse flags in any order', () => {
      expect(features('- *!a^="x y"')).toEqual([
        {
          name: 'a',
          value: 'x y',
          setPolicy: FeatureSetPolicy.multiple,
          isNegated: true,
          isGlobal: true,
          isShortLived: true,
        },
      ]);
    });
  });

  describe('sources', () => {
    const sourcesOf = (text: string, index = 0) =>
      parseDsl(text).operations[index].sources;

    it('should accumulate consecutive source lines', () => {
      expect(sourcesOf('$a:x\n$b:y\ndelete z')).toEqual([
        { id: 'a', type: 'x' },
        { id: 'b', type: 'y' },
      ]);
    });

    it('should start a new set after an operation', () => {
      const text = '$a:x\ndelete z\n$b:y\ndelete z';
      expect(sourcesOf(text, 1)).toEqual([{ id: 'b', type: 'y' }]);
    });

    it('should parse quoted parts, ranks and notes', () => {
      expect(sourcesOf('$"a:b":"c d":0:12: x\ndelete z')).toEqual([
        { id: 'a:b', type: 'c d', note: '12: x' },
      ]);
      expect(sourcesOf('$a:b:" padded "\ndelete z')).toEqual([
        { id: 'a', type: 'b', note: ' padded ' },
      ]);
      expect(sourcesOf('$a:b:2\ndelete z')).toEqual([
        { id: 'a', type: 'b', rank: 2 },
      ]);
    });
  });

  it('should ignore CR', () => {
    const doc = parseDsl('delete x\r\n- a=b\r\n');
    expect(doc.diagnostics).toEqual([]);
    expect(doc.operations[0].features[0].feature.value).toBe('b');
  });
});
