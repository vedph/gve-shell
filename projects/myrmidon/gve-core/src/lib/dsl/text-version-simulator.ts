import { CharChainOperation, OperationType } from '../models';
import { TextSpan } from '../services/text-ref.service';

/**
 * The tag of the base text version.
 */
const BASE_TAG = 'v0';

/**
 * A character node of a simulated text: just its ID and character.
 */
export interface SimulatedNode {
  id: number;
  data: string;
}

/**
 * The result of simulating an operation.
 */
export interface SimulationStep {
  /**
   * The simulated operation.
   */
  operation: CharChainOperation;
  /**
   * The tag of the input version.
   */
  inputTag: string;
  /**
   * The tag of the output version. This is undefined when the operation
   * was skipped (an add operation without value, which the backend skips
   * without producing any version).
   */
  outputTag?: string;
  /**
   * The spans of the input version referenced by the operation: the target
   * of `at`/`run`, and, for move and swap, the target of `to`/`toRun`. A
   * span may be missing when not found; for an annotation referring to
   * nodes no longer present in its input version, or to the whole text
   * (`at`=0), there is no span.
   */
  spans: (TextSpan | undefined)[];
  /**
   * The error which would make the backend fail, if any. In this case, the
   * output version is a copy of the input version, so that the following
   * operations can still be simulated.
   */
  error?: string;
  /**
   * True when the operation was skipped (see `outputTag`).
   */
  skipped?: boolean;
}

/**
 * A simulator of the execution of character chain operations, mirroring
 * the backend semantics for the text of each version: the sequence of its
 * node IDs, and thus its characters. It does not handle features, which
 * do not affect the text.
 *
 * Node IDs are assigned like the backend does: base nodes keep their IDs,
 * and each character inserted by an operation (replace or add) gets the
 * next ID after the maximum ID assigned so far, in order. So the versions
 * of a simulator are the same as those in the `versionNodeIds` of the
 * backend execution result. This allows resolving text references and
 * converting between indexes and node IDs without calling the backend.
 *
 * Operations are simulated one at a time with `execute`, so that callers
 * can resolve the references of each operation against its input version
 * before executing it.
 */
export class TextVersionSimulator {
  private readonly _chars = new Map<number, string>();
  // insertion order = order of creation of tags
  private readonly _versions = new Map<string, number[]>();
  // the input tag of each output tag, for annotations backtracking
  private readonly _parents = new Map<string, string>();
  private _maxId: number;
  private _lastTag = BASE_TAG;

  /**
   * The simulated steps, in their order.
   */
  public readonly steps: SimulationStep[] = [];

  /**
   * Create a simulator for the specified base text.
   * @param baseText The base text nodes.
   */
  constructor(baseText: readonly SimulatedNode[]) {
    const ids: number[] = [];
    let max = 0;
    for (const node of baseText) {
      this._chars.set(node.id, node.data);
      ids.push(node.id);
      if (node.id > max) {
        max = node.id;
      }
    }
    this._maxId = max;
    this._versions.set(BASE_TAG, ids);
  }

  /**
   * Create a simulator for the specified base text string, whose nodes
   * get IDs from 1 to N, one for each UTF-16 code unit like in the backend.
   * @param text The base text.
   */
  public static fromString(text: string): TextVersionSimulator {
    return new TextVersionSimulator(
      text.split('').map((data, i) => ({ id: i + 1, data })),
    );
  }

  /**
   * The tag of the last version produced, used as the input of an
   * operation without input tag.
   */
  public get lastTag(): string {
    return this._lastTag;
  }

  /**
   * The tags of all the versions, sorted like the backend chain tags.
   */
  public get tags(): string[] {
    // same order as the backend chain tags: by alphabetic prefix
    // (case-insensitive), then by numeric value (stable sort)
    const split = (tag: string): [string, number] => {
      const m = /^(\D*)(\d+)?/.exec(tag)!;
      return [m[1].toUpperCase(), m[2] ? parseInt(m[2], 10) : -Infinity];
    };
    return [...this._versions.keys()].sort((a, b) => {
      const [pa, na] = split(a);
      const [pb, nb] = split(b);
      if (pa !== pb) {
        return pa < pb ? -1 : 1;
      }
      return na === nb ? 0 : na < nb ? -1 : 1;
    });
  }

  /**
   * True if the specified version exists.
   */
  public hasVersion(tag: string): boolean {
    return this._versions.has(tag);
  }

