import { describe, expect, it } from 'vitest';

import { CharChainOperation, FeatureSetPolicy, OperationType } from '../models';
import { dslToOperations, operationsToDsl } from './dsl-converter';
import { parseDsl } from './dsl-parser';
import { SimulatedNode } from './text-version-simulator';

// the sample text from the specification of the DSL: lines start at
// 0, 23, 50, 77, 103; "sample" is at 10; "and" at 50 and 97
const TEXT =
  'This is a sample text,\n' +
  'used to provide some lines\n' +
  'and not meaningful at all,\n' +
  'counting four lines and a\n' +
  'half. ';

const BASE: SimulatedNode[] = TEXT.split('').map((data, i) => ({
  id: i + 1,
  data,
}));

// the operations example from the specification of the DSL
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

let idCounter = 0;
const newId = () => `n${++idCounter}`;

function convert(dsl: string, originals?: (CharChainOperation | undefined)[]) {
  return dslToOperations(parseDsl(dsl), BASE, { newId, originals });
}

describe('dslToOperations', () => {
  describe('the specification example', () => {
    const result = convert(EXAMPLE);

    it('should convert without errors, warning about the ambiguous REF', () => {
      expect(result.hasErrors).toBe(false);
      expect(result.diagnostics).toEqual([
        {
          severity: 'warning',
          message: '"lines" occurs 2 times: using the first one',
          span: { line: 8, start: 15, end: 22 },
        },
      ]);
      expect(result.operations.length).toBe(3);
    });

    it('should resolve references to node IDs', () => {
      const [replace, add, del] = result.operations;
      expect(replace).toMatchObject({
        type: OperationType.replace,
        at: 11,
        run: 6,
        value: 'test',
        groupId: 'my-group',
      });
      expect(replace.atAsIndex).toBeUndefined();
      // add after the last character of "lines" (index 48)
      expect(add).toMatchObject({
        type: OperationType.addAfter,
        at: 49,
        run: 1,
        value: '.',
      });
      // the comma at the end of line 3 (index 75)
      expect(del).toMatchObject({ type: OperationType.delete, at: 76, run: 1 });
    });

    it('should carry features and sources', () => {
      const [replace, add, del] = result.operations;
      expect(replace.features).toEqual([
        { name: 'color', value: 'red', setPolicy: FeatureSetPolicy.multiple },
        {
          name: 'log',
          value: 'Replace "sample" with "test".',
          setPolicy: FeatureSetPolicy.multiple,
          isGlobal: true,
        },
      ]);
      expect(replace.sources).toEqual([
        {
          id: 'goethe',
          type: 'hand',
          rank: 1,
          note: 'A note about the source.',
        },
      ]);
      expect(add.sources).toEqual(replace.sources);
      expect(del.sources).toBeUndefined();
    });

    it('should simulate the versions', () => {
      expect(result.steps.map((s) => `${s?.inputTag}>${s?.outputTag}`)).toEqual(
        ['v0>v1', 'v1>v2', 'v2>v3'],
      );
      expect(result.simulator.getText('v3')).toBe(
        'This is a test text,\n' +
          'used to provide some lines.\n' +
          'and not meaningful at all\n' +
          'counting four lines and a\n' +
          'half. ',
      );
    });

    it('should report the spans of references as written', () => {
      expect(result.steps[0]?.spans).toEqual([{ index: 10, length: 6 }]);
      // the whole "lines" in v1 (-2 after the replacement), though only its
      // last character is the anchor
      expect(result.steps[1]?.spans).toEqual([{ index: 42, length: 5 }]);
    });

    it('should assign new IDs', () => {
      expect(result.operations.every((o) => /^n\d+$/.test(o.id))).toBe(true);
    });
  });

  it('should resolve the specification references', () => {
    const result = convert(
      [
        'annotate 2 "and"',
        'annotate 1 "and" from end',
        'annotate e in "sample"',
        'annotate "and" at 4',
      ].join('\n'),
    );
    expect(result.hasErrors).toBe(false);
    expect(result.steps.map((s) => s?.spans[0])).toEqual([
      { index: 97, length: 3 },
      { index: 97, length: 3 },
      { index: 15, length: 1 },
      { index: 97, length: 3 },
    ]);
  });

  it('should convert a global annotation and coordinates', () => {
    const result = convert('annotate\nswap [@0x4] with [11x6]');
    expect(result.hasErrors).toBe(false);
    expect(result.operations[0]).toMatchObject({ at: 0, run: 1 });
    expect(result.operations[1]).toMatchObject({
      at: 0,
      run: 4,
      atAsIndex: true,
      to: 11,
      toRun: 6,
    });
    expect(result.simulator.getText('v2')).toMatch(/^sample is a This text,/);
  });

  it('should use the start of the target of move before', () => {
    const result = convert('move "half." before "counting"');
    // "c" of "counting" is at index 77
    expect(result.operations[0]).toMatchObject({ at: 104, run: 5, to: 78 });
    expect(result.simulator.getText('v1')).toContain('\nhalf.counting');
  });

  it('should report unresolved references, and go on', () => {
    const result = convert('delete zzz\ndelete "This"');
    expect(result.hasErrors).toBe(true);
    expect(result.diagnostics).toEqual([
      {
        severity: 'error',
        message: '"zzz" not found',
        span: { line: 1, start: 8, end: 11 },
      },
    ]);
    expect(result.steps[0]).toEqual({ inputTag: 'v0', spans: [] });
    // the next operation gets the last version as its input
    expect(result.steps[1]).toMatchObject({ inputTag: 'v0', outputTag: 'v1' });
  });

  it('should report execution errors', () => {
    const result = convert('move "This" before 1 "is"');
    expect(result.hasErrors).toBe(true);
    expect(result.diagnostics[0].message).toBe(
      'The move target is inside the moved text',
    );
  });

  it('should skip lines with syntax errors', () => {
    const result = convert('remove x\ndelete "This"');
    expect(result.hasErrors).toBe(true);
    expect(result.steps[0]).toBeUndefined();
    expect(result.operations.length).toBe(1);
  });

  it('should keep the ID and the unexpressed data of originals', () => {
    const original: CharChainOperation = {
      id: 'keep',
      type: OperationType.replace,
      at: 11,
      run: 6,
      value: 'test',
      features: [{ name: 'a', value: 'b', setPolicy: 0 }],
      noTraceFeatures: true,
    } as CharChainOperation;
    const result = convert(
      'replace "sample" with "probe"\n  - a=b',
      [original],
    );
    expect(result.operations[0]).toEqual({ ...original, value: 'probe' });
  });

  it('should keep the equivalent coordinates of originals', () => {
    const original: CharChainOperation = {
      id: 'keep',
      type: OperationType.delete,
      at: 10,
      run: 6,
      atAsIndex: true,
    };
    const result = convert('delete "sample"', [original]);
    expect(result.operations[0]).toEqual(original);
  });
});

