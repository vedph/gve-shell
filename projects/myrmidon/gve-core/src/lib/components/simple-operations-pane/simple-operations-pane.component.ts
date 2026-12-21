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
import { MatIcon } from '@angular/material/icon';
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
 * The default debounce time (ms) of caret line changes.
 */
export const SIMPLE_OPERATIONS_CARET_DEBOUNCE = 250;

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
  fontSize: 14,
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
 * the counts of errors and warnings, and the tokens which can follow the
 * caret: clicking one inserts it.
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
 * - 🔥 `caretLineChange` (`number`): emitted when the caret moves to another
 *   line, once it rests there for the debounce time (the latest wins).
 */
@Component({
  selector: 'gve-simple-operations-pane',
  imports: [MatIcon, MatTooltip, NgxMonacoEditorComponent],
  providers: [provideDefaultMonacoLoader()],
  templateUrl: './simple-operations-pane.component.html',
  styleUrl: './simple-operations-pane.component.css',
})
export class SimpleOperationsPaneComponent {
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly _loader = inject(NGX_MONACO_LOADER_PROVIDER);
  private _editor?: editor.IStandaloneCodeEditor;
  private _monaco?: MonacoAPI;
  private readonly _disposables: IDisposable[] = [];
  private _caretTimer?: ReturnType<typeof setTimeout>;
  private _lastCaretLine?: number;

  /**
   * The DSL text.
   */
  public readonly text = model<string>('');

  /**
   * The data for completions and hovers.
   */
  public readonly context = input<DslLanguageContext>({});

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
