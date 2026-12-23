import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

import { CharChainOperation, CharNode, LabeledId } from '../../models';
import { TextSpan } from '../../services/text-ref.service';
import { parseDsl, getDslOperationAtLine } from '../../dsl/dsl-parser';
import {
  dslToOperations,
  DslToOperationsResult,
  operationsToDsl,
} from '../../dsl/dsl-converter';
import { DslLanguageContext, getDslGroupIds } from '../../dsl/dsl-language';
import { DslDocument } from '../../dsl/dsl-model';
import { SnapshotEditorStore } from '../snapshot-editor/snapshot-editor-store';
import { SplitterComponent } from '../splitter/splitter.component';
import {
  getSimulatorVersions,
  SimpleTextPaneComponent,
  SimpleTextVersion,
} from '../simple-text-pane/simple-text-pane.component';
import {
  DslLineTag,
  SimpleOperationsPaneComponent,
  SimpleOperationsTheme,
} from '../simple-operations-pane/simple-operations-pane.component';
import { FeatureDefinitions } from '../chain-operation-editor/chain-operation-editor.component';

/**
 * The default debounce time (ms) for converting the DSL text while typing.
 */
export const SIMPLE_EDITOR_PARSE_DEBOUNCE = 300;

// stringify a value with sorted keys, dropping undefined values
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        result[key] = canonicalize(v);
      }
    }
    return result;
  }
  return value;
}

/**
 * Get a key representing the content of the specified operations, so that
 * operations with the same content get the same key, whatever the order of
 * their properties, and the presence of undefined properties.
 */
export function getOperationsKey(
  operations: readonly CharChainOperation[],
): string {
  return JSON.stringify(canonicalize(operations));
}

/**
 * 🔑 `gve-simple-editor`
 *
 * The simple editor of a snapshot, used by the snapshot editor: a text
 * pane showing the versions of the text, beside an operations pane where
 * operations are written in the simple editor DSL. The two panes are
 * resizable, and are stacked when the editor is narrow.
 *
 * The DSL text is generated from the operations of the snapshot editor's
 * store (`SnapshotEditorStore`, which must be provided by an ancestor), and
 * converted back while typing (debounced): the conversion provides the
 * diagnostics, and the versions of the text shown by the text pane. When
 * the caret rests on an operation, the text pane shows its input version,
 * highlighting the text it refers to.
 *
 * Whenever the edited text converts into valid operations which differ from
 * those of the store, they are emitted (`operationsChange`) to replace them.
 * Operations keep the IDs, and the properties which the DSL cannot express,
 * of the operations they come from, as their head lines are tracked while
 * editing. The text is regenerated from the store only when its operations
 * are changed by others (e.g. the advanced editor), so that it stays as the
 * user wrote it (with its comments and layout). Call `flush` before leaving
 * the editor, to convert pending edits and know whether they are valid; and
 * `discard` to drop invalid edits, returning to the last valid operations.
 *
 * Changes which affect the other editors' state (operations, a new base
 * text, a run) are emitted rather than applied here, so that the snapshot
 * editor can keep all its state consistent.
 *
 * - ▶️ `featureDefs` (`FeatureDefinitions`): the feature definitions, for
 *   completions and hovers.
 * - ▶️ `multiValuedFeatureIds` (`string[]`): the multi-valued features.
 * - ▶️ `sourceIds` (`LabeledId[]`): the source IDs, for completions.
 * - ▶️ `sourceTypes` (`LabeledId[]`): the source types, for completions.
 * - ▶️ `theme` (`SimpleOperationsTheme`): the operations editor theme
 *   (default `auto`).
 * - ▶️ `parseDebounce` (`number`): the debounce time (ms) of the conversion
 *   while typing (default `SIMPLE_EDITOR_PARSE_DEBOUNCE`).
 * - ▶️ `swapped` (`boolean`): true to show the operations pane before the
 *   text pane (at the left, or on top when stacked).
 * - 🔥 `baseTextSet` (`string`): emitted when the user sets a new base text,
 *   which must replace the current one, removing all the operations.
 * - 🔥 `runRequest`: emitted when the user asks to run the operations
 *   (refused while they have errors).
 * - 🔥 `operationsChange` (`CharChainOperation[]`): emitted when the edited
 *   operations are valid and differ from those of the store.
 */
