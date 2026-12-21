import { describe, expect, it } from 'vitest';

import { TextRef, TextRefService, TextSpan } from './text-ref.service';

// line 1: 0-21, LF at 22; line 2: 23-30, LF at 31; line 3: 32-45, LF at 46;
// line 4: 47-53. "and" is at 14 (line 1), 23 (2), 37 (3), 47 (4).
const TEXT = 'a sample text and more\nand then\nsome and other\nand end';

describe('TextRefService', () => {
  const service = new TextRefService();

  describe('findAll', () => {
    it('should find all the occurrences', () => {
      expect(service.findAll(TEXT, 'and')).toEqual([14, 23, 37, 47]);
    });

    it('should find overlapping occurrences', () => {
      expect(service.findAll('aaaa', 'aa')).toEqual([0, 1, 2]);
    });

    it('should be case-sensitive', () => {
      expect(service.findAll('And and', 'and')).toEqual([4]);
    });

    it('should find nothing for an empty needle', () => {
      expect(service.findAll(TEXT, '')).toEqual([]);
    });
  });

  describe('lines', () => {
    it('should get line starts', () => {
      expect(service.getLineStarts(TEXT)).toEqual([0, 23, 32, 47]);
      expect(service.getLineStarts('')).toEqual([0]);
    });

    it('should get the line of an index', () => {
      const starts = service.getLineStarts(TEXT);
      expect(service.getLineAt(starts, 0)).toBe(1);
      expect(service.getLineAt(starts, 22)).toBe(1); // LF ends its line
      expect(service.getLineAt(starts, 23)).toBe(2);
      expect(service.getLineAt(starts, 46)).toBe(3);
      expect(service.getLineAt(starts, 53)).toBe(4);
    });
  });

  describe('resolve', () => {
    it('should resolve a unique text', () => {
      expect(service.resolve(TEXT, { text: 'sample' })).toEqual({
        span: { index: 2, length: 6 },
        warning: undefined,
      });
    });

    it('should resolve an ordinal (2 "and")', () => {
      const r = service.resolve(TEXT, { text: 'and', ordinal: 2 });
      expect(r.span).toEqual({ index: 23, length: 3 });
      expect(r.warning).toBeUndefined();
    });

    it('should resolve an ordinal from the end (1 "and" from end)', () => {
      const r = service.resolve(TEXT, { text: 'and', ordinal: 1, fromEnd: true });
      expect(r.span).toEqual({ index: 47, length: 3 });
    });

    it('should resolve a text in a container (e in "sample")', () => {
      const r = service.resolve(TEXT, {
        text: 'e',
        within: { text: 'sample' },
      });
      expect(r.span).toEqual({ index: 7, length: 1 });
      expect(r.container).toEqual({ index: 2, length: 6 });
      expect(r.warning).toBeUndefined();
    });

    it('should resolve an ordinal inside a container', () => {
      const r = service.resolve(TEXT, {
        text: 'e',
        ordinal: 2,
        within: { text: 'some and other' },
      });
      expect(r.span).toEqual({ index: 44, length: 1 });
    });

    it('should resolve a text at a line ("and" at 4)', () => {
      const r = service.resolve(TEXT, { text: 'and', line: 4 });
      expect(r.span).toEqual({ index: 47, length: 3 });
      expect(r.warning).toBeUndefined();
    });

    it('should resolve a text from a line', () => {
      const r = service.resolve(TEXT, {
        text: 'and',
        line: 3,
        lineMode: 'from',
        ordinal: 2,
      });
      expect(r.span).toEqual({ index: 47, length: 3 });
    });

    it('should warn about an ambiguous text, using the first one', () => {
      const r = service.resolve(TEXT, { text: 'and' });
      expect(r.span).toEqual({ index: 14, length: 3 });
      expect(r.warning).toContain('occurs 4 times');
    });

    it('should warn about an ambiguous text from end, using the last one', () => {
      const r = service.resolve(TEXT, { text: 'and', fromEnd: true });
      expect(r.span).toEqual({ index: 47, length: 3 });
      expect(r.warning).toContain('last');
    });

    it('should warn about an ambiguous text in a container', () => {
      const r = service.resolve(TEXT, {
        text: 'e',
        within: { text: 'some and other' },
      });
      expect(r.span).toEqual({ index: 35, length: 1 });
      expect(r.warning).toContain('"e" occurs 2 times in "some and other"');
    });

    it('should fail for a text not found', () => {
      expect(service.resolve(TEXT, { text: 'zzz' }).error).toBe(
        '"zzz" not found',
      );
    });

    it('should fail for an ordinal out of range', () => {
      const r = service.resolve(TEXT, { text: 'and', ordinal: 3, line: 1 });
      expect(r.span).toBeUndefined();
      expect(r.error).toBe(
        'Occurrence 3 of "and" not found at line 1: there are 1',
      );
    });

    it('should fail for a line out of range', () => {
      expect(service.resolve(TEXT, { text: 'and', line: 9 }).error).toBe(
        'Line 9 out of range (1-4)',
      );
    });

    it('should fail for a text not in its container', () => {
      const r = service.resolve(TEXT, { text: 'x', within: { text: 'sample' } });
      expect(r.error).toBe('"x" not found in "sample"');
      expect(r.container).toEqual({ index: 2, length: 6 });
    });

    it('should fail for empty texts', () => {
      expect(service.resolve(TEXT, { text: '' }).error).toBeTruthy();
      expect(
        service.resolve(TEXT, { text: 'a', within: { text: '' } }).error,
      ).toBeTruthy();
    });
  });

  describe('getRefCost', () => {
    it('should prefer shorter and simpler references', () => {
      const plain = service.getRefCost({ text: 'and' });
      const ordinal = service.getRefCost({ text: 'and', ordinal: 2 });
      const fromEnd = service.getRefCost({
        text: 'and',
        ordinal: 1,
        fromEnd: true,
      });
      expect(plain).toBeLessThan(ordinal);
      expect(ordinal).toBeLessThan(fromEnd);
    });
  });

  describe('build', () => {
    it('should build a plain reference to a unique text', () => {
      expect(service.build(TEXT, { index: 2, length: 6 })).toEqual({
        text: 'sample',
      });
    });

    it('should prefer a line to an ordinal when equally costly', () => {
      expect(service.build(TEXT, { index: 23, length: 3 })).toEqual({
        text: 'and',
        line: 2,
        lineMode: 'at',
      });
    });

    it('should extend an end anchor to the start of its word', () => {
      // the "e" ending "sample"
      expect(service.build(TEXT, { index: 7, length: 1 }, { anchor: 'end' }))
        .toEqual({ text: 'sample' });
    });

    it('should extend a start anchor to the end of its word', () => {
      // the "s" starting "sample"
      expect(
        service.build(TEXT, { index: 2, length: 1 }, { anchor: 'start' }),
      ).toEqual({ text: 'sample' });
    });

    it('should return undefined for an empty or out of range span', () => {
      expect(service.build(TEXT, { index: 2, length: 0 })).toBeUndefined();
      expect(service.build(TEXT, { index: 53, length: 2 })).toBeUndefined();
      expect(service.build(TEXT, { index: -1, length: 1 })).toBeUndefined();
    });

    it('should build an exact unambiguous reference for every span', () => {
      for (let length = 1; length <= 3; length++) {
        for (let index = 0; index + length <= TEXT.length; index++) {
          const span: TextSpan = { index, length };
          const ref = service.build(TEXT, span) as TextRef;
          expect(ref, `span ${index}x${length}`).toBeDefined();
          const r = service.resolve(TEXT, ref);
          expect(r.span, JSON.stringify(ref)).toEqual(span);
          expect(r.warning, JSON.stringify(ref)).toBeUndefined();
        }
      }
    });

    it('should build anchored references covering the anchor', () => {
      for (let index = 0; index < TEXT.length; index++) {
        for (const anchor of ['start', 'end'] as const) {
          const ref = service.build(TEXT, { index, length: 1 }, { anchor });
          const span = service.resolve(TEXT, ref!).span!;
          if (anchor === 'start') {
            expect(span.index).toBe(index);
          } else {
            expect(span.index + span.length - 1).toBe(index);
          }
        }
      }
    });
  });

  describe('coordinates', () => {
    const ids = [1, 2, 5, 6, 3];

    it('should convert a span to node coordinates', () => {
      expect(service.spanToCoords(ids, { index: 1, length: 3 })).toEqual({
        at: 2,
        run: 3,
      });
      expect(service.spanToCoords(ids, { index: 4, length: 2 })).toBeUndefined();
      expect(service.spanToCoords(ids, { index: 0, length: 0 })).toBeUndefined();
    });

    it('should convert node coordinates to a span', () => {
      expect(service.coordsToSpan(ids, 5, 2)).toEqual({ index: 2, length: 2 });
      expect(service.coordsToSpan(ids, 5, 0)).toEqual({ index: 2, length: 1 });
      expect(service.coordsToSpan(ids, 4, 1)).toBeUndefined();
      expect(service.coordsToSpan(ids, 3, 2)).toBeUndefined();
    });
  });
});
