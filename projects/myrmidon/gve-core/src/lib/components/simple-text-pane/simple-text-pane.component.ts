import {
  afterRenderEffect,
  Component,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTooltip } from '@angular/material/tooltip';

import { take } from 'rxjs';

import { DialogService } from '@myrmidon/ngx-mat-tools';

import { CharNode } from '../../models';
import { TextSpan } from '../../services/text-ref.service';
import { GveBaseTextService } from '../../services/gve-base-text.service';
import { TextVersionSimulator } from '../../dsl/text-version-simulator';
import {
  BaseTextSelection,
  BaseTextViewComponent,
} from '../base-text-view/base-text-view.component';
import { CharNodeColorFn } from '../../services/char-node-text-segmenter';

/**
 * A version of the text shown by a simple text pane.
 */
export interface SimpleTextVersion {
  /**
   * The version tag (e.g. `v0` for the base text).
   */
  tag: string;
  /**
   * The text of the version.
   */
  text: CharNode[];
}

/**
 * A selection in a simple text pane, in the coordinates of the version
 * being shown.
 */
export interface SimpleTextSelection {
  /**
   * The tag of the version shown.
   */
  tag: string;
  /**
   * The selected span of the version's text, or undefined when the selection
   * was cleared.
   */
  span?: TextSpan;
  /**
   * The selected nodes, in their text order.
   */
  nodes: CharNode[];
}

/**
 * The default colors of the highlighted spans: the first span gets the first
 * color, the second span the second one, and so on, cycling. Each span of an
 * operation is a reference: the first is its target, the second (for move and
 * swap) is its destination.
 */
export const SIMPLE_TEXT_HIGHLIGHT_COLORS: readonly string[] = Object.freeze([
  '#ffd54f',
  '#80deea',
  '#ce93d8',
]);

/**
 * Get the versions of a simulator, in its tag order (the backend's order),
 * as text nodes for a simple text pane.
 * @param simulator The simulator.
 * @returns The versions.
 */
export function getSimulatorVersions(
  simulator: TextVersionSimulator,
): SimpleTextVersion[] {
  return simulator.tags.map((tag) => ({
    tag,
    text: (simulator.getIds(tag) || []).map((id, index) => {
      const data = simulator.getChar(id) ?? '';
      return {
        id,
        index,
        data,
        label: GveBaseTextService.translateSpecialChar(data),
      };
    }),
  }));
}

/**
 * 🔑 `gve-simple-text-pane`
 *
 * The text pane of the simple snapshot editor: it shows the text of any of
 * the versions produced by the operations of a snapshot, highlighting the
 * spans referenced by an operation, with a status bar to pick the version,
 * zoom, set a new base text, and run the operations.
 *
 * When there is no base text, or when the user asks for a new one, a text
 * area replaces the text. Setting a new base text when there are operations
 * removes them all, so users are asked to confirm; the component just emits
 * `baseTextSet`, leaving it to its consumer to replace the base text and
 * remove the operations.
 *
 * - ▶️ `versions` (`SimpleTextVersion[]`): the versions, in their order. The
 *   first one is the base text.
 * - 🔁 `tag` (`string`): the tag of the version shown; when undefined or
 *   not found, the first version is shown.
 * - ▶️ `highlights` (`TextSpan[]`): the spans of the version shown to
 *   highlight. The view scrolls to show the first one whenever they change.
 * - ▶️ `highlightColors` (`string[]`): the colors of the highlighted spans,
 *   cycled (default `SIMPLE_TEXT_HIGHLIGHT_COLORS`).
 * - ▶️ `hasOperations` (`boolean`): true when there are operations, which
 *   setting a new base text would remove.
 * - ▶️ `busy` (`boolean`): true while operations are being run.
 * - ▶️ `canRun` (`boolean`): false to disable the run button (default true).
 * - 🔥 `baseTextSet` (`string`): emitted when the user sets a new base
 *   text (confirmed if there are operations).
 * - 🔥 `runRequest`: emitted when the user asks to run the operations.
 * - 🔥 `selectionChange` (`SimpleTextSelection`): emitted when the user
 *   changes the selection in the text.
 */
@Component({
  selector: 'gve-simple-text-pane',
  imports: [
    FormField,
    MatButton,
    MatFormField,
    MatIcon,
    MatIconButton,
    MatInput,
    MatLabel,
    MatOption,
    MatProgressSpinner,
    MatSelect,
    MatTooltip,
    BaseTextViewComponent,
  ],
  templateUrl: './simple-text-pane.component.html',
  styleUrl: './simple-text-pane.component.css',
})
export class SimpleTextPaneComponent {
  private readonly _dialogService = inject(DialogService);
  private readonly _view = viewChild(BaseTextViewComponent);

  /**
   * The versions, in their order. The first one is the base text.
   */
  public readonly versions = input<readonly SimpleTextVersion[]>([]);

  /**
   * The tag of the version shown. When undefined or not found, the first
   * version is shown.
   */
  public readonly tag = model<string | undefined>();

  /**
   * The spans of the version shown to highlight.
   */
  public readonly highlights = input<readonly TextSpan[]>([]);

  /**
   * The colors of the highlighted spans, cycled.
   */
  public readonly highlightColors = input<readonly string[]>(
    SIMPLE_TEXT_HIGHLIGHT_COLORS,
  );