@Component({
  selector: 'gve-simple-editor',
  imports: [
    SimpleOperationsPaneComponent,
    SimpleTextPaneComponent,
    SplitterComponent,
  ],
  template: `
    <gve-splitter
      class="split"
      direction="columns"
      [stackBelow]="720"
      [defaultSize]="50"
      storageKey="gve-simple-editor.panes"
      ariaLabel="Resize text and operations"
      [swapped]="swapped()"
    >
      <gve-simple-text-pane
        splitFirst
        [versions]="versions()"
        [(tag)]="tag"
        [highlights]="highlights()"
        [hasOperations]="hasOperations()"
        [busy]="busy()"
        [canRun]="hasOperations()"
        (baseTextSet)="baseTextSet.emit($event)"
        (runRequest)="onRunRequest()"
      />
      <gve-simple-operations-pane
        splitSecond
        [(text)]="text"
        [lineTags]="lineTags()"
        [context]="context()"
        [diagnostics]="conversion()?.diagnostics ?? []"
        [theme]="theme()"
        [operationIndex]="caretOperationIndex()"
        [operationCount]="dslDocument().operations.length"
        (caretLineChange)="caretLine.set($event)"
      />
    </gve-splitter>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
      min-height: 0;
    }
    .split {
      height: 100%;
    }
  `,
})
export class SimpleEditorComponent {
  private readonly _store = inject(SnapshotEditorStore);
  private readonly _snackbar = inject(MatSnackBar);
  private readonly _pane = viewChild(SimpleOperationsPaneComponent);
  private _parseTimer?: ReturnType<typeof setTimeout>;

  /**
   * The feature definitions.
   */
  public readonly featureDefs = input<FeatureDefinitions | undefined>();

  /**
   * The multi-valued features.
   */
  public readonly multiValuedFeatureIds = input<string[] | undefined>();

  /**
   * The source IDs.
   */
  public readonly sourceIds = input<LabeledId[] | undefined>();

  /**
   * The source types.
   */
  public readonly sourceTypes = input<LabeledId[] | undefined>();

  /**
   * The operations editor theme.
   */
  public readonly theme = input<SimpleOperationsTheme>('auto');

  /**
   * The debounce time (ms) of the conversion while typing.
   */
  public readonly parseDebounce = input<number>(SIMPLE_EDITOR_PARSE_DEBOUNCE);

  /**
   * True to show the operations pane before the text pane.
   */
  public readonly swapped = input<boolean>(false);

  /**
   * Emitted when the user sets a new base text.
   */
  public readonly baseTextSet = output<string>();

  /**
   * Emitted when the user asks to run the operations. Any pending edit is
   * emitted before, via `operationsChange`; if the operations have errors,
   * the request is refused.
   */
  public readonly runRequest = output<void>();

  /**
   * Emitted when the edited DSL text is converted into valid operations,
   * different from those of the store, which they must replace.
   */
  public readonly operationsChange = output<CharChainOperation[]>();

  /**
   * True while operations are being run.
   */
  public readonly busy = this._store.busy;

  /**
   * True when there are operations.
   */
  public readonly hasOperations = computed(
    () => this._store.form.operations().value().length > 0,
  );

  /**
   * The base text.
   */
  public readonly baseText = computed(() =>
    this._store.form.baseText().value(),
  );

  // the operations of the store
  private readonly _storeOps = computed(() =>
    this._store.form.operations().value(),
  );

  // a counter forcing the regeneration of the DSL text from the store
  private readonly _resetCount = signal(0);

  // the key of the operations last emitted by this editor
  private _emittedKey?: string;

  /**
   * The DSL generated from the operations of the store, with the tags of
   * the head lines of its operations (their IDs). It is regenerated
   * whenever the store changes, except when the change comes from this
   * editor (its operations are those it emitted): so the text stays as
   * the user wrote it.
   */
  public readonly generated = linkedSignal<
    { text: CharNode[]; ops: CharChainOperation[]; reset: number },
    { text: string; tags: DslLineTag[] }
  >({
    source: () => ({
      text: this.baseText(),
      ops: this._storeOps(),
      reset: this._resetCount(),
    }),
    computation: (source, previous) => {
      if (
        previous &&
        source.text === previous.source.text &&
        source.reset === previous.source.reset &&
        this._emittedKey !== undefined &&
        getOperationsKey(source.ops) === this._emittedKey
      ) {
        return previous.value;
      }
      const result = operationsToDsl(source.text, source.ops);
      return {
        text: result.text,
        tags: result.lines.map((l, i) => ({
          line: l.headLine,
          id: source.ops[i].id,
        })),
      };
    },
  });