describe('operationsToDsl', () => {
  it('should write the specification example', () => {
    const ops = convert(EXAMPLE).operations;
    expect(operationsToDsl(BASE, ops).text).toBe(
      [
        '$goethe:hand:1:A note about the source.',
        'replace sample with test',
        '  - color=red',
        '  - *log="Replace \\"sample\\" with \\"test\\"."',
        '  @my-group',
        'add . after lines at 2',
        '  - color=blue',
        '',
        '$',
        'delete , at 3',
        '  - color=blue',
        '  - *version^=alpha',
      ].join('\n'),
    );
  });

  it('should map operations to their lines', () => {
    const ops = convert(EXAMPLE).operations;
    expect(operationsToDsl(BASE, ops).lines).toEqual([
      { headLine: 2, endLine: 5 },
      { headLine: 6, endLine: 7 },
      { headLine: 10, endLine: 12 },
    ]);
  });

  it('should write explicit tags only when not automatic', () => {
    const ops: CharChainOperation[] = [
      { id: 'a', type: OperationType.delete, at: 1, run: 1, outputTag: 'v1' },
      { id: 'b', type: OperationType.delete, at: 2, run: 1, inputTag: 'v0' },
      { id: 'c', type: OperationType.delete, at: 3, run: 1, outputTag: 'v9' },
    ];
    expect(operationsToDsl(BASE, ops).text.split('\n')).toEqual([
      'delete T',
      '(v0) delete h at 1',
      '(:v9) delete 1 i',
    ]);
  });

  it('should fall back to coordinates', () => {
    const ops: CharChainOperation[] = [
      { id: 'a', type: OperationType.delete, at: 1, run: 4 },
      // node 2 is no longer in the input, but in an ancestor
      { id: 'b', type: OperationType.annotate, at: 2, run: 1 },
    ];
    expect(operationsToDsl(BASE, ops).text.split('\n')).toEqual([
      'delete This',
      'annotate [2]',
    ]);
  });

  it('should round trip operations exactly', () => {
    const ops: CharChainOperation[] = [
      {
        id: 'o1',
        type: OperationType.replace,
        at: 11,
        run: 6,
        value: 'a "test"\n',
        rank: 2,
        groupId: 'g 1',
        features: [
          { name: 'a', value: '', setPolicy: FeatureSetPolicy.single },
          { name: 'b', value: 'x', setPolicy: 0, isNegated: true },
        ],
        sources: [{ id: 'a:b', type: 'ed', note: '12: x' }],
      },
      { id: 'o2', type: OperationType.annotate, at: 0, run: 0 },
      {
        id: 'o3',
        type: OperationType.addBefore,
        at: 0,
        run: 0,
        atAsIndex: true,
        value: 'with',
      },
      {
        id: 'o4',
        type: OperationType.moveAfter,
        at: 51,
        run: 3,
        to: 109,
        inputTag: 'v1',
        outputTag: 'v7',
      },
      { id: 'o5', type: OperationType.swap, at: 1, run: 4, to: 98, toRun: 3 },
      { id: 'o6', type: OperationType.delete, at: 20, run: 3 },
    ];
    const dsl = operationsToDsl(BASE, ops);
    const back = dslToOperations(parseDsl(dsl.text), BASE, { originals: ops });
    expect(back.diagnostics, dsl.text).toEqual([]);
    expect(back.operations).toEqual(ops);

    // a fresh conversion, without originals, produces the same texts
    const fresh = dslToOperations(parseDsl(dsl.text), BASE, { newId });
    for (const tag of dsl.simulator.tags) {
      expect(fresh.simulator.getText(tag)).toBe(dsl.simulator.getText(tag));
    }
  });
});
