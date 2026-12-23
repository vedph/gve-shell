import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/angular';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import { MatTooltip } from '@angular/material/tooltip';
import { NGX_MONACO_LOADER_PROVIDER } from '@jean-merelis/ngx-monaco-editor';
import {
  NgxMonacoEditorFakeComponent,
  provideMockMonacoEditor,
} from '@jean-merelis/ngx-monaco-editor/testing';

import {
  GVE_DSL_LANGUAGE_ID,
  GVE_DSL_MARKER_OWNER,
  GVE_DSL_THEME_DATA,
  GVE_DSL_THEMES,
  getSvgMarkdown,
  registerGveDsl,
  setDslModelContext,
  toMarkers,
} from './dsl-monaco';
import { SimpleOperationsPaneComponent } from './simple-operations-pane.component';
import { DslDiagnostic } from '../../dsl/dsl-model';
import { DslLanguageContext } from '../../dsl/dsl-language';

/**
 * A minimal fake of the Monaco API, for tests.
 */
function createFakeMonaco() {
  const providers: {
    completion?: {
      triggerCharacters: string[];
      provideCompletionItems: (
        model: unknown,
        position: unknown,
      ) => {
        suggestions: Record<string, unknown>[];
        incomplete?: boolean;
      };
    };
    hover?: {
      provideHover: (
        model: unknown,
        position: unknown,
      ) => { range: unknown; contents: { value: string }[] } | null;
    };
  } = {};
  const monaco = {
    editor: {
      setModelMarkers: vi.fn(),
      setModelLanguage: vi.fn(),
      defineTheme: vi.fn(),
    },
    languages: {
      register: vi.fn(),
      setMonarchTokensProvider: vi.fn(),
      setLanguageConfiguration: vi.fn(),
      registerCompletionItemProvider: vi.fn(
        (_id: string, p: typeof providers.completion) => {
          providers.completion = p;
        },
      ),
      registerHoverProvider: vi.fn((_id: string, p: typeof providers.hover) => {
        providers.hover = p;
      }),
      CompletionItemKind: {
        Keyword: 17,
        Operator: 11,
        Reference: 21,
        Text: 18,
        Value: 13,
        Property: 9,
        EnumMember: 16,
        Variable: 4,
        Class: 5,
        Module: 8,
        Snippet: 27,
      },
      CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
    },
  };
  return { monaco, providers };
}

/**
 * A minimal fake of a Monaco editor with a single-line-edits model, for
 * tests.
 */
function createFakeEditor(text: string, uri = 'inmemory://model/1') {
  let lines = text.split('\n');
  let position = { lineNumber: 1, column: 1 };
  const cursorListeners: ((e: {
    position: { lineNumber: number; column: number };
  }) => void)[] = [];
  type Range = {
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
  };
  const decorations = new Map<string, Range>();
  let decorationCount = 0;
  const model = {
    uri: { toString: () => uri },
    getLanguageId: vi.fn(() => 'gve-dsl'),
    getLineContent: (n: number) => lines[n - 1] ?? '',
    getValue: () => lines.join('\n'),
    getLineCount: () => lines.length,
    getLineMaxColumn: (n: number) => (lines[n - 1] ?? '').length + 1,
    getDecorationRange: (id: string) => decorations.get(id) ?? null,
  };
  const notify = () =>
    cursorListeners.forEach((l) => l({ position: { ...position } }));
  const editor = {
    getModel: () => model,
    getPosition: () => ({ ...position }),
    onDidChangeCursorPosition: vi.fn((l: (typeof cursorListeners)[0]) => {
      cursorListeners.push(l);
      return { dispose: () => undefined };
    }),
    executeEdits: vi.fn(
      (
        _source: string,
        edits: {
          range: {
            startLineNumber: number;
            startColumn: number;
            endColumn: number;
          };
          text: string;
        }[],
      ) => {
        for (const e of edits) {
          const line = lines[e.range.startLineNumber - 1];
          lines[e.range.startLineNumber - 1] =
            line.substring(0, e.range.startColumn - 1) +
            e.text +
            line.substring(e.range.endColumn - 1);
        }
        return true;
      },
    ),
    setPosition: vi.fn((p: { lineNumber: number; column: number }) => {
      position = { ...p };
      notify();
    }),
    getValue: () => lines.join('\n'),
    setValue: vi.fn((value: string) => {
      lines = value.split('\n');
    }),
    deltaDecorations: vi.fn(
      (old: string[], added: { range: Range }[]): string[] => {
        old.forEach((id) => decorations.delete(id));
        return added.map((d) => {
          const id = `d${++decorationCount}`;
          decorations.set(id, { ...d.range });
          return id;
        });
      },
    ),
    /** Test helper: move a decoration, as if by editing. */
    moveDecoration: (id: string, range: Range) => decorations.set(id, range),
    /** Test helper: get the decorations. */
    getDecorations: () => decorations,
    focus: vi.fn(),
    pushUndoStop: vi.fn(),
    trigger: vi.fn(),
    updateOptions: vi.fn(),
    revealLineInCenterIfOutsideViewport: vi.fn(),
    /** Test helper: set the text. */
    setText: (value: string) => {
      lines = value.split('\n');
    },
  };
  return { editor, model };
}