  /**
   * The DSL text, generated from the operations of the store, and edited
   * by the user.
   */
  public readonly text = linkedSignal(() => this.generated().text);

  /**
   * The tags of the operations head lines, as generated.
   */
  public readonly lineTags = computed(() => this.generated().tags);

  // the text converted: the generated text, then the edited text once the
  // user stops typing (or when flushed)
  private readonly _convertedText = linkedSignal(() => this.generated().text);

  /**
   * The parsed DSL text, as last converted.
   */
  public readonly dslDocument = computed(() => parseDsl(this._convertedText()));

  /**
   * The conversion of the DSL text into operations, undefined without a
   * base text. The operations keep the IDs (and the properties which the
   * DSL cannot express) of the operations of the store whose head lines
   * they are on, as tracked while editing.
   */
  public readonly conversion = computed<DslToOperationsResult | undefined>(
    () => {
      const text = this.baseText();
      if (!text.length) {
        return undefined;
      }
      const doc = this.dslDocument();
      const originals = untracked(() => this.getOriginals(doc));
      return dslToOperations(doc, text, { originals });
    },
  );

  /**
   * True when the last conversion has errors.
   */
  public readonly hasErrors = computed(() => !!this.conversion()?.hasErrors);

  /**
   * The versions of the text, as simulated from the DSL.
   */
  public readonly versions = computed<SimpleTextVersion[]>(() => {
    const conversion = this.conversion();
    return conversion ? getSimulatorVersions(conversion.simulator) : [];
  });

  /**
   * The line of the caret in the DSL text, as last notified.
   */
  public readonly caretLine = signal<number>(1);

  /**
   * The index of the operation at the caret line in the DSL document as
   * last converted, or -1.
   */
  public readonly caretOperationIndex = computed(() =>
    getDslOperationAtLine(this.dslDocument(), this.caretLine()),
  );

  // the step of the operation at the caret line, if any
  private readonly _caretStep = computed(() => {
    const conversion = this.conversion();
    if (!conversion) {
      return undefined;
    }
    const index = this.caretOperationIndex();
    return index > -1 ? conversion.steps[index] : undefined;
  });

  /**
   * The tag of the version shown: the input version of the operation at
   * the caret line, or as picked by the user.
   */
  public readonly tag = linkedSignal<string | undefined>(
    () => this._caretStep()?.inputTag,
  );

  /**
   * The spans to highlight in the version shown: those of the operation at
   * the caret line, while its input version is shown.
   */
  public readonly highlights = computed<readonly TextSpan[]>(() => {
    const step = this._caretStep();
    return step && step.inputTag === this.tag() ? step.spans : [];
  });

  /**
   * The context of the DSL language services.
   */
  public readonly context = computed<DslLanguageContext>(() => {
    const defs = this.featureDefs();
    const conversion = this.conversion();
    const text = this._convertedText();
    return {
      featureNames: defs?.names,
      featureValues: defs?.values,
      featureProps: defs?.props,
      valueSvgs: defs?.valueSvgs,
      multiValuedFeatureIds: this.multiValuedFeatureIds(),
      sourceIds: this.sourceIds(),
      sourceTypes: this.sourceTypes(),
      versionTags: conversion?.simulator.tags,
      groupIds: getDslGroupIds(text),
      getInputText: (line) => this.getInputText(line),
    };
  });

