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
} from '@angular/core';

import { LabeledId } from '../../models';
import { TextSpan } from '../../services/text-ref.service';
import { parseDsl, getDslOperationAtLine } from '../../dsl/dsl-parser';
import {
  dslToOperations,
  DslToOperationsResult,
  operationsToDsl,
} from '../../dsl/dsl-converter';
import { DslLanguageContext, getDslGroupIds } from '../../dsl/dsl-language';
import { SnapshotEditorStore } from '../snapshot-editor/snapshot-editor-store';
import { SplitterComponent } from '../splitter/splitter.component';
import {
  getSimulatorVersions,
  SimpleTextPaneComponent,
  SimpleTextVersion,
} from '../simple-text-pane/simple-text-pane.component';
import {
  SimpleOperationsPaneComponent,
  SimpleOperationsTheme,
} from '../simple-operations-pane/simple-operations-pane.component';
import { FeatureDefinitions } from '../chain-operation-editor/chain-operation-editor.component';

/**
 * The default debounce time (ms) for converting the DSL text while typing.
 */
export const SIMPLE_EDITOR_PARSE_DEBOUNCE = 300;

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
 * Changes which affect the other editors' state (a new base text, a run)
 * are emitted rather than applied here, so that the snapshot editor can keep
 * all its state consistent.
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
 * - 🔥 `baseTextSet` (`string`): emitted when the user sets a new base text,
 *   which must replace the current one, removing all the operations.
 * - 🔥 `runRequest`: emitted when the user asks to run the operations.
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
        (runRequest)="runRequest.emit()"
      />
      <gve-simple-operations-pane
        splitSecond
        [(text)]="text"
        [context]="context()"
        [diagnostics]="conversion()?.diagnostics ?? []"
        [theme]="theme()"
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
   * Emitted when the user sets a new base text.
   */
  public readonly baseTextSet = output<string>();

  /**
   * Emitted when the user asks to run the operations.
   */
  public readonly runRequest = output<void>();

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

  // the DSL text generated from the operations of the store
  private readonly _generatedText = computed(
    () =>
      operationsToDsl(this.baseText(), this._store.form.operations().value())
        .text,
  );

  /**
   * The DSL text, generated from the operations of the store whenever they
   * change, and edited by the user.
   */
  public readonly text = linkedSignal(() => this._generatedText());

  // the text converted: the generated text, then the edited text once the
  // user stops typing
  private readonly _convertedText = linkedSignal(() => this._generatedText());

  /**
   * The parsed DSL text, as last converted.
   */
  public readonly dslDocument = computed(() => parseDsl(this._convertedText()));

  /**
   * The conversion of the DSL text into operations, undefined without a
   * base text.
   */
  public readonly conversion = computed<DslToOperationsResult | undefined>(
    () => {
      const text = this.baseText();
      if (!text.length) {
        return undefined;
      }
      return dslToOperations(this.dslDocument(), text);
    },
  );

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

  // the step of the operation at the caret line, if any
  private readonly _caretStep = computed(() => {
    const conversion = this.conversion();
    if (!conversion) {
      return undefined;
    }
    const index = getDslOperationAtLine(this.dslDocument(), this.caretLine());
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
        if (text === this._convertedText()) {
          return;
        }
        this._parseTimer = setTimeout(() => {
          this._parseTimer = undefined;
          this._convertedText.set(text);
        }, delay);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this._parseTimer));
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
