import { Component, computed, signal } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';

import { MatButton } from '@angular/material/button';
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
  BaseTextCharClick,
  BaseTextSelection,
  BaseTextViewComponent,
  CharNode,
  GveBaseTextService,
} from '@myrmidon/gve-core';

const SAMPLE_TEXT =
  'there was an old man with a beard\n' +
  'who cried: "It is just as I feared!\n' +
  'four larks and a wren,\n' +
  'two swans and a hen,\n' +
  'all built their nests in my beard!';

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);

@Component({
  selector: 'app-var-base-text-view-demo',
  imports: [
    FormField,
    MatButton,
    MatCard,
    MatCardContent,
    MatCardHeader,
    MatCardTitle,
    MatCheckbox,
    MatFormField,
    MatInput,
    MatLabel,
    BaseTextViewComponent,
  ],
  templateUrl: './base-text-view-demo.component.html',
  styleUrl: './base-text-view-demo.component.scss',
})
export class BaseTextViewDemoComponent {
  public readonly form = form(
    signal({
      text: SAMPLE_TEXT,
      lineNumbers: true,
      maxHeight: '',
      colorVowels: false,
    }),
  );

  public readonly selection = signal<BaseTextSelection | undefined>(undefined);
  public readonly lastClick = signal<CharNode | undefined>(undefined);
  public readonly selectedIds = signal<number[]>([]);

  public readonly nodes = computed<CharNode[]>(() => {
    const text = this.form.text().value();
    return text ? GveBaseTextService.stringToBaseChars(text) : [];
  });

  public readonly colorCallback = computed(() =>
    this.form.colorVowels().value()
      ? (node: CharNode) =>
          VOWELS.has(node.data.toLowerCase()) ? 'orange' : null
      : undefined,
  );

  public onSelectionChange(selection: BaseTextSelection): void {
    console.log('Selection:', selection);
    this.selection.set(selection);
  }

  public onCharClick(click: BaseTextCharClick): void {
    this.lastClick.set(click.node);
  }

  public selectFirstLine(): void {
    const ids: number[] = [];
    for (const node of this.nodes()) {
      if (node.data === '\n') {
        break;
      }
      ids.push(node.id);
    }
    this.selectedIds.set(ids);
  }
}
