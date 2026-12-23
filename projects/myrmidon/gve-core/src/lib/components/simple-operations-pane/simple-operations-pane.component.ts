import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';

import type { editor, IDisposable } from 'monaco-editor';
import {
  DefaultMonacoLoader,
  EditorInitializedEvent,
  MonacoAPI,
  MonacoLoader,
  NGX_MONACO_LOADER_PROVIDER,
  NgxMonacoEditorComponent,
} from '@jean-merelis/ngx-monaco-editor';

import {
  DslLanguageContext,
  DslSuggestion,
  getDslSuggestions,
} from '../../dsl/dsl-language';
import { DslDiagnostic } from '../../dsl/dsl-model';
import { getDslLogInsertions } from '../../dsl/dsl-logs';
import {
  GVE_DSL_LANGUAGE_ID,
  GVE_DSL_MARKER_OWNER,
  GVE_DSL_THEMES,
  registerGveDsl,
  setDslModelContext,
  toMarkers,
} from './dsl-monaco';

/**
 * The theme of the operations pane: `auto` follows the color scheme of the
 * page (its CSS `color-scheme`, or the system preference).
 */
export type SimpleOperationsTheme = 'auto' | 'light' | 'dark';

/**
 * The position of the caret in the operations pane.
 */
export interface DslCaret {
  /** The line number (1-N). */
  line: number;
  /** The column (1-N). */
  column: number;
}

/**
 * An ID attached to a line of the operations pane, which follows the line
 * while the text is edited around it (e.g. the ID of the operation whose
 * head line it is).
 */
export interface DslLineTag {
  /** The line number (1-N). */
  line: number;
  /** The ID. */
  id: string;
}

// decoration stickiness: never grows when typing at edges
const STICKINESS_NEVER_GROWS = 1;

/**
 * The default debounce time (ms) of caret line changes.
 */
export const SIMPLE_OPERATIONS_CARET_DEBOUNCE = 250;

/**
 * The font size (px) of the operations editor at zoom 1.
 */
export const SIMPLE_OPERATIONS_FONT_SIZE = 14;

/**
 * The minimum zoom of the operations editor.
 */
export const SIMPLE_OPERATIONS_MIN_ZOOM = 0.5;

/**
 * The maximum zoom of the operations editor.
 */
export const SIMPLE_OPERATIONS_MAX_ZOOM = 3;

/**
 * The default path of the Monaco editor files (the `min/vs` folder of the
 * `monaco-editor` package), used when no Monaco loader is provided.
 */
export const DEFAULT_MONACO_VS_PATH = '/vs';

// the editor options
const EDITOR_OPTIONS: editor.IStandaloneEditorConstructionOptions = {
  ariaLabel: 'operations',
  minimap: { enabled: false },
  wordWrap: 'on',
  wrappingIndent: 'indent',
  scrollBeyondLastLine: false,
  fontSize: SIMPLE_OPERATIONS_FONT_SIZE,
  tabSize: 2,
  insertSpaces: true,
  renderWhitespace: 'boundary',
  fixedOverflowWidgets: true,
  wordBasedSuggestions: 'off',
  quickSuggestions: { other: true, comments: false, strings: true },
  suggestOnTriggerCharacters: true,
  suggest: { showWords: false },
  lineNumbersMinChars: 3,
  glyphMargin: false,
  folding: false,
  hover: { enabled: true },
};

// the default Monaco loader, shared by all the panes, so that Monaco is
// loaded only once
let _defaultLoader: MonacoLoader | undefined;

/**
 * Provide the Monaco loader: the one provided by the app, if any; else a
 * default loader, shared by all the panes, for Monaco files at
 * `DEFAULT_MONACO_VS_PATH`.
 */
