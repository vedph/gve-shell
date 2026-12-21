import { customAlphabet } from 'nanoid';

import {
  CharChainOperation,
  FeatureSetPolicy,
  OperationFeature,
  OperationSource,
  OperationType,
} from '../models';
import {
  TextRefAnchor,
  TextRefService,
  TextSpan,
} from '../services/text-ref.service';
import {
  DslDiagnostic,
  DslDocument,
  DslOperation,
  DslRef,
  DslSpan,
} from './dsl-model';
import {
  formatDslCoords,
  formatDslFeature,
  formatDslGroup,
  formatDslOperationHead,
  formatDslSource,
  formatTextRef,
} from './dsl-writer';
import { SimulatedNode, TextVersionSimulator } from './text-version-simulator';

const newOperationId = customAlphabet('1234567890abcdef', 10);

/**
 * The execution of an operation of a DSL document, as simulated.
 */
export interface DslOperationStep {
  /**
   * The tag of the input version.
   */
  inputTag: string;
  /**
   * The tag of the output version, unless the operation was skipped.
   */
  outputTag?: string;
  /**
   * The spans of the input version referenced by the operation (as written,
   * e.g. a whole word for an add operation, even if only its first or last
   * character is its anchor).
   */
  spans: TextSpan[];
  /**
   * The error of the operation, if any.
   */
  error?: string;
}

/**
 * Options for converting a DSL document into operations.
 */
export interface DslToOperationsOptions {
  /**
   * The original operations corresponding to the DSL ones, at the same
   * index (undefined for new operations). Their IDs are preserved, and so
   * are their properties which the DSL cannot represent; equivalent
   * representations (e.g. coordinates as indexes rather than node IDs,
   * resolving to the same text) are preserved too, so that unchanged
   * operations stay equal to the originals.
   */
  originals?: readonly (CharChainOperation | undefined)[];
  /**
   * The function generating the IDs of new operations.
   */
  newId?: () => string;
  /**
   * The text reference service.
   */
  refService?: TextRefService;
}

/**
 * The result of converting a DSL document into operations.
 */
export interface DslToOperationsResult {
  /**
   * The operations. They are complete only when there are no errors.
   */
  operations: CharChainOperation[];
  /**
   * The step of each operation of the document (same index), or undefined
   * when its line has syntax errors. The step of an operation whose
   * references cannot be resolved has no output tag.
   */
  steps: (DslOperationStep | undefined)[];
  /**
   * The diagnostics of the document, including those of the parser.
   */
  diagnostics: DslDiagnostic[];
  /**
   * The simulator, with all the versions.
   */
  simulator: TextVersionSimulator;
  /**
   * True if there are errors.
   */
  hasErrors: boolean;
}

// a resolved reference: its coordinates, and its span in the input text
interface ResolvedRef {
  at: number;
  run: number;
  asIndex: boolean;
  span?: TextSpan;
}

const normalizeTag = (tag?: string): string | undefined => tag || undefined;

function sameFeature(a: OperationFeature, b: OperationFeature): boolean {
  return (
    a.name === b.name &&
    (a.value ?? '') === (b.value ?? '') &&
    (a.setPolicy ?? FeatureSetPolicy.multiple) ===
      (b.setPolicy ?? FeatureSetPolicy.multiple) &&
    !!a.isNegated === !!b.isNegated &&
    !!a.isGlobal === !!b.isGlobal &&
    !!a.isShortLived === !!b.isShortLived
  );
}

/**
 * True if the specified feature lists are equivalent (same order).
 */
export function sameFeatures(
  a?: readonly OperationFeature[],
  b?: readonly OperationFeature[],
): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((f, i) => sameFeature(f, y[i]));
}

/**
 * True if the specified source lists are equivalent (same order).
 */
export function sameSources(
  a?: readonly OperationSource[],
  b?: readonly OperationSource[],
): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return (
    x.length === y.length &&
    x.every(
      (s, i) =>
        s.id === y[i].id &&
        s.type === y[i].type &&
        (s.rank ?? 0) === (y[i].rank ?? 0) &&
        (s.note ?? '') === (y[i].note ?? ''),
    )
  );
}

function isAdd(type: OperationType): boolean {
  return type === OperationType.addBefore || type === OperationType.addAfter;
}

function isMove(type: OperationType): boolean {
  return type === OperationType.moveBefore || type === OperationType.moveAfter;
}