const PANE_IMPORTS = [
  MatIcon,
  MatIconButton,
  MatSlider,
  MatSliderThumb,
  MatTooltip,
  NgxMonacoEditorFakeComponent,
];

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const SVG = '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

const CONTEXT: DslLanguageContext = {
  featureNames: [{ id: 'clr', label: 'color' }],
  featureValues: { clr: [{ id: 'r', label: 'red' }] },
  valueSvgs: { 'clr:r': SVG },
  getInputText: () => 'a sample text',
};

describe('dsl-monaco', () => {
  it('should register the language once per Monaco instance', () => {
    const { monaco } = createFakeMonaco();
    registerGveDsl(monaco as never);
    registerGveDsl(monaco as never);
    expect(monaco.languages.register).toHaveBeenCalledTimes(1);
    expect(monaco.languages.register).toHaveBeenCalledWith({
      id: GVE_DSL_LANGUAGE_ID,
    });
    expect(monaco.editor.defineTheme).toHaveBeenCalledTimes(2);
    expect(monaco.editor.defineTheme.mock.calls.map((c) => c[0])).toEqual([
      GVE_DSL_THEMES.light,
      GVE_DSL_THEMES.dark,
    ]);
    expect(monaco.languages.setMonarchTokensProvider).toHaveBeenCalledTimes(1);
    expect(monaco.languages.setLanguageConfiguration).toHaveBeenCalledTimes(1);
  });

  it('should provide completions with the context of each model', () => {
    const { monaco, providers } = createFakeMonaco();
    registerGveDsl(monaco as never);
    const { model } = createFakeEditor('- co', 'inmemory://a');
    const reg = setDslModelContext(model as never, () => CONTEXT);
    const result = providers.completion!.provideCompletionItems(model, {
      lineNumber: 1,
      column: 5,
    });
    expect(result.suggestions.length).toBe(1);
    // asked again while typing, e.g. for values after "name="
    expect(result.incomplete).toBe(true);
    const item = result.suggestions[0];
    expect(item['label']).toEqual({ label: 'color', description: 'clr' });
    expect(item['insertText']).toBe('clr=');
    expect(item['kind']).toBe(9);
    expect(item['range']).toEqual({
      startLineNumber: 1,
      startColumn: 3,
      endLineNumber: 1,
      endColumn: 5,
    });
    expect(item['command']).toEqual({
      id: 'editor.action.triggerSuggest',
      title: 'suggest',
    });

    // without a context, there is nothing to suggest
    reg.dispose();
    expect(
      providers.completion!.provideCompletionItems(model, {
        lineNumber: 1,
        column: 5,
      }).suggestions,
    ).toEqual([]);
  });

  it('should not give text words the Text kind, hidden by showWords', () => {
    const { monaco, providers } = createFakeMonaco();
    registerGveDsl(monaco as never);
    const { model } = createFakeEditor('delete ', 'inmemory://w');
    const reg = setDslModelContext(model as never, () => CONTEXT);
    const items = providers.completion!.provideCompletionItems(model, {
      lineNumber: 1,
      column: 8,
    }).suggestions;
    expect(items.map((i) => i['insertText'])).toEqual(['a', 'sample', 'text']);
    expect(items.every((i) => i['kind'] === 13)).toBe(true);
    reg.dispose();
  });

  it('should provide snippets and SVG previews', () => {
    const { monaco, providers } = createFakeMonaco();
    registerGveDsl(monaco as never);
    const { model } = createFakeEditor('- clr=', 'inmemory://b');
    const reg = setDslModelContext(model as never, () => CONTEXT);
    const items = providers.completion!.provideCompletionItems(model, {
      lineNumber: 1,
      column: 7,
    }).suggestions;
    expect(items[0]['insertText']).toBe('r');
    const doc = items[0]['documentation'] as { value: string };
    expect(doc.value).toContain('<img src="data:image/svg+xml');
    reg.dispose();
  });

  it('should provide hovers with SVG previews', () => {
    const { monaco, providers } = createFakeMonaco();
    registerGveDsl(monaco as never);
    const { model } = createFakeEditor('- clr=r', 'inmemory://c');
    const reg = setDslModelContext(model as never, () => CONTEXT);
    const hover = providers.hover!.provideHover(model, {
      lineNumber: 1,
      column: 7,
    })!;
    expect(hover.contents[0].value).toBe('value **red** (`r`)');
    expect(hover.contents[1].value).toContain('data:image/svg+xml');
    expect(
      providers.hover!.provideHover(model, { lineNumber: 1, column: 1 }),
    ).toBeNull();
    reg.dispose();
  });

  it('should define a bright caret for the dark theme', () => {
    expect(GVE_DSL_THEME_DATA.dark.colors['editorCursor.foreground']).toBe(
      '#ffd33d',
    );
    // the light theme keeps the default dark caret
    expect(GVE_DSL_THEME_DATA.light.colors['editorCursor.foreground']).toBe(
      undefined,
    );
  });

  it('should get SVG markdown on a white background', () => {
    const md = getSvgMarkdown('<g/>')!;
    expect(md).toMatch(/^<img src="data:image\/svg\+xml/);
    expect(decodeURIComponent(md)).toContain('background-color: #fff');
  });

  it('should get no SVG markdown for invalid SVG', () => {
    expect(getSvgMarkdown('<g>')).toBeUndefined();
    expect(getSvgMarkdown(undefined)).toBeUndefined();
  });

  it('should convert diagnostics into markers', () => {
    const diagnostics: DslDiagnostic[] = [
      { severity: 'error', message: 'e', span: { line: 2, start: 3, end: 5 } },
      {
        severity: 'warning',
        message: 'w',
        span: { line: 1, start: 4, end: 4 },
      },
    ];
    expect(toMarkers(diagnostics)).toEqual([
      {
        severity: 8,
        message: 'e',
        startLineNumber: 2,
        startColumn: 3,
        endLineNumber: 2,
        endColumn: 5,
      },
      {
        severity: 4,
        message: 'w',
        startLineNumber: 1,
        startColumn: 4,
        endLineNumber: 1,
        endColumn: 5,
      },
    ]);
  });
});

describe('SimpleOperationsPaneComponent', () => {
  async function setup(
    text = 'delete sample',
    inputs: Record<string, unknown> = {},
  ) {
    const { monaco } = createFakeMonaco();
    const { editor, model } = createFakeEditor(text);
    const lines: number[] = [];
    const result = await render(SimpleOperationsPaneComponent, {
      inputs: { text, context: CONTEXT, caretDebounce: 20, ...inputs },
      on: { caretLineChange: (n: number) => lines.push(n) },
      componentImports: PANE_IMPORTS,
      providers: [
        provideMockMonacoEditor({
          initializedEvent: { editor: editor as never, monaco },
        }),
        {
          provide: NGX_MONACO_LOADER_PROVIDER,
          useValue: { monacoLoaded: () => Promise.resolve(monaco) },
        },
      ],
    });
    await result.fixture.whenStable();
    const settle = async () => {
      result.fixture.detectChanges();
      await result.fixture.whenStable();
    };
    return {
      ...result,
      c: result.fixture.componentInstance,
      editor,
      model,
      monaco,
      lines,
      settle,
    };
  }

  it('should register the language and set up the editor', async () => {
    const { c, monaco, editor } = await setup();
    expect(c.ready()).toBe(true);
    expect(monaco.languages.register).toHaveBeenCalled();
    expect(editor.updateOptions).toHaveBeenCalledWith({
      theme: GVE_DSL_THEMES.light,
    });
    expect(screen.getByText('Ln 1, Col 1')).toBeTruthy();
  });

  it('should set the language of a model created before registration', async () => {
    const { editor, model } = createFakeEditor('x');
    model.getLanguageId.mockReturnValue('plaintext');
    const fake = createFakeMonaco().monaco;
    await render(SimpleOperationsPaneComponent, {
      componentImports: PANE_IMPORTS,
      providers: [
        provideMockMonacoEditor({
          initializedEvent: { editor: editor as never, monaco: fake },
        }),
        {
          provide: NGX_MONACO_LOADER_PROVIDER,
          useValue: { monacoLoaded: () => Promise.resolve(fake) },
        },
      ],
    });
    expect(fake.editor.setModelLanguage).toHaveBeenCalledWith(
      model,
      GVE_DSL_LANGUAGE_ID,
    );
  });

  it('should use the dark theme when requested', async () => {
    const { c } = await setup('x', { theme: 'dark' });
    expect(c.monacoTheme()).toBe(GVE_DSL_THEMES.dark);
  });

  it('should follow the color scheme of the page', async () => {
    const { c, settle } = await setup();
    expect(c.dark()).toBe(false);
    document.body.style.colorScheme = 'dark';
    await wait();
    await settle();
    expect(c.dark()).toBe(true);
    document.body.style.colorScheme = '';
    await wait();
    expect(c.dark()).toBe(false);
  });

  it('should set markers from diagnostics', async () => {
    const diagnostics: DslDiagnostic[] = [
      { severity: 'error', message: 'e', span: { line: 1, start: 1, end: 7 } },
      {
        severity: 'warning',
        message: 'w',
        span: { line: 1, start: 8, end: 9 },
      },
      {
        severity: 'warning',
        message: 'w2',
        span: { line: 1, start: 8, end: 9 },
      },
    ];
    const { monaco, model, c } = await setup('delete sample', { diagnostics });
    const calls = monaco.editor.setModelMarkers.mock.calls;
    const last = calls[calls.length - 1];
    expect(last[0]).toBe(model);
    expect(last[1]).toBe(GVE_DSL_MARKER_OWNER);
    expect(last[2].length).toBe(3);
    expect(c.errorCount()).toBe(1);
    expect(c.warningCount()).toBe(2);
    expect(
      screen.getByRole('button', { name: /1\s*errors,\s*2\s*warnings/ }),
    ).not.toBeDisabled();
  });

  it('should disable the problems button without problems', async () => {
    await setup();
    expect(screen.getByRole('button', { name: /0\s*errors/ })).toBeDisabled();
  });

  it('should go to the next problem', async () => {
    const { c, editor } = await setup();
    c.nextProblem();
    expect(editor.trigger).toHaveBeenCalledWith(
      'gve-dsl',
      'editor.action.marker.next',
      {},
    );
  });

  it('should track the caret and show hints', async () => {
    const { editor, settle } = await setup('replace sample ');
    editor.setPosition({ lineNumber: 1, column: 16 });
    await settle();
    expect(screen.getByText('Ln 1, Col 16')).toBeTruthy();
    const toolbar = screen.getByRole('toolbar', { name: 'what can follow' });
    const labels = Array.from(toolbar.querySelectorAll('button')).map((b) =>
      b.textContent!.trim(),
    );
    expect(labels).toEqual(['in', 'at', 'from', 'with']);
  });

  it('should insert a hint at the caret, with a space', async () => {
    const { editor, settle, c } = await setup('replace sample');
    editor.setPosition({ lineNumber: 1, column: 15 });
    await settle();
    // the caret touches "sample": complete it, or add a keyword after it
    const hint = {
      label: 'with',
      insertText: 'with ',
      kind: 'keyword' as const,
    };
    expect(c.getHintInsertion(hint)).toEqual({
      text: ' with ',
      caretOffset: 6,
      start: 15,
    });
    c.insertHint({ ...hint, retrigger: true });
    expect(editor.getModel().getValue()).toBe('replace sample with ');
    expect(editor.setPosition).toHaveBeenLastCalledWith({
      lineNumber: 1,
      column: 21,
    });
    expect(editor.focus).toHaveBeenCalled();
    expect(editor.trigger).toHaveBeenCalledWith(
      'gve-dsl-hint',
      'editor.action.triggerSuggest',
      {},
    );
  });

  it('should complete a typed prefix with a hint', async () => {
    const { editor, settle, c } = await setup('replace sample w');
    editor.setPosition({ lineNumber: 1, column: 17 });
    await settle();
    c.insertHint({ label: 'with', insertText: 'with ', kind: 'keyword' });
    expect(editor.getModel().getValue()).toBe('replace sample with ');
  });

  it('should place the caret at the snippet marker', async () => {
    const { editor, settle } = await setup('add ');
    editor.setPosition({ lineNumber: 1, column: 5 });
    await settle();
    const button = screen.getByRole('button', { name: 'insert "text"' });
    fireEvent.click(button);
    expect(editor.getModel().getValue()).toBe('add ""');
    expect(editor.setPosition).toHaveBeenLastCalledWith({
      lineNumber: 1,
      column: 6,
    });
  });

  it('should show placeholders as labels', async () => {
    const { editor, settle } = await setup('- ');
    editor.setPosition({ lineNumber: 1, column: 3 });
    await settle();
    expect(screen.getByText('NAME').tagName).toBe('SPAN');
  });

  it('should emit caret line changes, debounced', async () => {
    const { editor, lines } = await setup('a\nb\nc');
    await wait(40);
    // the initial line
    expect(lines).toEqual([1]);
    editor.setPosition({ lineNumber: 2, column: 1 });
    editor.setPosition({ lineNumber: 3, column: 1 });
    await wait(40);
    expect(lines).toEqual([1, 3]);
    // moving within the same line emits nothing
    editor.setPosition({ lineNumber: 3, column: 2 });
    await wait(40);
    // moving away and back before the debounce time emits nothing
    editor.setPosition({ lineNumber: 1, column: 1 });
    editor.setPosition({ lineNumber: 3, column: 1 });
    await wait(40);
    expect(lines).toEqual([1, 3]);
  });

  describe('zoom', () => {
    it('should zoom the font size, clamped, and reset it', async () => {
      const { c, editor, settle } = await setup();
      const reset = screen.getByRole('button', { name: 'reset zoom' });
      expect(reset).toBeDisabled();
      c.setZoom(1.5);
      await settle();
      expect(editor.updateOptions).toHaveBeenLastCalledWith({ fontSize: 21 });
      expect(reset).not.toBeDisabled();
      c.setZoom(10);
      await settle();
      expect(c.zoom()).toBe(3);
      expect(editor.updateOptions).toHaveBeenLastCalledWith({ fontSize: 42 });
      c.setZoom(0.1);
      expect(c.zoom()).toBe(0.5);
      fireEvent.click(reset);
      await settle();
      expect(c.zoom()).toBe(1);
      expect(editor.updateOptions).toHaveBeenLastCalledWith({ fontSize: 14 });
    });

    it('should format the zoom as a percentage', async () => {
      const { c } = await setup();
      expect(c.formatZoom(1.2)).toBe('120%');
    });
  });

  describe('operation position', () => {
    it('should show the ordinal of the operation at the caret and the count', async () => {
      await setup('delete a', { operationIndex: 1, operationCount: 5 });
      expect(screen.getByText('2/5')).toBeTruthy();
      expect(screen.getByText('operation 2 of 5')).toBeTruthy();
    });

    it('should show a dash when the caret is not on an operation', async () => {
      await setup('# x', { operationIndex: -1, operationCount: 3 });
      expect(screen.getByText('-/3')).toBeTruthy();
      expect(
        screen.getByText('no operation at the caret, 3 operations'),
      ).toBeTruthy();
    });
  });

  describe('supply logs', () => {
    it('should be disabled without operations', async () => {
      await setup('# x', { operationCount: 0 });
      expect(
        screen.getByRole('button', { name: 'supply logs' }),
      ).toBeDisabled();
    });

    it('should insert logs as a single undoable edit at line ends', async () => {
      const text = [
        'add "the " before "red"',
        '  @my-group',
        '  - r_fore-color=brown',
        'delete red',
        '  - *log:="mine"',
        'delete blue',
      ].join('\n');
      const { c, editor, settle } = await setup(text, { operationCount: 3 });
      fireEvent.click(screen.getByRole('button', { name: 'supply logs' }));
      await settle();
      expect(editor.pushUndoStop).toHaveBeenCalledTimes(2);
      expect(editor.executeEdits).toHaveBeenCalledTimes(1);
      const edits = editor.executeEdits.mock.calls[0][1];
      expect(edits.map((e) => e.range)).toEqual([
        {
          startLineNumber: 2,
          startColumn: 12,
          endLineNumber: 2,
          endColumn: 12,
        },
        {
          startLineNumber: 6,
          startColumn: 12,
          endLineNumber: 6,
          endColumn: 12,
        },
      ]);
      expect(editor.getValue()).toBe(
        [
          'add "the " before "red"',
          '  @my-group',
          `  - *log:="Add 'the' before 'red'."`,
          '  - r_fore-color=brown',
          'delete red',
          '  - *log:="mine"',
          'delete blue',
          `  - *log:="Delete 'blue'."`,
        ].join('\n'),
      );
      // nothing more to add
      expect(c.supplyLogs()).toBe(0);
      expect(editor.executeEdits).toHaveBeenCalledTimes(1);
    });
  });

  it('should go to a position', async () => {
    const { c, editor } = await setup('a\nb');
    c.goTo(2, 1);
    expect(editor.setPosition).toHaveBeenLastCalledWith({
      lineNumber: 2,
      column: 1,
    });
    expect(editor.revealLineInCenterIfOutsideViewport).toHaveBeenCalledWith(2);
  });

  it('should clear its markers when destroyed', async () => {
    const { fixture, monaco } = await setup();
    monaco.editor.setModelMarkers.mockClear();
    fixture.destroy();
    expect(monaco.editor.setModelMarkers).toHaveBeenCalledWith(
      expect.anything(),
      GVE_DSL_MARKER_OWNER,
      [],
    );
  });

  describe('line tags', () => {
    it('should tag lines, syncing the editor text first', async () => {
      const { editor, c } = await setup('delete a\n- f=1\ndelete b', {
        lineTags: [
          { line: 1, id: 'x' },
          { line: 3, id: 'y' },
          { line: 9, id: 'out' },
        ],
      });
      expect(editor.getDecorations().size).toBe(2);
      expect(c.getLineTags()).toEqual([
        { line: 1, id: 'x' },
        { line: 3, id: 'y' },
      ]);
    });

    it('should set the editor text to the bound one before tagging', async () => {
      const { editor, fixture } = await setup('a');
      editor.setText('stale');
      fixture.componentRef.setInput('text', 'a\nb');
      fixture.componentRef.setInput('lineTags', [{ line: 2, id: 'x' }]);
      fixture.detectChanges();
      expect(editor.setValue).toHaveBeenCalledWith('a\nb');
      expect(editor.getDecorations().size).toBe(1);
    });

    it('should replace all the tags when they change', async () => {
      const { c, fixture } = await setup('a\nb', {
        lineTags: [{ line: 1, id: 'x' }],
      });
      fixture.componentRef.setInput('lineTags', [{ line: 2, id: 'y' }]);
      fixture.detectChanges();
      expect(c.getLineTags()).toEqual([{ line: 2, id: 'y' }]);
    });

    it('should follow the lines of tags, preferring lines not deleted', async () => {
      const { c, editor } = await setup('a\nb\nc', {
        lineTags: [
          { line: 1, id: 'x' },
          { line: 2, id: 'y' },
        ],
      });
      const [dx, dy] = [...editor.getDecorations().keys()];
      // line 1 deleted: its tag collapses on the line of y
      editor.moveDecoration(dx, {
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 1,
        endColumn: 1,
      });
      editor.moveDecoration(dy, {
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 1,
        endColumn: 2,
      });
      expect(c.getLineTags()).toEqual([{ line: 1, id: 'y' }]);
    });

    it('should add tags keeping the existing ones', async () => {
      const { c } = await setup('a\nb', { lineTags: [{ line: 1, id: 'x' }] });
      c.addLineTags([{ line: 2, id: 'y' }]);
      expect(c.getLineTags()).toEqual([
        { line: 1, id: 'x' },
        { line: 2, id: 'y' },
      ]);
    });
  });
});
