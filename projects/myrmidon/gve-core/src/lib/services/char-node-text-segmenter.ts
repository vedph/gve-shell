import {
  TextSegment,
  TextSegmentBlock,
  TextSegmenter,
} from '@myrmidon/cadmus-text-segment';

import { BaseTextRange, CharNode } from '../models';
import { GveBaseTextService } from './gve-base-text.service';

/**
 * A function returning a color for a character node, or a falsy value
 * for the default color.
 */
export type CharNodeColorFn = (node: CharNode) => string | null | undefined;

/**
 * Options for building segment blocks from character nodes.
 */
export interface CharNodeBlocksOptions {
  /**
   * The fill color of each node's segment.
   */
  colorFn?: CharNodeColorFn;
  /**
   * The text color of each node's segment. This also gets the fill color
   * returned by `colorFn` for the node, if any.
   */
  textColorFn?: (node: CharNode, color?: string) => string | null | undefined;
  /**
   * The border color of each node's segment.
   */
  borderColorFn?: CharNodeColorFn;
}

interface SegmentIndex {
  segments: TextSegment<CharNode>[];
  positions: Map<number, number>;
}

const COORDS_REGEX = /^\s*(\d+)\s*(?:[x×*]\s*(\d+))?\s*$/i;

/**
 * Text segmenter for GVE texts, i.e. sequences of character nodes. Each
 * node is a segment, whose ID is the node ID, whose index is the node's
 * position in the text (0-N), and whose payload is the node itself. Each
 * line is a block, ending with its LF node (if any); so a text ending with
 * LF ends with an empty block.
 *
 * Coordinates are those used by GVE operations: `AT` for a single node,
 * or `ATxRUN` for a range, where `AT` is the ID of the first node, and
 * `RUN` the count of nodes in the range, in their text order (as node
 * IDs are not necessarily contiguous in a text version). When parsing,
 * `×` and `*` are accepted as well as `x`.
 */
export class CharNodeTextSegmenter implements TextSegmenter<CharNode> {
  private readonly _indexes = new WeakMap<
    readonly TextSegmentBlock<CharNode>[],
    SegmentIndex
  >();

  /**
   * Build segment blocks from the specified character nodes.
   * @param nodes The nodes.
   * @param options The options for decorating segments.
   * @returns The blocks: one per line.
   */
  public static nodesToBlocks(
    nodes: readonly CharNode[] | null | undefined,
    options?: CharNodeBlocksOptions,
  ): TextSegmentBlock<CharNode>[] {
    if (!nodes?.length) {
      return [];
    }
    const blocks: TextSegmentBlock<CharNode>[] = [{ index: 0, segments: [] }];
    nodes.forEach((node, i) => {
      const segment: TextSegment<CharNode> = {
        id: node.id,
        index: i,
        value: node.data,
        label: node.label || node.data,
        payload: node,
      };
      const color = options?.colorFn?.(node) || undefined;
      if (color) {
        segment.color = color;
      }
      const textColor = options?.textColorFn?.(node, color) || undefined;
      if (textColor) {
        segment.textColor = textColor;
      }
      const borderColor = options?.borderColorFn?.(node) || undefined;
      if (borderColor) {
        segment.borderColor = borderColor;
      }
      blocks[blocks.length - 1].segments.push(segment);
      if (node.data === '\n') {
        blocks.push({ index: blocks.length, segments: [] });
      }
    });
    return blocks;
  }

  /**
   * Format the specified range as coordinates.
   * @param range The range.
   * @returns Coordinates: `AT` when the run is 1, else `ATxRUN`.
   */
  public static formatCoords(range: BaseTextRange): string {
    return range.run === 1 ? `${range.at}` : `${range.at}x${range.run}`;
  }

  /**
   * Parse the specified coordinates.
   * @param coords The coordinates, like `12` or `12x3`.
   * @returns The range, or null if invalid.
   */
  public static parseCoords(coords: string): BaseTextRange | null {
    const m = COORDS_REGEX.exec(coords || '');
    if (!m) {
      return null;
    }
    const run = m[2] ? +m[2] : 1;
    return run > 0 ? { at: +m[1], run } : null;
  }

  private getIndex(blocks: readonly TextSegmentBlock<CharNode>[]): SegmentIndex {
    let index = this._indexes.get(blocks);
    if (!index) {
      const segments = blocks.flatMap((b) => b.segments);
      const positions = new Map<number, number>();
      segments.forEach((s, i) => positions.set(s.id, i));
      index = { segments, positions };
      this._indexes.set(blocks, index);
    }
    return index;
  }

  /**
   * Get blocks from the specified text, converted into character nodes
   * like in a base text (IDs 1-N).
   */
  public getBlocks(text?: string): TextSegmentBlock<CharNode>[] {
    return CharNodeTextSegmenter.nodesToBlocks(
      GveBaseTextService.stringToBaseChars(text),
    );
  }

  /**
   * Get the coordinates of the specified segments, which must be
   * contiguous.
   * @returns The coordinates, or an empty string if no segments or they
   * are not contiguous.
   */
  public getSegmentCoords(
    blocks: readonly TextSegmentBlock<CharNode>[],
    segments: readonly TextSegment<CharNode>[],
  ): string {
    if (!segments.length) {
      return '';
    }
    const { positions } = this.getIndex(blocks);
    const start = positions.get(segments[0].id);
    if (start === undefined) {
      return '';
    }
    for (let i = 1; i < segments.length; i++) {
      if (positions.get(segments[i].id) !== start + i) {
        return '';
      }
    }
    return CharNodeTextSegmenter.formatCoords({
      at: segments[0].id,
      run: segments.length,
    });
  }

  /**
   * Get the segments included by the specified coordinates.
   * @returns The segments, or null if the coordinates are not valid or
   * do not fit the text.
   */
  public getCoordsSegments(
    blocks: readonly TextSegmentBlock<CharNode>[],
    coords: string,
  ): TextSegment<CharNode>[] | null {
    const range = CharNodeTextSegmenter.parseCoords(coords);
    if (!range) {
      return null;
    }
    const { segments, positions } = this.getIndex(blocks);
    const start = positions.get(range.at);
    if (start === undefined || start + range.run > segments.length) {
      return null;
    }
    return segments.slice(start, start + range.run);
  }
}
