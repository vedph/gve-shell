import type { editor, IDisposable, IRange, languages } from 'monaco-editor';
import type { MonacoAPI } from '@jean-merelis/ngx-monaco-editor';

import {
  DslLanguageContext,
  DslSuggestion,
  DslSuggestionKind,
  getDslHover,
  getDslSuggestions,
} from '../../dsl/dsl-language';
import { DslDiagnostic } from '../../dsl/dsl-model';
import { DSL_KEYWORDS, DSL_VERBS } from '../../dsl/dsl-model';
import { svgToDataUri } from '../../utils/svg-data-uri';

/**
 * The Monaco language ID of the simple editor DSL.
 */
export const GVE_DSL_LANGUAGE_ID = 'gve-dsl';

/**
 * The Monaco themes for the simple editor DSL.
 */
export const GVE_DSL_THEMES = Object.freeze({
  light: 'gve-dsl-light',
  dark: 'gve-dsl-dark',
});

/**
 * The owner of the markers set from DSL diagnostics.
 */
export const GVE_DSL_MARKER_OWNER = 'gve-dsl';

// marker severities (monaco.MarkerSeverity)
const MARKER_ERROR = 8;
const MARKER_WARNING = 4;

/**
 * The Monarch definition of the simple editor DSL. Special lines (comments,
 * sources, features, groups) are matched as a whole, as they start with
 * their own character; operation lines are tokenized word by word.
 */
