import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';

import { ColorNameService, ColorToContrastPipe } from '@myrmidon/ngx-tools';
import {
  SegmentedTextSettings,
  SegmentedTextView,
  TextSegmentClick,
  TextSegmentFindOptions,
  TextSegmentSelection,
} from '@myrmidon/cadmus-text-segment';

import { BaseTextRange, CharNode } from '../../models';
import {
  CharNodeColorFn,
  CharNodeTextSegmenter,
} from '../../services/char-node-text-segmenter';

/**
 * A selection in a base text view.
 */
export interface BaseTextSelection {
  /**
   * The selected nodes, in their text order. Empty when the selection
   * was cleared.
   */
  nodes: CharNode[];
  /**
   * The range of the selected nodes, if any.
   */
  range?: BaseTextRange;
}

/**
 * A click on a character of a base text view.
 */
export interface BaseTextCharClick {
  /** The clicked node. */
  node: CharNode;
  /** The pointer event which completed the click. */
  event: PointerEvent;
}

/**
 * The default settings of the base text view, overridable via its
 * `settings` input.
 */
export const BASE_TEXT_VIEW_SETTINGS: Readonly<
  Partial<SegmentedTextSettings>
> = Object.freeze({
  showIdBox: true,
  wrapMode: 'word',
});

// each segment is a single character, so find across segments by default
const FIND_OPTIONS: Partial<TextSegmentFindOptions> = Object.freeze({
  crossSegments: true,
});

/**
 * 🔑 `gve-base-text-view`
 *
 * A view of a text as a sequence of selectable characters, each with its
 * node ID. This adapts an array of `CharNode`'s to the generic segmented
 * text view of `@myrmidon/cadmus-text-segment`, where each character is a
 * segment and each line a block, so that users can select characters like
 * in a text editor (click, drag, SHIFT+click, keyboard), find text, zoom,
 * and get or type the selection coordinates (`AT` or `ATxRUN`, see
 * `CharNodeTextSegmenter`). The toolbar also has buttons to copy the text
 * or coordinates of the selection, to toggle the index (0-based position
 * in the text) of each character, and to collect the IDs of the characters
 * double clicked. The selection is cleared whenever the text changes.
 * Content with the `baseTextToolbar` attribute is projected at the end of
 * the toolbar.
 * Used by the chain result view, the snapshot editor, and the base text
 * editor.
 *
 * - ▶️ `text` (`CharNode[]`): the text to display.
 * - ▶️ `colorCallback` (`CharNodeColorFn`): an optional function returning
 * the fill color of a character (or null for the default).
 * - ▶️ `borderColorCallback` (`CharNodeColorFn`): an optional function
 * returning the border color of a character (or null for the default).
 * - ▶️ `hasLineNumber` (`boolean`): true to show line numbers.
 * - ▶️ `maxHeight` (`string`): the optional maximum height (any CSS height)
 * of the view, whose text scrolls when longer.
 * - ▶️ `settings` (`Partial<SegmentedTextSettings>`): display settings
 * overriding the defaults (`BASE_TEXT_VIEW_SETTINGS`).
 * - ▶️ `ariaLabel` (`string`): the accessible label of the text.
 * - 🔁 `selectedIds` (`number[]`): the IDs of the selected nodes.
 * - 🔥 `selectionChange` (`BaseTextSelection`): emitted whenever the user
 * changes the selection, also when clearing it.
 * - 🔥 `charClick` (`BaseTextCharClick`): emitted when the user clicks a
 * character.
 */
@Component({
  selector: 'gve-base-text-view',
  imports: [MatIconButton, MatIcon, MatTooltip, SegmentedTextView],
  templateUrl: './base-text-view.component.html',
  styleUrl: './base-text-view.component.css',
  host: {
    '[style.max-height]': 'maxHeight() || null',
  },
})
export class BaseTextViewComponent {
  private readonly _clipboard = inject(Clipboard);
  private readonly _snackBar = inject(MatSnackBar);
  private readonly _colorNames = inject(ColorNameService);
  private readonly _contrast = new ColorToContrastPipe(this._colorNames);
  private _lastText?: CharNode[];
  private readonly _view = viewChild(SegmentedTextView);

  /**
   * The segmenter used for coordinates.
   */
  public readonly segmenter = new CharNodeTextSegmenter();

  /**
   * The find options of the view.
   */
  public readonly findOptions = FIND_OPTIONS;

  /**
   * The text to display.
   */
  public readonly text = input<CharNode[]>([]);

  /**
   * An optional function returning the fill color of a character node.
   * Return null to use the default color. The text color is set to
   * contrast with it.
   */
  public readonly colorCallback = input<CharNodeColorFn | undefined>();

  /**
   * An optional function returning the border color of a character node.
   * Return null to use the default color.
   */
  public readonly borderColorCallback = input<CharNodeColorFn | undefined>();

  /**
   * True if line numbers should be displayed next to each line.
   */
  public readonly hasLineNumber = input(false);

  /**
   * The maximum height of the view (any CSS height). When the text is
   * longer, it scrolls vertically, while the toolbar stays visible. When
   * not set, the view grows with its text.
   */
  public readonly maxHeight = input<string | undefined>();

  /**
   * Display settings overriding the defaults of this view
   * (`BASE_TEXT_VIEW_SETTINGS`) and of the segmented text view. Line
   * numbers are set by `hasLineNumber`, unless set here; the index boxes
   * are toggled by users, starting from the value set here.
   */
  public readonly settings = input<
    Partial<SegmentedTextSettings> | undefined
  >();

