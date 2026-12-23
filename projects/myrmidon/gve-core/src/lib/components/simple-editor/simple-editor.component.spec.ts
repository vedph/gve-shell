import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/angular';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { DialogService } from '@myrmidon/ngx-mat-tools';
import { NGX_MONACO_LOADER_PROVIDER } from '@jean-merelis/ngx-monaco-editor';

import {
  getOperationsKey,
  SimpleEditorComponent,
} from './simple-editor.component';
import { SimpleOperationsPaneComponent } from '../simple-operations-pane/simple-operations-pane.component';
import { SnapshotEditorStore } from '../snapshot-editor/snapshot-editor-store';
import { GveApiService } from '../../services/gve-api.service';
import { CharChainOperation, OperationType, Snapshot } from '../../models';

describe('SimpleEditorComponent', () => {
  async function setup(
    snapshot?: Snapshot,
    inputs: Record<string, unknown> = {},
  ) {
    const texts: string[] = [];
    const runs: number[] = [];
    const emitted: CharChainOperation[][] = [];
    const snackBar = { open: vi.fn() };
    let store: SnapshotEditorStore | undefined;
    const result = await render(SimpleEditorComponent, {
      inputs: { parseDebounce: 10, ...inputs },
      on: {
        baseTextSet: (t: string) => texts.push(t),
        runRequest: () => runs.push(1),
        // like the snapshot editor, replace the operations of the store
        operationsChange: (ops: CharChainOperation[]) => {
          emitted.push(ops);
          store!.setOperations(ops);
        },
      },
      providers: [
        SnapshotEditorStore,
        { provide: GveApiService, useValue: {} },
        { provide: DialogService, useValue: { confirm: () => of(true) } },
        { provide: Clipboard, useValue: { copy: () => true } },
        { provide: MatSnackBar, useValue: snackBar },
        // Monaco is not loaded in tests
        {
          provide: NGX_MONACO_LOADER_PROVIDER,
          useValue: { monacoLoaded: () => new Promise(() => undefined) },
        },
      ],
    });
    store = result.fixture.debugElement.injector.get(SnapshotEditorStore);
    store.bindSnapshot(() => snapshot);
    result.fixture.detectChanges();
    await result.fixture.whenStable();
    return {
      ...result,
      c: result.fixture.componentInstance,
      host: result.fixture.nativeElement as HTMLElement,
      store,
      texts,
      runs,
      emitted,
      snackBar,
    };
  }

  it('should show the text input without a base text', async () => {
    const { host, c } = await setup();
    expect(c.versions()).toEqual([]);
    expect(host.querySelector('textarea')).toBeTruthy();
  });

  it('should simulate the versions of the store', async () => {
    const { c, host } = await setup({
      text: 'abc',
      operations: [
        { id: 'd', type: OperationType.delete, at: 2, run: 1 },
        {
          id: 'a',
          type: OperationType.addAfter,
          at: 3,
          run: 1,
          value: '!',
        },
      ],
    });
    const versions = c.versions();
    expect(versions.map((v) => v.tag)).toEqual(['v0', 'v1', 'v2']);
    expect(versions[2].text.map((n) => n.data).join('')).toBe('ac!');
    expect(c.hasOperations()).toBe(true);
    expect(host.querySelectorAll('[data-seg-id]').length).toBe(3);
  });

  it('should follow changes to the operations in the store', async () => {
    const { c, store, fixture } = await setup({ text: 'abc', operations: [] });
    expect(c.versions().length).toBe(1);
    expect(c.hasOperations()).toBe(false);
    store.setOperations([
      { id: 'd', type: OperationType.delete, at: 1, run: 1 },
    ]);
    fixture.detectChanges();
    expect(c.versions().map((v) => v.tag)).toEqual(['v0', 'v1']);
    expect(c.hasOperations()).toBe(true);
  });

  it('should emit run requests only with operations', async () => {
    const { runs } = await setup({
      text: 'abc',
      operations: [{ id: 'd', type: OperationType.delete, at: 1, run: 1 }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'run operations' }));
    expect(runs).toEqual([1]);
  });

  it('should disable run without operations', async () => {
    await setup({ text: 'abc', operations: [] });
    expect(
      screen.getByRole('button', { name: 'run operations' }),
    ).toBeDisabled();
  });

  it('should emit a new base text', async () => {
    const { host, texts, fixture } = await setup();
    fireEvent.input(host.querySelector('textarea')!, {
      target: { value: 'xyz' },
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fireEvent.click(screen.getByRole('button', { name: /set base text/ }));
    expect(texts).toEqual(['xyz']);
  });

  describe('DSL', () => {
    const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
    // "abc" -> v1 "ac" -> v2 "ac!"
    const SNAPSHOT = (): Snapshot => ({
      text: 'abc',
      operations: [
        { id: 'd', type: OperationType.delete, at: 2, run: 1 },
        {
          id: 'a',
          type: OperationType.addAfter,
          at: 3,
          run: 1,
          value: '!',
        },
      ],
    });

    it('should generate the DSL text from the operations', async () => {
      const { c } = await setup(SNAPSHOT());
      // the writer prefers whole words
      expect(c.text()).toBe('delete b\nadd ! after ac');
      expect(c.conversion()!.hasErrors).toBe(false);
      expect(c.conversion()!.operations.length).toBe(2);
    });

    it('should convert the edited text once the user stops typing', async () => {
      const { c, fixture } = await setup(SNAPSHOT());
      c.text.set('delete b\nadd ! after ac\ndelete x');
      fixture.detectChanges();
      // not yet converted
      expect(c.conversion()!.diagnostics).toEqual([]);
      await wait(30);
      fixture.detectChanges();
      const diagnostics = c.conversion()!.diagnostics;
      expect(diagnostics.length).toBe(1);
      expect(diagnostics[0].severity).toBe('error');
      expect(diagnostics[0].span.line).toBe(3);
      // the failing operation produces no version
      expect(c.versions().map((v) => v.tag)).toEqual(['v0', 'v1', 'v2']);
    });

    it('should regenerate the text when the store operations change', async () => {
      const { c, store, fixture } = await setup(SNAPSHOT());
      c.text.set('# edited');
      store.setOperations([
        { id: 'd', type: OperationType.delete, at: 1, run: 1 },
      ]);
      fixture.detectChanges();
      expect(c.text()).toBe('delete a');
      expect(c.conversion()!.operations.length).toBe(1);
    });

    it('should show the input version of the operation at the caret, highlighting its references', async () => {
      const { c, fixture } = await setup(SNAPSHOT());
      c.caretLine.set(2);
      fixture.detectChanges();
      expect(c.tag()).toBe('v1');
      // "ac", whose last character is the anchor
      expect(c.highlights()).toEqual([{ index: 0, length: 2 }]);
      c.caretLine.set(1);
      fixture.detectChanges();
      expect(c.tag()).toBe('v0');
      expect(c.highlights()).toEqual([{ index: 1, length: 1 }]);
    });

    it('should pass the position of the operation at the caret to the pane', async () => {
      const { c, fixture } = await setup(SNAPSHOT());
      const pane = fixture.debugElement.query(
        (d) => d.componentInstance instanceof SimpleOperationsPaneComponent,
      ).componentInstance as SimpleOperationsPaneComponent;
      expect(pane.operationCount()).toBe(2);
      c.caretLine.set(2);
      fixture.detectChanges();
      expect(pane.operationIndex()).toBe(1);
      expect(pane.operationPosition()).toBe('2/2');
      c.caretLine.set(9);
      fixture.detectChanges();
      expect(pane.operationIndex()).toBe(-1);
      expect(pane.operationPosition()).toBe('-/2');
    });

    it('should swap the panes', async () => {
      const { host, fixture } = await setup(SNAPSHOT(), { swapped: true });
      fixture.detectChanges();
      expect(host.querySelector('gve-splitter')!.classList).toContain(
        'swapped',
      );
    });

    it('should not highlight when another version is picked', async () => {
      const { c, fixture } = await setup(SNAPSHOT());
      c.caretLine.set(2);
      fixture.detectChanges();
      c.tag.set('v2');
      fixture.detectChanges();
      expect(c.highlights()).toEqual([]);
    });

    it('should keep the version shown outside operations', async () => {
      const { c, fixture } = await setup(SNAPSHOT());
      c.caretLine.set(2);
      fixture.detectChanges();
      c.caretLine.set(9);
      fixture.detectChanges();
      expect(c.tag()).toBeUndefined();
      expect(c.highlights()).toEqual([]);
    });

    it('should get the input text of a line', async () => {
      const { c } = await setup(SNAPSHOT());
      expect(c.getInputText(1)).toBe('abc');
      expect(c.getInputText(2)).toBe('ac');
      // a new line after the last operation
      expect(c.getInputText(3)).toBe('ac!');
    });

    it('should get the input text of an operation being typed', async () => {
      const { c, fixture } = await setup(SNAPSHOT());
      // an incomplete operation, with syntax errors, after the first one
      c.text.set('delete b\ndelete \nadd ! after ac');
      await wait(30);
      fixture.detectChanges();
      expect(c.conversion()!.steps[1]).toBeUndefined();
      expect(c.getInputText(2)).toBe('ac');
    });

    it('should get the explicit input text of an operation being typed', async () => {
      const { c, fixture } = await setup(SNAPSHOT());
      c.text.set('delete b\nadd ! after ac\n(v1) delete ');
      await wait(30);
      fixture.detectChanges();
      expect(c.getInputText(3)).toBe('ac');
      // an unknown tag is ignored
      c.text.set('delete b\nadd ! after ac\n(v9) delete ');
      await wait(30);
      fixture.detectChanges();
      expect(c.getInputText(3)).toBe('ac!');
    });

    it('should get the base text as input before any operation', async () => {
      const { c, fixture } = await setup({ text: 'xyz', operations: [] });
      fixture.detectChanges();
      expect(c.getInputText(1)).toBe('xyz');
    });

    it('should build the language context', async () => {
      const { c } = await setup(SNAPSHOT(), {
        featureDefs: { names: [{ id: 'f', label: 'feature' }] },
        sourceIds: [{ id: 's', label: 'source' }],
        multiValuedFeatureIds: ['f'],
      });
      const context = c.context();
      expect(context.featureNames).toEqual([{ id: 'f', label: 'feature' }]);
      expect(context.sourceIds).toEqual([{ id: 's', label: 'source' }]);
      expect(context.multiValuedFeatureIds).toEqual(['f']);
      expect(context.versionTags).toEqual(['v0', 'v1', 'v2']);
      expect(context.getInputText!(2)).toBe('ac');
    });

    it('should have no conversion without a base text', async () => {
      const { c } = await setup();
      expect(c.conversion()).toBeUndefined();
      expect(c.getInputText(1)).toBeUndefined();
    });
  });

  describe('operations', () => {
    const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
    const SNAPSHOT = (): Snapshot => ({
      text: 'abc',
      operations: [
        { id: 'd', type: OperationType.delete, at: 2, run: 1 },
        {
          id: 'a',
          type: OperationType.addAfter,
          at: 3,
          run: 1,
          value: '!',
        },
      ],
    });
    const EDITED = 'delete b\nadd ! after ac\ndelete a';

    // the pane has no Monaco editor in tests: fake the tags it tracks
    const tagLines = (tags: { line: number; id: string }[]) =>
      vi
        .spyOn(SimpleOperationsPaneComponent.prototype, 'getLineTags')
        .mockReturnValue(tags);

    afterEach(() => vi.restoreAllMocks());

    it('should get the same key for operations with the same content', () => {
      expect(
        getOperationsKey([
          { id: 'x', type: OperationType.delete, at: 1, run: 2 },
        ]),
      ).toBe(
        getOperationsKey([
          {
            run: 2,
            at: 1,
            type: OperationType.delete,
            id: 'x',
            value: undefined,
          },
        ]),
      );
      expect(
        getOperationsKey([
          { id: 'x', type: OperationType.delete, at: 1, run: 2 },
        ]),
      ).not.toBe(
        getOperationsKey([
          { id: 'x', type: OperationType.delete, at: 1, run: 1 },
        ]),
      );
    });

    it('should emit valid edited operations, keeping the IDs of tagged lines', async () => {
      tagLines([
        { line: 1, id: 'd' },
        { line: 2, id: 'a' },
      ]);
      const { c, fixture, emitted, store } = await setup(SNAPSHOT());
      expect(emitted).toEqual([]);
      c.text.set(EDITED);
      fixture.detectChanges();
      await wait(30);
      fixture.detectChanges();
      expect(emitted.length).toBe(1);
      const ops = emitted[0];
      expect(ops.map((o) => o.id).slice(0, 2)).toEqual(['d', 'a']);
      expect(ops[2].id).toBeTruthy();
      expect(ops[2]).toMatchObject({
        type: OperationType.delete,
        at: 1,
        run: 1,
      });
      expect(store.form.operations().value().length).toBe(3);
      // the text is not regenerated from the store, which got its operations
      expect(c.text()).toBe(EDITED);
    });

    it('should keep the IDs of operations whose lines moved', async () => {
      tagLines([
        { line: 2, id: 'd' },
        { line: 4, id: 'a' },
      ]);
      const { c, fixture, emitted } = await setup(SNAPSHOT());
      c.text.set('# deletion\ndelete b\n\nadd ? after ac');
      expect(c.flush()).toBe(true);
      fixture.detectChanges();
      expect(emitted.length).toBe(1);
      expect(emitted[0].map((o) => o.id)).toEqual(['d', 'a']);
      expect(emitted[0][1].value).toBe('?');
    });

    it('should not emit when the operations do not change', async () => {
      tagLines([
        { line: 2, id: 'd' },
        { line: 3, id: 'a' },
      ]);
      const { c, fixture, emitted } = await setup(SNAPSHOT());
      c.text.set('# a comment\ndelete b\nadd ! after ac');
      await wait(30);
      fixture.detectChanges();
      expect(c.hasErrors()).toBe(false);
      expect(emitted).toEqual([]);
    });

    it('should not emit operations with errors', async () => {
      const { c, fixture, emitted } = await setup(SNAPSHOT());
      c.text.set('delete b\ndelete x');
      await wait(30);
      fixture.detectChanges();
      expect(c.hasErrors()).toBe(true);
      expect(emitted).toEqual([]);
    });

    it('should flush pending edits at once', async () => {
      const { c, emitted } = await setup(SNAPSHOT());
      c.text.set(EDITED);
      expect(c.flush()).toBe(true);
      expect(emitted.length).toBe(1);
      expect(emitted[0].length).toBe(3);
      // nothing left to flush
      expect(c.flush()).toBe(true);
      expect(emitted.length).toBe(1);
    });

    it('should report invalid edits when flushing', async () => {
      const { c } = await setup(SNAPSHOT());
      c.text.set('delete x');
      expect(c.flush()).toBe(false);
    });

    it('should discard invalid edits, returning to the store operations', async () => {
      const { c, fixture, emitted } = await setup(SNAPSHOT());
      c.text.set('delete x');
      expect(c.flush()).toBe(false);
      c.discard();
      fixture.detectChanges();
      expect(c.text()).toBe('delete b\nadd ! after ac');
      expect(c.hasErrors()).toBe(false);
      expect(c.flush()).toBe(true);
      expect(emitted).toEqual([]);
    });

    it('should regenerate the text after discarding even its own operations', async () => {
      const { c, fixture, emitted } = await setup(SNAPSHOT());
      c.text.set('# note\n' + EDITED);
      expect(c.flush()).toBe(true);
      expect(emitted.length).toBe(1);
      c.discard();
      fixture.detectChanges();
      // the comment is gone: the text comes from the store operations
      expect(c.text()).toBe(EDITED);
    });

    it('should regenerate the text when the store changes after an emit', async () => {
      const { c, fixture, store } = await setup(SNAPSHOT());
      c.text.set(EDITED);
      expect(c.flush()).toBe(true);
      store.setOperations([
        { id: 'z', type: OperationType.delete, at: 3, run: 1 },
      ]);
      fixture.detectChanges();
      expect(c.text()).toBe('delete c');
    });

    it('should run pending valid edits', async () => {
      const { c, emitted, runs } = await setup(SNAPSHOT());
      c.text.set(EDITED);
      c.onRunRequest();
      expect(emitted.length).toBe(1);
      expect(runs).toEqual([1]);
    });

    it('should refuse to run operations with errors', async () => {
      const { c, emitted, runs, snackBar } = await setup(SNAPSHOT());
      c.text.set('delete x');
      c.onRunRequest();
      expect(emitted).toEqual([]);
      expect(runs).toEqual([]);
      expect(snackBar.open).toHaveBeenCalledWith(
        expect.stringContaining('Fix the errors'),
        'OK',
        expect.anything(),
      );
    });
  });
});
