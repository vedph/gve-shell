# Gve Core

📦 `@myrmidon/gve-core`

- [Gve Core](#gve-core)
  - [Concepts](#concepts)
    - [Snapshot and Base Text](#snapshot-and-base-text)
    - [Operations and Versions](#operations-and-versions)
    - [Features](#features)
    - [Chain Result](#chain-result)
    - [Text Ranges](#text-ranges)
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
    - [BaseTextViewComponent](#basetextviewcomponent)
    - [BaseTextEditorComponent](#basetexteditorcomponent)
    - [FeatureSetEditorComponent](#featureseteditorcomponent)
    - [FeatureEditorComponent](#featureeditorcomponent)
    - [FeatureSetViewComponent](#featuresetviewcomponent)
    - [SvgValueViewComponent](#svgvalueviewcomponent)
    - [SearchableSelectComponent](#searchableselectcomponent)
  - [Feature Definitions](#feature-definitions)
    - [Feature Value SVGs](#feature-value-svgs)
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

Operations can also be written in a textual DSL, which the backend parses (see the batch operation editor).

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

## Requirements

- Angular Material with an M3 theme, and the Material Icons font.
- `provideHttpClient()`, for `GveApiService`.
- the API base URL in the `apiUrl` setting of `EnvService` (from `@myrmidon/ngx-tools`), e.g. via an `env.js` script setting `window.__env.apiUrl` (like `http://localhost:5239/api/`).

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

  snapshot_editor --> snapshot_text_editor
  snapshot_editor --> batch_ops_editor
  snapshot_editor --> base_text_view
  snapshot_editor --> chain_op_editor
  snapshot_editor --> chain_result_view
  snapshot_editor --> feature_set_editor
  snapshot_editor --> snapshot_rendition
  snapshot_editor --> api_service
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
  - `opListMaxHeight` (`string`, default `50vh`): max height of the operations list, which scrolls when longer; empty for no limit.
  - `textMaxHeight` (`string`, default `50vh`): max height of the base text view.
- 🔁 model:
  - `snapshot` (`Snapshot`): the snapshot to edit. It is set to the edited snapshot on save.
- 🔥 output:
  - `snapshotCancel`: the user closed the editor without saving.

The top-level editor, with two tabs:

- **text**: the base text, shown by a [base text view](#basetextviewcomponent) (any selection there sets the range used for new operations), and edited in a dialog (`SnapshotTextEditorComponent`), which removes all the operations.
- **operations**: the list of operations, with buttons to edit, delete, run up to, duplicate, and move each; batch adding (`BatchOperationEditorComponent`); copying them as DSL or JSON. Editing an operation opens a `ChainOperationEditorComponent`. Running the operations calls the backend, showing the result in a `ChainResultViewComponent` and in the snapshot rendition. With _auto-run_ on, edits are previewed as they happen. Ranges picked in the result view can be applied to the edited operation.

Keyboard shortcuts (`GVE_SHORTCUTS`; ignored while a dialog is open): `Alt+Shift+N` adds an operation (unless one is being edited), `Alt+Shift+R` runs all the operations.

The snapshot model is built when required (`getSnapshot()`); the component directly handles only size and style, the base text, and the background image.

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

## Services

- `GveApiService`: the backend API (`apiUrl`). Each method returns an `Observable<ResultWrapper<T>>`, with either `result` or `error`:
  - `parseOperations(text)`: parse DSL text into operations.
  - `runOperations(text, operations)`: run the operations on the base text nodes, getting a `CharChainResult`.
  - `getTags(operations)`, `getDsl(operations)`, `getChain(text, operations)`: tags, DSL, and the chain graph of operations.
- `GveBaseTextService` (static): `stringToBaseChars(text)` builds base text nodes (IDs 1-N); `translateSpecialChar(c)` gets the label of a character.
- `CharNodeTextSegmenter`: the `TextSegmenter<CharNode>` used by the base text view. Statics: `nodesToBlocks(nodes, options?)` builds blocks from nodes (with optional `colorFn`, `textColorFn`, `borderColorFn`); `formatCoords(range)` and `parseCoords(text)` convert between ranges and coordinates (`x`, `×`, or `*` separate `AT` and `RUN`). Its coordinates are valid only for contiguous segments.
- `GveGraphvizService`: `generateGraph(chain, tags?, rankdir?)` builds a Graphviz DOT graph of a chain (`GraphvizRankdir`, default `LR`).
- `SettingsService`: key/value settings, optionally persisted to local storage (`set`, `setFrom`, `contains`, `getKeys`, `remove`, `clear`).

## Utilities

- `GVE_SHORTCUTS`, `isGveShortcut(event, shortcut)`: the keyboard shortcuts of the editors (Alt+Shift+letter, matched by physical key).
- `BASE_TEXT_TAG` (`v0`), `getUnknownInputStepIndexes(steps)`: the indexes of the steps whose input version does not exist at their point of the chain.
- `mergePastedFeatures`, `featuresToClipboardText`, `parseClipboardFeatures`: copy and paste of features.
- `svgToDataUri(svg, viewMode)`, `DEFAULT_SVG_VIEW_BOX`: SVG codes as data URIs.
- `getOperationsWithLineFeeds(operations)`: the indexes of the operations whose values have line feeds, which the DSL cannot represent.

## Dependencies

- [@myrmidon/cadmus-text-segment](https://github.com/vedph/cadmus-bricks-shell-v3/tree/master/projects/myrmidon/cadmus-text-segment): the segmented text view.
- [@myrmidon/gve-snapshot-rendition](https://www.npmjs.com/package/@myrmidon/gve-snapshot-rendition): the snapshot rendition.
- [@myrmidon/ngx-tools, @myrmidon/ngx-mat-tools](https://github.com/vedph/ngx-tools).
- [gsap](https://gsap.com/) for animations; [nanoid](https://github.com/ai/nanoid) for IDs.
