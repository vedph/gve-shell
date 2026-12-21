import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/angular';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { DialogService } from '@myrmidon/ngx-mat-tools';
import { NGX_MONACO_LOADER_PROVIDER } from '@jean-merelis/ngx-monaco-editor';

import { SimpleEditorComponent } from './simple-editor.component';
import { SnapshotEditorStore } from '../snapshot-editor/snapshot-editor-store';
import { GveApiService } from '../../services/gve-api.service';
import { OperationType, Snapshot } from '../../models';

describe('SimpleEditorComponent', () => {
  async function setup(
    snapshot?: Snapshot,
    inputs: Record<string, unknown> = {},
  ) {
    const texts: string[] = [];
    const runs: number[] = [];
    const result = await render(SimpleEditorComponent, {
      inputs: { parseDebounce: 10, ...inputs },
      on: {
        baseTextSet: (t: string) => texts.push(t),
        runRequest: () => runs.push(1),
      },
      providers: [
        SnapshotEditorStore,
        { provide: GveApiService, useValue: {} },
        { provide: DialogService, useValue: { confirm: () => of(true) } },
        { provide: Clipboard, useValue: { copy: () => true } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        // Monaco is not loaded in tests
        {
          provide: NGX_MONACO_LOADER_PROVIDER,
          useValue: { monacoLoaded: () => new Promise(() => undefined) },
        },
      ],
    });
    const store = result.fixture.debugElement.injector.get(SnapshotEditorStore);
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
});
