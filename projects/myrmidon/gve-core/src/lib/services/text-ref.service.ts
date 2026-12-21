import { Service } from '@angular/core';

/**
 * A span of a text, by the index of its first character and its length.
 */
export interface TextSpan {
  index: number;
  length: number;
}

/**
 * The container of a text reference: the text to find first, so that the
 * referenced text is found inside it.
 */
export interface TextRefContainer {
  /**
   * The container text.
   */
  text: string;
  /**
   * The ordinal number (1-N) of the container occurrence to use, when it
   * occurs more than once.
   */
  ordinal?: number;
}

/**
 * The mode of the line qualifier of a text reference: `at` limits the
 * search to the specified line, `from` starts it from that line.
 */
export type TextRefLineMode = 'at' | 'from';

/**
 * A reference to a span of text, by searching for it rather than by its
 * numeric coordinates, e.g. "the 2nd occurrence of `and`", or "the `e` in
 * `sample`", or "`and` at line 4".
 *
 * The search is case-sensitive, and all the occurrences are found, even
 * when overlapping. Occurrences are numbered from the start of the text,
 * or from its end when `fromEnd` is true. Line numbers start from 1; lines
 * are separated by LF.
 */
export interface TextRef {
  /**
   * The text to find.
   */
  text: string;
  /**
   * The ordinal number (1-N) of the occurrence of `text` to use, when it
   * occurs more than once. When there is a container, this refers to the
   * occurrences of `text` inside it (always numbered from its start).
   */
  ordinal?: number;
  /**
   * The container to find first, when the text is to be found inside it.
   */
  within?: TextRefContainer;
  /**
   * The line number (1-N) which limits the search. When there is a
   * container, this applies to its search.
   */
  line?: number;
  /**
   * The mode of `line` (default `at`).
   */
  lineMode?: TextRefLineMode;
  /**
   * True to number occurrences from the end of the text. When there is a
   * container, this applies to its search.
   */
  fromEnd?: boolean;
}

/**
 * The result of resolving a text reference.
 */
export interface TextRefResolution {
  /**
   * The referenced span, unless an error occurred.
   */
  span?: TextSpan;
  /**
   * The span of the container, when the reference has one.
   */
  container?: TextSpan;
  /**
   * The error, when the reference cannot be resolved.
   */
  error?: string;
  /**
   * A warning about an ambiguous reference, resolved anyway to the first
   * of its occurrences.
   */
  warning?: string;
}

/**
 * The anchor of a reference to build: `start` when the reference must
 * start with the character at the start of the target span (e.g. to add
 * text before it), `end` when it must end with the character at the end of
 * the target span (e.g. to add text after it). In both cases, the
 * reference can cover more characters (up to the end or start of the word
 * including the anchor character), which is usually more readable.
 */
export type TextRefAnchor = 'start' | 'end';

/**
 * Options for building a text reference.
 */
export interface TextRefBuildOptions {
  /**
   * The anchor, when the reference is to a single anchor character and
   * can be extended to cover its word.
   */
  anchor?: TextRefAnchor;
  /**
   * The maximum length of a container (default 60).
   */
  maxContainerLength?: number;
}

/**
 * A candidate reference with its cost.
 */
interface RefCandidate {
  ref: TextRef;
  cost: number;
}

// characters of words, used to build readable references
const WORD_CHAR = /[\p{L}\p{N}\p{M}]/u;

/**
 * A service to convert between text references (`TextRef`), which find a
 * span of text by searching it, and spans of text, i.e. numeric
 * coordinates. Its methods are pure functions of their arguments, so it
 * can also be used outside of dependency injection (`new TextRefService()`).
 */
@Service()
export class TextRefService {
  /**
   * Find all the occurrences of the specified text, even overlapping.
   * @param text The text to search.
   * @param needle The text to find.
   * @returns The indexes of the occurrences, in their order.
   */
  public findAll(text: string, needle: string): number[] {
    const indexes: number[] = [];
    if (!needle) {
      return indexes;
    }
    let i = text.indexOf(needle);
    while (i > -1) {
      indexes.push(i);
      i = text.indexOf(needle, i + 1);
    }
    return indexes;
  }

