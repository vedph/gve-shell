import { JsonPipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';

import { form, FormField } from '@angular/forms/signals';
import {
  MatCard,
  MatCardContent,
  MatCardHeader,
  MatCardTitle,
} from '@angular/material/card';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import {
  MatExpansionPanel,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle,
} from '@angular/material/expansion';

import {
  FeatureDefinitions,
  FeatureSetPolicy,
  LabeledId,
  Snapshot,
  SnapshotEditorComponent,
  SnapshotEditorMode,
} from '@myrmidon/gve-core';
import {
  DEFAULT_SETTINGS,
  GveRenditionSettings,
} from '@myrmidon/gve-snapshot-rendition';

import { AssetService } from '../../services/asset.service';

@Component({
  selector: 'app-snapshot-editor-demo',
  imports: [
    JsonPipe,
    MatCard,
    MatCardContent,
    MatCardHeader,
    MatCardTitle,
    MatCheckbox,
    MatRadioButton,
    MatRadioGroup,
    MatExpansionPanel,
    MatExpansionPanelHeader,
    MatExpansionPanelTitle,
    FormField,
    SnapshotEditorComponent,
  ],
  templateUrl: './snapshot-editor-demo.component.html',
  styleUrl: './snapshot-editor-demo.component.scss',
})
export class SnapshotEditorDemoComponent implements OnInit {
  public readonly snapshot = signal<Snapshot | undefined>(undefined);
  public readonly settings = signal<GveRenditionSettings>(DEFAULT_SETTINGS);
  public readonly sourceIds = signal<LabeledId[] | undefined>([
    { id: 'goethe', label: 'Goethe' },
    { id: 'schiller', label: 'Schiller' },
  ]);
  public readonly sourceTypes = signal<LabeledId[] | undefined>([
    { id: 'hand', label: 'hand' },
  ]);
  private readonly _baseFeatureDefs: FeatureDefinitions = {
    names: [
      {
        id: 'r_char-offsets',
        label: 'char offsets',
      },
      {
        id: 'r_char-offset',
        label: 'char offset',
      },
      {
        id: 'r_font-family',
        label: 'font family',
      },
      {
        id: 'r_font-size',
        label: 'font size',
      },
      {
        id: 'r_fore-color',
        label: 'foreground color',
      },
      {
        id: 'r_back-color',
        label: 'background color',
      },
      {
        id: 'r_italic',
        label: 'italic',
      },
      {
        id: 'r_bold',
        label: 'bold',
      },
      {
        id: 'r_underline',
        label: 'underline',
      },
      {
        id: 'r_overline',
        label: 'overline',
      },
      {
        id: 'r_strike',
        label: 'strikethrough',
      },
      {
        id: 'r_text-line-style',
        label: 'text line style',
      },
      {
        id: 'r_text-line-color',
        label: 'text line color',
      },
      {
        id: 'r_rotate',
        label: 'rotation',
      },
      {
        id: 'r_hints',
        label: 'hints',
      },
      {
        id: 'r_hint-vars',
        label: 'hint variables',
      },
      {
        id: 'r_t-position',
        label: 'position',
      },
      {
        id: 'r_t-offset-x',
        label: 'X offset',
      },
      {
        id: 'r_t-offset-y',
        label: 'Y offset',
      },
      {
        id: 'r_t-solid',
        label: 'solid',
      },
      {
        id: 'r_t-displaced-span',
        label: 'displaced text span',
      },
      {
        id: 'r_t-label',
        label: 'overridden text label',
      },
      {
        id: 'r_h-position',
        label: 'hint position',
      },
      {
        id: 'r_h-offset-x',
        label: 'hint X offset',
      },
      {
        id: 'r_h-offset-y',
        label: 'hint Y offset',
      },
      {
        id: 'r_h-scale-x',
        label: 'hint X scale',
      },
      {
        id: 'r_h-scale-y',
        label: 'hint Y scale',
      },
      {
        id: 'r_h-rotation',
        label: 'hint rotation',
      },
      {
        id: 'r_h-solid',
        label: 'solid hint',
      },
      {
        id: 'r_h-displaced-span',
        label: 'displaced hint span',
      },
      {
        id: 'epigram-nr',
        label: 'epigram number',
      },
      {
        id: 'page-nr',
        label: 'page number',
      },
      {
        id: 'page-beg',
        label: 'page beginning',
      },
      {
        id: 'reason',
        label: 'reason',
      },
      {
        id: 'immediate',
        label: 'immediate',
      },
      {
        id: 'comment',
        label: 'editorial comment',
      },
      {
        id: 'log',
        label: 'log',
      },
      {
        id: 'note',
        label: 'note',
      },
      {
        id: 'parallel',
        label: 'parallel version',
      },
      {
        id: 'version',
        label: 'stage name',
      },
    ],
    props: {
      log: {
        setPolicy: FeatureSetPolicy.single,
        isGlobal: true,
      },
      version: {
        setPolicy: FeatureSetPolicy.single,
        isGlobal: true,
        isShortLived: true,
      },
    },
    values: {
      'page-beg': [{ id: '1', label: '1' }],
      'r_fore-color': [
        { id: 'black', label: 'black' },
        { id: 'dark-brown', label: 'dark brown' },
        { id: 'orange', label: 'orange' },
        { id: 'light-orange', label: 'light orange' },
        { id: 'red', label: 'red' },
      ],
      'r_back-color': [
        { id: 'black', label: 'black' },
        { id: 'dark-brown', label: 'dark brown' },
        { id: 'orange', label: 'orange' },
        { id: 'light-orange', label: 'light orange' },
        { id: 'red', label: 'red' },
      ],
      r_hints: [
        { id: 'diagonal-stroke-down', label: 'diagonal stroke down' },
        { id: 'diagonal-stroke-up', label: 'diagonal stroke up' },
        { id: 'cross-stroke', label: 'cross stroke' },
        { id: 'horizontal-stroke', label: 'horizontal stroke' },
        { id: 'vertical-stroke', label: 'vertical stroke' },
        { id: 'line-bottom', label: 'line bottom' },
        { id: 'line-bottom-dotted', label: 'line bottom dotted' },
        { id: 'line-top', label: 'line top' },
        { id: 'line-top-dotted', label: 'line top dotted' },
        { id: 'line-left', label: 'line left' },
        { id: 'line-right', label: 'line right' },
        { id: 'hamburger', label: 'hamburger' },
        { id: 'hotdog', label: 'hotdog' },
        { id: 'box', label: 'box' },
        { id: 'note', label: 'note' },
        { id: 'note-interlinear-above', label: 'note interlinear above' },
        { id: 'note-underline', label: 'note underline' },
        { id: 'half-psi', label: 'half psi' },
        { id: 'i-dot', label: 'i dot' },
        { id: 'umlaut', label: 'umlaut' },
        { id: 'snake', label: 'snake' },
        { id: 'snake-e', label: 'snake (east)' },
        { id: 'snake-callout', label: 'snake callout' },
      ],
      r_italic: [
        { id: '1', label: 'italic on' },
        { id: '0', label: 'italic off' },
      ],
      r_bold: [
        { id: '1', label: 'bold on' },
        { id: '0', label: 'bold off' },
      ],
      'r_text-line-style': [
        { id: 'solid', label: 'solid' },
        { id: 'dotted', label: 'dotted' },
        { id: 'dashed', label: 'dashed' },
        { id: 'wavy', label: 'wavy' },
      ],
      'r_text-line-color': [
        { id: 'black', label: 'black' },
        { id: 'dark-brown', label: 'dark brown' },
        { id: 'orange', label: 'orange' },
        { id: 'light-orange', label: 'light orange' },
        { id: 'red', label: 'red' },
      ],
      'r_t-position': [
        { id: 'nw', label: 'north-west' },
        { id: 'n', label: 'north' },
        { id: 'ne', label: 'north-east' },
        { id: 'e', label: 'east' },
        { id: 'se', label: 'south-east' },
        { id: 's', label: 'south' },
        { id: 'sw', label: 'south-west' },
        { id: 'w', label: 'west' },
        { id: 'inw', label: 'inner north-west' },
        { id: 'ine', label: 'inner north-east' },
        { id: 'ise', label: 'inner south-east' },
        { id: 'isw', label: 'inner south-west' },
        { id: 'o', label: 'origin' },
      ],
      'r_t-solid': [{ id: '1', label: 'solid on' }],
      'r_h-position': [
        { id: 'nw', label: 'north-west' },
        { id: 'n', label: 'north' },
        { id: 'ne', label: 'north-east' },
        { id: 'e', label: 'east' },
        { id: 'se', label: 'south-east' },
        { id: 's', label: 'south' },
        { id: 'sw', label: 'south-west' },
        { id: 'w', label: 'west' },
        { id: 'inw', label: 'inner north-west' },
        { id: 'ine', label: 'inner north-east' },
        { id: 'ise', label: 'inner south-east' },
        { id: 'isw', label: 'inner south-west' },
        { id: 'o', label: 'origin' },
      ],
      'r_h-solid': [{ id: '1', label: 'solid on' }],
      reason: [
        { id: 'confirmation', label: 'confirmation' },
        { id: 'revert', label: 'revert change' },
        { id: 'metrical', label: 'metrical' },
      ],
      immediate: [{ id: '1', label: '1' }],
      parallel: [{ id: '1', label: '1' }],
    },
  };
  /**
   * The feature definitions, including the SVG codes of the hints got from
   * the rendition settings, so that editor and rendition use the same hints.
   */
  public readonly featureDefs = computed<FeatureDefinitions>(() => ({
    ...this._baseFeatureDefs,
    valueSvgs: Object.fromEntries(
      Object.entries(this.settings().hints).map(([id, hint]) => [
        `r_hints:${id}`,
        hint.svg,
      ]),
    ),
  }));

  public readonly options = form(
    signal<{ debug: boolean; initialEditor: SnapshotEditorMode }>({
      debug: true,
      initialEditor: 'simple',
    }),
  );

  private readonly _asset = inject(AssetService);

  public ngOnInit(): void {
    // load settings
    this._asset
      .loadObject<GveRenditionSettings>('rendition-settings')
      .subscribe((settings) => {
        this.settings.set(settings);
      });
    // load snapshot data
    this._asset.loadObject<Snapshot>('h5-48').subscribe((snapshot) => {
      this.snapshot.set(snapshot);
    });
  }

  public onSnapshotChange(snapshot: Snapshot): void {
    this.snapshot.set(snapshot);
    console.log('Snapshot change:', snapshot);
  }
}
