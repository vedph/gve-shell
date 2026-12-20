# Gve Core

- 🚀 `npm i @myrmidon/gve-core`.

This library was generated with [Angular CLI](https://github.com/angular/angular-cli) version 17.0.0. All the components in this library are standalone, and since version 3 their properties and events are signal-based.

This is the core UI library for [GVE](https://vedph.github.io/gve-doc).

```plantuml
@startuml
[animation timeline]
[animation timeline set]
[animation tween]
[base text char]
[base text editor]
[base text view]
[chain op editor]
[chain result view]
[feature editor]
[feature set editor]
[feature set view]
[svg value view]
[ln heights editor]
[batch ops editor]
[snapshot text editor]
[op source editor]
[snapshot editor]
[steps map]

[feature set editor] --> [feature editor]
[feature editor] --> [svg value view]
[animation timeline] --> [animation tween]
[animation timeline set] --> [animation timeline]
[animation timeline set] --> [dialog service]
[base text view] --> [base text char]
[base text editor] --> [base text view]
[base text editor] --> [feature set editor]
[base text editor] --> [dialog service]
[chain op editor] --> [feature set editor]
[chain op editor] --> [op source editor]
[chain op editor] --> [settings service]
[chain op editor] --> [dialog service]
[chain result view] --> [base text view]
[chain result view] --> [feature set view]
[chain result view] --> [steps map]
[snapshot editor] --> [snapshot text editor]
[snapshot editor] --> [batch ops editor]
[snapshot editor] --> [animation timeline set]
[snapshot editor] --> [base text editor]
[snapshot editor] --> [chain op editor]
[snapshot editor] --> [chain result view]
[snapshot editor] --> [ln heights editor]
[snapshot editor] --> [snapshot view]
[snapshot editor] --> [dialog service]
[snapshot editor] --> [api service]
@enduml
```

## Snapshot Editor

The snapshot editor is the top-level component in the library and orchestrates the behavior of all the components included in it.

As for **feature definitions**, the `FeatureDefinitions` interface can be provided with this model:

- `names` (`LabeledId[]`): list of features, each having an ID and a label:
  - `id` (string)
  - `label` (string)
- `values` (`FeatureMap`, a dictionary of `LabeledId[]` keyed by feature name): used for features from closed sets, it lists the possible values for each feature name. In this dictionary, the key is the feature name, and the value is an array of labeled IDs representing the allowed values for that feature.
- `props` (`FeaturePropMap`): the preset properties (set policy, negation, etc.) applied when picking a feature, keyed by feature name.
- `valueSvgs` (`FeatureValueSvgMap`): the SVG codes corresponding to some values, keyed by `name:value`. See [value SVGs](#feature-value-svgs).

💡 Example: in this example we have 2 features, _color_ (ID=`clr`) and _size_ (ID=`sz`). The _size_ feature has unconstrained values, while the _color_ feature is limited to _red_ (ID=`r`), _green_ (ID=`g`), and _blue_ (ID=`b`):

```ts
{
  names: [
    {
      id: 'clr',
      label: 'color',
    },
    {
      id: 'sz',
      label: 'size',
    },
  ],
  values: {
    clr: [
      {
        id: 'r',
        label: 'red',
      },
      {
        id: 'g',
        label: 'green',
      },
      {
        id: 'b',
        label: 'blue',
      },
    ],
  }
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

### Snapshot Data

The only data directly handled by the component are:

- size and style;
- base text and related data;
- background image.

Operations and timelines are handled by other children components. The snapshot model is built dynamically when required (via `getSnapshot`), and it is displayed by a snapshot view.

## Dependencies

- [@myrmidon/ngx-tools, @myrmidon/ngx-mat-tools](https://github.com/vedph/ngx-tools)
- [gsap](https://gsap.com/) for animations.
