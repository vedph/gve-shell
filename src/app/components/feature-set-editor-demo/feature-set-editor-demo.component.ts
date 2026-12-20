import { JsonPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { form, FormField, min } from '@angular/forms/signals';

import {
  MatCard,
  MatCardContent,
  MatCardHeader,
  MatCardTitle,
} from '@angular/material/card';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';

import {
  Feature,
  FeatureMap,
  FeatureSetEditorComponent,
  FeatureValueSvgMap,
  LabeledId,
  SvgViewSize,
} from '@myrmidon/gve-core';

import { MOCK_HINT_SVGS, MOCK_HINT_VALUES } from '../../data/mock-hints';

@Component({
  selector: 'app-feature-set-editor-demo',
  imports: [
    JsonPipe,
    MatCard,
    MatCardContent,
    MatCardHeader,
    MatCardTitle,
    MatCheckbox,
    MatFormField,
    MatLabel,
    MatInput,
    FormField,
    FeatureSetEditorComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './feature-set-editor-demo.component.html',
  styleUrl: './feature-set-editor-demo.component.scss',
})
export class FeatureSetEditorDemoComponent {
  public readonly presets = form(
    signal({
      filterThreshold: 5 as number | null,
      hasSvgs: true,
      stretch: false,
      svgWidth: 150 as number | null,
      svgHeight: 50 as number | null,
    }),
    (path) => {
      min(path.filterThreshold, -1);
      min(path.svgWidth, 10);
      min(path.svgHeight, 10);
    },
  );

  public readonly featNames = signal<LabeledId[] | undefined>([
    {
      id: 'clr',
      label: 'color',
    },
    {
      id: 'clrs',
      label: 'colors',
    },
    {
      id: 'sz',
      label: 'size',
    },
    {
      id: 'r_hints',
      label: 'hints',
    },
  ]);
  public readonly featValues = signal<FeatureMap | undefined>({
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
    clrs: [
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
      {
        id: 'y',
        label: 'yellow',
      },
    ],
    r_hints: MOCK_HINT_VALUES,
  });
  public readonly featValueSvgs = computed<FeatureValueSvgMap | undefined>(
    () => (this.presets.hasSvgs().value() ? MOCK_HINT_SVGS : undefined),
  );
  public readonly svgValueSize = computed<SvgViewSize>(() => ({
    width: this.presets.svgWidth().value() || 150,
    height: this.presets.svgHeight().value() || 50,
  }));
  public readonly features = signal<Feature[]>([
    {
      name: 'clr',
      value: 'red',
      setPolicy: 0,
    },
    {
      name: 'r_hints',
      value: 'box snake',
      setPolicy: 0,
    },
  ]);
  public readonly multiValuedFeatureIds = signal<string[]>([
    'clrs',
    'r_hints',
  ]);

  public onFeaturesChange(features: Feature[]): void {
    this.features.set(features);
  }
}
