# Gve Core

📦 `@myrmidon/gve-core`

- [Gve Core](#gve-core)
  - [Concepts](#concepts)
    - [Snapshot and Base Text](#snapshot-and-base-text)
    - [Operations and Versions](#operations-and-versions)
    - [Features](#features)
    - [Chain Result](#chain-result)
    - [Text Ranges](#text-ranges)
    - [Editors](#editors)
  - [Requirements](#requirements)
  - [Components Map](#components-map)
  - [Components](#components)
    - [SnapshotEditorComponent](#snapshoteditorcomponent)
    - [SnapshotTextEditorComponent](#snapshottexteditorcomponent)
    - [BatchOperationEditorComponent](#batchoperationeditorcomponent)
    - [ChainOperationEditorComponent](#chainoperationeditorcomponent)
    - [OperationSourceEditorComponent](#operationsourceeditorcomponent)
    - [TextPeepholeComponent](#textpeepholecomponent)
    - [ChainResultViewComponent](#chainresultviewcomponent)
    - [StepsMapComponent](#stepsmapcomponent)
    - [SimpleEditorComponent](#simpleeditorcomponent)
    - [SimpleOperationsPaneComponent](#simpleoperationspanecomponent)
    - [SimpleTextPaneComponent](#simpletextpanecomponent)
    - [BaseTextViewComponent](#basetextviewcomponent)
    - [BaseTextEditorComponent](#basetexteditorcomponent)
    - [FeatureSetEditorComponent](#featureseteditorcomponent)
    - [FeatureEditorComponent](#featureeditorcomponent)
    - [FeatureSetViewComponent](#featuresetviewcomponent)
    - [SvgValueViewComponent](#svgvalueviewcomponent)
    - [SplitterComponent](#splittercomponent)
    - [SearchableSelectComponent](#searchableselectcomponent)
  - [Feature Definitions](#feature-definitions)
    - [Feature Value SVGs](#feature-value-svgs)
  - [Simple Editor DSL](#simple-editor-dsl)
    - [Lines](#lines)
    - [Strings](#strings)
    - [Operations](#operations)
    - [References](#references)
    - [Sources](#sources)
    - [Features and Groups](#features-and-groups)
    - [Example](#example)
    - [Logs](#logs)
    - [Conversion](#conversion)
  - [Services](#services)
  - [Utilities](#utilities)
  - [Dependencies](#dependencies)

The core UI library for [GVE](https://vedph.github.io/gve-doc): components to edit a **snapshot**, i.e. the recipe for transforming a base text into multiple versions for philological purposes, and to inspect the result of its transformations.

All the components are standalone, `OnPush`, and signal-based (`input`, `model`, `output`); their forms use Angular signal forms. They render no `<form>` elements, so they can be nested at any depth.

## Concepts

### Snapshot and Base Text

A `Snapshot` has:

- `text` (`string | CharNode[]`): the **base text**, i.e. the starting text of all the transformations.
- `operations` (`CharChainOperation[]`): the operations transforming it.

Text is modeled as a sequence of **character nodes** (`CharNode`), each representing a single character:

- `id` (`number`): the node ID, unique in the whole chain. Base text nodes have IDs 1-N; nodes added by operations get new IDs. So, in a text version, IDs are not necessarily contiguous, nor in order.
- `index` (`number`): an optional ordinal.
- `data` (`string`): the character.
- `label` (`string`): the character as displayed: special characters like LF or TAB get printable symbols (see `GveBaseTextService`).
- `sourceTag` (`string`): the tag of the version which introduced the node.
- `features` (`{ [tag: string]: Feature[] }`): the node's features in each version, keyed by version tag (base text features are under `v0`).

`GveBaseTextService.stringToBaseChars(text)` converts a string into base text nodes.

### Operations and Versions

An operation (`CharChainOperation`) transforms an input version into an output version: its `type` (`OperationType`) is one of `replace`, `delete`, `addBefore`, `addAfter`, `moveBefore`, `moveAfter`, `swap`, `annotate`. It applies to `run` nodes starting from the node with ID `at` (or at index `at` when `atAsIndex` is true); moves and swaps also have `to` (`toAsIndex`) and `toRun`; replacements and additions have a `value`. Each operation reads from `inputTag` and writes to `outputTag`; the base text is version `v0` (`BASE_TEXT_TAG`). An operation can also carry `features` (`OperationFeature[]`), `sources` (`OperationSource[]`, e.g. witnesses), `rank`, and `groupId`.

Operations can also be written in two textual DSLs: the compact DSL of the backend, which parses it (see the batch operation editor); and the more readable [simple editor DSL](#simple-editor-dsl), parsed in the browser, which refers to text by searching it rather than by node IDs.

### Features

A `Feature` is a `name`=`value` pair, plus a `setPolicy` (`FeatureSetPolicy`) defining what happens when it is added to a set where features with the same name exist:

- `multiple` (`=`): just add it.
- `single` (`:=`): replace the existing ones.
- `singleFirst` (`==`): when adding several features, the first one replaces the existing ones, and the others are added.

An `OperationFeature` also has `isNegated` (remove existing features with the same name), `isGlobal` (it refers to the operation's context as a whole, rather than to its affected nodes), and `isShortLived` (removed on the next update). Operations inject their features into the nodes they affect, or into the version (global features). Trace features added by the system have names starting with `$` (e.g. `$seg-out`).

### Chain Result

Running the operations on the backend (`GveApiService.runOperations`) gives a `CharChainResult`:

- `steps` (`ChainOperationContextStep[]`): one per executed operation, with its `operation`, `inputTag`, `outputTag`, and `result` (the text of the output version).
- `nodes` (`CharNode[]`): all the nodes of the chain.
- `versionNodeIds` (`{ [tag: string]: number[] }`): the IDs of the nodes of each version, in their order.
- `globalFeatures` (`{ [tag: string]: OperationFeature[] }`): the global features of each version. A version with a `version` feature is a _staged_ version, whose value is its name.
- `chainTags`, `chainDump`: all the version tags, and a textual dump of the chain.

### Text Ranges

A `BaseTextRange` is `at` (the ID of the first node) and `run` (the count of nodes), counted in the text order of the version it refers to. Its textual form (coordinates) is `AT` for a single node, or `ATxRUN`, like `12x3` (see `CharNodeTextSegmenter`). Users pick ranges in text views, and use them to set the range of an operation.

### Editors

The snapshot editor offers two alternative editors of the same snapshot, in two tabs, sharing the same data and the same rendition (shown below them): users can switch between them at any time.

- the **advanced** editor edits the operations one by one, in a form: the operation type, its range as node coordinates (picked in the text of its input version), its value, features, and sources. It can express everything, and inspect the result of each step.
- the **simple** editor edits all the operations at once, as text in the [simple editor DSL](#simple-editor-dsl), beside the text of their versions. Operations refer to text by searching it, like `replace "sample" with "test"`, rather than by node IDs: so they can be read and written quickly, and their versions are computed in the browser while typing.

A typical session with the simple editor:

1. enter the base text in the text pane, if there is none (setting a new base text removes all the operations).
2. write the operations in the operations pane. Completions (CTRL+Space) suggest what can follow: verbs, keywords, the words of the text the operation applies to, feature names and values (with their labels and SVG previews), sources, and groups; the status bar below the editor shows the same hints, to be inserted by clicking them. Hovering a token explains it.
3. place the caret on an operation: the text pane shows its input version, highlighting the text it refers to. So you can check each operation, or pick any other version to look at.
4. fix the problems reported in the editor (underlined, and counted in its status bar): e.g. text not found, or an ambiguous reference (more matches, the first one is used).
5. run the operations (in the text pane, or with `Alt+Shift+R`) to see their rendition.

Whenever its text is valid, the simple editor saves its operations into the snapshot being edited, so the advanced editor shows them too; and whenever the advanced editor changes the operations, the simple editor rewrites its text. Operations keep their identity (and whatever the DSL does not express) while they are edited as text.

## Requirements

- Angular Material with an M3 theme, and the Material Icons font.
- `provideHttpClient()`, for `GveApiService`.
- the API base URL in the `apiUrl` setting of `EnvService` (from `@myrmidon/ngx-tools`), e.g. via an `env.js` script setting `window.__env.apiUrl` (like `http://localhost:5239/api/`).
- for the simple editor, the [Monaco editor](https://microsoft.github.io/monaco-editor/) (`monaco-editor` 0.47, loaded via `@jean-merelis/ngx-monaco-editor`): serve the `min/vs` folder of `monaco-editor` as your app's `/vs`, e.g. with this asset in `angular.json`:

  ```json
  { "glob": "**/*", "input": "node_modules/monaco-editor/min/vs", "output": "vs" }
  ```

  To load Monaco from elsewhere, provide your own loader at the app level, which is then used instead of the default one:

  ```ts
  { provide: NGX_MONACO_LOADER_PROVIDER, useFactory: () => new DefaultMonacoLoader({ paths: { vs: '/my/vs' } }) }
  ```

## Components Map

```mermaid
flowchart LR
  snapshot_editor["snapshot editor"]
  snapshot_text_editor["snapshot text editor"]
  batch_ops_editor["batch ops editor"]
  base_text_view["base text view"]
  chain_op_editor["chain op editor"]
  chain_result_view["chain result view"]
  feature_set_editor["feature set editor"]
  snapshot_rendition["snapshot rendition"]
  api_service["api service"]
  op_source_editor["op source editor"]
  text_peephole["text peephole"]
  feature_set_view["feature set view"]
  steps_map["steps map"]
  base_text_editor["base text editor"]
  feature_editor["feature editor"]
  svg_value_view["svg value view"]
  searchable_select["searchable select"]
  segmented_text_view["segmented text view"]
  splitter["splitter"]
  editor_store["snapshot editor store"]
  simple_editor["simple editor"]
  simple_text_pane["simple text pane"]
  simple_ops_pane["simple operations pane"]

  snapshot_editor --> snapshot_text_editor
  snapshot_editor --> batch_ops_editor
  snapshot_editor --> base_text_view
  snapshot_editor --> chain_op_editor
  snapshot_editor --> chain_result_view
  snapshot_editor --> feature_set_editor
  snapshot_editor --> snapshot_rendition
  snapshot_editor --> splitter
  snapshot_editor --> editor_store
  snapshot_editor --> simple_editor
  simple_editor --> editor_store
  simple_editor --> splitter
  simple_editor --> simple_text_pane
  simple_editor --> simple_ops_pane
  simple_text_pane --> base_text_view
  editor_store --> api_service
  chain_op_editor --> feature_set_editor
  chain_op_editor --> op_source_editor
  chain_op_editor --> text_peephole
  chain_result_view --> base_text_view
  chain_result_view --> feature_set_view
  chain_result_view --> steps_map
  base_text_editor --> base_text_view
  base_text_editor --> feature_set_editor
  feature_set_editor --> feature_editor
  feature_editor --> svg_value_view
  feature_editor --> searchable_select
  base_text_view --> segmented_text_view
```

`snapshot rendition` is `gve-snapshot-rendition` from `@myrmidon/gve-snapshot-rendition`; `segmented text view` is `cadmus-segmented-text-view` from `@myrmidon/cadmus-text-segment`.

## Components

Legend: ▶️ input, 🔁 two-way model (`[(name)]`), 🔥 output.

### SnapshotEditorComponent

- 🔑 `SnapshotEditorComponent`
- 🚩 `gve-snapshot-editor`
- ▶️ input:
  - `batchOps` (`string`): preset text for the batch operations editor.
  - `noSave` (`boolean`): true to hide saving.
  - `debug` (`boolean`): debug mode for the rendition.
  - `noDecoration` (`boolean`): true not to decorate characters according to their trace features.
  - `featureDefs` (`FeatureDefinitions`): see [feature definitions](#feature-definitions).
  - `multiValuedFeatureIds` (`string[]`, default `['r_hints']`): multi-valued features.
  - `svgValueSize` (`SvgViewSize`, default 150x50), `svgValueViewMode` (`SvgViewMode`, default `contain`): see [value SVGs](#feature-value-svgs).
  - `sourceIds`, `sourceTypes` (`LabeledId[]`): closed lists for operation sources.
  - `renditionSettings` (`GveRenditionSettings`): the settings of the snapshot rendition (`gve-snapshot-rendition`).
  - `opListMaxHeight` (`string`, default `50vh`): max height of the operations list, which scrolls when longer; empty for no limit.
  - `textMaxHeight` (`string`, default `50vh`): max height of the base text view.
  - `height` (`string`, default `85vh`): the height of the editor, as a CSS value. The editor needs a definite height, which its panes fill.
  - `initialEditor` (`SnapshotEditorMode`: `simple` or `advanced`, default `advanced`): the editor shown first.
- 🔁 model:
  - `snapshot` (`Snapshot`): the snapshot to edit. It is set to the edited snapshot on save.
- 🔥 output:
  - `snapshotCancel`: the user closed the editor without saving.

The top-level editor. Its layout has:

- a **toolbar**, at the right of the editor tabs: maximize (or restore); in the simple editor, swap its text and operations panes (the choice is saved in the browser's local storage, under `SIMPLE_PANES_SWAPPED_KEY`); close, and save. While operations run, a thin progress bar runs along the top edge.
- two panes, separated by a [splitter](#splittercomponent) which resizes them (its size is saved in the browser's local storage):
  - the **editors**, each in its own tab. They are alternative ways of editing the same snapshot, so users can freely switch between them without losing data:
    - **simple** ([SimpleEditorComponent](#simpleeditorcomponent)): edits all the operations at once as text, beside the text of any of their versions.
    - **advanced**: edits the operations one by one in a form (see below).
  - the **rendition** of the snapshot (`gve-snapshot-rendition`), shared by the editors: whatever editor runs the operations, the rendition shows their result. It is never recreated when switching editors.

The editors share their data via a [SnapshotEditorStore](#services), provided by this component: so each snapshot editor has its own store.

The simple editor saves its operations into the store whenever they are valid (with _auto-run_ on, they are also run). When its text has errors, its operations are those of its last valid text: so, leaving the simple editor (switching tab), or saving, with errors in its text asks users whether to discard its changes since its last valid text, or to stay to fix them.

When **maximized**, the editor fills the whole browser window. It is shown in the browser's top layer (as a manual popover), so that it covers the page whatever its stacking contexts (e.g. a sticky page header with a higher `z-index`); dialogs, menus and tooltips still appear above it, as they are opened later in the top layer too. Where popovers are not supported, it just gets a fixed position.

The **advanced** editor has two tabs:

- **text**: the base text, shown by a [base text view](#basetextviewcomponent) (any selection there sets the range used for new operations), and edited in a dialog (`SnapshotTextEditorComponent`), which removes all the operations.
- **operations**: the list of operations, with buttons to edit, delete, run up to, duplicate, and move each; batch adding (`BatchOperationEditorComponent`); copying them as DSL or JSON. Editing an operation opens a `ChainOperationEditorComponent`. Running the operations calls the backend, showing the result in a `ChainResultViewComponent` and in the snapshot rendition. With _auto-run_ on, edits are previewed as they happen. Ranges picked in the result view can be applied to the edited operation.

Keyboard shortcuts (`GVE_SHORTCUTS`; ignored while a dialog is open): `Alt+Shift+N` adds an operation (only in the advanced editor, unless an operation is being edited), `Alt+Shift+R` runs all the operations (in the simple editor, only when its text has no errors).

### SnapshotTextEditorComponent

- 🔑 `SnapshotTextEditorComponent`
- 🚩 `gve-snapshot-text-editor`
- 🔁 model:
  - `text` (`CharNode[]`): the text, set to new base text nodes when the user saves the edited text (flagged when longer than 5000 characters).

Usable in a dialog, getting the text from `data.payload.text` and returning the new nodes when closing.

### BatchOperationEditorComponent

- 🔑 `BatchOperationEditorComponent`
- 🚩 `gve-batch-operation-editor`
- ▶️ input:
  - `preset` (`string`): the text to start with.
- 🔥 output:
  - `operationsChange` (`CharChainOperation[]`): the operations parsed (by the backend) from the DSL text.

Usable in a dialog (preset from `data.payload.preset`), returning the parsed operations.

### ChainOperationEditorComponent

- 🔑 `ChainOperationEditorComponent`
- 🚩 `gve-chain-operation-editor`
- ▶️ input:
  - `snapshot` (`Snapshot`): the snapshot of the operation.
  - `precedingText` (`CharNode[]`): the input text of the operation (the output of the preceding ones), for the at/run peephole; when not set, the base text is used.
  - `rangePatch` (`BaseTextRange`): when set, patches the operation's `at` and `run`.
  - `hidePreview` (`boolean`): hide the preview button.
  - `featureDefs`, `multiValuedFeatureIds`, `svgValueSize`, `svgValueViewMode`: as for the snapshot editor, passed down to feature editors.
  - `sourceIds`, `sourceTypes` (`LabeledId[]`): closed lists for sources.
  - `operationOrdinal`, `operationCount` (`number`): 1-based ordinal of the operation and count of operations, enabling previous/next navigation.
  - `peepholeWindowWidth` (`number`, default 15): characters in the peephole.
- 🔁 model:
  - `operation` (`CharChainOperation`): the operation; set to the edited one on save.
- 🔥 output:
  - `operationPreview` (`CharChainOperation`): a preview of the edited operation is requested (also debounced on edits, for auto-run).
  - `operationCancel`: editing was cancelled.
  - `operationOrdinalRequest` (`number`): the user asks to edit the operation with this 1-based ordinal.

Two tabs: _general_ (type, at/run with a peephole preview of the range, to/to-run, value, rank, group ID, input/output tags, features) and _sources_. Shortcuts: `Alt+Shift+F` adds a feature, `Alt+Shift+S` adds a source.

### OperationSourceEditorComponent

- 🔑 `OperationSourceEditorComponent`
- 🚩 `gve-operation-source-editor`
- ▶️ input:
  - `ids`, `types` (`LabeledId[]`): closed lists for source IDs and types; when not set, they are typed freely.
- 🔁 model:
  - `source` (`OperationSource`): the source (`id`, `type`, `rank`, `note`); set on save.
- 🔥 output:
  - `sourceCancel`: editing was cancelled.

### TextPeepholeComponent

- 🔑 `TextPeepholeComponent`
- 🚩 `gve-text-peephole`
- ▶️ input:
  - `text` (`CharNode[]`): the text.
  - `selectedRange` (`OpTextRange`): the range to show, centered in the window; `atAsIndex` true means that `at` is an index rather than an ID.
  - `windowWidth` (`number`, default 15): the max count of characters shown.
  - `emSize` (`number`, default 1): the size of characters.
  - `showIndex` (`boolean`): show indexes rather than IDs.

A window on a text, showing the selected range with its context; users scroll or drag it to slide the text, and double click to recenter it.

### ChainResultViewComponent

- 🔑 `ChainResultViewComponent`
- 🚩 `gve-chain-result-view`
- ▶️ input:
  - `result` (`CharChainResult`): the result to show.
  - `initialStepIndex` (`number`): the step to show when the result is set; negative values count from the end (-1 = last step).
  - `textMaxHeight` (`string`, default `45vh`): max height of the step's text; empty for no limit.
  - `disabledRangePick` (`boolean`, default true): true to hide the button picking the selected range.
- 🔥 output:
  - `stepPick` (`ChainOperationContextStep`): the user picked a step.
  - `rangePick` (`BaseTextRange`): the user picked the selected range (via its button).

The current step is picked by staged version, by tag, or from a [steps map](#stepsmapcomponent). Its output text is shown by a [base text view](#basetextviewcomponent), with characters having segment trace features (`$seg-out`, `$seg2-out`) in orange, together with the version's global features. Selecting a character shows its features and source version; selecting a range shows the features shared by all its characters. A warning flags steps whose input version does not exist at their point of the chain (`getUnknownInputStepIndexes`). The CSS variables `--gve-steps-map-max-height` (default `70vh`) and `--gve-steps-map-max-height-narrow` (`40vh`) limit the map's height.

### StepsMapComponent

- 🔑 `StepsMapComponent`
- 🚩 `gve-steps-map`
- ▶️ input:
  - `steps` (`ChainOperationContextStep[]`): the steps.
  - `textFontSize` (`string`, default `0.8em`): font size of the steps text.
- 🔁 model:
  - `selectedStep` (`ChainOperationContextStep`): the selected step; when steps are first set, the last one is selected.

### SimpleEditorComponent

- 🔑 `SimpleEditorComponent`
- 🚩 `gve-simple-editor`
- ▶️ input:
  - `featureDefs` (`FeatureDefinitions`), `multiValuedFeatureIds` (`string[]`), `sourceIds`, `sourceTypes` (`LabeledId[]`): as for the snapshot editor, used for completions and hovers.
  - `theme` (`SimpleOperationsTheme`, default `auto`): the theme of the operations pane.
  - `parseDebounce` (`number`, default 300): the time (ms) to wait after typing before converting the DSL text.
  - `swapped` (`boolean`): true to show the operations pane before the text pane (at the left, or on top when stacked).
- 🔥 output:
  - `baseTextSet` (`string`): the user set a new base text, which must replace the current one, removing all the operations.
  - `runRequest`: the user asked to run the operations. Any pending edit is emitted before (via `operationsChange`); while the DSL text has errors, the request is refused, telling users to fix them.
  - `operationsChange` (`CharChainOperation[]`): the DSL text was converted into valid operations, different from those of the store, which must replace them.

The simple editor of the [snapshot editor](#snapshoteditorcomponent), in its _simple_ tab. It works on the snapshot editor's `SnapshotEditorStore` (which must be provided by an ancestor), and has two panes separated by a [splitter](#splittercomponent), side by side, or stacked when the editor is narrower than 720px:

- the **text** pane ([SimpleTextPaneComponent](#simpletextpanecomponent)), showing any of the versions of the text.
- the **operations** pane ([SimpleOperationsPaneComponent](#simpleoperationspanecomponent)), where all the operations are written in the [simple editor DSL](#simple-editor-dsl).

With `swapped`, the operations pane comes first. The panes are just placed in reverse order by the splitter (see its `swapped` input), without being recreated: so the operations editor keeps its text, undo history, and line tags.

The DSL text is generated from the operations of the store, and converted back into operations when the user stops typing (see [Conversion](#conversion)). The conversion provides the diagnostics shown in the operations pane, and the versions of the text shown in the text pane, computed in the browser by a `TextVersionSimulator`: so they always follow the DSL text, without running the operations in the backend.

When the caret rests on the lines of an operation, the operations pane shows its position among all the operations (e.g. `2/5`), and the text pane shows the input version of that operation, highlighting the text it refers to (its target, and the destination of a move or swap). Users can still pick another version: highlights are shown only in the operation's input version.

Completions of references suggest the words of the input text of the operation being written: when it cannot be converted yet (e.g. while typing it), this is its explicit input version (`(vN)`), if any, else the output of the operation before it.

Whenever the edited text converts into **valid operations** different from those of the store, they are emitted (`operationsChange`), and the snapshot editor puts them into the store. The text is regenerated from the store only when its operations are changed by others (e.g. by the advanced editor, or a new snapshot): not when they are those emitted by this editor, so that the text stays as the user wrote it, with its comments and layout. While the text has errors, nothing is emitted: the store keeps the operations of the last valid text.

The edited operations keep the **IDs** of the operations they come from, and what the DSL cannot express (see [Conversion](#conversion)): the head line of each operation is tagged with its ID in the operations pane (see its _line tags_), and the tags follow the lines while editing. So, inserting or removing lines (or operations) before an operation does not change its ID; new operations get new IDs.

Two methods let the snapshot editor use the edited operations at any time:

- `flush()`: convert any pending edit at once (rather than waiting for the debounce), emitting its operations when valid; it returns true when the text is valid, so that the operations of the store correspond to it.
- `discard()`: discard the edits, regenerating the text from the operations of the store, i.e. those of the last valid text.

Changes affecting the state of the snapshot editor (a new base text, a run) are emitted rather than applied, so that the snapshot editor keeps all its state consistent.

### SimpleOperationsPaneComponent

- 🔑 `SimpleOperationsPaneComponent`
- 🚩 `gve-simple-operations-pane`
- ▶️ input:
  - `context` (`DslLanguageContext`): the data for completions and hovers: feature names, values, preset properties, value SVGs, and multi-valued features; source IDs and types; version tags; group IDs; and a function getting the input text of the operation at a line.
  - `diagnostics` (`DslDiagnostic[]`): the diagnostics to show as markers.
  - `theme` (`SimpleOperationsTheme`: `auto`, `light`, `dark`; default `auto`): `auto` follows the CSS `color-scheme` of the page (as set by M3 themes for dark mode), or else the system preference. Monaco themes are global, so all the editors in a page share the same theme.
  - `caretDebounce` (`number`, default 250): the time (ms) the caret must rest on a line before notifying it.
  - `lineTags` (`DslLineTag[]`: `line` and `id`): the tags of lines, replacing all the current ones whenever set (see below).
  - `operationIndex` (`number`, default -1): the index of the operation at the caret, or -1 when the caret is not on an operation.
  - `operationCount` (`number`, default 0): the count of the operations.
- 🔁 model:
  - `text` (`string`): the DSL text.
- 🔥 output:
  - `caretLineChange` (`number`): the caret moved to another line, and rested there (the latest move wins).

A Monaco code editor for the [simple editor DSL](#simple-editor-dsl), with:

- **syntax highlighting**, with a light and a dark theme (`GVE_DSL_THEMES`, defined by `GVE_DSL_THEME_DATA`). The dark theme has a bright caret, as the default one of Monaco's dark theme is hard to see.
- **completions** (CTRL+Space, or automatic while typing): at the start of a line, verbs, version tags, and the characters starting sources, features, groups, and comments; in operations, the keywords which can follow, and the words of the operation's input text for references (quoted when needed); in features, feature names (showing labels, inserting IDs, with the operator of their preset set policy), operators, and values (with their SVG previews); in sources, source IDs and types; in groups, the groups already used. Picking a suggestion followed by others (e.g. a verb or a feature name) suggests again.
- **hovers** describing verbs, keywords, tags, ranks, coordinates, features and their values (with SVG previews, on a white background so that they are visible in the dark theme too), and sources.
- **diagnostics**, shown as markers.
- a **status bar** with:
  - the caret position;
  - the counts of errors and warnings (click to go to the next problem);
  - the tokens which can follow the caret: click one to insert it (placeholders like `N` just tell what to type);
  - at its right end, the **zoom** of the text (a slider from 50% to 300%, `SIMPLE_OPERATIONS_MIN_ZOOM`-`SIMPLE_OPERATIONS_MAX_ZOOM`, with a reset button), which scales the font size (`SIMPLE_OPERATIONS_FONT_SIZE` at 100%), like the zoom of the text pane;
  - **supply logs** (`supplyLogs()`): adds a log feature to each operation without it (see [Logs](#logs)). The lines are inserted as a single edit, which can be undone (Ctrl+Z); line tags stay on their lines. Disabled without operations;
  - the **position of the operation at the caret** among all the operations, e.g. `2/5` for the second of 5 operations (`-/5` when the caret is not on an operation), from the `operationIndex` and `operationCount` inputs.

Monaco is loaded by `@jean-merelis/ngx-monaco-editor`, from `/vs` unless the app provides its own loader (see [Requirements](#requirements)). The pane registers the DSL in Monaco once (`registerGveDsl`), and gives each editor its own context (`setDslModelContext`). `getEditor()` and `getMonaco()` give access to the editor once ready; `goTo(line, column)` moves the caret.

**Line tags** attach IDs to lines (e.g. the IDs of the operations written there), and follow their lines while the text is edited, as Monaco decorations do: a tag moves with its line when lines are inserted or removed before it, and is dropped when its line is removed. The `lineTags` input sets them for the text being set; `addLineTags(tags)` adds tags to the current text; `getLineTags()` gets the current tags sorted by line (undefined until the editor is ready).

### SimpleTextPaneComponent

- 🔑 `SimpleTextPaneComponent`
- 🚩 `gve-simple-text-pane`
- ▶️ input:
  - `versions` (`SimpleTextVersion[]`: `tag` and `text` nodes): the versions, in their order; the first one is the base text. `getSimulatorVersions(simulator)` gets them from a `TextVersionSimulator`.
  - `highlights` (`TextSpan[]`): the spans of the version shown to highlight, e.g. those referenced by an operation. Whenever they change, the text scrolls to show the first one.
  - `highlightColors` (`string[]`, default `SIMPLE_TEXT_HIGHLIGHT_COLORS`): the fill colors of the highlighted spans, in their order (cycled): the first span is the target of an operation, the second the destination of a move or swap. On overlaps, the earlier span wins.
  - `hasOperations` (`boolean`): true when there are operations, which a new base text would remove.
  - `busy` (`boolean`): true while operations run.
  - `canRun` (`boolean`, default true): false to disable running.
- 🔁 model:
  - `tag` (`string`): the tag of the version shown. When undefined or not found, the first version is shown.
- 🔥 output:
  - `baseTextSet` (`string`): the user set a new base text (confirmed when there are operations, as they will be removed).
  - `runRequest`: the user asked to run the operations.
  - `selectionChange` (`SimpleTextSelection`): the user changed the selection: the `tag` of the version shown, the selected `nodes`, and their `span` in the text of that version.

The text pane of the simple editor: the text of a version in a [base text view](#basetextviewcomponent) (with all its features: selection, zoom, find, coordinates), whose status bar also has:

- the **version** selector, with buttons to step to the previous or next version.
- **new base text**: replaces the text with a text area, starting from the current base text, to set a new one (or cancel). When there is no base text, the text area is shown directly.
- **run**: runs the operations (a progress spinner replaces it while they run).

A hidden live region tells screen reader users how many references are highlighted.

### BaseTextViewComponent

- 🔑 `BaseTextViewComponent`
- 🚩 `gve-base-text-view`
- ▶️ input:
  - `text` (`CharNode[]`): the text.
  - `colorCallback` (`CharNodeColorFn`): returns the fill color of a character, or a falsy value for the default. For color names and hex colors, the text gets a contrasting color.
  - `borderColorCallback` (`CharNodeColorFn`): returns the border color of a character.
  - `hasLineNumber` (`boolean`): show line numbers.
  - `maxHeight` (`string`): max height (any CSS height) of the view, whose text scrolls when longer. When not set, the view grows with its text.
  - `settings` (`Partial<SegmentedTextSettings>`): display settings, overriding the defaults (`BASE_TEXT_VIEW_SETTINGS`: ID boxes shown, wrapping by word).
  - `ariaLabel` (`string`, default `text`): the accessible label of the text.
- 🔁 model:
  - `selectedIds` (`number[]`): the IDs of the selected nodes, in text order. Binding it selects them.
- 🔥 output:
  - `selectionChange` (`BaseTextSelection`): emitted for every selection made by the user, with the selected `nodes` and their `range` (both empty when the selection is cleared).
  - `charClick` (`BaseTextCharClick`): the user clicked a character (`node` and pointer `event`).

The view of a text as a sequence of selectable characters, each with its ID below it. It is an adapter of `SegmentedTextView` from `@myrmidon/cadmus-text-segment`, via `CharNodeTextSegmenter`: each character node is a segment (whose `payload` is the node, and whose `index` is its 0-based position in the text), and each line is a block (ending with its LF). Users can:

- select like in a text editor: click, drag, SHIFT+click; with the keyboard (when the text has focus): arrows (+SHIFT to extend), Home/End, CTRL+Home/End, CTRL+A, ESC to clear. CTRL+C copies the selected text.
- zoom (slider, or CTRL+wheel), and find text across characters (case-insensitive by default), going to each match.
- see the coordinates of the selection (`AT` or `ATxRUN`), or type them to select.
- copy the text or coordinates of the selection, toggle the display of indexes, and collect the IDs of the characters they double click (to copy them).

Content with the `baseTextToolbar` attribute is projected at the end of its toolbar, so that consumers can add their own controls. The `scrollToId(id)` method scrolls the text to show a character.

The selection is cleared whenever `text` changes (except for the first one, so that an initial `selectedIds` can be bound).

```html
<gve-base-text-view
  [text]="nodes()"
  [hasLineNumber]="true"
  maxHeight="50vh"
  [(selectedIds)]="selectedIds"
  (selectionChange)="range.set($event.range)"
/>
```

### BaseTextEditorComponent

- 🔑 `BaseTextEditorComponent`
- 🚩 `gve-base-text-editor`
- ▶️ input:
  - `text` (`string | CharNode[]`, required): the text; a string is converted into base text nodes.
  - `multiValuedFeatureIds`, `featValueSvgs`, `svgValueSize`, `svgValueViewMode`: passed down to feature editors.
- 🔥 output:
  - `textChange` (`CharNode[]`): the edited text: either a new text entered by the user (after confirmation), or the text with the features of a character changed.

Edits the base text as a whole, and the features of each character (stored under `v0`): selecting a single character in the text view edits its features.

### FeatureSetEditorComponent

- 🔑 `FeatureSetEditorComponent`
- 🚩 `gve-feature-set-editor`
- ▶️ input:
  - `isVar` (`boolean`, default true): true for operation features (with negation, global, short-lived).
  - `featNames` (`LabeledId[]`), `featValues` (`FeatureMap`), `featProps` (`FeaturePropMap`), `featValueSvgs` (`FeatureValueSvgMap`), `svgValueSize`, `svgValueViewMode`, `multiValuedFeatureIds`: see [feature definitions](#feature-definitions), passed down to the feature editor.
  - `filterThreshold` (`number`, default 5): the count of features from which a filter is shown (0 = always, -1 = never).
  - `batchMode` (`boolean`): when true, changes are published only with the _save_ button.
  - `addFeatureShortcut` (`string`): the label of a parent's shortcut for adding a feature, shown in the add button tooltip.
- 🔁 model:
  - `features` (`Feature[] | OperationFeature[]`): the features.
- 🔥 output:
  - `close`: the user closed the editor (batch mode).

Lists features sorted by name, letting users add, edit, delete them; features can be selected, copied to the clipboard, and pasted into any set according to their set policy (`mergePastedFeatures`).

### FeatureEditorComponent

- 🔑 `FeatureEditorComponent`
- 🚩 `gve-feature-editor`
- ▶️ input:
  - `isVar` (`boolean`): true for an operation feature.
  - `featNames`, `featValues`, `featProps`, `featValueSvgs`, `svgValueSize`, `svgValueViewMode`, `multiValuedFeatureIds`: see [feature definitions](#feature-definitions).
- 🔁 model:
  - `feature` (`Feature | OperationFeature`): the feature; set on accept.
- 🔥 output:
  - `featureCancel`: editing was cancelled.

Names and values come from closed lists when defined, else they are typed. Picking a name with preset properties applies them. Multi-valued features let users add several values to the same feature. Values with an SVG show its preview.

### FeatureSetViewComponent

- 🔑 `FeatureSetViewComponent`
- 🚩 `gve-feature-set-view`
- ▶️ input:
  - `features` (`Feature[] | OperationFeature[]`): the features.
  - `featNames`, `featValues`: to display labels rather than IDs.
  - `filterThreshold` (`number`, default 5): as for the feature set editor.

### SvgValueViewComponent

- 🔑 `SvgValueViewComponent`
- 🚩 `gve-svg-value-view`
- ▶️ input:
  - `svg` (`string`, required): the SVG code (see `svgToDataUri`); nothing is shown when empty or malformed.
  - `label` (`string`): the label of the value, for the alternative text and tooltip.
  - `size` (`SvgViewSize`, default 150x50), `viewMode` (`SvgViewMode`, default `contain`).
  - `pending` (`boolean`): true for a value picked but not yet added (dashed border).

### SplitterComponent

- 🔑 `SplitterComponent`
- 🚩 `gve-splitter`
- ▶️ input:
  - `direction` (`SplitterDirection`: `rows` or `columns`, default `rows`): `rows` stacks the panes vertically (the first on top), `columns` places them side by side (the first on the left).
  - `stackBelow` (`number`): when set and the direction is `columns`, the panes are stacked as rows whenever the splitter is narrower than this width in pixels.
  - `defaultSize` (`number`, default 50): the default size of the first pane, as a percentage.
  - `minSize` (`number`, default 10): the minimum size of each pane, as a percentage.
  - `storageKey` (`string`): when set, the size is saved in the browser's local storage under this key (prefixed with `gve-splitter:`), and restored from it.
  - `ariaLabel` (`string`, default `Resize panes`): the accessible label of the gutter.
  - `swapped` (`boolean`): true to show the panes in reverse order: the first pane at the right (or bottom), the second at the left (or top).
- 🔁 model:
  - `size` (`number`): the size of the first pane, as a percentage; undefined for the default.

A container with two panes, the projected elements with attributes `splitFirst` and `splitSecond`, separated by a gutter. It fills its container, so it must be given a definite size; each projected pane is stretched to fill its area, and can set its own overflow.

When `swapped`, the panes are placed in reverse order with CSS (their DOM order is unchanged, so they are not recreated, keeping their state). `size` is still the size of the first pane, while the gutter value (`aria-valuenow`) is the size of the pane shown before it; dragging and keys move the gutter on screen as usual.

The gutter can be dragged, or focused and moved with the keyboard: arrows move it by 2% (up/down for rows, left/right for columns), Page Up/Down by 10%, Home and End to its limits. Double-clicking it, or pressing Enter on it, restores the default size. It is an ARIA `separator` with its value.

```html
<gve-splitter direction="columns" [stackBelow]="700" storageKey="my-split">
  <div splitFirst>left</div>
  <div splitSecond>right</div>
</gve-splitter>
```

### SearchableSelectComponent

- 🔑 `SearchableSelectComponent`
- 🚩 `gve-searchable-select`
- ▶️ input:
  - `options` (`LabeledId[]`): the items.
  - `label` (`string`): the field label.
  - `filterPlaceholder` (`string`), `noOptionsText` (`string`): texts of the filter.
  - `required` (`boolean`): a value is required.

A `mat-select` with a sticky filter at the top of its panel. It is a form control (`ControlValueAccessor`), whose value is the `id` of the selected option.

## Feature Definitions

The `FeatureDefinitions` of the snapshot editor (`featureDefs`) and of the operation editor define the features available to users:

- `names` (`LabeledId[]`): the features, each with an `id` (the feature name) and a `label`.
- `values` (`FeatureMap`, a dictionary of `LabeledId[]` keyed by feature name): the allowed values of the features from closed sets.
- `props` (`FeaturePropMap`): preset properties (set policy, negation, etc.) applied when picking a feature, keyed by feature name.
- `valueSvgs` (`FeatureValueSvgMap`): the SVG codes corresponding to some values, keyed by `name:value`. See [value SVGs](#feature-value-svgs).

💡 Example: 2 features, _color_ (ID=`clr`) and _size_ (ID=`sz`). Size has unconstrained values, while color is limited to _red_ (ID=`r`), _green_ (ID=`g`), and _blue_ (ID=`b`):

```ts
{
  names: [
    { id: 'clr', label: 'color' },
    { id: 'sz', label: 'size' },
  ],
  values: {
    clr: [
      { id: 'r', label: 'red' },
      { id: 'g', label: 'green' },
      { id: 'b', label: 'blue' },
    ],
  },
}
```

### Feature Value SVGs

Some feature values may correspond to a visual, like the hints listed in feature `r_hints`. To let users see it while editing a feature, provide a `FeatureValueSvgMap`, where each key combines the feature name and value IDs separated by a colon, and the value is the SVG code:

```ts
{
  'r_hints:horizontal-stroke':
    '<g><line x1="0" y1="50" x2="300" y2="50" stroke="{{r_fore-color}}" stroke-width="5"/></g>',
}
```

The map is the `featValueSvgs` input of the feature editor, feature set editor, and base text editor; the operation editor and the snapshot editor get it from `valueSvgs` in their `featureDefs`. All these components also have these inputs, passed down to the feature editor:

- `svgValueSize` (`SvgViewSize`): `width` and `height` in pixels of the rectangle displaying the SVG. Default is 150x50.
- `svgValueViewMode` (`SvgViewMode`): `contain` (default) to get the maximum size possible while keeping proportions; `stretch` to fill the whole rectangle, whatever the proportions.

The feature editor shows the preview at the end of the feature's controls, whether the value was loaded, typed, or picked from a list:

- changes are debounced (300 ms), so that the preview does not flicker while typing.
- the optional prefix of closed values (e.g. `@2:`) is not part of the key.
- for a _multi-valued_ feature (`multiValuedFeatureIds`), there is a preview for each distinct value in the composite value. A value picked from the list but not yet added is shown last, with a dashed border.

As for the SVG code:

- it can be a full `svg`, whose `viewBox` (or numeric `width` and `height`) is used; or a fragment like `g`, which is drawn in the 300x100 design box of GVE hints, plus a margin.
- placeholders like `{{r_fore-color}}` are not resolved from the other features: in the preview they are replaced by the default color (black) in attributes, and by their name in text. To use other values, replace them in the code before passing it.
- it is displayed as an image (via `svgToDataUri`), so it can neither run scripts nor load external resources, nor interfere with the page. Should your app have a content security policy, it must allow `img-src data:`.
- nothing is shown for malformed code.

## Simple Editor DSL

The simple editor DSL is a line-based language for operations, designed to be written by hand: rather than by node IDs, operations refer to text by searching it in their input version, e.g. `replace "sample" with "test"`. It is converted into operations (and back) in the browser, by simulating the versions produced by the operations: each operation's references are resolved against its input text.

### Lines

Each line is one of these, according to its first non-whitespace character:

- blank, or `#` (comment): ignored.
- `$`: a **source** line.
- `-`: a **feature** of the operation above.
- `@`: the **group** of the operation above.
- anything else: an **operation** line.

Tokens are separated by whitespace (any amount). Indentation is free: by convention, feature and group lines are indented by 2 spaces.

### Strings

A `STRING` is a bare word without whitespace, or a quoted string: `"..."`, with escapes `\"` (quote), `\\` (backslash), `\n` (LF), `\t` (tab); CR is ignored. Quotes are required when the text:

- includes whitespace, quotes, or backslashes, or is empty (`""`).
- is a keyword (`annotate`, `add`, `replace`, `delete`, `move`, `swap`, `before`, `after`, `with`, `in`, `at`, `from`, `end`). Keywords are case-sensitive.
- is a number (which would be read as an ordinal, see below), or starts with `(`, `[`, or `^`.

### Operations

```txt
annotate [REF]
add STRING before|after REF
replace REF with STRING
delete REF
move REF before|after REF
swap REF with REF
```

- `annotate` without `REF` annotates the whole text (a global annotation).
- `add` refers to the character before or after which the text is added: the first character of its `REF` for `before`, the last one for `after`. So `add "." after "lines"` adds a dot after the `s` of `lines`. The same holds for the target of `move`.
- an add with an empty text is not allowed (the backend would skip it).

An operation line can be prefixed by **version tags**, and suffixed by a **rank**:

- `(vIN)`: the input version, when different from the default (the output of the previous operation), e.g. `(v2) annotate sample`. This is used for branching.
- `(vIN:vOUT)` or `(:vOUT)`: also an explicit output version, which is usually automatic.
- `^N` at the end of the line: the rank, e.g. `delete "," at 3 ^2`.

### References

A `REF` finds a span of the input text:

```txt
[ORDINAL] STRING [in [ORDINAL] STRING] [at|from LINE] [from end]
```

- `STRING` is the text to find. Search is case-sensitive, and finds overlapping matches too.
- `ORDINAL` (1-N) picks one of its occurrences, counting from the text start, or from its end with `from end`. A number is an ordinal only when followed by a string: `delete 12` deletes the text `12`, while `delete 2 "12"` deletes its second occurrence.
- `in STRING` finds the text inside a container text, which is found first. The container can have its own ordinal; the ordinal of the text counts inside the container.
- `at LINE` limits the search to a line (1-N), `from LINE` starts it from that line. With a container, the line and `from end` apply to the container search.
- qualifiers (`at`, `from`, `from end`) can be in any order.
- `[ATxRUN]` (node IDs) or `[@ATxRUN]` (0-based character indexes) are **coordinates** rather than a search; the run is optional (`[12]`, `[@0x4]`). Coordinates are used when a search cannot express the reference, e.g. for an annotation of nodes no longer present in its input.

For example, given this text:

```txt
This is a sample text,
used to provide some lines
and not meaningful at all,
counting four lines and a
half.
```

- `2 "and"` is the second `and`, in line 4.
- `1 "and" from end` is the same.
- `e in "sample"` is the last letter of `sample`.
- `"and" at 4` is the `and` in line 4.

A reference with more matches and no ordinal is resolved to the first one (the last one with `from end`), with a warning.

### Sources

A source line is `$ID:TYPE[:RANK][:NOTE]`, e.g. `$goethe:hand:1:A note about the source.`:

- `ID` and `TYPE` must be quoted when including `:` or whitespace.
- `RANK` is a number (0 = none).
- `NOTE` is the rest of the line. It must be quoted to preserve leading or trailing spaces or LF; a note starting with a number needs an explicit rank, e.g. `$a:b:0:12: x`.

Source lines apply to all the operations following them: consecutive source lines make a set of sources, which is replaced by the next source lines after an operation. A `$` alone clears the sources.

### Features and Groups

A feature line is `- [!][*]NAME[^][=|:=|==VALUE]`:

- `!` negated, `*` global (in any order); `^` short-lived.
- the operator is the set policy: `=` multiple, `:=` single, `==` single-first (see [Features](#features)).
- `VALUE` is a `STRING`; it can be omitted (empty value) with `=`, e.g. `- !color` to remove the `color` features.

A group line is `@GROUP`, e.g. `@my-group` (at most one per operation).

### Example

```txt
# A comment
$goethe:hand:1:A note about the source.

replace "sample" with "test"
  - color=red
  - *log="Replace \"sample\" with \"test\"."
  @my-group
add "." after "lines"
  - color=blue

$
delete "," at 3
  - color=blue
  - *version^="alpha"
```

### Logs

Operations often carry a log, i.e. a global feature `*log` with a single value (`- *log:="..."`) describing them. The **supply logs** function of the operations pane adds a log to each valid operation without it (`getDslLogInsertions`, `supplyDslLogs` in `dsl-logs.ts`). Its text is built from the operation line (`getDslLogText`): the literal texts of references and values are trimmed and wrapped in single quotes, the first letter is uppercase, and a final dot is added; version tags and rank are omitted. E.g.:

```txt
add "the " before "red"
  @my-group
  - r_fore-color=brown
```

becomes:

```txt
add "the " before "red"
  @my-group
  - *log:="Add 'the' before 'red'."
  - r_fore-color=brown
```

The log line is inserted as the first line after the operation line, except when that is a group line: then it comes after it. It is indented like the line following the operation, when this is a feature or group line of it. Operations with a `*log` feature (whatever its value), or with syntax errors, are skipped.

### Conversion

The DSL is converted into operations (`dslToOperations`), and operations into DSL (`operationsToDsl`), via the text version simulator (`TextVersionSimulator`). This executes the operations on the text in the browser, like the backend does, including the node IDs: base nodes keep their IDs, and each inserted character gets the next ID after the maximum, in order (one node per UTF-16 code unit, like in the backend). So, each reference is resolved in the input text of its operation, and converted into node IDs (`at`/`run`, `to`/`toRun`), without calling the backend.

Conversely, operations are written with the most readable references which unambiguously resolve to their coordinates (see `TextRefService.build`): e.g. `sample`, or `lines at 2` when `lines` occurs more than once, or `e in sample`; or coordinates, when the text cannot express them. An explicit output tag is written only when different from the automatic one.

Converting the DSL back, the original operations (`originals`, matched by position) keep their ID, and whatever the DSL does not express (e.g. `noTraceFeatures`), or expresses in an equivalent way (e.g. coordinates as indexes resolving to the same nodes). So, unchanged operations stay equal to their originals: converting operations into DSL and back gives the same operations.

Operations failing in the simulation are reported as errors, as they would make the backend fail: e.g. references not found, a move into the moved text, overlapping swaps, or an explicit output tag reusing an existing version (from another input), which would merge two texts. The simulation mirrors the backend from its version fixing the chain bugs found while developing the simple editor (see the CHANGELOG).

## Services

- `GveApiService`: the backend API (`apiUrl`). Each method returns an `Observable<ResultWrapper<T>>`, with either `result` or `error`:
  - `parseOperations(text)`: parse DSL text into operations.
  - `runOperations(text, operations)`: run the operations on the base text nodes, getting a `CharChainResult`.
  - `getTags(operations)`, `getDsl(operations)`, `getChain(text, operations)`: tags, DSL, and the chain graph of operations.
- `GveBaseTextService` (static): `stringToBaseChars(text)` builds base text nodes (IDs 1-N); `translateSpecialChar(c)` gets the label of a character.
- `CharNodeTextSegmenter`: the `TextSegmenter<CharNode>` used by the base text view. Statics: `nodesToBlocks(nodes, options?)` builds blocks from nodes (with optional `colorFn`, `textColorFn`, `borderColorFn`); `formatCoords(range)` and `parseCoords(text)` convert between ranges and coordinates (`x`, `×`, or `*` separate `AT` and `RUN`). Its coordinates are valid only for contiguous segments.
- `SnapshotEditorStore`: the state shared by the editors of a snapshot editor, which provides it (so it is not a singleton: inject it from the snapshot editor's descendants). It has:
  - `draft` (`SnapshotDraft`: `baseText` as nodes, and `operations`), bound to a snapshot source with `bindSnapshot(source)`, which rebuilds it whenever the source changes; and its `form`, invalid without base text.
  - `setBaseText(text)`, `setOperations(operations)`: set the draft parts, marking them as changed; `getSnapshot()` gets a copy of the draft as a snapshot.
  - `result` (the `CharChainResult` of the last run) and `busy`.
  - `run(text, operations, beforeResult?)`: run operations via the API. A new run cancels the one in progress, so that the latest data always win; non-fatal errors and unknown input versions are reported in a snackbar. Otherwise, the versions of the result are compared with those simulated in the browser (`compareSimulation`), which the simple editor relies on to resolve its text references: any difference is reported in a snackbar (and logged), as it means a bug in either. `cancelRun()` cancels it; `clearResult()` also clears the result.
  - `snapshotToDraft(snapshot)` is the function building a draft from a snapshot.
- `TextRefService`: converts between text references (`TextRef`: a text found by searching it, as in the [simple editor DSL](#references)) and spans of text (`TextSpan`: `index` and `length`). Its methods are pure, so it can also be used via `new TextRefService()`:
  - `resolve(text, ref)`: the `TextRefResolution`, with the `span` (and the `container` span, if any), or an `error`; plus a `warning` for an ambiguous reference resolved to its first match.
  - `build(text, span, options?)`: the most readable reference resolving exactly to the span with no ambiguity, i.e. the one with the lowest `getRefCost`. Candidates are the plain text, optionally at its line; the text with an ordinal, counting from the start or the end; and the text in a container expanded by whole words or single characters on each side (up to `maxContainerLength`, default 60). With an `anchor` (`start` or `end`), the span is the anchor character, and the reference can extend to the end or start of its word: so the anchor of an add after the last letter of `lines` is `lines`.
  - `findAll(text, needle)` (overlapping matches), `getLineStarts(text)`, `getLineAt(lineStarts, index)`.
  - `spanToCoords(ids, span)`, `coordsToSpan(ids, at, run)`: convert between spans and node coordinates in a version, given its node IDs.
- `GveGraphvizService`: `generateGraph(chain, tags?, rankdir?)` builds a Graphviz DOT graph of a chain (`GraphvizRankdir`, default `LR`).
- `SettingsService`: key/value settings, optionally persisted to local storage (`set`, `setFrom`, `contains`, `getKeys`, `remove`, `clear`).

## Utilities

- `GVE_SHORTCUTS`, `isGveShortcut(event, shortcut)`: the keyboard shortcuts of the editors (Alt+Shift+letter, matched by physical key).
- `compareSimulation(baseText, operations, versionNodeIds)`: the differences (`SimulationMismatch`: `tag`, with the `simulated` and `actual` node IDs, undefined for a missing version) between the versions produced by the backend and those simulated by a `TextVersionSimulator`; empty when they match.
- `BASE_TEXT_TAG` (`v0`), `getUnknownInputStepIndexes(steps)`: the indexes of the steps whose input version does not exist at their point of the chain.
- `mergePastedFeatures`, `featuresToClipboardText`, `parseClipboardFeatures`: copy and paste of features.
- `svgToDataUri(svg, viewMode, background?)`, `DEFAULT_SVG_VIEW_BOX`: SVG codes as data URIs, optionally with a background color filling the whole image.
- `getOperationsWithLineFeeds(operations)`: the indexes of the operations whose values have line feeds, which the backend DSL cannot represent.
- simple editor DSL (see [Simple Editor DSL](#simple-editor-dsl)):
  - `parseDsl(text)`: parse DSL text into a `DslDocument`: its `operations` (`DslOperation`, with their references still unresolved, and their `headLine` to `endLine` lines), the kind of each line (`lines`), and the syntax `diagnostics` (`DslDiagnostic`: `severity`, `message`, and `span` with 1-based line and columns). Each line is parsed independently, so an error does not affect the others. `getDslOperationAtLine(doc, line)` gets the index of the operation including a line.
  - `dslToOperations(doc, baseText, options?)`: convert a parsed document into operations, given the base text nodes. It returns the `operations`, the simulated `steps` (input and output tags, and the referenced spans of each operation), all the `diagnostics` (reference errors and warnings, execution errors), and the `simulator`. Options: `originals` (the operations to preserve, see [Conversion](#conversion)), `newId` (the ID generator of new operations), `refService`.
  - `operationsToDsl(baseText, operations, refService?)`: convert operations into DSL `text`, with the `lines` of each operation, and the `simulator`.
  - `TextVersionSimulator`: simulate the execution of operations on a base text (`new TextVersionSimulator(nodes)` or `fromString(text)`): `execute(operation)` runs an operation, returning its `SimulationStep` (tags, referenced spans, `error`, or `skipped` for an add without text); then `getIds(tag)`, `getText(tag)`, `tags`, `lastTag`, `getNextTag(tag)`, `resolveCoords(tag, at, run, asIndex)`.
  - language services (pure functions, without Monaco), given a `DslLanguageContext`: `getDslSuggestions(line, column, lineNumber, context)` gets the completions (`DslSuggestion`: `label`, `insertText` with an optional `$0` caret marker, `kind`, `detail`, `documentation`, `svg`, `retrigger`) of a line at the caret, with the text they replace, and the `hints` about what can follow; `getDslHover(line, column, context)` describes the token at a column; `getDslTextWords(text)` gets the distinct words of a text; `getDslGroupIds(text)` gets the groups used in a DSL text.
  - Monaco integration: `registerGveDsl(monaco)` registers the language (`GVE_DSL_LANGUAGE_ID`, with `GVE_DSL_MONARCH` tokens and `GVE_DSL_CONFIGURATION`), its themes, and its completion and hover providers, which get the context of each model from `setDslModelContext(model, contextFn)`; `toMarkers(diagnostics)` converts diagnostics into markers.
  - logs (see [Logs](#logs)): `getDslLogText(op)` gets the log text of a parsed operation; `hasDslLog(op)` tells whether it has a `*log` feature; `getDslLogInsertions(text, doc?)` gets the log lines to insert (`DslLineInsertion`: `afterLine`, `text`) into the operations without a log; `applyDslLineInsertions(text, insertions)` applies them; `supplyDslLogs(text)` does both, returning the new `text` and the `count` of logs added.
  - `tokenizeDslLine`, `unescapeDslString`, `formatDslString`, `escapeDslString`, `formatTextRef`, `formatDslCoords`, `formatDslFeature`, `formatDslSource`, `formatDslOperationHead`: the lower-level tokenizer and writer functions.

## Dependencies

- [@myrmidon/cadmus-text-segment](https://github.com/vedph/cadmus-bricks-shell-v3/tree/master/projects/myrmidon/cadmus-text-segment): the segmented text view.
- [@myrmidon/gve-snapshot-rendition](https://www.npmjs.com/package/@myrmidon/gve-snapshot-rendition): the snapshot rendition.
- [@myrmidon/ngx-tools, @myrmidon/ngx-mat-tools](https://github.com/vedph/ngx-tools).
- [gsap](https://gsap.com/) for animations; [nanoid](https://github.com/ai/nanoid) for IDs.
- [monaco-editor](https://microsoft.github.io/monaco-editor/) and [@jean-merelis/ngx-monaco-editor](https://github.com/jean-merelis/ngx-monaco-editor) for the operations pane of the simple editor.