// the anchor of the reference of an add operation, or of the target of a
// move operation
function getAnchor(type: OperationType): TextRefAnchor | undefined {
  switch (type) {
    case OperationType.addBefore:
    case OperationType.moveBefore:
      return 'start';
    case OperationType.addAfter:
    case OperationType.moveAfter:
      return 'end';
    default:
      return undefined;
  }
}

// true if two coordinates refer to the same text in the specified version
function sameCoords(
  sim: TextVersionSimulator,
  tag: string,
  a: { at: number; run: number; asIndex?: boolean },
  b: { at: number; run: number; asIndex?: boolean },
): boolean {
  if (
    a.at === b.at &&
    Math.max(1, a.run) === Math.max(1, b.run) &&
    !!a.asIndex === !!b.asIndex
  ) {
    return true;
  }
  const x = sim.resolveCoords(tag, a.at, a.run, a.asIndex);
  const y = sim.resolveCoords(tag, b.at, b.run, b.asIndex);
  return (
    typeof x !== 'string' &&
    typeof y !== 'string' &&
    x.index === y.index &&
    x.length === y.length
  );
}

/**
 * Merge the operation built from the DSL with its original: the original
 * is preserved in all that the DSL cannot represent, and in the equivalent
 * representations of what it can.
 */
function mergeWithOriginal(
  op: CharChainOperation,
  original: CharChainOperation | undefined,
  sim: TextVersionSimulator,
  inputTag: string,
): CharChainOperation {
  if (!original) {
    return op;
  }
  const merged: CharChainOperation = { ...structuredClone(original) };
  merged.id = original.id;
  merged.type = op.type;

  // coordinates (for add, only the anchor matters, so the run of the
  // original, 0 or 1, is equivalent)
  if (
    sameCoords(
      sim,
      inputTag,
      { at: original.at, run: original.run, asIndex: original.atAsIndex },
      op,
    )
  ) {
    // keep the original
  } else {
    merged.at = op.at;
    merged.run = op.run;
    if (op.atAsIndex) {
      merged.atAsIndex = true;
    } else {
      delete merged.atAsIndex;
    }
  }

  // target coordinates
  if (op.to === undefined) {
    delete merged.to;
    delete merged.toRun;
    delete merged.toAsIndex;
  } else if (
    original.to === undefined ||
    !sameCoords(
      sim,
      inputTag,
      {
        at: original.to,
        run: isMove(op.type) ? 1 : (original.toRun ?? 1),
        asIndex: original.toAsIndex,
      },
      {
        at: op.to,
        run: isMove(op.type) ? 1 : (op.toRun ?? 1),
        asIndex: op.toAsIndex,
      },
    )
  ) {
    merged.to = op.to;
    if (op.toRun !== undefined) {
      merged.toRun = op.toRun;
    } else {
      delete merged.toRun;
    }
    if (op.toAsIndex) {
      merged.toAsIndex = true;
    } else {
      delete merged.toAsIndex;
    }
  }

  // the value is represented only for add and replace
  if (isAdd(op.type) || op.type === OperationType.replace) {
    if ((original.value ?? '') !== (op.value ?? '')) {
      merged.value = op.value;
    }
  }

  // tags: an explicit output tag equal to the automatic one is kept
  if (normalizeTag(original.inputTag) !== normalizeTag(op.inputTag)) {
    merged.inputTag = op.inputTag;
  }
  if (normalizeTag(original.outputTag) !== normalizeTag(op.outputTag)) {
    const automatic = sim.getNextTag(op.inputTag ?? sim.lastTag);
    if (!(op.outputTag === undefined && original.outputTag === automatic)) {
      merged.outputTag = op.outputTag;
    }
  }
  for (const key of ['inputTag', 'outputTag'] as const) {
    if (merged[key] === undefined) {
      delete merged[key];
    }
  }

  if ((original.rank ?? 0) !== (op.rank ?? 0)) {
    merged.rank = op.rank;
  }
  if ((original.groupId ?? '') !== (op.groupId ?? '')) {
    merged.groupId = op.groupId;
  }
  if (!sameFeatures(original.features, op.features)) {
    merged.features = op.features;
  }
  if (!sameSources(original.sources, op.sources)) {
    merged.sources = op.sources;
  }
  for (const key of ['rank', 'groupId', 'features', 'sources'] as const) {
    if (merged[key] === undefined) {
      delete merged[key];
    }
  }
  return merged;
}