  /**
   * Get the indexes of the first character of each line of the specified
   * text. Lines are separated by LF.
   */
  public getLineStarts(text: string): number[] {
    const starts = [0];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\n') {
        starts.push(i + 1);
      }
    }
    return starts;
  }

  /**
   * Get the line number (1-N) of the character at the specified index.
   * @param lineStarts The line starts, from getLineStarts.
   * @param index The character index.
   */
  public getLineAt(lineStarts: number[], index: number): number {
    // binary search for the last start <= index
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo + 1;
  }

  /**
   * Resolve the specified reference in the specified text.
   * @param text The text.
   * @param ref The reference.
   * @returns The resolution, with the span or an error.
   */
  public resolve(text: string, ref: TextRef): TextRefResolution {
    if (!ref.text) {
      return { error: 'Empty text to find' };
    }
    if (ref.within && !ref.within.text) {
      return { error: 'Empty container text' };
    }

    // the outer search is for the container if any, else for the text
    const outerText = ref.within ? ref.within.text : ref.text;
    const outerOrdinal = ref.within ? ref.within.ordinal : ref.ordinal;
    let candidates = this.findAll(text, outerText);

    // line qualifier
    if (ref.line !== undefined) {
      const starts = this.getLineStarts(text);
      if (ref.line < 1 || ref.line > starts.length) {
        return {
          error: `Line ${ref.line} out of range (1-${starts.length})`,
        };
      }
      const from = ref.lineMode === 'from';
      candidates = candidates.filter((i) => {
        const line = this.getLineAt(starts, i);
        return from ? line >= ref.line! : line === ref.line;
      });
    }

    if (ref.fromEnd) {
      candidates.reverse();
    }

    const where =
      ref.line !== undefined
        ? ` ${ref.lineMode === 'from' ? 'from' : 'at'} line ${ref.line}`
        : '';
    if (!candidates.length) {
      return { error: `"${outerText}" not found${where}` };
    }
    const ordinal = outerOrdinal ?? 1;
    if (ordinal < 1 || ordinal > candidates.length) {
      return {
        error:
          `Occurrence ${ordinal} of "${outerText}" not found${where}: ` +
          `there are ${candidates.length}`,
      };
    }
    let warning: string | undefined;
    if (outerOrdinal === undefined && candidates.length > 1) {
      warning =
        `"${outerText}" occurs ${candidates.length} times${where}: ` +
        `using the ${ref.fromEnd ? 'last' : 'first'} one`;
    }
    const outer: TextSpan = {
      index: candidates[ordinal - 1],
      length: outerText.length,
    };
    if (!ref.within) {
      return { span: outer, warning };
    }

    // inner search in the container
    const containerText = text.substring(
      outer.index,
      outer.index + outer.length,
    );
    const inner = this.findAll(containerText, ref.text);
    if (!inner.length) {
      return {
        error: `"${ref.text}" not found in "${containerText}"`,
        container: outer,
      };
    }
    const innerOrdinal = ref.ordinal ?? 1;
    if (innerOrdinal < 1 || innerOrdinal > inner.length) {
      return {
        error:
          `Occurrence ${innerOrdinal} of "${ref.text}" not found in ` +
          `"${containerText}": there are ${inner.length}`,
        container: outer,
      };
    }
    if (ref.ordinal === undefined && inner.length > 1) {
      const innerWarning =
        `"${ref.text}" occurs ${inner.length} times in "${containerText}": ` +
        'using the first one';
      warning = warning ? `${warning}; ${innerWarning}` : innerWarning;
    }
    return {
      span: {
        index: outer.index + inner[innerOrdinal - 1],
        length: ref.text.length,
      },
      container: outer,
      warning,
    };
  }

  /**
   * Get a cost for the specified reference, used to pick the most readable
   * among equivalent references: shorter is better, and ordinals (the more
   * the greater they are, as they require counting) and counting from the
   * end are penalized, as less intuitive.
   */
  public getRefCost(ref: TextRef): number {
    const ordinalCost = (n: number) => 5 + 3 * (n - 1);
    let cost = ref.text.length + 2;
    if (ref.ordinal !== undefined) {
      cost += ordinalCost(ref.ordinal);
    }
    if (ref.within) {
      cost += 4 + ref.within.text.length + 2;
      if (ref.within.ordinal !== undefined) {
        cost += ordinalCost(ref.within.ordinal);
      }
    }
    if (ref.line !== undefined) {
      cost += 4 + `${ref.line}`.length;
    }
    if (ref.fromEnd) {
      cost += 10;
    }
    return cost;
  }

  // the [start, end) of the word including the character at index, or
  // undefined if that character is not a word character
  private getWordAt(
    text: string,
    index: number,
  ): { start: number; end: number } | undefined {
    if (!WORD_CHAR.test(text[index] ?? '')) {
      return undefined;
    }
    let start = index;
    while (start > 0 && WORD_CHAR.test(text[start - 1])) {
      start--;
    }
    let end = index + 1;
    while (end < text.length && WORD_CHAR.test(text[end])) {
      end++;
    }
    return { start, end };
  }

  // the units of the text: words, and single non-word characters
  private getUnits(text: string): { start: number; end: number }[] {
    const units: { start: number; end: number }[] = [];
    let i = 0;
    while (i < text.length) {
      const word = this.getWordAt(text, i);
      if (word) {
        units.push(word);
        i = word.end;
      } else {
        units.push({ start: i, end: i + 1 });
        i++;
      }
    }
    return units;
  }

  // true if the span starts or ends inside a word, which makes a reference
  // searching it less readable than one searching whole words
  private cutsWord(text: string, start: number, end: number): boolean {
    const inWord = (i: number) =>
      i > 0 &&
      i < text.length &&
      WORD_CHAR.test(text[i - 1]) &&
      WORD_CHAR.test(text[i]);
    return inWord(start) || inWord(end);
  }

  // true if the reference resolves to exactly the target, with no warning
  private isExact(text: string, ref: TextRef, target: TextSpan): boolean {
    const r = this.resolve(text, ref);
    return (
      !r.error &&
      !r.warning &&
      r.span?.index === target.index &&
      r.span.length === target.length
    );
  }

  // collect the candidate references for the specified target span
  private collectCandidates(
    text: string,
    target: TextSpan,
    units: { start: number; end: number }[],
    lineStarts: number[],
    maxContainerLength: number,
    candidates: RefCandidate[],
  ): void {
    const needle = text.substring(target.index, target.index + target.length);
    const targetEnd = target.index + target.length;
    // the searched text cuts a word: the needle, unless in a container
    // (containers are made of whole words)
    const cutPenalty = this.cutsWord(text, target.index, targetEnd) ? 3 : 0;
    const add = (ref: TextRef) => {
      if (this.isExact(text, ref, target)) {
        candidates.push({
          ref,
          cost: this.getRefCost(ref) + (ref.within ? 0 : cutPenalty),
        });
      }
    };
    const matches = this.findAll(text, needle);
    const k = matches.indexOf(target.index) + 1;
    const line = this.getLineAt(lineStarts, target.index);

    // plain text, or limited to its line
    if (matches.length === 1) {
      add({ text: needle });
      return;
    }
    add({ text: needle, line, lineMode: 'at' });

    // ordinals, from start or end
    add({ text: needle, ordinal: k });
    add({ text: needle, ordinal: matches.length - k + 1, fromEnd: true });

    // containers: the target expanded by whole units on each side
    const first = units.findIndex(
      (u) => u.start <= target.index && target.index < u.end,
    );
    const last = units.findIndex(
      (u) => u.start < targetEnd && targetEnd <= u.end,
    );
    if (first === -1 || last === -1) {
      return;
    }
    const multiline = needle.includes('\n');
    for (let left = 0; left <= 3; left++) {
      for (let right = 0; right <= 3; right++) {
        const ul = first - left;
        const ur = last + right;
        if (ul < 0 || ur >= units.length) {
          continue;
        }
        const start = units[ul].start;
        const end = units[ur].end;
        if (
          (start === target.index && end === targetEnd) ||
          end - start > maxContainerLength
        ) {
          continue;
        }
        const containerText = text.substring(start, end);
        if (!multiline && containerText.includes('\n')) {
          continue;
        }
        const inner = this.findAll(containerText, needle);
        const innerOrdinal = inner.indexOf(target.index - start) + 1;
        const within: TextRefContainer = { text: containerText };
        const ref: TextRef = { text: needle, within };
        if (innerOrdinal > 1) {
          ref.ordinal = innerOrdinal;
        }
        if (this.findAll(text, containerText).length === 1) {
          add(ref);
        } else {
          add({ ...ref, line, lineMode: 'at' });
        }
      }
    }
  }

  /**
   * Build the most readable reference to the specified span of text, i.e.
   * the one with the lowest cost (see getRefCost) among those resolving
   * exactly to it with no ambiguity. The candidates are the text itself,
   * optionally limited to its line; the text in a container (expanded by
   * words or single characters on each side); and the text with an
   * ordinal, counting from the start or the end.
   *
   * @param text The text.
   * @param span The span to refer to. With an anchor, this is the anchor
   * character.
   * @param options The options.
   * @returns The reference, or undefined if the span is empty or out of
   * the text.
   */
  public build(
    text: string,
    span: TextSpan,
    options?: TextRefBuildOptions,
  ): TextRef | undefined {
    if (
      span.length < 1 ||
      span.index < 0 ||
      span.index + span.length > text.length
    ) {
      return undefined;
    }

    // the target spans: with an anchor, the anchor character can be
    // extended to the start or end of its word
    const targets: TextSpan[] = [span];
    if (options?.anchor) {
      const anchorIndex =
        options.anchor === 'start' ? span.index : span.index + span.length - 1;
      const word = this.getWordAt(text, anchorIndex);
      if (word) {
        const extended: TextSpan =
          options.anchor === 'start'
            ? { index: anchorIndex, length: word.end - anchorIndex }
            : { index: word.start, length: anchorIndex - word.start + 1 };
        if (extended.length > 1) {
          targets.unshift(extended);
        }
      }
    }

    const units = this.getUnits(text);
    const lineStarts = this.getLineStarts(text);
    const candidates: RefCandidate[] = [];
    for (const target of targets) {
      this.collectCandidates(
        text,
        target,
        units,
        lineStarts,
        options?.maxContainerLength ?? 60,
        candidates,
      );
    }
    if (!candidates.length) {
      return undefined;
    }
    // the first candidate wins ties, as they are collected by preference
    let best = candidates[0];
    for (const c of candidates) {
      if (c.cost < best.cost) {
        best = c;
      }
    }
    return best.ref;
  }

  /**
   * Convert the specified span of a version into node coordinates.
   * @param ids The node IDs of the version, in their order.
   * @param span The span.
   * @returns The ID of the first node (`at`) and the count of nodes
   * (`run`), or undefined if the span is out of the version.
   */
  public spanToCoords(
    ids: readonly number[],
    span: TextSpan,
  ): { at: number; run: number } | undefined {
    if (span.index < 0 || span.length < 1 || span.index + span.length > ids.length) {
      return undefined;
    }
    return { at: ids[span.index], run: span.length };
  }

  /**
   * Convert the specified node coordinates of a version into a span.
   * @param ids The node IDs of the version, in their order.
   * @param at The ID of the first node.
   * @param run The count of nodes (0 or 1 for a single node).
   * @returns The span, or undefined if not in the version.
   */
  public coordsToSpan(
    ids: readonly number[],
    at: number,
    run: number,
  ): TextSpan | undefined {
    const index = ids.indexOf(at);
    const length = Math.max(1, run);
    if (index === -1 || index + length > ids.length) {
      return undefined;
    }
    return { index, length };
  }
}
