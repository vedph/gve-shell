import { Component, computed, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';

import {
  svgToDataUri,
  SvgViewMode,
  SvgViewSize,
} from '../../utils/svg-data-uri';

/**
 * 🔑 `gve-svg-value-view`
 *
 * Read-only view of the SVG code representing a value, inside a fixed-size
 * rectangle. Nothing is displayed when the code is empty or malformed.
 * Used by `gve-feature-editor`.
 *
 * - ▶️ `svg` (`string`): the SVG code, either a full `svg` or a fragment like
 * a `g` element (see `svgToDataUri`).
 * - ▶️ `label` (`string`): the human-friendly label of the value, used as the
 * image's alternative text and tooltip.
 * - ▶️ `size` (`SvgViewSize`): the size of the rectangle in pixels.
 * - ▶️ `viewMode` (`SvgViewMode`): `contain` to fit the SVG keeping its
 * proportions, or `stretch` to fill the rectangle.
 * - ▶️ `pending` (`boolean`): true when the value is just picked, but not yet
 * part of the edited data. The rectangle then has a dashed border.
 */
@Component({
  selector: 'gve-svg-value-view',
  imports: [MatTooltip],
  template: `
    @if (src(); as src) {
      <img
        [src]="src"
        [alt]="text()"
        [matTooltip]="text()"
        [class.pending]="pending()"
        [style.width.px]="size().width"
        [style.height.px]="size().height"
      />
    }
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    img {
      box-sizing: border-box;
      max-width: 100%;
      /* always light, as the SVG default color is black in any theme */
      background-color: #fff;
      border: 1px solid var(--mat-sys-outline, #767676);
      border-radius: 4px;
    }
    img.pending {
      border-style: dashed;
    }
  `,
})
export class SvgValueViewComponent {
  /**
   * The SVG code to display.
   */
  public readonly svg = input.required<string | undefined>();

  /**
   * The human-friendly label of the value represented by the SVG.
   */
  public readonly label = input('');

  /**
   * The size of the rectangle displaying the SVG, in pixels.
   */
  public readonly size = input<SvgViewSize>({ width: 150, height: 50 });

  /**
   * How the SVG is fitted into the rectangle.
   */
  public readonly viewMode = input<SvgViewMode>('contain');

  /**
   * True when the value is just picked, but not yet part of the edited data.
   */
  public readonly pending = input(false);

  /**
   * The image source, undefined when there is no valid SVG.
   */
  public readonly src = computed(() =>
    svgToDataUri(this.svg(), this.viewMode()),
  );

  /**
   * The image alternative text and tooltip.
   */
  public readonly text = computed(() =>
    this.pending() ? `${this.label()} (not added yet)` : this.label(),
  );
}