/**
 * Convert a parsed DSL document into operations, resolving the references
 * of each operation against its input text, as produced by simulating the
 * operations preceding it. References become node coordinates (`at`/`run`
 * and `to`/`toRun` as node IDs), unless they are coordinates themselves.
 *
 * @param doc The parsed document.
 * @param baseText The base text nodes.
 * @param options The options.
 * @returns The result.
 */
export function dslToOperations(
  doc: DslDocument,
  baseText: readonly SimulatedNode[],
  options?: DslToOperationsOptions,
): DslToOperationsResult {
  const refs = options?.refService ?? new TextRefService();
  const newId = options?.newId ?? newOperationId;
  const sim = new TextVersionSimulator(baseText);
  const diagnostics: DslDiagnostic[] = [...doc.diagnostics];
  const operations: CharChainOperation[] = [];
  const steps: (DslOperationStep | undefined)[] = [];
  let hasErrors = doc.hasErrors;

  const report = (
    severity: 'error' | 'warning',
    message: string,
    span: DslSpan,
  ) => {
    diagnostics.push({ severity, message, span });
    if (severity === 'error') {
      hasErrors = true;
    }
  };

  doc.operations.forEach((dop: DslOperation, i: number) => {
    if (!dop.valid) {
      steps.push(undefined);
      return;
    }
    const inputTag = dop.inputTag ?? sim.lastTag;
    const ids = sim.getIds(inputTag);
    const text = sim.getText(inputTag);
    const spans: TextSpan[] = [];

    // resolve a reference into coordinates, reporting errors
    const resolve = (
      ref: DslRef,
      anchor?: TextRefAnchor,
    ): ResolvedRef | undefined => {
      if (ref.kind === 'coords') {
        const run = ref.run ?? 1;
        const span = sim.resolveCoords(inputTag, ref.at, run, ref.asIndex);
        if (typeof span !== 'string') {
          spans.push(span);
        }
        return { at: ref.at, run, asIndex: ref.asIndex };
      }
      if (!ids || text === undefined) {
        report('error', `Unknown input version: ${inputTag}`, ref.span);
        return undefined;
      }
      const r = refs.resolve(text, ref.ref);
      if (r.error || !r.span) {
        report('error', r.error ?? 'Text not found', ref.span);
        return undefined;
      }
      if (r.warning) {
        report('warning', r.warning, ref.span);
      }
      spans.push(r.span);
      const target: TextSpan =
        anchor === 'start'
          ? { index: r.span.index, length: 1 }
          : anchor === 'end'
            ? { index: r.span.index + r.span.length - 1, length: 1 }
            : r.span;
      return {
        at: ids[target.index],
        run: target.length,
        asIndex: false,
        span: r.span,
      };
    };

    let ok = true;
    const op: CharChainOperation = {
      id: options?.originals?.[i]?.id ?? newId(),
      type: dop.type,
      at: 0,
      run: 1,
    };

    // reference (none for a global annotation)
    if (dop.ref) {
      const ref = resolve(dop.ref, isAdd(dop.type) ? getAnchor(dop.type) : undefined);
      if (ref) {
        op.at = ref.at;
        op.run = ref.run;
        if (ref.asIndex) {
          op.atAsIndex = true;
        }
      } else {
        ok = false;
      }
    }

    // target reference
    if (dop.toRef) {
      const ref = resolve(
        dop.toRef,
        isMove(dop.type) ? getAnchor(dop.type) : undefined,
      );
      if (ref) {
        op.to = ref.at;
        if (dop.type === OperationType.swap) {
          op.toRun = ref.run;
        }
        if (ref.asIndex) {
          op.toAsIndex = true;
        }
      } else {
        ok = false;
      }
    }

    if (dop.value !== undefined) {
      op.value = dop.value;
    }
    if (dop.inputTag) op.inputTag = dop.inputTag;
    if (dop.outputTag) op.outputTag = dop.outputTag;
    if (dop.rank) op.rank = dop.rank;
    if (dop.groupId) op.groupId = dop.groupId;
    if (dop.features.length) op.features = dop.features.map((f) => f.feature);
    if (dop.sources.length) op.sources = dop.sources.map((s) => ({ ...s }));

    if (isAdd(dop.type) && !dop.value) {
      report('error', 'Empty text to add', dop.span);
      ok = false;
    }

    if (!ok) {
      // the operation cannot be simulated: its output is missing, so that
      // the default input of the next operation is still the last version
      steps.push({ inputTag, spans });
      return;
    }

    const merged = mergeWithOriginal(
      op,
      options?.originals?.[i],
      sim,
      inputTag,
    );
    operations.push(merged);
    const step = sim.execute(merged);
    if (step.error) {
      report('error', step.error, dop.span);
    }
    steps.push({
      inputTag: step.inputTag,
      outputTag: step.outputTag,
      spans,
      error: step.error,
    });
  });

  return {
    operations,
    steps,
    diagnostics,
    simulator: sim,
    hasErrors,
  };
}

