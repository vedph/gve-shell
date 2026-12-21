import { describe, expect, it } from 'vitest';

import {
  DslLanguageContext,
  getDslGroupIds,
  getDslHover,
  getDslSuggestions,
  getDslTextWords,
} from './dsl-language';
import { FeatureSetPolicy } from '../models';

const CONTEXT: DslLanguageContext = {
  featureNames: [
    { id: 'clr', label: 'color' },
    { id: 'sz', label: 'size' },
    { id: 'hints', label: 'hints' },
  ],
  featureValues: {
    clr: [
      { id: 'r', label: 'red' },
      { id: 'g', label: 'green' },
      { id: 'light blue', label: 'light blue' },
    ],
    hints: [
      { id: 'box', label: 'box' },
      { id: 'stroke', label: 'stroke' },
    ],
  },
  featureProps: {
    sz: { setPolicy: FeatureSetPolicy.single },
  },
  valueSvgs: { 'hints:box': '<rect/>' },
  multiValuedFeatureIds: ['hints'],
  sourceIds: [
    { id: 'a', label: 'author' },
    { id: 'x:y', label: 'with colon' },
  ],
  sourceTypes: [{ id: 'ms', label: 'manuscript' }],
  versionTags: ['v0', 'v1'],
  groupIds: ['g1', 'two words'],
  getInputText: () => 'a sample text, and more',
};

// suggest at the end of a line
const suggest = (line: string, context = CONTEXT) =>
  getDslSuggestions(line, line.length + 1, 1, context);
const labels = (line: string, context = CONTEXT) =>
  suggest(line, context).items.map((s) => s.label);
const hints = (line: string, context = CONTEXT) =>
  suggest(line, context).hints.map((s) => s.label);

describe('getDslTextWords', () => {
  it('should get distinct words and punctuation', () => {
    expect(getDslTextWords('a sample, a text.')).toEqual([
      'a',
      'sample',
      ',',
      'text',
      '.',
    ]);
  });

  it('should keep letters with marks and stop at max', () => {
    expect(getDslTextWords('cafe\u0301 b c', 2)).toEqual(['cafe\u0301', 'b']);
  });
});

