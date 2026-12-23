import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';

/**
 * The direction of a splitter: `rows` stacks its panes vertically (the
 * first one on top), `columns` places them side by side (the first one on
 * the left).
 */
export type SplitterDirection = 'rows' | 'columns';

const STORAGE_PREFIX = 'gve-splitter:';

/**
 * 🔑 `gve-splitter`
 *
 * A container with two panes separated by a gutter which can be dragged, or
 * moved with the keyboard, to resize them. The panes are the projected
 * elements with attributes `splitFirst` and `splitSecond`. The splitter
 * fills its container, so it must be given a definite size.
 *
 * The gutter is a focusable ARIA separator: arrow keys move it by 2%,
 * Page Up/Down by 10%, Home and End move it to its limits; double-clicking
 * it (or pressing Enter on it) restores the default size.
 *
 * - ▶️ `direction` (`SplitterDirection`): `rows` (default) or `columns`.
 * - ▶️ `stackBelow` (`number`): when set and the direction is `columns`,
 *   the panes are stacked as rows whenever the splitter is narrower than
 *   this width in pixels.
 * - ▶️ `defaultSize` (`number`): the default size of the first pane, as a
 *   percentage of the whole (default 50).
 * - 🔁 `size` (`number`): the current size of the first pane, as a
 *   percentage; undefined for the default.
 * - ▶️ `minSize` (`number`): the minimum size of each pane, as a percentage
 *   (default 10).
 * - ▶️ `storageKey` (`string`): when set, the size is saved in the browser's
 *   local storage under this key, and restored from it.
 * - ▶️ `swapped` (`boolean`): true to show the panes in reverse order: the
 *   first pane at the right (or bottom), the second at the left (or top).
 *   The panes are not recreated, and `size` is still that of the first
 *   pane; the gutter value (`aria-valuenow`) is the size of the pane
 *   shown before it.
 * - ▶️ `ariaLabel` (`string`): the accessible label of the gutter.
 */