/**
 * The lines of an operation in a DSL text.
 */
export interface DslOperationLines {
  /**
   * The number of the operation line.
   */
  headLine: number;
  /**
   * The number of its last line.
   */
  endLine: number;
}

/**
 * The result of converting operations into DSL.
 */
export interface OperationsToDslResult {
  /**
   * The DSL text.
   */
  text: string;
  /**
   * The lines of each operation, at the same index.
   */
  lines: DslOperationLines[];
  /**
   * The simulator, with all the versions.
   */
  simulator: TextVersionSimulator;
}

/**
 * Convert operations into DSL text. The references of each operation are
 * built from its coordinates, in its input text as produced by simulating
 * the operations preceding it, choosing the most readable reference which
 * is not ambiguous (see `TextRefService.build`). When this is not possible
 * (e.g. coordinates not found in the input text), coordinates are used.
 *
 * @param baseText The base text nodes.
 * @param operations The operations.
 * @param refService The optional text reference service.
 * @returns The result.
 */
export function operationsToDsl(
  baseText: readonly SimulatedNode[],
  operations: readonly CharChainOperation[],
  refService?: TextRefService,
): OperationsToDslResult {
  const refs = refService ?? new TextRefService();
  const sim = new TextVersionSimulator(baseText);
  const out: string[] = [];
  const lines: DslOperationLines[] = [];
  let sources: readonly OperationSource[] = [];

  // format the reference to the specified coordinates
  const formatRef = (
    tag: string,
    at: number,
    run: number,
    asIndex: boolean | undefined,
    anchor?: TextRefAnchor,
  ): string => {
    const text = sim.getText(tag);
    const span = sim.resolveCoords(tag, at, run, asIndex);
    if (text !== undefined && typeof span !== 'string') {
      const ref = refs.build(text, span, anchor ? { anchor } : undefined);
      if (ref) {
        return formatTextRef(ref);
      }
    }
    return formatDslCoords(at, run, asIndex);
  };

  for (const op of operations) {
    // sources
    const opSources = op.sources ?? [];
    if (!sameSources(opSources, sources)) {
      if (out.length) {
        out.push('');
      }
      if (opSources.length) {
        out.push(...opSources.map((s) => formatDslSource(s)));
      } else {
        out.push('$');
      }
      sources = opSources;
    }

    // head
    const { inputTag } = sim.getTags(op);
    const automaticTag = sim.getNextTag(inputTag);
    let ref: string | undefined;
    if (!(op.type === OperationType.annotate && op.at === 0 && !op.atAsIndex)) {
      ref = formatRef(
        inputTag,
        op.at,
        isAdd(op.type) ? 1 : op.run,
        op.atAsIndex,
        isAdd(op.type) ? getAnchor(op.type) : undefined,
      );
    }
    let toRef: string | undefined;
    if (isMove(op.type) || op.type === OperationType.swap) {
      toRef = formatRef(
        inputTag,
        op.to ?? 0,
        isMove(op.type) ? 1 : (op.toRun ?? 1),
        op.toAsIndex,
        getAnchor(op.type),
      );
    }
    const head = formatDslOperationHead({
      type: op.type,
      inputTag: normalizeTag(op.inputTag),
      outputTag:
        op.outputTag && op.outputTag !== automaticTag
          ? op.outputTag
          : undefined,
      ref,
      toRef,
      value: op.value,
      rank: op.rank,
    });
    sim.execute(op);

    out.push(head);
    const headLine = out.length;
    for (const f of op.features ?? []) {
      out.push('  ' + formatDslFeature(f));
    }
    if (op.groupId) {
      out.push('  ' + formatDslGroup(op.groupId));
    }
    lines.push({ headLine, endLine: out.length });
  }

  return { text: out.join('\n'), lines, simulator: sim };
}
