import { inject, Injectable, linkedSignal, signal } from '@angular/core';
import { form } from '@angular/forms/signals';
import { MatSnackBar } from '@angular/material/snack-bar';

import { Subscription } from 'rxjs';

import { CharChainOperation, CharNode, Snapshot } from '../../models';
import { CharChainResult, GveApiService } from '../../services/gve-api.service';
import { GveBaseTextService } from '../../services/gve-base-text.service';
import { getUnknownInputStepIndexes } from '../../utils/step-tags';
import { compareSimulation } from '../../utils/simulation-check';
import { requiredArray } from '../../validators/signal-validators';

/**
 * The editable shape of a snapshot: its base text, always as character
 * nodes, and its operations.
 */
export interface SnapshotDraft {
  baseText: CharNode[];
  operations: CharChainOperation[];
}

/**
 * Bound snapshot -> editable draft. Nodes and operations are deep-copied,
 * so that the form never tags the caller's objects with its identity
 * symbols (getSnapshot hands out clones again, which drop them).
 */
export function snapshotToDraft(snapshot: Snapshot | undefined): SnapshotDraft {
  if (!snapshot) {
    return { baseText: [], operations: [] };
  }
  return {
    baseText: Array.isArray(snapshot.text)
      ? structuredClone(snapshot.text)
      : GveBaseTextService.stringToBaseChars(snapshot.text),
    operations: structuredClone(snapshot.operations),
  };
}

/**
 * The state shared by all the editors of a snapshot editor
 * (`gve-snapshot-editor`): the edited snapshot (base text and operations),
 * and the result of running its operations, which drives the single
 * rendition shared by the editors.
 *
 * This is not a singleton: each snapshot editor provides its own instance,
 * so that more editors can live in the same page; its child editors inject
 * it to read and change the same data, so that switching from one to another
 * never needs to copy it.
 */
@Injectable()
export class SnapshotEditorStore {
  private readonly _api = inject(GveApiService);
  private readonly _snackbar = inject(MatSnackBar);
  private _runSubscription?: Subscription;

  // the source of the draft: a function returning the bound snapshot
  private readonly _source = signal<() => Snapshot | undefined>(
    () => undefined,
  );

  /**
   * The editable draft: base text and operations, rebuilt from the bound
   * snapshot (see bindSnapshot) whenever it changes.
   */
  public readonly draft = linkedSignal(() => snapshotToDraft(this._source()()));

  /**
   * The form wrapping the draft.
   */
  public readonly form = form(this.draft, (path) => {
    requiredArray(path.baseText);
  });

  /**
   * The result of the last run of operations, or undefined when there is
   * none (e.g. no operations).
   */
  public readonly result = signal<CharChainResult | undefined>(undefined);

  /**
   * True while operations are being run.
   */
  public readonly busy = signal<boolean>(false);

  /**
   * Bind the draft to the specified snapshot source, typically the snapshot
   * input of the editor: whenever it changes, the draft is rebuilt from it.
   * @param source The function returning the snapshot, usually a signal.
   */
  public bindSnapshot(source: () => Snapshot | undefined): void {
    this._source.set(source);
  }

  /**
   * Get a new snapshot from the draft. Its nodes and operations are copies,
   * so they can be freely changed.
   */
  public getSnapshot(): Snapshot {
    return {
      text: structuredClone(this.form.baseText().value()),
      operations: structuredClone(this.form.operations().value()),
    };
  }

  /**
   * Set the base text, marking it as changed. Operations are not touched.
   */
  public setBaseText(text: CharNode[]): void {
    this.form.baseText().value.set(text);
    this.form.baseText().markAsDirty();
  }

  /**
   * Set the operations, marking them as changed.
   */
  public setOperations(operations: CharChainOperation[]): void {
    this.form.operations().value.set(operations);
    this.form.operations().markAsDirty();
  }

  /**
   * Cancel the run in progress, if any.
   */
  public cancelRun(): void {
    if (this._runSubscription) {
      this._runSubscription.unsubscribe();
      this._runSubscription = undefined;
      this.busy.set(false);
    }
  }

  /**
   * Cancel the run in progress, if any, and clear the result. A run in
   * progress must be cancelled, else its result would come back for
   * operations which no longer exist.
   */
  public clearResult(): void {
    this.cancelRun();
    this.result.set(undefined);
  }

  /**
   * Warn the user about the steps of the specified result whose input tag
   * refers to a version which does not exist at their point of the chain:
   * their output is empty, which might otherwise look like a glitch.
   */
  private warnUnknownInputTags(result?: CharChainResult): boolean {
    if (!result) {
      return false;
    }
    const indexes = [...getUnknownInputStepIndexes(result.steps)];
    if (!indexes.length) {
      return false;
    }
    const list = indexes
      .map((i) => {
        const step = result.steps[i];
        return `${i + 1}. ${step.operation.id} (${step.inputTag})`;
      })
      .join(', ');
    this._snackbar.open(
      `Unknown input version in operation(s) ${list}: their output is ` +
        'empty. Check their input tags.',
      'OK',
    );
    return true;
  }

  /**
   * Warn the user when the versions produced by the backend differ from
   * those simulated in the browser, which the simple editor relies on: its
   * text references might be resolved wrongly.
   * @returns True if there were differences.
   */
  private warnSimulationMismatch(
    text: CharNode[],
    operations: CharChainOperation[],
    result?: CharChainResult,
  ): boolean {
    if (!result?.versionNodeIds) {
      return false;
    }
    let mismatches;
    try {
      mismatches = compareSimulation(text, operations, result.versionNodeIds);
    } catch (error) {
      console.warn('Simulation check failed', error);
      return false;
    }
    if (!mismatches.length) {
      return false;
    }
    console.warn('Simulated versions differ from the backend', mismatches);
    this._snackbar.open(
      'The versions simulated in the browser differ from the backend in ' +
        mismatches.map((m) => m.tag).join(', ') +
        ': text references in the simple editor might be wrong. ' +
        'Please report this issue.',
      'OK',
    );
    return true;
  }

  /**
   * Run the specified operations on the specified text, setting the result
   * when it arrives. Any run in progress is cancelled, so that new data
   * always win over stale requests.
   *
   * @param text The base text.
   * @param operations The operations to run.
   * @param beforeResult An optional function called with the new result
   * just before setting it, to set state which must change together with
   * the result.
   */
  public run(
    text: CharNode[],
    operations: CharChainOperation[],
    beforeResult?: (result: CharChainResult | undefined) => void,
  ): void {
    this.cancelRun();
    this.busy.set(true);
    this._runSubscription = this._api
      .runOperations(text, operations)
      .subscribe({
        next: (wrapper) => {
          // handle operation (non-fatal) error or result
          if (wrapper.error) {
            this._snackbar.open(wrapper.error, 'OK');
            return;
          }
          beforeResult?.(wrapper.result);
          this.result.set(wrapper.result);
          // unknown input tags make the simulation meaningless, and their
          // warning is the actionable one: check the simulation only without
          if (!this.warnUnknownInputTags(wrapper.result)) {
            this.warnSimulationMismatch(text, operations, wrapper.result);
          }
        },
        error: (error) => {
          console.error(error);
          this._snackbar.open('Error running operations', 'OK');
          this._runSubscription = undefined;
          this.busy.set(false);
        },
        complete: () => {
          this._runSubscription = undefined;
          this.busy.set(false);
        },
      });
  }
}
