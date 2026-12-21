import { describe, expect, it } from 'vitest';

import { CharNode } from '../models';
import { CharNodeTextSegmenter } from './char-node-text-segmenter';
import { GveBaseTextService } from './gve-base-text.service';

describe('CharNodeTextSegmenter', () => {
  // IDs: a=1 b=2 LF=3 c=4
  const nodes = GveBaseTextService.stringToBaseChars('ab\nc');

  describe('nodesToBlocks', () => {
    it('should return no blocks for no nodes', () => {
      expect(CharNodeTextSegmenter.nodesToBlocks([])).toEqual([]);
      expect(CharNodeTextSegmenter.nodesToBlocks(undefined)).toEqual([]);
    });

    it('should build a block per line, keeping LF at its end', () => {
      const blocks = CharNodeTextSegmenter.nodesToBlocks(nodes);
      expect(blocks.map((b) => b.index)).toEqual([0, 1]);
      expect(blocks.map((b) => b.segments.map((s) => s.id))).toEqual([
        [1, 2, 3],
        [4],
      ]);
    });

    it('should map nodes to segments', () => {
      const blocks = CharNodeTextSegmenter.nodesToBlocks(nodes);
      const lf = blocks[0].segments[2];
      expect(lf).toEqual({
        id: 3,
        index: 2,
        value: '\n',
        label: '\u2193',
        payload: nodes[2],
      });
    });

    it('should fall back to data for an empty label', () => {
      const blocks = CharNodeTextSegmenter.nodesToBlocks([
        { id: 1, label: '', data: 'x' },
      ]);
      expect(blocks[0].segments[0].label).toBe('x');
    });

    it('should end with an empty block after a final LF', () => {
      const blocks = CharNodeTextSegmenter.nodesToBlocks(
        GveBaseTextService.stringToBaseChars('a\n'),
      );
      expect(blocks.length).toBe(2);
      expect(blocks[1]).toEqual({ index: 1, segments: [] });
    });

    it('should apply colors', () => {
      const blocks = CharNodeTextSegmenter.nodesToBlocks(nodes, {
        colorFn: (n: CharNode) => (n.id === 1 ? 'red' : null),
        textColorFn: (_, color) => (color ? 'white' : undefined),
        borderColorFn: (n: CharNode) => (n.id === 2 ? 'blue' : undefined),
      });
      const [a, b] = blocks[0].segments;
      expect(a.color).toBe('red');
      expect(a.textColor).toBe('white');
      expect(a.borderColor).toBeUndefined();
      expect(b.color).toBeUndefined();
      expect(b.textColor).toBeUndefined();
      expect(b.borderColor).toBe('blue');
    });
  });

  describe('coordinates', () => {
    it('should format coordinates', () => {
      expect(CharNodeTextSegmenter.formatCoords({ at: 3, run: 1 })).toBe('3');
      expect(CharNodeTextSegmenter.formatCoords({ at: 3, run: 2 })).toBe(
        '3x2',
      );
    });

    it('should parse coordinates', () => {
      expect(CharNodeTextSegmenter.parseCoords('3')).toEqual({
        at: 3,
        run: 1,
      });
      for (const coords of ['3x2', ' 3 X 2 ', '3×2', '3*2']) {
        expect(CharNodeTextSegmenter.parseCoords(coords)).toEqual({
          at: 3,
          run: 2,
        });
      }
    });

    it('should reject invalid coordinates', () => {
      for (const coords of ['', 'x', '3x', '3x0', '-1', '3x2x1', 'a']) {
        expect(CharNodeTextSegmenter.parseCoords(coords)).toBeNull();
      }
    });

    it('should get the coordinates of segments', () => {
      const segmenter = new CharNodeTextSegmenter();
      const blocks = segmenter.getBlocks('ab\nc');
      const all = blocks.flatMap((b) => b.segments);
      expect(segmenter.getSegmentCoords(blocks, [])).toBe('');
      expect(segmenter.getSegmentCoords(blocks, [all[1]])).toBe('2');
      // across lines
      expect(segmenter.getSegmentCoords(blocks, all.slice(1))).toBe('2x3');
      // not contiguous
      expect(segmenter.getSegmentCoords(blocks, [all[0], all[2]])).toBe('');
    });

    it('should get the coordinates of segments with non-contiguous IDs', () => {
      const segmenter = new CharNodeTextSegmenter();
      const blocks = CharNodeTextSegmenter.nodesToBlocks([
        { id: 1, label: 'a', data: 'a' },
        { id: 9, label: 'X', data: 'X' },
        { id: 3, label: 'c', data: 'c' },
      ]);
      const all = blocks[0].segments;
      expect(segmenter.getSegmentCoords(blocks, all.slice(1))).toBe('9x2');
      expect(
        segmenter.getCoordsSegments(blocks, '9x2')!.map((s) => s.id),
      ).toEqual([9, 3]);
    });

    it('should get the segments of coordinates', () => {
      const segmenter = new CharNodeTextSegmenter();
      const blocks = segmenter.getBlocks('ab\nc');
      const ids = (coords: string) =>
        segmenter.getCoordsSegments(blocks, coords)?.map((s) => s.id) ?? null;
      expect(ids('2')).toEqual([2]);
      expect(ids('2x3')).toEqual([2, 3, 4]);
      expect(ids('1x4')).toEqual([1, 2, 3, 4]);
      // past the end
      expect(ids('2x4')).toBeNull();
      // unknown ID
      expect(ids('99')).toBeNull();
      // invalid
      expect(ids('2-3')).toBeNull();
    });
  });
});