export const GVE_DSL_MONARCH: languages.IMonarchLanguage = {
  defaultToken: '',
  tokenPostfix: '.gvedsl',
  verbs: [...DSL_VERBS],
  keywords: DSL_KEYWORDS.filter(
    (k) => !(DSL_VERBS as readonly string[]).includes(k),
  ),
  tokenizer: {
    root: [
      [/^\s*#.*$/, 'comment'],
      [
        /^(\s*)(\$)("(?:[^"\\]|\\.)*"|[^:\s]*)(:?)("(?:[^"\\]|\\.)*"|[^:]*)(.*)$/,
        [
          'white',
          'keyword.source',
          'variable.source',
          'delimiter',
          'type.source',
          'comment.note',
        ],
      ],
      [
        /^(\s*)(-)(\s*)([!*]*)([^\s=:^]*)(\^?)(\s*)(:=|==|=|)(.*)$/,
        [
          'white',
          'keyword.feature',
          'white',
          'operator.flag',
          'attribute.name',
          'operator.flag',
          'white',
          'operator',
          'attribute.value',
        ],
      ],
      [/^(\s*)(@)(.*)$/, ['white', 'keyword.group', 'variable.group']],
      [/\^\d+(?=\s|$)/, 'number.rank'],
      [/\([^()\s]*\)(?=\s|$)/, 'tag'],
      [/\[@?\d+(?:[x×]\d+)?\](?=\s|$)/, 'number.coords'],
      [/"/, { token: 'string.quote', next: '@string' }],
      [/\d+(?=\s|$)/, 'number'],
      [
        /[^\s"]+/,
        {
          cases: {
            '@verbs': 'keyword.verb',
            '@keywords': 'keyword',
            '@default': 'string.bare',
          },
        },
      ],
      [/\s+/, 'white'],
    ],
    string: [
      // an unterminated string ends with its line
      [/(?:[^"\\]|\\.)*\\?$/, { token: 'string', next: '@pop' }],
      [/\\./, 'string.escape'],
      [/[^"\\]+/, 'string'],
      [/"/, { token: 'string.quote', next: '@pop' }],
    ],
  },
};

/**
 * The language configuration of the simple editor DSL.
 */
export const GVE_DSL_CONFIGURATION: languages.LanguageConfiguration = {
  comments: { lineComment: '#' },
  brackets: [
    ['(', ')'],
    ['[', ']'],
  ],
  autoClosingPairs: [
    { open: '"', close: '"', notIn: ['string', 'comment'] },
    { open: '(', close: ')', notIn: ['string', 'comment'] },
    { open: '[', close: ']', notIn: ['string', 'comment'] },
  ],
  surroundingPairs: [
    { open: '"', close: '"' },
    { open: '(', close: ')' },
    { open: '[', close: ']' },
  ],
  wordPattern: /"(?:[^"\\]|\\.)*"?|[^\s"]+/,
};

const THEME_RULES: Record<'light' | 'dark', editor.ITokenThemeRule[]> = {
  light: [
    { token: 'comment', foreground: '6a737d', fontStyle: 'italic' },
    { token: 'comment.note', foreground: '6a737d', fontStyle: 'italic' },
    { token: 'keyword.verb', foreground: '0033b3', fontStyle: 'bold' },
    { token: 'keyword', foreground: '7a3e9d' },
    { token: 'keyword.source', foreground: 'b31d28', fontStyle: 'bold' },
    { token: 'keyword.feature', foreground: '00627a', fontStyle: 'bold' },
    { token: 'keyword.group', foreground: '00627a', fontStyle: 'bold' },
    { token: 'variable', foreground: 'b31d28' },
    { token: 'type', foreground: '8f5902' },
    { token: 'attribute.name', foreground: '00627a' },
    { token: 'attribute.value', foreground: '067d17' },
    { token: 'operator', foreground: '505050' },
    { token: 'string', foreground: '067d17' },
    { token: 'string.bare', foreground: '1f1f1f' },
    { token: 'string.escape', foreground: '0037a6' },
    { token: 'number', foreground: '1750eb' },
    { token: 'tag', foreground: 'a8125b' },
  ],
  dark: [
    { token: 'comment', foreground: '8b949e', fontStyle: 'italic' },
    { token: 'comment.note', foreground: '8b949e', fontStyle: 'italic' },
    { token: 'keyword.verb', foreground: '79b8ff', fontStyle: 'bold' },
    { token: 'keyword', foreground: 'd2a8ff' },
    { token: 'keyword.source', foreground: 'ff7b72', fontStyle: 'bold' },
    { token: 'keyword.feature', foreground: '56d4dd', fontStyle: 'bold' },
    { token: 'keyword.group', foreground: '56d4dd', fontStyle: 'bold' },
    { token: 'variable', foreground: 'ffa198' },
    { token: 'type', foreground: 'e3b341' },
    { token: 'attribute.name', foreground: '56d4dd' },
    { token: 'attribute.value', foreground: '7ee787' },
    { token: 'operator', foreground: 'c9d1d9' },
    { token: 'string', foreground: '7ee787' },
    { token: 'string.bare', foreground: 'e6edf3' },
    { token: 'string.escape', foreground: '79c0ff' },
    { token: 'number', foreground: '79c0ff' },
    { token: 'tag', foreground: 'f778ba' },
  ],
};

/**
 * The themes of the simple editor DSL.
 */
export const GVE_DSL_THEME_DATA: Readonly<
  Record<'light' | 'dark', editor.IStandaloneThemeData>
> = Object.freeze({
  light: { base: 'vs', inherit: true, rules: THEME_RULES.light, colors: {} },
  dark: {
    base: 'vs-dark',
    inherit: true,
    rules: THEME_RULES.dark,
    // the default caret of vs-dark (#aeafad) is hard to see: make it
    // bright, with a dark character under a block caret
    colors: {
      'editorCursor.foreground': '#ffd33d',
      'editorCursor.background': '#1e1e1e',
    },
  },
});

// the language context of each model, by model URI
const _contexts = new Map<string, () => DslLanguageContext>();
// the Monaco instances where the language was registered
const _registered = new WeakSet<object>();

/**
 * Set the function providing the language context of the specified model,
 * used by the completion and hover providers. Dispose the result to remove
 * it.
 */
export function setDslModelContext(
  model: editor.ITextModel,
  context: () => DslLanguageContext,
): IDisposable {
  const key = model.uri.toString();
  _contexts.set(key, context);
  return {
    dispose: () => {
      if (_contexts.get(key) === context) {
        _contexts.delete(key);
      }
    },
  };
}

function getContext(model: editor.ITextModel): DslLanguageContext {
  return _contexts.get(model.uri.toString())?.() ?? {};
}

function getCompletionKind(
  monaco: MonacoAPI,
  kind: DslSuggestionKind,
): languages.CompletionItemKind {
  const k = monaco.languages.CompletionItemKind;
  switch (kind) {
    case 'verb':
    case 'keyword':
      return k.Keyword;
    case 'operator':
      return k.Operator;
    case 'tag':
      return k.Reference;
    // not Text, which the suggest widget hides when showWords is false
    case 'text':
      return k.Value;
    case 'feature':
      return k.Property;
    case 'value':
      return k.EnumMember;
    case 'source-id':
      return k.Variable;
    case 'source-type':
      return k.Class;
    case 'group':
      return k.Module;
    default:
      return k.Snippet;
  }
}

/**
 * Get the Markdown showing the preview of an SVG, if valid. The preview has
 * a white background, as hovers and suggestion details cannot be styled,
 * and SVGs are usually drawn in dark colors: so it stays visible in the
 * dark theme too.
 */
export function getSvgMarkdown(svg?: string): string | undefined {
  const uri = svgToDataUri(svg, 'contain', '#fff');
  return uri
    ? `<img src="${uri}" width="150" height="50" alt="preview">`
    : undefined;
}

/**
 * Convert a DSL suggestion into a Monaco completion item.
 */
export function toCompletionItem(
  monaco: MonacoAPI,
  s: DslSuggestion,
  range: IRange,
  index: number,
): languages.CompletionItem {
  const svg = getSvgMarkdown(s.svg);
  const doc = [s.documentation, svg].filter(Boolean).join('\n\n');
  return {
    label: s.detail ? { label: s.label, description: s.detail } : s.label,
    kind: getCompletionKind(monaco, s.kind),
    insertText: s.insertText,
    insertTextRules: s.insertText.includes('$0')
      ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
      : undefined,
    filterText: `${s.label} ${s.insertText}`,
    sortText: index.toString().padStart(5, '0'),
    detail: s.detail,
    documentation: doc ? { value: doc, supportHtml: true } : undefined,
    range,
    command: s.retrigger
      ? { id: 'editor.action.triggerSuggest', title: 'suggest' }
      : undefined,
  };
}

/**
 * Register the simple editor DSL in the specified Monaco instance (once):
 * its language, tokens, themes, and completion and hover providers. The
 * providers get the language context of each model from
 * `setDslModelContext`.
 * @param monaco The Monaco API.
 */
export function registerGveDsl(monaco: MonacoAPI): void {
  if (_registered.has(monaco.languages)) {
    return;
  }
  _registered.add(monaco.languages);
  const { languages: lang } = monaco;
  lang.register({ id: GVE_DSL_LANGUAGE_ID });
  lang.setMonarchTokensProvider(GVE_DSL_LANGUAGE_ID, GVE_DSL_MONARCH);
  lang.setLanguageConfiguration(GVE_DSL_LANGUAGE_ID, GVE_DSL_CONFIGURATION);
  monaco.editor.defineTheme(GVE_DSL_THEMES.light, GVE_DSL_THEME_DATA.light);
  monaco.editor.defineTheme(GVE_DSL_THEMES.dark, GVE_DSL_THEME_DATA.dark);

  lang.registerCompletionItemProvider(GVE_DSL_LANGUAGE_ID, {
    triggerCharacters: [' ', '-', '$', '@', '(', '=', ':', '"'],
    provideCompletionItems: (model, position) => {
      const line = model.getLineContent(position.lineNumber);
      const result = getDslSuggestions(
        line,
        position.column,
        position.lineNumber,
        getContext(model),
      );
      const range: IRange = {
        startLineNumber: position.lineNumber,
        startColumn: result.start,
        endLineNumber: position.lineNumber,
        endColumn: result.end,
      };
      return {
        suggestions: result.items.map((s, i) =>
          toCompletionItem(monaco, s, range, i),
        ),
        // what can follow changes within a word: e.g. after "name=" come
        // feature values, after "$id:" source types. A complete list would
        // just be filtered while typing, keeping e.g. the feature names
        // (picking one would then drop the "=" typed): ask again instead
        incomplete: true,
      };
    },
  });

  lang.registerHoverProvider(GVE_DSL_LANGUAGE_ID, {
    provideHover: (model, position) => {
      const line = model.getLineContent(position.lineNumber);
      const hover = getDslHover(line, position.column, getContext(model));
      if (!hover) {
        return null;
      }
      const contents = [{ value: hover.contents }];
      const svg = getSvgMarkdown(hover.svg);
      if (svg) {
        contents.push({ value: svg, supportHtml: true } as never);
      }
      return {
        range: {
          startLineNumber: position.lineNumber,
          startColumn: hover.start,
          endLineNumber: position.lineNumber,
          endColumn: hover.end,
        },
        contents,
      };
    },
  });
}

/**
 * Convert DSL diagnostics into Monaco markers.
 */
export function toMarkers(
  diagnostics: readonly DslDiagnostic[],
): editor.IMarkerData[] {
  return diagnostics.map((d) => ({
    severity: d.severity === 'error' ? MARKER_ERROR : MARKER_WARNING,
    message: d.message,
    startLineNumber: d.span.line,
    startColumn: d.span.start,
    endLineNumber: d.span.line,
    endColumn: Math.max(d.span.end, d.span.start + 1),
  }));
}
