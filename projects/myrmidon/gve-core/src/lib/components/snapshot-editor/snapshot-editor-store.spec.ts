import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';

import { SnapshotEditorStore, snapshotToDraft } from './snapshot-editor-store';
import { CharChainResult, GveApiService } from '../../services/gve-api.service';
import { GveBaseTextService } from '../../services/gve-base-text.service';
import {
  CharChainOperation,
  OperationType,
  ResultWrapper,
  Snapshot,
} from '../../models';

const op = (id: string): CharChainOperation => ({
  id,
  type: OperationType.annotate,
  at: 1,
  run: 1,
});

const result = (tag = 'v1'): CharChainResult => ({
  steps: [],
  chainDump: '',
  chainTags: ['v0', tag],
  nodes: [],
  versionNodeIds: { v0: [] },
  globalFeatures: { v0: [] },
});

describe('snapshotToDraft', () => {
  it('should return an empty draft without snapshot', () => {
    expect(snapshotToDraft(undefined)).toEqual({
      baseText: [],
      operations: [],
    });
  });

  it('should convert a string text into nodes', () => {
    const draft = snapshotToDraft({ text: 'ab', operations: [op('o1')] });
    expect(draft.baseText).toEqual(GveBaseTextService.stringToBaseChars('ab'));
    expect(draft.operations).toEqual([op('o1')]);
  });

  it('should copy nodes and operations', () => {
    const snapshot: Snapshot = {
      text: GveBaseTextService.stringToBaseChars('a'),
      operations: [op('o1')],
    };
    const draft = snapshotToDraft(snapshot);
    expect(draft.baseText[0]).not.toBe((snapshot.text as object[])[0]);
    expect(draft.operations[0]).not.toBe(snapshot.operations[0]);
  });
});

describe('SnapshotEditorStore', () => {
  let calls: Subject<ResultWrapper<CharChainResult>>[];
  let api: { runOperations: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };
  let store: SnapshotEditorStore;

  beforeEach(() => {
    calls = [];
    api = {
      runOperations: vi.fn(() => {
        const s = new Subject<ResultWrapper<CharChainResult>>();
        calls.push(s);
        return s;
      }),
    };
    snackBar = { open: vi.fn() };
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [
        SnapshotEditorStore,
        { provide: GveApiService, useValue: api },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    store = TestBed.inject(SnapshotEditorStore);
  });

  const respond = (
    s: Subject<ResultWrapper<CharChainResult>>,
    w: ResultWrapper<CharChainResult>,
  ) => {
    s.next(w);
    s.complete();
  };

  it('should follow the bound snapshot', () => {
    const snapshot = signal<Snapshot | undefined>({
      text: 'ab',
      operations: [op('o1')],
    });
    store.bindSnapshot(snapshot);
    expect(store.form.baseText().value().map((n) => n.data)).toEqual([
      'a',
      'b',
    ]);
    snapshot.set({ text: 'c', operations: [] });
    expect(store.form.baseText().value().map((n) => n.data)).toEqual(['c']);
    expect(store.form.operations().value()).toEqual([]);
  });

  it('should be invalid without base text', () => {
    expect(store.form().invalid()).toBe(true);
    store.setBaseText(GveBaseTextService.stringToBaseChars('a'));
    expect(store.form().invalid()).toBe(false);
  });

  it('should mark base text and operations as changed when set', () => {
    store.setBaseText(GveBaseTextService.stringToBaseChars('a'));
    store.setOperations([op('o1')]);
    expect(store.form.baseText().dirty()).toBe(true);
    expect(store.form.operations().dirty()).toBe(true);
  });

  it('should give copies of the draft', () => {
    store.setOperations([op('o1')]);
    const snapshot = store.getSnapshot();
    expect(snapshot.operations).toEqual([op('o1')]);
    snapshot.operations[0].id = 'x';
    expect(store.form.operations().value()[0].id).toBe('o1');
  });

  it('should set the result of a run', () => {
    const before = vi.fn();
    store.run([], [op('o1')], before);
    expect(store.busy()).toBe(true);
    const r = result();
    respond(calls[0], { result: r });
    expect(before).toHaveBeenCalledWith(r);
    expect(store.result()).toBe(r);
    expect(store.busy()).toBe(false);
  });

  it('should let the latest run win', () => {
    store.run([], [op('o1')]);
    store.run([], [op('o2')]);
    expect(calls[0].observed).toBe(false);
    const r = result('v2');
    respond(calls[1], { result: r });
    expect(store.result()).toBe(r);
  });

  it('should report a non-fatal error keeping the result', () => {
    const r = result();
    store.run([], [op('o1')]);
    respond(calls[0], { result: r });
    store.run([], [op('o1')]);
    respond(calls[1], { error: 'bad op' });
    expect(snackBar.open).toHaveBeenCalledWith('bad op', 'OK');
    expect(store.result()).toBe(r);
    expect(store.busy()).toBe(false);
  });

  it('should report a failed run', () => {
    store.run([], [op('o1')]);
    calls[0].error(new Error('down'));
    expect(snackBar.open).toHaveBeenCalledWith('Error running operations', 'OK');
    expect(store.busy()).toBe(false);
  });

  it('should cancel the run in progress when clearing the result', () => {
    store.run([], [op('o1')]);
    store.clearResult();
    expect(store.busy()).toBe(false);
    expect(calls[0].observed).toBe(false);
    expect(store.result()).toBeUndefined();
  });

  describe('simulation check', () => {
    // "abc" with "c" deleted: v0 = 1,2,3; v1 = 1,2
    const text = () => GveBaseTextService.stringToBaseChars('abc');
    const del: CharChainOperation = {
      id: 'd',
      type: OperationType.delete,
      at: 3,
      run: 1,
    };
    const backend = (v1: number[]): CharChainResult => ({
      ...result(),
      versionNodeIds: { v0: [1, 2, 3], v1 },
    });

    it('should not warn when the backend matches the simulation', () => {
      store.run(text(), [del]);
      respond(calls[0], { result: backend([1, 2]) });
      expect(snackBar.open).not.toHaveBeenCalled();
    });

    it('should warn when the backend differs from the simulation', () => {
      store.run(text(), [del]);
      respond(calls[0], { result: backend([1, 3]) });
      expect(store.result()).toBeDefined();
      expect(snackBar.open).toHaveBeenCalledTimes(1);
      expect(snackBar.open).toHaveBeenCalledWith(
        expect.stringContaining('differ from the backend in v1'),
        'OK',
      );
    });

    it('should prefer the unknown input tags warning', () => {
      const r = backend([1, 3]);
      r.steps = [
        { operation: del, inputTag: 'v9', outputTag: 'v1', refNodeIds: [] },
      ];
      store.run(text(), [del]);
      respond(calls[0], { result: r });
      expect(snackBar.open).toHaveBeenCalledTimes(1);
      expect(snackBar.open).toHaveBeenCalledWith(
        expect.stringContaining('Unknown input version'),
        'OK',
      );
    });
  });

  it('should warn about unknown input tags', () => {
    const r = result();
    r.steps = [
      {
        operation: op('o1'),
        inputTag: 'v9',
        outputTag: 'v1',
        refNodeIds: [],
      },
    ];
    store.run([], [op('o1')]);
    respond(calls[0], { result: r });
    expect(snackBar.open).toHaveBeenCalledWith(
      expect.stringContaining('Unknown input version'),
      'OK',
    );
  });
});