describe('getDslSuggestions', () => {
  describe('line start', () => {
    it('should suggest verbs, tags and line starters on an empty line', () => {
      const result = suggest('');
      const all = result.items.map((s) => s.label);
      expect(all).toEqual(
        expect.arrayContaining([
          'annotate',
          'add',
          'replace',
          'delete',
          'move',
          'swap',
          '(v0)',
          '(v1)',
          '$',
          '-',
          '@',
          '#',
        ]),
      );
      expect(result.hints.map((h) => h.label)).toEqual(
        expect.arrayContaining(['add', '(vN)', '^N', '$']),
      );
      const add = result.items.find((s) => s.label === 'add')!;
      expect(add.insertText).toBe('add ');
      expect(add.retrigger).toBe(true);
      expect(add.documentation).toContain('add TEXT');
    });

    it('should filter verbs by the typed prefix', () => {
      const result = suggest('re');
      expect(result.items.map((s) => s.label)).toEqual(['replace']);
      expect(result.start).toBe(1);
      expect(result.prefix).toBe('re');
    });

    it('should suggest verbs and tags after a rank', () => {
      const l = labels('^2 ');
      expect(l).toContain('add');
      expect(l).toContain('(v1)');
      expect(l).not.toContain('$');
      expect(hints('^2 ')).not.toContain('^N');
    });

    it('should suggest only verbs after tags', () => {
      const l = labels('^2 (v1) ');
      expect(l).toContain('add');
      expect(l).not.toContain('(v1)');
    });

    it('should suggest nothing after an unknown verb', () => {
      expect(labels('foo ')).toEqual([]);
    });
  });

  describe('operations', () => {
    it('should suggest text words for a reference', () => {
      const result = suggest('delete ');
      const words = result.items.map((s) => s.label);
      expect(words).toEqual(['a', 'sample', 'text', ',', 'and', 'more']);
      expect(result.items.find((s) => s.label === 'and')!.insertText).toBe(
        'and',
      );
      expect(result.hints.map((h) => h.label)).toEqual(['[IDxN]', '"text"']);
    });

    it('should quote keywords and numbers in text words', () => {
      const result = suggest('delete ', {
        getInputText: () => 'go with 12',
      });
      expect(result.items.map((s) => s.insertText)).toEqual([
        'go',
        '"with"',
        '"12"',
      ]);
    });

    it('should filter text words by prefix', () => {
      const result = suggest('delete sa');
      expect(result.items.map((s) => s.label)).toEqual(['sample']);
      expect(result.start).toBe(8);
    });

    it('should complete words in an open quote, keeping it', () => {
      const result = suggest('delete "sa');
      expect(result.items.map((s) => s.insertText)).toEqual(['"sample"']);
      expect(result.start).toBe(8);
      expect(result.hints.map((h) => h.label)).toEqual(['"text"']);
    });

    it('should not suggest words for new text', () => {
      const result = suggest('add ');
      expect(result.items).toEqual([]);
      expect(result.hints.map((h) => h.label)).toEqual(['"text"']);
    });

    it('should suggest before or after after the added text', () => {
      expect(labels('add x ')).toEqual(['before', 'after']);
      expect(labels('add x be')).toEqual(['before']);
    });

    it('should suggest qualifiers and the next keyword after a reference', () => {
      expect(labels('replace sample ')).toEqual(['in', 'at', 'from', 'with']);
      expect(labels('move sample ')).toEqual([
        'in',
        'at',
        'from',
        'before',
        'after',
      ]);
    });

    it('should suggest only qualifiers after a reference ending the operation', () => {
      expect(labels('delete sample ')).toEqual(['in', 'at', 'from']);
    });

    it('should not suggest in twice', () => {
      expect(labels('delete a in sample ')).toEqual(['at', 'from']);
    });

    it('should suggest a line or end after from', () => {
      const result = suggest('delete a from ');
      expect(result.items.map((s) => s.label)).toEqual(['end']);
      expect(result.hints.map((h) => h.label)).toContain('N');
    });

    it('should suggest qualifiers after a line qualifier', () => {
      expect(labels('swap a at 2 ')).toEqual(['in', 'at', 'from', 'with']);
    });

    it('should treat a trailing number as an ordinal or the text', () => {
      const l = labels('delete 2 ');
      expect(l).toContain('sample');
      expect(l).toContain('in');
    });

    it('should suggest the next element after coordinates', () => {
      expect(labels('replace [3x2] ')).toEqual(['with']);
      expect(labels('delete [3x2] ')).toEqual([]);
    });

    it('should suggest the new text after with', () => {
      const result = suggest('replace a with ');
      expect(result.items).toEqual([]);
      expect(result.hints.map((h) => h.label)).toEqual(['"text"']);
    });

    it('should suggest nothing after a complete operation', () => {
      expect(labels('replace a with b ')).toEqual([]);
    });

    it('should suggest nothing after a syntax error', () => {
      expect(labels('replace with ')).toEqual([]);
    });

    it('should suggest at the caret, not at the line end', () => {
      const result = getDslSuggestions('add x  sample', 7, 1, CONTEXT);
      expect(result.items.map((s) => s.label)).toEqual(['before', 'after']);
    });

    it('should pass the line number to get the input text', () => {
      const lines: number[] = [];
      getDslSuggestions('delete ', 8, 7, {
        getInputText: (n) => {
          lines.push(n);
          return 'x';
        },
      });
      expect(lines).toEqual([7]);
    });
  });

  describe('features', () => {
    it('should suggest feature names with labels, inserting IDs', () => {
      const result = suggest('- ');
      expect(result.items.map((s) => s.label)).toEqual([
        'color',
        'size',
        'hints',
      ]);
      const color = result.items[0];
      expect(color.insertText).toBe('clr=');
      expect(color.detail).toBe('clr');
      expect(color.retrigger).toBe(true);
      // the operator comes from the preset policy
      expect(result.items[1].insertText).toBe('sz:=');
      // no values to suggest
      expect(result.items[1].retrigger).toBeUndefined();
    });

    it('should filter names by label or ID, after flags', () => {
      const result = suggest('- !*co');
      expect(result.items.map((s) => s.label)).toEqual(['color']);
      expect(result.start).toBe(5);
    });

    it('should not add an operator to a name before one', () => {
      const result = getDslSuggestions('- cl=r', 5, 1, CONTEXT);
      expect(result.items.map((s) => s.insertText)).toEqual(['clr']);
    });

    it('should suggest operators after a name', () => {
      const result = suggest('- clr ');
      expect(result.items.map((s) => s.label)).toEqual(['=', ':=', '==']);
      expect(result.items[0].retrigger).toBe(true);
    });

    it('should suggest values with labels and SVGs', () => {
      const result = suggest('- hints=');
      expect(result.items.map((s) => s.label)).toEqual(['box', 'stroke']);
      expect(result.items[0].svg).toBe('<rect/>');
      expect(result.items[1].svg).toBeUndefined();
      expect(result.start).toBe(9);
    });

    it('should quote values when needed', () => {
      const result = suggest('- clr:= l');
      expect(result.items.map((s) => s.insertText)).toEqual(['"light blue"']);
      expect(result.start).toBe(9);
    });

    it('should complete the last of multiple quoted values', () => {
      const result = suggest('- hints="box st');
      expect(result.items.map((s) => s.insertText)).toEqual(['stroke']);
      expect(result.start).toBe(14);
    });

    it('should suggest nothing for open values', () => {
      expect(labels('- sz:=')).toEqual([]);
      expect(hints('- sz:=')).toEqual(['"value"']);
    });
  });

  describe('sources', () => {
    it('should suggest source IDs, quoting colons', () => {
      const result = suggest('$');
      expect(result.items.map((s) => s.insertText)).toEqual(['a:', '"x:y":']);
      expect(result.items[0].label).toBe('author');
      expect(result.items[0].retrigger).toBe(true);
      expect(result.start).toBe(2);
    });

    it('should suggest source types after the ID', () => {
      const result = suggest('$a:m');
      expect(result.items.map((s) => s.insertText)).toEqual(['ms']);
      expect(result.start).toBe(4);
    });

    it('should not count colons in quotes', () => {
      const result = suggest('$"x:y":');
      expect(result.items.map((s) => s.label)).toEqual(['manuscript']);
    });

    it('should suggest nothing for rank and note', () => {
      expect(labels('$a:ms:')).toEqual([]);
    });
  });

  describe('groups and comments', () => {
    it('should suggest groups', () => {
      const result = suggest('@t');
      expect(result.items.map((s) => s.insertText)).toEqual(['"two words"']);
      expect(result.start).toBe(2);
    });

    it('should suggest nothing in comments', () => {
      expect(suggest('# add ').items).toEqual([]);
    });
  });
});