export function provideDefaultMonacoLoader() {
  return {
    provide: NGX_MONACO_LOADER_PROVIDER,
    useFactory: () =>
      inject(NGX_MONACO_LOADER_PROVIDER, { skipSelf: true, optional: true }) ??
      (_defaultLoader ??= new DefaultMonacoLoader(
        { paths: { vs: DEFAULT_MONACO_VS_PATH } },
        false,
      )),
  };
}

/**
 * 🔑 `gve-simple-operations-pane`
 *
 * The operations pane of the simple snapshot editor: a Monaco code editor
 * for the operations written in the simple editor DSL, with syntax
 * highlighting (light and dark themes), completions (verbs and keywords,
 * words of the input text for references, feature names and values,
 * sources, version tags, groups), hovers (with the SVG previews of feature
 * values), diagnostics as markers, and a status bar with the caret position,
 * the counts of errors and warnings, the tokens which can follow the
 * caret (clicking one inserts it), the zoom, a button supplying a log
 * feature to the operations without it, and the position of the operation
 * at the caret among all the operations.
 *
 * Monaco is loaded by `@jean-merelis/ngx-monaco-editor`: provide its
 * `NGX_MONACO_LOADER_PROVIDER` to load it from your own path; else it is
 * loaded from `/vs` (`DEFAULT_MONACO_VS_PATH`), where your app must serve
 * the `min/vs` folder of `monaco-editor`.
 *
 * - 🔁 `text` (`string`): the DSL text.
 * - ▶️ `context` (`DslLanguageContext`): the data for completions and
 *   hovers.
 * - ▶️ `diagnostics` (`DslDiagnostic[]`): the diagnostics to show.
 * - ▶️ `theme` (`SimpleOperationsTheme`): `auto` (default), `light`, or
 *   `dark`. Monaco themes are global, so all the editors in the page get the
 *   same theme.
 * - ▶️ `caretDebounce` (`number`): the debounce time (ms) of caret line
 *   changes (default `SIMPLE_OPERATIONS_CARET_DEBOUNCE`).
 * - ▶️ `operationIndex` (`number`): the index (0-N) of the operation at the
 *   caret, or -1 for none (default).
 * - ▶️ `operationCount` (`number`): the count of the operations (default 0).
 * - 🔥 `caretLineChange` (`number`): emitted when the caret moves to another
 *   line, once it rests there for the debounce time (the latest wins).
 */
@Component({
  selector: 'gve-simple-operations-pane',
  imports: [
    MatIcon,
    MatIconButton,
    MatSlider,
    MatSliderThumb,
    MatTooltip,
    NgxMonacoEditorComponent,
  ],
  providers: [provideDefaultMonacoLoader()],
  templateUrl: './simple-operations-pane.component.html',
  styleUrl: './simple-operations-pane.component.css',
})
export class SimpleOperationsPaneComponent {
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly _loader = inject(NGX_MONACO_LOADER_PROVIDER);
  private readonly _snackbar = inject(MatSnackBar);
  private _editor?: editor.IStandaloneCodeEditor;
  private _monaco?: MonacoAPI;
  private readonly _disposables: IDisposable[] = [];
  private _caretTimer?: ReturnType<typeof setTimeout>;
  private _lastCaretLine?: number;
  // the IDs of the line tags decorations, with their tag IDs
  private _tagDecorations = new Map<string, string>();

  /**
   * The DSL text.
   */
  public readonly text = model<string>('');

  /**
   * The data for completions and hovers.
   */
  public readonly context = input<DslLanguageContext>({});

  /**
   * The IDs to attach to lines, tracking them while the text is edited.
   * Whenever this changes, it replaces all the tags (set it together with
   * the text, as its lines refer to it).
   */
  public readonly lineTags = input<readonly DslLineTag[]>([]);

  /**
   * The diagnostics to show.
   */
  public readonly diagnostics = input<readonly DslDiagnostic[]>([]);

  /**
   * The theme.
   */
  public readonly theme = input<SimpleOperationsTheme>('auto');