  /**
   * The accessible label of the text.
   */
  public readonly ariaLabel = input<string>('text');

  /**
   * The IDs of the selected nodes, in their text order.
   */
  public readonly selectedIds = model<number[]>([]);

  /**
   * Emitted whenever the user changes the selection, also when clearing it.
   */
  public readonly selectionChange = output<BaseTextSelection>();

  /**
   * Emitted when the user clicks a character.
   */
  public readonly charClick = output<BaseTextCharClick>();

  /**
   * True to show each character's 0-based index (position in the text)
   * besides its node ID. Toggled by the user via the toolbar.
   */
  public readonly showIndex = linkedSignal<boolean>(
    () => !!this.settings()?.showIndexBox,
  );

  /**
   * Space-separated list of character IDs collected via double-click.
   */
  public readonly pickedIds = signal('');

  /**
   * The blocks (one per line) of segments (one per character).
   */
  public readonly blocks = computed(() => {
    const colorFn = this.colorCallback();
    return CharNodeTextSegmenter.nodesToBlocks(this.text(), {
      colorFn,
      textColorFn: colorFn
        ? (_, color) => (color ? this.getContrastColor(color) : undefined)
        : undefined,
      borderColorFn: this.borderColorCallback(),
    });
  });

  /**
   * The settings for the segmented text view.
   */
  public readonly viewSettings = computed<Partial<SegmentedTextSettings>>(
    () => ({
      ...BASE_TEXT_VIEW_SETTINGS,
      showBlockNumbers: this.hasLineNumber(),
      ...this.settings(),
      showIndexBox: this.showIndex(),
    }),
  );

  /**
   * The selected nodes, in their text order.
   */
  public readonly selectedNodes = computed<CharNode[]>(() => {
    const ids = this.selectedIds();
    if (!ids.length) {
      return [];
    }
    const nodes = new Map(this.text().map((n) => [n.id, n]));
    return ids.map((id) => nodes.get(id)!).filter(Boolean);
  });

  /**
   * True if there is a selection.
   */
  public readonly hasSelection = computed(
    () => this.selectedNodes().length > 0,
  );

  constructor() {
    // clear the selection when the text changes (not on the first text,
    // so that an initial selection can be bound)
    effect(() => {
      const text = this.text();
      untracked(() => {
        if (this._lastText !== undefined && this._lastText !== text) {
          if (this.selectedIds().length) {
            this.selectedIds.set([]);
          }
        }
        this._lastText = text;
      });
    });
  }

  /**
   * Scroll the text so that the character with the specified node ID is
   * visible, if present.
   * @param id The node ID.
   */
  public scrollToId(id: number): void {
    this._view()?.scrollToSegment(id);
  }

  private getContrastColor(color: string): string | undefined {
    // contrast is computed only for color names and hex colors: for others
    // (e.g. CSS variables) the default text color is used
    const normalized = this._colorNames.normalizeColor(color);
    return normalized?.startsWith('#')
      ? this._contrast.transform(normalized)
      : undefined;
  }

  private getRange(nodes: CharNode[]): BaseTextRange | undefined {
    return nodes.length ? { at: nodes[0].id, run: nodes.length } : undefined;
  }

  public onSelectionChange(selection: TextSegmentSelection<CharNode>): void {
    const nodes = selection.segments.map((s) => s.payload!);
    this.selectionChange.emit({ nodes, range: this.getRange(nodes) });
  }

  public onSegmentClick(click: TextSegmentClick<CharNode>): void {
    this.charClick.emit({ node: click.segment.payload!, event: click.event });
  }

  /**
   * Append a character's ID to the picked IDs on double-click.
   */
  public onSegmentDblClick(
    click: TextSegmentClick<CharNode, MouseEvent>,
  ): void {
    const id = click.segment.id;
    this.pickedIds.update((ids) => (ids ? `${ids} ${id}` : `${id}`));
  }

  /**
   * Toggle the display of the index of each character.
   */
  public toggleShowIndex(): void {
    this.showIndex.update((v) => !v);
  }

  /**
   * Copy the text of the selection to the clipboard.
   */
  public copySelection(): void {
    const text = this.selectedNodes()
      .map((n) => n.data)
      .join('');
    if (text && this._clipboard.copy(text)) {
      this._snackBar.open('Text copied', 'OK', { duration: 2000 });
    }
  }

  /**
   * Copy the coordinates of the selection to the clipboard: `AT` for a
   * single character, `ATxRUN` for a range.
   */
  public copyCoordinates(): void {
    const range = this.getRange(this.selectedNodes());
    if (!range) {
      return;
    }
    const coords = CharNodeTextSegmenter.formatCoords(range);
    if (this._clipboard.copy(coords)) {
      this._snackBar.open(`Coordinates copied: ${coords}`, 'OK', {
        duration: 2000,
      });
    }
  }

  /**
   * Clear the picked IDs.
   */
  public clearPickedIds(): void {
    this.pickedIds.set('');
  }

  /**
   * Copy the picked IDs to the clipboard.
   */
  public copyPickedIds(): void {
    const ids = this.pickedIds();
    if (ids && this._clipboard.copy(ids)) {
      this._snackBar.open('IDs copied', 'OK', { duration: 2000 });
    }
  }
}
