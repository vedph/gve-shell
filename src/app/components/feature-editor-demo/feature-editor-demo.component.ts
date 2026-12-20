import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { JsonPipe } from '@angular/common';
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
  FeatureEditorComponent,
  FeatureMap,
  FeatureValueSvgMap,
  LabeledId,
  SvgViewSize,
} from '@myrmidon/gve-core';

import { MOCK_HINT_SVGS, MOCK_HINT_VALUES } from '../../data/mock-hints';

@Component({
  selector: 'app-feature-editor-demo',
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
    FeatureEditorComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './feature-editor-demo.component.html',
  styleUrl: './feature-editor-demo.component.scss',
})
export class FeatureEditorDemoComponent {
  public readonly presets = form(
    signal({
      hasFeatNames: true,
      hasFeatValues: true,
      hasSvgs: true,
      stretch: false,
      svgWidth: 150 as number | null,
      svgHeight: 50 as number | null,
    }),
    (path) => {
      min(path.svgWidth, 10);
      min(path.svgHeight, 10);
    },
  );

  public readonly featNames = computed<LabeledId[] | undefined>(() =>
    this.presets.hasFeatNames().value()
      ? [
          {
            id: 'clr',
            label: 'color',
          },
          {
            id: 'sz',
            label: 'size',
          },
          {
            id: 'r_hints',
            label: 'hints',
          },
        ]
      : undefined,
  );
  public readonly featValues = computed<FeatureMap | undefined>(() =>
    this.presets.hasFeatValues().value()
      ? {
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
          r_hints: MOCK_HINT_VALUES,
        }
      : undefined,
  );
  public readonly featValueSvgs = computed<FeatureValueSvgMap | undefined>(
    () => (this.presets.hasSvgs().value() ? MOCK_HINT_SVGS : undefined),
  );
  public readonly svgValueSize = computed<SvgViewSize>(() => ({
    width: this.presets.svgWidth().value() || 150,
    height: this.presets.svgHeight().value() || 50,
  }));
  public readonly feature = signal<Feature | undefined>({
    name: 'r_hints',
    value: 'hamburger',
    setPolicy: 0,
  });

  public onFeatureChange(feature?: Feature): void {
    this.feature.set(feature);
  }
}
