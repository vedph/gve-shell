import { describe, expect, it } from 'vitest';

import { FeatureSetPolicy, OperationType } from '../models';
import {
  escapeDslString,
  formatDslCoords,
  formatDslFeature,
  formatDslGroup,
  formatDslOperationHead,
  formatDslSource,
  formatDslString,
  formatTextRef,
} from './dsl-writer';

describe('DSL writer', () => {
  describe('formatDslString', () => {
    it('should keep simple words bare', () => {
      expect(formatDslString('sample')).toBe('sample');
      expect(formatDslString('a,b.')).toBe('a,b.');
    });

    it('should quote what could not be read back as a single text', () => {
      expect(formatDslString('')).toBe('""');
      expect(formatDslString('a b')).toBe('"a b"');
      expect(formatDslString('say "hi"')).toBe('"say \\"hi\\""');
      expect(formatDslString('a\\b')).toBe('"a\\\\b"');
      expect(formatDslString('a\nb')).toBe('"a\\nb"');
    });

    it('should quote keywords, numbers, and tag/coords/rank lookalikes', () => {
      expect(formatDslString('with')).toBe('"with"');
      expect(formatDslString('12')).toBe('"12"');
      expect(formatDslString('(v1)')).toBe('"(v1)"');
      expect(formatDslString('[3]')).toBe('"[3]"');
      expect(formatDslString('^2')).toBe('"^2"');
      // not a keyword: case-sensitive
      expect(formatDslString('With')).toBe('With');
    });

    it('should quote extra characters', () => {
      expect(formatDslString('a:b', ':')).toBe('"a:b"');
      expect(formatDslString('a:b')).toBe('a:b');
    });

    it('should escape and drop CR', () => {
      expect(escapeDslString('a\r\n\tb')).toBe('a\\n\\tb');
    });
  });

  describe('references', () => {
    it('should format a full text reference', () => {
      expect(
        formatTextRef({
          text: 'e',
          ordinal: 2,
          within: { text: 'a sample', ordinal: 1 },
          line: 3,
          lineMode: 'from',
          fromEnd: true,
        }),
      ).toBe('2 e in 1 "a sample" from 3 from end');
    });

    it('should quote a number text after an ordinal', () => {
      expect(formatTextRef({ text: '12', ordinal: 2 })).toBe('2 "12"');
      expect(formatTextRef({ text: 'and', line: 4 })).toBe('and at 4');
    });

    it('should format coordinates', () => {
      expect(formatDslCoords(12, 3)).toBe('[12x3]');
      expect(formatDslCoords(12, 1)).toBe('[12]');
      expect(formatDslCoords(0, 0, true)).toBe('[@0]');
    });
  });

  describe('features, groups, and sources', () => {
    it('should format features', () => {
      expect(
        formatDslFeature({ name: 'color', value: 'red', setPolicy: 0 }),
      ).toBe('- color=red');
      expect(
        formatDslFeature({
          name: 'version',
          value: 'alpha beta',
          setPolicy: FeatureSetPolicy.single,
          isGlobal: true,
          isNegated: true,
          isShortLived: true,
        }),
      ).toBe('- !*version^:="alpha beta"');
      expect(
        formatDslFeature({
          name: 'x',
          value: '',
          setPolicy: FeatureSetPolicy.singleFirst,
        }),
      ).toBe('- x==""');
      // an empty value with the default policy is omitted
      expect(formatDslFeature({ name: 'x', value: '', setPolicy: 0 })).toBe(
        '- x',
      );
    });

    it('should format a group', () => {
      expect(formatDslGroup('my-group')).toBe('@my-group');
      expect(formatDslGroup('my group')).toBe('@"my group"');
    });

    it('should format sources', () => {
      expect(
        formatDslSource({
          id: 'goethe',
          type: 'hand',
          rank: 1,
          note: 'A note about the source.',
        }),
      ).toBe('$goethe:hand:1:A note about the source.');
      expect(formatDslSource({ id: 'a:b', type: 'ed' })).toBe('$"a:b":ed');
      // a note looking like a rank gets an explicit rank 0
      expect(formatDslSource({ id: 'a', type: 'b', note: '12: x' })).toBe(
        '$a:b:0:12: x',
      );
      // a note with padding is quoted
      expect(formatDslSource({ id: 'a', type: 'b', note: ' x ' })).toBe(
        '$a:b:" x "',
      );
    });
  });

  describe('formatDslOperationHead', () => {
    it('should format each operation type', () => {
      const ref = 'sample';
      expect(formatDslOperationHead({ type: OperationType.annotate })).toBe(
        'annotate',
      );
      expect(
        formatDslOperationHead({ type: OperationType.addBefore, ref, value: 'a b' }),
      ).toBe('add "a b" before sample');
      expect(
        formatDslOperationHead({ type: OperationType.replace, ref, value: '' }),
      ).toBe('replace sample with ""');
      expect(formatDslOperationHead({ type: OperationType.delete, ref })).toBe(
        'delete sample',
      );
      expect(
        formatDslOperationHead({
          type: OperationType.moveAfter,
          ref,
          toRef: 'text',
        }),
      ).toBe('move sample after text');
      expect(
        formatDslOperationHead({ type: OperationType.swap, ref, toRef: 'text' }),
      ).toBe('swap sample with text');
    });

    it('should format tags and rank', () => {
      const base = { type: OperationType.delete, ref: 'x' };
      expect(formatDslOperationHead({ ...base, inputTag: 'v2' })).toBe(
        '(v2) delete x',
      );
      expect(
        formatDslOperationHead({ ...base, inputTag: 'v2', outputTag: 'v9' }),
      ).toBe('(v2:v9) delete x');
      expect(formatDslOperationHead({ ...base, outputTag: 'v9', rank: 2 })).toBe(
        '(:v9) delete x ^2',
      );
    });
  });
});