  /**
   * True when there are operations, which setting a new base text would
   * remove.
   */
  public readonly hasOperations = input<boolean>(false);

  /**
   * True while operations are being run.
   */
  public readonly busy = input<boolean>(false);

  /**
   * False to disable the run button.
   */
  public readonly canRun = input<boolean>(true);

  /**
   * Emitted when the user sets a new base text.
   */
  public readonly baseTextSet = output<string>();

  /**
   * Emitted when the user asks to run the operations.
   */
  public readonly runRequest = output<void>();

  /**
   * Emitted when the user changes the selection in the text.
   */
  public readonly selectionChange = output<SimpleTextSelection>();

  /**
   * True while the user is entering a new base text replacing the current
   * one.
   */
  public readonly editing = signal<boolean>(false);

  /**
   * The form of the new base text.
   */
  public readonly textForm = form(signal({ text: '' }));

  /**
   * True when there is a base text.
   */
  public readonly hasText = computed(
    () => (this.versions()[0]?.text.length ?? 0) > 0,
  );

  /**
   * The version shown.
   */
  public readonly current = computed<SimpleTextVersion | undefined>(() => {
    const versions = this.versions();
    const tag = this.tag();
    return versions.find((v) => v.tag === tag) ?? versions[0];
  });

  /**
   * The index of the version shown in the versions.
   */
  public readonly currentIndex = computed(() => {
    const current = this.current();
    return current ? this.versions().indexOf(current) : -1;
  });

  /**
   * The color of each highlighted node of the version shown, by node ID.
   */
  public readonly highlightMap = computed(() => {
    const map = new Map<number, string>();
    const text = this.current()?.text ?? [];
    const colors = this.highlightColors();
    this.highlights().forEach((span, i) => {
      const color = colors.length ? colors[i % colors.length] : '#ffd54f';
      const end = Math.min(text.length, span.index + span.length);
      for (let j = Math.max(0, span.index); j < end; j++) {
        // an earlier span wins on overlaps
        if (!map.has(text[j].id)) {
          map.set(text[j].id, color);
        }
      }
    });
    return map;
  });

  /**
   * The color function of the text view, coloring highlighted nodes.
   */
  public readonly colorFn = computed<CharNodeColorFn | undefined>(() => {
    const map = this.highlightMap();
    return map.size ? (node: CharNode) => map.get(node.id) : undefined;
  });

  /**
   * The summary of the highlights, for screen readers.
   */
  public readonly highlightSummary = computed(() => {
    const count = this.highlights().length;
    const tag = this.current()?.tag;
    if (!tag || !count) {
      return '';
    }
    return `version ${tag}: ${count} reference${count > 1 ? 's' : ''} ` +
      'highlighted';
  });

  // the ID of the first highlighted node, to scroll to
  private readonly _firstHighlightId = computed(() => {
    const span = this.highlights()[0];
    return span ? this.current()?.text[span.index]?.id : undefined;
  });

  constructor() {
    // scroll to the first highlighted node once rendered
    afterRenderEffect(() => {
      const id = this._firstHighlightId();
      const view = this._view();
      if (id !== undefined && view) {
        untracked(() => view.scrollToId(id));
      }
    });
  }

  /**
   * Show the version with the specified tag.
   */
  public selectTag(tag: string): void {
    this.tag.set(tag);
  }

  /**
   * Show the previous (-1) or next (1) version.
   */
  public step(delta: -1 | 1): void {
    const versions = this.versions();
    const i = this.currentIndex() + delta;
    if (i >= 0 && i < versions.length) {
      this.tag.set(versions[i].tag);
    }
  }

  /**
   * Start entering a new base text, starting from the current one.
   */
  public newText(): void {
    const base = this.versions()[0]?.text ?? [];
    this.textForm.text().value.set(base.map((n) => n.data).join(''));
    this.editing.set(true);
  }

  /**
   * Cancel entering a new base text.
   */
  public cancelText(): void {
    this.editing.set(false);
  }

  /**
   * Set the entered base text, if any, after confirmation when this would
   * remove operations.
   */
  public setText(): void {
    const text = this.textForm.text().value();
    if (!text) {
      return;
    }
    if (!this.hasOperations()) {
      this.emitText(text);
      return;
    }
    this._dialogService
      .confirm(
        'Confirm',
        'Setting a new base text removes all the operations. Continue?',
      )
      .pipe(take(1))
      .subscribe((yes: boolean) => {
        if (yes) {
          this.emitText(text);
        }
      });
  }

  private emitText(text: string): void {
    this.editing.set(false);
    this.baseTextSet.emit(text);
  }

  /**
   * Request running the operations.
   */
  public run(): void {
    if (!this.busy() && this.canRun()) {
      this.runRequest.emit();
    }
  }

  public onSelectionChange(selection: BaseTextSelection): void {
    const current = this.current();
    if (!current) {
      return;
    }
    const first = selection.nodes[0];
    const index = first
      ? current.text.findIndex((n) => n.id === first.id)
      : -1;
    this.selectionChange.emit({
      tag: current.tag,
      nodes: selection.nodes,
      span:
        index > -1 ? { index, length: selection.nodes.length } : undefined,
    });
  }
}