describe('getDslHover', () => {
  it('should describe verbs and keywords', () => {
    const hover = getDslHover('replace a with b', 3, CONTEXT)!;
    expect(hover.start).toBe(1);
    expect(hover.end).toBe(8);
    expect(hover.contents).toContain('replace REF with TEXT');
    expect(getDslHover('replace a with b', 12, CONTEXT)!.contents).toContain(
      'replacement',
    );
  });

  it('should not describe quoted keywords or texts', () => {
    expect(getDslHover('delete "with"', 10, CONTEXT)).toBeUndefined();
    expect(getDslHover('delete sample', 10, CONTEXT)).toBeUndefined();
  });

  it('should describe tags, ranks and coordinates', () => {
    expect(getDslHover('^2 (v1) delete [3x2]', 1)!.contents).toContain('rank');
    expect(getDslHover('^2 (v1) delete [3x2]', 5)!.contents).toContain(
      'version tags',
    );
    expect(getDslHover('^2 (v1) delete [3x2]', 17)!.contents).toContain(
      'node ID',
    );
    expect(getDslHover('delete [@3]', 9)!.contents).toContain('index');
  });

  it('should describe feature names', () => {
    const hover = getDslHover('  - !clr=r', 7, CONTEXT)!;
    expect(hover.start).toBe(6);
    expect(hover.end).toBe(9);
    expect(hover.contents).toBe('feature **color** (`clr`)');
    expect(getDslHover('- sz:=1', 3, CONTEXT)!.contents).toContain(
      'default operator `:=`',
    );
    expect(getDslHover('- hints=box', 3, CONTEXT)!.contents).toContain(
      'multi-valued',
    );
  });

  it('should describe feature values, stripping prefixes, with SVGs', () => {
    const hover = getDslHover('- clr=@2:r', 9, CONTEXT)!;
    expect(hover.contents).toBe('value **red** (`r`)');
    expect(hover.start).toBe(7);
    expect(hover.end).toBe(11);
    const hints = getDslHover('- hints="stroke box"', 12, CONTEXT)!;
    expect(hints.contents).toBe('value `stroke`; value `box`');
    expect(hints.svg).toBe('<rect/>');
  });

  it('should describe sources', () => {
    expect(getDslHover('$a:ms:1:note', 2, CONTEXT)!.contents).toBe(
      'source **author** (`a`)',
    );
    expect(getDslHover('$a:ms:1:note', 4, CONTEXT)!.contents).toBe(
      'source type **manuscript** (`ms`)',
    );
    expect(getDslHover('$"x:y":ms', 3, CONTEXT)!.contents).toBe(
      'source **with colon** (`x:y`)',
    );
    expect(getDslHover('$a:ms:1:note', 10, CONTEXT)).toBeUndefined();
  });

  it('should describe nothing in comments or blank lines', () => {
    expect(getDslHover('# add', 3, CONTEXT)).toBeUndefined();
    expect(getDslHover('   ', 2, CONTEXT)).toBeUndefined();
  });
});

describe('getDslGroupIds', () => {
  it('should get distinct group IDs', () => {
    expect(getDslGroupIds('add x before y\n@g1\n  @ "a b"\n@g1\n# @c')).toEqual(
      ['g1', 'a b'],
    );
  });
});