@Component({
  selector: 'gve-splitter',
  template: `
    <div class="pane first"><ng-content select="[splitFirst]" /></div>
    <div
      class="gutter"
      role="separator"
      tabindex="0"
      [attr.aria-orientation]="stacked() ? 'horizontal' : 'vertical'"
      [attr.aria-label]="ariaLabel()"
      aria-valuemin="0"
      aria-valuemax="100"
      [attr.aria-valuenow]="leadingSize()"
      [attr.aria-valuetext]="valueText()"
      [title]="ariaLabel() + ' (double-click to reset)'"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
      (keydown)="onKeydown($event)"
      (dblclick)="reset()"
    ></div>
    <div class="pane second"><ng-content select="[splitSecond]" /></div>
  `,
  styles: `
    :host {
      --gve-splitter-gutter: 10px;
      display: grid;
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
    }
    .pane {
      position: relative;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      /* a single grid cell, so that the projected element stretches to
      fill the pane (it can still set its own overflow) */
      display: grid;
      grid-template-rows: minmax(0, 1fr);
      grid-template-columns: minmax(0, 1fr);
    }
    .gutter {
      position: relative;
      background-color: transparent;
      touch-action: none;
      outline: none;
    }
    .gutter::after {
      content: '';
      position: absolute;
      background-color: var(--mat-sys-outline-variant);
      border-radius: 2px;
      transition: background-color 120ms ease;
    }
    :host(.rows) .gutter {
      cursor: row-resize;
    }
    :host(.rows) .gutter::after {
      left: 0;
      right: 0;
      top: calc(50% - 1px);
      height: 2px;
    }
    :host(.columns) .gutter {
      cursor: col-resize;
    }
    :host(.columns) .gutter::after {
      top: 0;
      bottom: 0;
      left: calc(50% - 1px);
      width: 2px;
    }
    .gutter:hover::after,
    :host(.dragging) .gutter::after {
      background-color: var(--mat-sys-primary);
    }
    :host(.rows) .gutter:hover::after,
    :host(.rows.dragging) .gutter::after {
      top: calc(50% - 2px);
      height: 4px;
    }
    :host(.columns) .gutter:hover::after,
    :host(.columns.dragging) .gutter::after {
      left: calc(50% - 2px);
      width: 4px;
    }
    .gutter:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: -2px;
    }
    :host(.dragging) {
      user-select: none;
    }
    /* swapped: the panes keep their DOM order (so that they are not
    recreated), and are just placed in reverse order in the grid */
    :host(.swapped) .first {
      order: 3;
    }
    :host(.swapped) .gutter {
      order: 2;
    }
    :host(.swapped) .second {
      order: 1;
    }
    :host(.dragging) .pane {
      /* let the gutter get pointer events even over iframes or canvases */
      pointer-events: none;
    }
  `,
  host: {
    '[class.rows]': 'stacked()',
    '[class.columns]': '!stacked()',
    '[class.dragging]': 'dragging()',
    '[class.swapped]': 'swapped()',
    '[style.grid-template-rows]': 'stacked() ? template() : null',
    '[style.grid-template-columns]': 'stacked() ? null : template()',
  },
})
export class SplitterComponent {
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef);
  private _loadedKey?: string;

  /**
   * The direction of the splitter.
   */
  public readonly direction = input<SplitterDirection>('rows');

  /**
   * When set and the direction is `columns`, the panes are stacked as rows
   * whenever the splitter is narrower than this width in pixels.
   */
  public readonly stackBelow = input<number | undefined>();

  /**
   * The default size of the first pane, as a percentage.
   */
  public readonly defaultSize = input<number>(50);

  /**
   * The size of the first pane, as a percentage; undefined for the default.
   */
  public readonly size = model<number | undefined>();

  /**
   * The minimum size of each pane, as a percentage.
   */
  public readonly minSize = input<number>(10);

  /**
   * The key to save the size under in the browser's local storage.
   */
  public readonly storageKey = input<string | undefined>();

  /**
   * The accessible label of the gutter.
   */
  public readonly ariaLabel = input<string>('Resize panes');

  /**
   * True to show the panes in reverse order.
   */
  public readonly swapped = input<boolean>(false);

  /**
   * True while the gutter is being dragged.
   */
  public readonly dragging = signal<boolean>(false);

  // the width of the host element, observed when stackBelow is set
  private readonly _width = signal<number>(0);

  /**
   * True when the panes are stacked as rows.
   */
  public readonly stacked = computed(() => {
    if (this.direction() === 'rows') {
      return true;
    }
    const below = this.stackBelow();
    const width = this._width();
    return !!below && width > 0 && width < below;
  });

  /**
   * The size of the first pane, clamped to its limits.
   */
  public readonly effectiveSize = computed(() =>
    this.clamp(this.size() ?? this.defaultSize()),
  );

  /**
   * The size of the pane shown first (at the left or top): the first pane,
   * or the second one when swapped.
   */
  public readonly leadingSize = computed(() => {
    const size = this.effectiveSize();
    return this.swapped() ? Math.round((100 - size) * 10) / 10 : size;
  });

  public readonly valueText = computed(
    () =>
      `${this.leadingSize()}% for the ${this.swapped() ? 'second' : 'first'} pane`,
  );

  /**
   * The grid template for the panes and the gutter.
   */
  public readonly template = computed(() => {
    const size = this.leadingSize();
    return (
      `minmax(0, ${size}fr) var(--gve-splitter-gutter) ` +
      `minmax(0, ${Math.round((100 - size) * 10) / 10}fr)`
    );
  });

  constructor() {
    // restore the size saved under the storage key, once per key
    effect(() => {
      const key = this.storageKey();
      if (key && key !== this._loadedKey) {
        this._loadedKey = key;
        const saved = this.loadSize(key);
        if (saved !== undefined) {
          untracked(() => this.size.set(saved));
        }
      }
    });

    // observe the width to stack the panes when narrow
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') {
        return;
      }
      const observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? 0;
        this._width.set(Math.round(width));
      });
      observer.observe(this._host.nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  private clamp(size: number): number {
    const min = Math.max(0, Math.min(this.minSize(), 50));
    const value = Number.isFinite(size) ? size : this.defaultSize();
    return Math.round(Math.max(min, Math.min(100 - min, value)) * 10) / 10;
  }

  private loadSize(key: string): number | undefined {
    try {
      const value = localStorage.getItem(STORAGE_PREFIX + key);
      if (value === null) {
        return undefined;
      }
      const n = parseFloat(value);
      return Number.isFinite(n) ? n : undefined;
    } catch {
      return undefined;
    }
  }

  private saveSize(): void {
    const key = this.storageKey();
    if (!key) {
      return;
    }
    try {
      const size = this.size();
      if (size === undefined) {
        localStorage.removeItem(STORAGE_PREFIX + key);
      } else {
        localStorage.setItem(STORAGE_PREFIX + key, `${size}`);
      }
    } catch {
      // storage unavailable: just do not persist
    }
  }

  /**
   * Set the size of the first pane, clamping it, and save it.
   * @param size The size as a percentage.
   */
  public setSize(size: number): void {
    this.size.set(this.clamp(size));
    this.saveSize();
  }

  /**
   * Restore the default size.
   */
  public reset(): void {
    this.size.set(undefined);
    this.saveSize();
  }

  private sizeFromPointer(event: PointerEvent): number | undefined {
    const rect = this._host.nativeElement.getBoundingClientRect();
    const total = this.stacked() ? rect.height : rect.width;
    if (!total) {
      return undefined;
    }
    const offset = this.stacked()
      ? event.clientY - rect.top
      : event.clientX - rect.left;
    const leading = (offset / total) * 100;
    return this.swapped() ? 100 - leading : leading;
  }

  public onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const target = event.currentTarget as HTMLElement;
    target.focus();
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // not an active pointer (e.g. synthetic events): drag without capture
    }
    this.dragging.set(true);
  }

  public onPointerMove(event: PointerEvent): void {
    if (!this.dragging()) {
      return;
    }
    const size = this.sizeFromPointer(event);
    if (size !== undefined) {
      this.size.set(this.clamp(size));
    }
  }

  public onPointerUp(event: PointerEvent): void {
    if (!this.dragging()) {
      return;
    }
    const target = event.currentTarget as HTMLElement;
    try {
      if (target.hasPointerCapture?.(event.pointerId)) {
        target.releasePointerCapture(event.pointerId);
      }
    } catch {
      // nothing to release
    }
    this.dragging.set(false);
    this.saveSize();
  }

  public onKeydown(event: KeyboardEvent): void {
    // keys move the gutter on screen: they change the size of the pane
    // shown before it
    const size = this.leadingSize();
    const back = this.stacked() ? 'ArrowUp' : 'ArrowLeft';
    const forward = this.stacked() ? 'ArrowDown' : 'ArrowRight';
    let next: number | undefined;
    switch (event.key) {
      case back:
        next = size - 2;
        break;
      case forward:
        next = size + 2;
        break;
      case 'PageUp':
        next = size - 10;
        break;
      case 'PageDown':
        next = size + 10;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = 100;
        break;
      case 'Enter':
        event.preventDefault();
        this.reset();
        return;
      default:
        return;
    }
    event.preventDefault();
    this.setSize(this.swapped() ? 100 - next : next);
  }
}
