import { Component, computed, inject, output, signal } from '@angular/core';

import { TextSpan } from '../../services/text-ref.service';
import { TextVersionSimulator } from '../../dsl/text-version-simulator';
import { SnapshotEditorStore } from '../snapshot-editor/snapshot-editor-store';
import { SplitterComponent } from '../splitter/splitter.component';
import {
  getSimulatorVersions,
  SimpleTextPaneComponent,
  SimpleTextVersion,
} from '../simple-text-pane/simple-text-pane.component';

/**
 * 🔑 `gve-simple-editor`
 *
 * The simple editor of a snapshot, used by the snapshot editor: a text
 * pane showing the versions of the text, beside an operations pane where
 * operations are written in a DSL. The two panes are resizable, and are
 * stacked when the editor is narrow.
 *
 * This editor works on the snapshot editor's store (`SnapshotEditorStore`),
 * which must be provided by an ancestor. Changes which affect the other
 * editors' state (a new base text, a run) are emitted rather than applied
 * here, so that the snapshot editor can keep all its state consistent.
 *
 * - 🔥 `baseTextSet` (`string`): emitted when the user sets a new base text,
 *   which must replace the current one, removing all the operations.
 * - 🔥 `runRequest`: emitted when the user asks to run the operations.
 */
@Component({
  selector: 'gve-simple-editor',
  imports: [SimpleTextPaneComponent, SplitterComponent],
  template: `
    <gve-splitter
      class="split"
      direction="columns"
      [stackBelow]="720"
      [defaultSize]="50"
      storageKey="gve-simple-editor.panes"
      ariaLabel="Resize text and operations"
    >
      <gve-simple-text-pane
        splitFirst
        [versions]="versions()"
        [(tag)]="tag"
        [highlights]="highlights()"
        [hasOperations]="hasOperations()"
        [busy]="busy()"
        [canRun]="hasOperations()"
        (baseTextSet)="baseTextSet.emit($event)"
        (runRequest)="runRequest.emit()"
      />
      <div splitSecond class="operations-pane">
        <p class="placeholder">The operations editor is not yet available.</p>
      </div>
    </gve-splitter>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
      min-height: 0;
    }
    .split {
      height: 100%;
    }
    .operations-pane {
      height: 100%;
      overflow: auto;
    }
    .placeholder {
      margin: 16px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class SimpleEditorComponent {
  private readonly _store = inject(SnapshotEditorStore);

  /**
   * True while operations are being run.
   */
  public readonly busy = this._store.busy;

  /**
   * True when there are operations.
   */
  public readonly hasOperations = computed(
    () => this._store.form.operations().value().length > 0,
  );

  /**
   * The versions of the text, as simulated from the base text and the
   * operations.
   */
  public readonly versions = computed<SimpleTextVersion[]>(() => {
    const text = this._store.form.baseText().value();
    if (!text.length) {
      return [];
    }
    const simulator = new TextVersionSimulator(text);
    for (const op of this._store.form.operations().value()) {
      simulator.execute(op);
    }
    return getSimulatorVersions(simulator);
  });

  /**
   * The tag of the version shown.
   */
  public readonly tag = signal<string | undefined>(undefined);

  /**
   * The spans to highlight in the version shown.
   */
  public readonly highlights = signal<readonly TextSpan[]>([]);

  /**
   * Emitted when the user sets a new base text.
   */
  public readonly baseTextSet = output<string>();

  /**
   * Emitted when the user asks to run the operations.
   */
  public readonly runRequest = output<void>();
}