  /**
   * The debounce time (ms) of caret line changes.
   */
  public readonly caretDebounce = input<number>(
    SIMPLE_OPERATIONS_CARET_DEBOUNCE,
  );

  /**
   * The index (0-N) of the operation at the caret, or -1 for none.
   */
  public readonly operationIndex = input<number>(-1);

  /**
   * The count of the operations.
   */
  public readonly operationCount = input<number>(0);

  /**
   * The position of the operation at the caret, as shown in the status bar,
   * e.g. `2/5`; `-` replaces the ordinal when the caret is not on an
   * operation.
   */
  public readonly operationPosition = computed(() => {
    const index = this.operationIndex();
    const count = this.operationCount();
    return `${index > -1 && index < count ? index + 1 : '-'}/${count}`;
  });

  /**
   * The description of the operation position, for screen readers.
   */
  public readonly operationPositionLabel = computed(() => {
    const index = this.operationIndex();
    const count = this.operationCount();
    return index > -1 && index < count
      ? `operation ${index + 1} of ${count}`
      : `no operation at the caret, ${count} operations`;
  });

  /**
   * The minimum zoom.
   */
  public readonly minZoom = SIMPLE_OPERATIONS_MIN_ZOOM;

  /**
   * The maximum zoom.
   */
  public readonly maxZoom = SIMPLE_OPERATIONS_MAX_ZOOM;

  /**
   * The zoom of the editor text (1 = 100%).
   */
  public readonly zoom = signal<number>(1);

  /**
   * Emitted when the caret moves to another line, once it rests there.
   */
  public readonly caretLineChange = output<number>();

  /**
   * The editor options.
   */
  public readonly options = EDITOR_OPTIONS;

  /**
   * The editor style.
   */
  public readonly editorStyle = { width: '100%', height: '100%' };

  /**
   * The language ID.
   */
  public readonly languageId = GVE_DSL_LANGUAGE_ID;

  /**
   * True when the editor is ready.
   */
  public readonly ready = signal<boolean>(false);

  /**
   * The caret position.
   */
  public readonly caret = signal<DslCaret>({ line: 1, column: 1 });

  /**
   * The text of the caret line.
   */
  public readonly caretLineText = signal<string>('');

  // true when the page color scheme is dark
  private readonly _pageDark = signal<boolean>(false);

  /**
   * True when the dark theme is used.
   */
  public readonly dark = computed(() => {
    const theme = this.theme();
    return theme === 'auto' ? this._pageDark() : theme === 'dark';
  });

  /**
   * The Monaco theme.
   */
  public readonly monacoTheme = computed(() =>
    this.dark() ? GVE_DSL_THEMES.dark : GVE_DSL_THEMES.light,
  );

  /**
   * The suggestions at the caret, whose hints are shown in the status bar.
   */
  public readonly suggestions = computed(() => {
    const caret = this.caret();
    return getDslSuggestions(
      this.caretLineText(),
      caret.column,
      caret.line,
      this.context(),
    );
  });

  /**
   * The hints about what can follow the caret.
   */
  public readonly hints = computed(() => this.suggestions().hints);

  /**
   * The count of errors.
   */
  public readonly errorCount = computed(
    () => this.diagnostics().filter((d) => d.severity === 'error').length,
  );

  /**
   * The count of warnings.
   */
  public readonly warningCount = computed(
    () => this.diagnostics().filter((d) => d.severity === 'warning').length,
  );

