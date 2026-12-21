import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/angular';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { DialogService } from '@myrmidon/ngx-mat-tools';

import { SimpleEditorComponent } from './simple-editor.component';
import { SnapshotEditorStore } from '../snapshot-editor/snapshot-editor-store';
import { GveApiService } from '../../services/gve-api.service';
import { OperationType, Snapshot } from '../../models';

describe('SimpleEditorComponent', () => {
  async function setup(snapshot?: Snapshot) {
    const texts: string[] = [];
    const runs: number[] = [];
    const result = await render(SimpleEditorComponent, {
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
});