  /**
   * Get the node IDs of the specified version.
   * @param tag The version tag.
   * @returns The IDs, or undefined if the version does not exist.
   */
  public getIds(tag: string): readonly number[] | undefined {
    return this._versions.get(tag);
  }

  /**
   * Get the text of the specified version.
   * @param tag The version tag.
   * @returns The text, or undefined if the version does not exist.
   */
  public getText(tag: string): string | undefined {
    const ids = this._versions.get(tag);
    return ids ? ids.map((id) => this._chars.get(id) ?? '').join('') : undefined;
  }

  /**
   * Get the character of the node with the specified ID.
   */
  public getChar(id: number): string | undefined {
    return this._chars.get(id);
  }

  /**
   * The maximum number at the end of all the tags (0 if none).
   */
  public getMaxTagNumber(): number {
    let max = 0;
    for (const tag of this._versions.keys()) {
      const m = /(\d+)$/.exec(tag);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > max) {
          max = n;
        }
      }
    }
    return max;
  }

  /**
   * Get the next tag for the specified input tag, like the backend:
   * the input tag with its final number incremented (or set to the maximum
   * tag number + 1, when not greater than it); the input tag itself when it
   * does not end with digits; `v0` when empty.
   */
  public getNextTag(tag: string): string {
    if (!tag.length) {
      return BASE_TAG;
    }
    const m = /^(.*?)(\d+)$/.exec(tag);
    if (!m) {
      return tag;
    }
    let next = parseInt(m[2], 10) + 1;
    const max = this.getMaxTagNumber();
    if (next <= max) {
      next = max + 1;
    }
    return m[1] + next;
  }

  /**
   * Get the input and output tags of the specified operation, as it would
   * be executed now.
   */
  public getTags(op: CharChainOperation): {
    inputTag: string;
    outputTag: string;
  } {
    // like the backend, only a missing tag gets the default (an empty
    // string is a tag, which does not exist)
    const inputTag = op.inputTag ?? this._lastTag;
    const outputTag = op.outputTag ?? this.getNextTag(inputTag);
    return { inputTag, outputTag };
  }

  /**
   * Resolve the specified coordinates in the specified version.
   * @param tag The version tag.
   * @param at The node ID, or the index when asIndex is true.
   * @param run The count of characters (0 or 1 for a single one).
   * @param asIndex True if at is an index.
   * @returns The span, or an error message.
   */
  public resolveCoords(
    tag: string,
    at: number,
    run: number,
    asIndex = false,
  ): TextSpan | string {
    const ids = this._versions.get(tag);
    if (!ids) {
      return `Unknown version: ${tag}`;
    }
    let index: number;
    if (asIndex) {
      if (at < 0 || at >= ids.length) {
        return `Character index out of range: ${at}`;
      }
      index = at;
    } else {
      index = ids.indexOf(at);
      if (index === -1) {
        return `Character not found in ${tag}: ${at}`;
      }
    }
    const length = Math.max(1, run);
    if (index + length > ids.length) {
      return `Run out of range: ${run} from ${at}`;
    }
    return { index, length };
  }

  private newIds(value: string): number[] {
    return value.split('').map((c) => {
      const id = ++this._maxId;
      this._chars.set(id, c);
      return id;
    });
  }

  // true if the node is in the specified version or in any of its ancestors
  private isInLineage(tag: string, id: number): boolean {
    let t: string | undefined = tag;
    const seen = new Set<string>();
    while (t !== undefined && !seen.has(t)) {
      seen.add(t);
      if (this._versions.get(t)?.includes(id)) {
        return true;
      }
      t = this._parents.get(t);
    }
    return false;
  }

  private simulate(
    op: CharChainOperation,
    input: number[],
    inputTag: string,
    spans: (TextSpan | undefined)[],
  ): number[] {
    const coords = (at: number, run: number, asIndex?: boolean): TextSpan => {
      const span = this.resolveCoords(inputTag, at, run, asIndex);
      if (typeof span === 'string') {
        throw new Error(span);
      }
      return span;
    };

    switch (op.type) {
      case OperationType.annotate: {
        // at 0 (not an index) annotates the whole text
        if (op.at === 0 && !op.atAsIndex) {
          spans.push(undefined);
          return [...input];
        }
        // an annotation can target nodes no longer in its input version,
        // which the backend finds in its ancestors
        const span = this.resolveCoords(inputTag, op.at, op.run, op.atAsIndex);
        if (typeof span === 'string') {
          if (!op.atAsIndex && this.isInLineage(inputTag, op.at)) {
            spans.push(undefined);
            return [...input];
          }
          throw new Error(span);
        }
        spans.push(span);
        return [...input];
      }

      case OperationType.replace:
      case OperationType.delete: {
        const span = coords(op.at, op.run, op.atAsIndex);
        spans.push(span);
        // the backend fails replacing more characters with nothing
        if (
          op.type === OperationType.replace &&
          !op.value &&
          span.length > 1
        ) {
          throw new Error(
            'Replacing more characters with nothing is not supported: ' +
              'use delete',
          );
        }
        const value =
          op.type === OperationType.replace ? this.newIds(op.value ?? '') : [];
        const output = [...input];
        output.splice(span.index, span.length, ...value);
        return output;
      }

      case OperationType.addBefore:
      case OperationType.addAfter: {
        const span = coords(op.at, op.run, op.atAsIndex);
        if (span.length > 1) {
          throw new Error('An add operation must refer to a single character');
        }
        spans.push(span);
        const output = [...input];
        const at =
          op.type === OperationType.addBefore ? span.index : span.index + 1;
        output.splice(at, 0, ...this.newIds(op.value ?? ''));
        return output;
      }

      case OperationType.moveBefore:
      case OperationType.moveAfter: {
        const span = coords(op.at, op.run, op.atAsIndex);
        spans.push(span);
        const to = coords(op.to ?? 0, 1, op.toAsIndex);
        spans.push(to);
        if (to.index >= span.index && to.index < span.index + span.length) {
          throw new Error('The move target is inside the moved text');
        }
        // the backend drops a single character moved right after the
        // character preceding it, rather than doing nothing
        if (
          op.type === OperationType.moveAfter &&
          span.length === 1 &&
          to.index === span.index - 1
        ) {
          throw new Error('The text is already after the target');
        }
        const moved = input.slice(span.index, span.index + span.length);
        const toId = input[to.index];
        const output = [...input];
        output.splice(span.index, span.length);
        const toIndex = output.indexOf(toId);
        output.splice(
          op.type === OperationType.moveBefore ? toIndex : toIndex + 1,
          0,
          ...moved,
        );
        return output;
      }

      case OperationType.swap: {
        let a = coords(op.at, op.run, op.atAsIndex);
        let b = coords(op.to ?? 0, op.toRun ?? 1, op.toAsIndex);
        spans.push(a, b);
        if (a.index === b.index && a.length === b.length) {
          throw new Error('Cannot swap a text with itself');
        }
        if (a.index > b.index) {
          [a, b] = [b, a];
        }
        if (a.index + a.length > b.index) {
          throw new Error('The swapped texts overlap');
        }
        return [
          ...input.slice(0, a.index),
          ...input.slice(b.index, b.index + b.length),
          ...input.slice(a.index + a.length, b.index),
          ...input.slice(a.index, a.index + a.length),
          ...input.slice(b.index + b.length),
        ];
      }

      default:
        throw new Error(`Unknown operation type: ${op.type}`);
    }
  }

  /**
   * Execute the specified operation, producing its output version.
   * @param op The operation.
   * @returns The simulation step.
   */
  public execute(op: CharChainOperation): SimulationStep {
    // like the backend, an add without value is skipped altogether
    if (
      (op.type === OperationType.addBefore ||
        op.type === OperationType.addAfter) &&
      !op.value
    ) {
      const step: SimulationStep = {
        operation: op,
        inputTag: op.inputTag ?? this._lastTag,
        spans: [],
        skipped: true,
      };
      this.steps.push(step);
      return step;
    }

    const { inputTag, outputTag } = this.getTags(op);
    const step: SimulationStep = { operation: op, inputTag, outputTag, spans: [] };
    const input = this._versions.get(inputTag);
    let output: number[];
    if (outputTag !== inputTag && this._versions.has(outputTag)) {
      // the backend would merge two different versions under the same tag
      step.error = `The output version ${outputTag} already exists`;
      output = input ? [...input] : [];
    } else if (!input) {
      // the backend outputs an empty text to an unknown input tag
      step.error = `Unknown input version: ${inputTag}`;
      output = [];
    } else {
      try {
        output = this.simulate(op, input, inputTag, step.spans);
      } catch (error) {
        step.error = (error as Error).message;
        output = [...input];
      }
    }

    // a re-used tag is replaced in place, keeping its position among tags
    this._versions.set(outputTag, output);
    if (outputTag !== inputTag) {
      this._parents.set(outputTag, inputTag);
    }
    this._lastTag = outputTag;
    this.steps.push(step);
    return step;
  }
}