  constructor() {
    // register the language as soon as Monaco is loaded: this runs before
    // the editor is created, as the editor waits for the same loader
    this._loader
      .monacoLoaded()
      .then((monaco) => registerGveDsl(monaco))
      .catch(() => undefined);

    // follow the page color scheme
    this.watchColorScheme();

    // set the markers
    effect(() => {
      const diagnostics = this.diagnostics();
      if (!this.ready()) {
        return;
      }
      untracked(() => this.setMarkers(diagnostics));
    });

    // apply the zoom to the font size
    effect(() => {
      const zoom = this.zoom();
      if (!this.ready()) {
        return;
      }
      untracked(() =>
        this._editor?.updateOptions({
          fontSize: this.getFontSize(zoom),
        }),
      );
    });

    // set the line tags
    effect(() => {
      const tags = this.lineTags();
      if (!this.ready()) {
        return;
      }
      untracked(() => this.setLineTags(tags));
    });

    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this._caretTimer);
      this._disposables.forEach((d) => d.dispose());
      const model = this._editor?.getModel();
      if (model && this._monaco) {
        this._monaco.editor.setModelMarkers(model, GVE_DSL_MARKER_OWNER, []);
      }
    });
  }

  private watchColorScheme(): void {
    if (typeof window === 'undefined' || !window.getComputedStyle) {
      return;
    }
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const update = () => {
      const scheme = getComputedStyle(this._host.nativeElement)
        .colorScheme?.trim()
        .toLowerCase();
      const dark =
        scheme === 'dark' || scheme === 'only dark'
          ? true
          : scheme === 'light' || scheme === 'only light'
            ? false
            : !!media?.matches;
      this._pageDark.set(dark);
    };
    update();
    // the scheme changes with classes or styles of the root elements, or
    // with the system preference
    const observer = new MutationObserver(update);
    const doc = this._host.nativeElement.ownerDocument;
    for (const el of [doc.documentElement, doc.body]) {
      if (el) {
        observer.observe(el, {
          attributes: true,
          attributeFilter: ['class', 'style'],
        });
      }
    }
    media?.addEventListener?.('change', update);
    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      media?.removeEventListener?.('change', update);
    });
  }

  private setMarkers(diagnostics: readonly DslDiagnostic[]): void {
    const model = this._editor?.getModel();
    if (model && this._monaco) {
      this._monaco.editor.setModelMarkers(
        model,
        GVE_DSL_MARKER_OWNER,
        toMarkers(diagnostics),
      );
    }
  }

  /**
   * Handle the initialization of the editor.
   */
  public onEditorInit(event: EditorInitializedEvent): void {
    this._editor = event.editor;
    this._monaco = event.monaco;
    registerGveDsl(event.monaco);
    const model = event.editor.getModel();
    if (model) {
      // ensure the language even if it was registered after the editor
      if (model.getLanguageId() !== GVE_DSL_LANGUAGE_ID) {
        event.monaco.editor.setModelLanguage(model, GVE_DSL_LANGUAGE_ID);
      }
      this._disposables.push(setDslModelContext(model, () => this.context()));
    }
    event.editor.updateOptions({ theme: this.monacoTheme() } as never);
    this._disposables.push(
      event.editor.onDidChangeCursorPosition((e) =>
        this.updateCaret(e.position.lineNumber, e.position.column),
      ),
    );
    const position = event.editor.getPosition();
    this.updateCaret(position?.lineNumber ?? 1, position?.column ?? 1);
    this.ready.set(true);
    this.setMarkers(this.diagnostics());
    this.setLineTags(this.lineTags());
  }

  /**
   * Replace all the line tags with the specified ones. The editor text is
   * first synchronized with the bound text, to which the tags refer.
   */
  private setLineTags(tags: readonly DslLineTag[]): void {
    const ed = this._editor;
    const model = ed?.getModel();
    if (!ed || !model) {
      return;
    }
    if (ed.getValue() !== this.text()) {
      ed.setValue(this.text());
    }
    const lineCount = model.getLineCount();
    const valid = tags.filter((t) => t.line >= 1 && t.line <= lineCount);
    const ids = ed.deltaDecorations(
      [...this._tagDecorations.keys()],
      valid.map((t) => ({
        range: {
          startLineNumber: t.line,
          startColumn: 1,
          endLineNumber: t.line,
          endColumn: model.getLineMaxColumn(t.line),
        },
        options: { stickiness: STICKINESS_NEVER_GROWS },
      })),
    );
    this._tagDecorations = new Map(ids.map((id, i) => [id, valid[i].id]));
  }

  /**
   * Add tags to lines, keeping the existing ones.
   * @param tags The tags to add, referring to the current text.
   */
  public addLineTags(tags: readonly DslLineTag[]): void {
    const ed = this._editor;
    const model = ed?.getModel();
    if (!ed || !model || !tags.length) {
      return;
    }
    const lineCount = model.getLineCount();
    const valid = tags.filter((t) => t.line >= 1 && t.line <= lineCount);
    const ids = ed.deltaDecorations(
      [],
      valid.map((t) => ({
        range: {
          startLineNumber: t.line,
          startColumn: 1,
          endLineNumber: t.line,
          endColumn: model.getLineMaxColumn(t.line),
        },
        options: { stickiness: STICKINESS_NEVER_GROWS },
      })),
    );
    ids.forEach((id, i) => this._tagDecorations.set(id, valid[i].id));
  }

  /**
   * Get the line tags as they are now, after the edits of the text, in
   * their line order, or undefined when the editor is not ready. When more
   * tags are on the same line (e.g. after deleting the line of one), the
   * one whose line was not deleted wins, else the first one. Tags whose
   * lines were deleted are dropped.
   */
  public getLineTags(): DslLineTag[] | undefined {
    const ed = this._editor;
    const model = ed?.getModel();
    if (!ed || !model) {
      return undefined;
    }
    const byLine = new Map<number, { id: string; empty: boolean }>();
    for (const [decoration, id] of this._tagDecorations) {
      const range = model.getDecorationRange(decoration);
      if (!range) {
        continue;
      }
      const empty =
        range.startLineNumber === range.endLineNumber &&
        range.startColumn === range.endColumn;
      const line = range.startLineNumber;
      const existing = byLine.get(line);
      if (!existing || (existing.empty && !empty)) {
        byLine.set(line, { id, empty });
      }
    }
    return [...byLine.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([line, t]) => ({ line, id: t.id }));
  }

  private updateCaret(line: number, column: number): void {
    this.caret.set({ line, column });
    this.caretLineText.set(
      this._editor?.getModel()?.getLineContent(line) ?? '',
    );
    clearTimeout(this._caretTimer);
    if (line === this._lastCaretLine) {
      return;
    }
    this._caretTimer = setTimeout(() => {
      this._caretTimer = undefined;
      const current = this.caret().line;
      if (current !== this._lastCaretLine) {
        this._lastCaretLine = current;
        this.caretLineChange.emit(current);
      }
    }, this.caretDebounce());
  }

  /**
   * Get the text to insert for a hint at the caret, with the caret offset
   * after insertion, and the column to start replacing from.
   */
  public getHintInsertion(hint: DslSuggestion): {
    text: string;
    caretOffset: number;
    start: number;
  } {
    const { start, prefix } = this.suggestions();
    const column = this.caret().column;
    let text = hint.insertText;
    // replace the typed prefix if the hint completes it
    let from = column;
    if (prefix && text.toLowerCase().startsWith(prefix.toLowerCase())) {
      from = start;
    } else {
      const before = this.caretLineText().charAt(column - 2);
      if (
        before &&
        !/\s/.test(before) &&
        ['verb', 'keyword', 'text', 'tag'].includes(hint.kind)
      ) {
        text = ' ' + text;
      }
    }
    const marker = text.indexOf('$0');
    const caretOffset = marker > -1 ? marker : text.length;
    return { text: text.replace('$0', ''), caretOffset, start: from };
  }

  /**
   * Get the documentation of a hint as plain text (without Markdown).
   */
  public plainDoc(hint: DslSuggestion): string {
    return (hint.documentation ?? '').replace(/[`*]/g, '');
  }

  /**
   * Insert the specified hint at the caret.
   */
  public insertHint(hint: DslSuggestion): void {
    const ed = this._editor;
    if (!ed || !hint.insertText) {
      return;
    }
    const { line, column } = this.caret();
    const { text, caretOffset, start } = this.getHintInsertion(hint);
    ed.executeEdits('gve-dsl-hint', [
      {
        range: {
          startLineNumber: line,
          startColumn: start,
          endLineNumber: line,
          endColumn: column,
        },
        text,
        forceMoveMarkers: true,
      },
    ]);
    ed.setPosition({ lineNumber: line, column: start + caretOffset });
    ed.focus();
    if (hint.retrigger) {
      ed.trigger('gve-dsl-hint', 'editor.action.triggerSuggest', {});
    }
  }

  private getFontSize(zoom: number): number {
    return Math.round(SIMPLE_OPERATIONS_FONT_SIZE * zoom * 10) / 10;
  }

  /**
   * Format the zoom for the slider label.
   */
  public formatZoom(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  /**
   * Set the zoom, clamped to its limits.
   * @param value The zoom (1 = 100%).
   */
  public setZoom(value: number): void {
    if (!Number.isFinite(value)) {
      return;
    }
    this.zoom.set(
      Math.max(
        SIMPLE_OPERATIONS_MIN_ZOOM,
        Math.min(SIMPLE_OPERATIONS_MAX_ZOOM, Math.round(value * 10) / 10),
      ),
    );
  }

  /**
   * Reset the zoom to 100%.
   */
  public resetZoom(): void {
    this.zoom.set(1);
  }

  /**
   * Supply a log feature (`- *log:="..."`) to each valid operation which
   * has none, its text being built from its operation line (see
   * `getDslLogInsertions`). The lines are inserted as a single edit, which
   * can be undone; the tags of the other lines follow them.
   * @returns The count of logs added.
   */
  public supplyLogs(): number {
    const ed = this._editor;
    const model = ed?.getModel();
    if (!ed || !model) {
      return 0;
    }
    const insertions = getDslLogInsertions(model.getValue());
    if (!insertions.length) {
      this._snackbar.open('All the operations have a log', 'OK', {
        duration: 3000,
      });
      return 0;
    }
    // insert each line at the end of the line it follows, so that the tag
    // of that line (which never grows) stays on it
    ed.pushUndoStop();
    ed.executeEdits(
      'gve-dsl-logs',
      insertions.map((ins) => {
        const column = model.getLineMaxColumn(ins.afterLine);
        return {
          range: {
            startLineNumber: ins.afterLine,
            startColumn: column,
            endLineNumber: ins.afterLine,
            endColumn: column,
          },
          text: '\n' + ins.text,
        };
      }),
    );
    ed.pushUndoStop();
    ed.focus();
    const n = insertions.length;
    this._snackbar.open(`Logs added: ${n}`, 'OK', { duration: 3000 });
    return n;
  }

  /**
   * Move the caret to the next problem, showing it.
   */
  public nextProblem(): void {
    this._editor?.focus();
    this._editor?.trigger('gve-dsl', 'editor.action.marker.next', {});
  }

  /**
   * Move the caret to the specified position, revealing it.
   */
  public goTo(line: number, column = 1): void {
    const ed = this._editor;
    if (!ed) {
      return;
    }
    ed.setPosition({ lineNumber: line, column });
    ed.revealLineInCenterIfOutsideViewport(line);
    ed.focus();
  }

  /**
   * Get the editor, once ready. This is for advanced uses, e.g. tracking
   * lines with decorations.
   */
  public getEditor(): editor.IStandaloneCodeEditor | undefined {
    return this._editor;
  }

  /**
   * Get the Monaco API, once ready.
   */
  public getMonaco(): MonacoAPI | undefined {
    return this._monaco;
  }
}