  constructor() {
    // convert the text once the user stops typing
    effect(() => {
      const text = this.text();
      const delay = this.parseDebounce();
      untracked(() => {
        clearTimeout(this._parseTimer);
        this._parseTimer = undefined;
        if (text === this._convertedText()) {
          return;
        }
        this._parseTimer = setTimeout(() => this.convert(), delay);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this._parseTimer));
  }

  /**
   * Get the original operations of the operations of a document: those of
   * the store whose IDs are tagged on their head lines.
   */
  private getOriginals(doc: DslDocument): (CharChainOperation | undefined)[] {
    // the tags of the generated text are exact while it is unchanged
    const tags =
      this._convertedText() === this.generated().text
        ? this.generated().tags
        : (this._pane()?.getLineTags() ?? []);
    const byLine = new Map(tags.map((t) => [t.line, t.id]));
    const byId = new Map(this._storeOps().map((op) => [op.id, op]));
    const used = new Set<string>();
    return doc.operations.map((op) => {
      const id = byLine.get(op.headLine);
      if (!id || used.has(id)) {
        return undefined;
      }
      used.add(id);
      return byId.get(id);
    });
  }

  /**
   * Convert the DSL text now, emitting its operations when valid and
   * different from those of the store.
   */
  private convert(): void {
    clearTimeout(this._parseTimer);
    this._parseTimer = undefined;
    this._convertedText.set(this.text());
    const conversion = this.conversion();
    if (!conversion || conversion.hasErrors) {
      return;
    }
    const key = getOperationsKey(conversion.operations);
    if (key === getOperationsKey(this._storeOps())) {
      return;
    }
    // tag the head lines of the new operations, to keep their IDs
    const pane = this._pane();
    const tagged = new Set((pane?.getLineTags() ?? []).map((t) => t.id));
    const doc = this.dslDocument();
    pane?.addLineTags(
      conversion.operations
        .map((op, i) => ({ line: doc.operations[i].headLine, id: op.id }))
        .filter((t) => !tagged.has(t.id)),
    );
    this._emittedKey = key;
    this.operationsChange.emit(structuredClone(conversion.operations));
  }

  /**
   * Convert the pending edits of the DSL text, if any, emitting its
   * operations when valid. Call this before leaving the editor, or before
   * using the operations of the store.
   * @returns True if the DSL text is valid, so that the operations of the
   * store correspond to it; false if it has errors.
   */
  public flush(): boolean {
    if (
      this._parseTimer !== undefined ||
      this.text() !== this._convertedText()
    ) {
      this.convert();
    }
    return !this.hasErrors();
  }

  /**
   * Discard the edits of the DSL text, regenerating it from the operations
   * of the store, i.e. the last valid operations.
   */
  public discard(): void {
    clearTimeout(this._parseTimer);
    this._parseTimer = undefined;
    this._emittedKey = undefined;
    this._resetCount.update((n) => n + 1);
  }

  /**
   * Handle a run request from the text pane: run only valid operations.
   */
  public onRunRequest(): void {
    if (this.flush()) {
      this.runRequest.emit();
    } else {
      this._snackbar.open(
        'Fix the errors in the operations before running them',
        'OK',
        { duration: 4000 },
      );
    }
  }

  /**
   * Get the input text of the operation at the specified line of the DSL
   * text, as of its last conversion: the input version of the operation at
   * that line. When there is none (a new line, or an operation with syntax
   * errors, typically being typed), this is its explicit input version, if
   * any; else the output version of the nearest operation before it which
   * was converted, or the base text.
   * @param line The line number (1-N).
   */
  public getInputText(line: number): string | undefined {
    const conversion = this.conversion();
    if (!conversion) {
      return undefined;
    }
    const doc = this.dslDocument();
    const sim = conversion.simulator;
    const index = getDslOperationAtLine(doc, line);
    const step = index > -1 ? conversion.steps[index] : undefined;
    if (step) {
      return sim.getText(step.inputTag);
    }

    // an explicit input tag in the line as it is now, e.g. "(v2) delete "
    const current = this.text().split('\n')[line - 1] ?? '';
    const tag = /^\s*(?:\^\d+\s+)?\(([^:()\s]+)/.exec(current)?.[1];
    if (tag && sim.hasVersion(tag)) {
      return sim.getText(tag);
    }

    // the output of the nearest converted operation before the line
    for (let i = doc.operations.length - 1; i > -1; i--) {
      const prev = conversion.steps[i];
      if (doc.operations[i].headLine < line && prev) {
        return sim.getText(prev.outputTag ?? prev.inputTag);
      }
    }
    return sim.getText('v0');
  }
}
