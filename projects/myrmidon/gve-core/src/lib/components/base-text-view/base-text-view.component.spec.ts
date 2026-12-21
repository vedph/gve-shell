import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/angular';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SEGMENTED_TEXT_COORDS_DEBOUNCE } from '@myrmidon/cadmus-text-segment';

import {
  BaseTextCharClick,
  BaseTextSelection,
  BaseTextViewComponent,
} from './base-text-view.component';
import { CharNode } from '../../models';
import { GveBaseTextService } from '../../services/gve-base-text.service';

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('BaseTextViewComponent', () => {
  let clipboard: { copy: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    clipboard = { copy: vi.fn(() => true) };
    snackBar = { open: vi.fn() };
  });

  // default text "abc\nde": IDs a=1 b=2 c=3 LF=4 d=5 e=6
  async function setup(
    text: CharNode[] | string = 'abc\nde',
    inputs: Record<string, unknown> = {},
  ) {
    const selections: BaseTextSelection[] = [];
    const clicks: BaseTextCharClick[] = [];
    const result = await render(BaseTextViewComponent, {
      inputs: {
        text:
          typeof text === 'string'
            ? GveBaseTextService.stringToBaseChars(text)
            : text,
        ...inputs,
      },
      on: {
        selectionChange: (s: BaseTextSelection) => selections.push(s),
        charClick: (c: BaseTextCharClick) => clicks.push(c),
      },
      providers: [
        { provide: Clipboard, useValue: clipboard },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    await result.fixture.whenStable();
    const host = result.fixture.nativeElement as HTMLElement;
    const seg = (id: number) =>
      host.querySelector(`[data-seg-id="${id}"]`) as HTMLElement;
    const segIds = (selector = '') =>
      Array.from(host.querySelectorAll(`[data-seg-id]${selector}`)).map((e) =>
        Number(e.getAttribute('data-seg-id')),
      );
    const viewport = host.querySelector('.viewport') as HTMLElement;
    const click = (id: number, init: PointerEventInit = {}) => {
      fireEvent.pointerDown(seg(id), { button: 0, ...init });
      fireEvent.pointerUp(seg(id), { button: 0, ...init });
    };
    const drag = (from: number, to: number) => {
      fireEvent.pointerDown(seg(from), { button: 0 });
      fireEvent.pointerMove(seg(to));
      fireEvent.pointerUp(seg(to), { button: 0 });
    };
    const settle = async () => {
      result.fixture.detectChanges();
      await result.fixture.whenStable();
    };
    return {
      ...result,
      c: result.fixture.componentInstance,
      host,
      seg,
      segIds,
      viewport,
      click,
      drag,
      settle,
      selections,
      clicks,
    };
  }

  describe('rendering', () => {
    it('should render a block per line, each ending with its LF', async () => {
      const { host, c } = await setup();
      const blocks = host.querySelectorAll('cadmus-text-segment-block-view');
      expect(blocks.length).toBe(2);
      const ids = (i: number) =>
        Array.from(blocks[i].querySelectorAll('[data-seg-id]')).map((e) =>
          Number(e.getAttribute('data-seg-id')),
        );
      expect(ids(0)).toEqual([1, 2, 3, 4]);
      expect(ids(1)).toEqual([5, 6]);
      // the LF is displayed with its label
      expect(
        blocks[0].querySelector('[data-seg-id="4"]')!.getAttribute(
          'aria-label',
        ),
      ).toBe('\u2193');
      // segments carry their node and position
      const segment = c.blocks()[1].segments[0];
      expect(segment.payload).toBe(c.text()[4]);
      expect(segment.index).toBe(4);
    });

    it('should end with an empty line after a final LF', async () => {
      const { host } = await setup('ab\n');
      const blocks = host.querySelectorAll('cadmus-text-segment-block-view');
      expect(blocks.length).toBe(2);
      expect(blocks[1].querySelectorAll('[data-seg-id]').length).toBe(0);
    });

    it('should render nothing for empty text', async () => {
      await setup([]);
      expect(screen.getByText('no text')).toBeTruthy();
    });

    it('should show IDs but not indexes by default', async () => {
      const { host } = await setup();
      expect(host.querySelectorAll('.id-text').length).toBe(6);
      expect(host.querySelectorAll('.index-text').length).toBe(0);
    });

    it('should toggle indexes from the toolbar', async () => {
      const { host, settle } = await setup();
      const toggle = screen.getByRole('button', {
        name: 'show character indexes',
      });
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(toggle);
      await settle();
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      const indexes = Array.from(host.querySelectorAll('.index-text')).map(
        (e) => e.textContent,
      );
      expect(indexes).toEqual(['0', '1', '2', '3', '4', '5']);
      // IDs are still shown
      expect(host.querySelectorAll('.id-text').length).toBe(6);
    });

    it('should use indexes positions even with non-contiguous IDs', async () => {
      const nodes: CharNode[] = [
        { id: 1, label: 'a', data: 'a' },
        { id: 7, label: 'b', data: 'b' },
      ];
      const { c } = await setup(nodes);
      expect(c.blocks()[0].segments.map((s) => [s.id, s.index])).toEqual([
        [1, 0],
        [7, 1],
      ]);
    });

    it('should render line numbers only when requested', async () => {
      const { host, rerender, settle } = await setup();
      expect(host.querySelectorAll('.block-number').length).toBe(0);
      await rerender({ partialUpdate: true, inputs: { hasLineNumber: true } });
      await settle();
      const numbers = Array.from(host.querySelectorAll('.block-number')).map(
        (e) => e.textContent!.trim(),
      );
      expect(numbers).toEqual(['1', '2']);
    });

    it('should let settings override the defaults', async () => {
      const { host } = await setup('ab', {
        hasLineNumber: true,
        settings: { showIdBox: false, showBlockNumbers: false },
      });
      expect(host.querySelectorAll('.id-text').length).toBe(0);
      expect(host.querySelectorAll('.block-number').length).toBe(0);
    });

    it('should limit the height only when requested', async () => {
      const { host, rerender, settle } = await setup();
      expect(host.style.maxHeight).toBe('');
      await rerender({ partialUpdate: true, inputs: { maxHeight: '45vh' } });
      await settle();
      expect(host.style.maxHeight).toBe('45vh');
    });

    it('should apply color callbacks with a contrasting text', async () => {
      const { seg } = await setup('ab', {
        colorCallback: (n: CharNode) => (n.data === 'a' ? '#000080' : null),
        borderColorCallback: (n: CharNode) => (n.data === 'b' ? 'red' : null),
      });
      const fill = (id: number, cls: string) =>
        (seg(id).querySelector(cls) as SVGElement).style;
      expect(fill(1, '.text-rect').fill).toMatch(
        /^(#000080|rgb\(0, 0, 128\))$/,
      );
      expect(fill(1, '.text').fill).toMatch(/^(#ffffff|rgb\(255, 255, 255\))$/);
      expect(fill(1, '.text-rect').stroke).not.toBe('red');
      expect(fill(2, '.text-rect').stroke).toBe('red');
      expect(fill(2, '.text-rect').fill).not.toMatch(/000080|0, 0, 128/);
    });

    it('should keep the default text color for non-literal colors', async () => {
      const { c } = await setup('a', {
        colorCallback: () => 'var(--mat-sys-tertiary)',
      });
      const segment = c.blocks()[0].segments[0];
      expect(segment.color).toBe('var(--mat-sys-tertiary)');
      expect(segment.textColor).toBeUndefined();
    });
  });

  describe('selection', () => {
    it('should select a char on click', async () => {
      const { c, click, segIds, selections, clicks } = await setup();
      click(2);
      expect(segIds('.selected')).toEqual([2]);
      expect(selections).toEqual([
        { nodes: [c.text()[1]], range: { at: 2, run: 1 } },
      ]);
      expect(clicks.length).toBe(1);
      expect(clicks[0].node).toBe(c.text()[1]);
      expect(c.selectedIds()).toEqual([2]);
    });

    it('should select a range by dragging, across lines', async () => {
      const { drag, segIds, selections } = await setup();
      drag(2, 5);
      expect(segIds('.selected')).toEqual([2, 3, 4, 5]);
      expect(selections.length).toBe(1);
      expect(selections[0].range).toEqual({ at: 2, run: 4 });
      expect(selections[0].nodes.map((n) => n.data)).toEqual([
        'b',
        'c',
        '\n',
        'd',
      ]);
    });

    it('should extend the selection with shift+click backwards', async () => {
      const { click, selections } = await setup();
      click(5);
      click(2, { shiftKey: true });
      expect(selections[1].range).toEqual({ at: 2, run: 4 });
    });

    it('should emit a range from the first node in text order', async () => {
      // IDs not in text order, as in a version
      const nodes: CharNode[] = [
        { id: 1, label: 'a', data: 'a' },
        { id: 9, label: 'X', data: 'X' },
        { id: 3, label: 'c', data: 'c' },
      ];
      const { drag, selections } = await setup(nodes);
      drag(3, 9);
      expect(selections[0].range).toEqual({ at: 9, run: 2 });
    });

    it('should move and extend the selection with the keyboard', async () => {
      const { click, viewport, selections } = await setup();
      click(2);
      fireEvent.keyDown(viewport, { key: 'ArrowRight' });
      expect(selections[1].range).toEqual({ at: 3, run: 1 });
      fireEvent.keyDown(viewport, { key: 'ArrowRight', shiftKey: true });
      fireEvent.keyDown(viewport, { key: 'ArrowRight', shiftKey: true });
      expect(selections[3].range).toEqual({ at: 3, run: 3 });
      fireEvent.keyDown(viewport, { key: 'ArrowLeft', shiftKey: true });
      expect(selections[4].range).toEqual({ at: 3, run: 2 });
    });

    it('should emit an empty selection when cleared', async () => {
      const { click, viewport, selections, segIds } = await setup();
      click(2);
      fireEvent.keyDown(viewport, { key: 'Escape' });
      expect(segIds('.selected')).toEqual([]);
      expect(selections[1]).toEqual({ nodes: [], range: undefined });
    });

    it('should select the bound IDs', async () => {
      const { segIds, rerender, settle, selections } = await setup('abc\nde', {
        selectedIds: [5, 6],
      });
      // the initial selection is kept
      expect(segIds('.selected')).toEqual([5, 6]);
      await rerender({ partialUpdate: true, inputs: { selectedIds: [1] } });
      await settle();
      expect(segIds('.selected')).toEqual([1]);
      // binding does not emit
      expect(selections.length).toBe(0);
    });

    it('should clear the selection when the text changes', async () => {
      const { c, click, segIds, rerender, settle } = await setup();
      click(2);
      await rerender({
        partialUpdate: true,
        inputs: { text: GveBaseTextService.stringToBaseChars('xyz') },
      });
      await settle();
      expect(c.selectedIds()).toEqual([]);
      expect(segIds('.selected')).toEqual([]);
    });
  });

  describe('find', () => {
    it('should find across chars, case-insensitively', async () => {
      const { segIds, settle } = await setup('abc\nABd');
      fireEvent.input(screen.getByLabelText('find'), {
        target: { value: 'ab' },
      });
      await settle();
      // IDs: a=1 b=2 c=3 LF=4 A=5 B=6 d=7
      expect(segIds('.hit')).toEqual([1, 2, 5, 6]);
    });

    it('should not hide the selection when finding', async () => {
      const { segIds, click, settle } = await setup();
      fireEvent.input(screen.getByLabelText('find'), {
        target: { value: 'b' },
      });
      click(2);
      await settle();
      expect(segIds('.selected')).toEqual([2]);
    });
  });

  describe('coordinates', () => {
    it('should show the coordinates of the selection', async () => {
      const { drag, settle } = await setup();
      const coords = screen.getByLabelText('coordinates') as HTMLInputElement;
      drag(2, 3);
      await settle();
      expect(coords.value).toBe('2x2');
    });

    it('should select from typed coordinates', async () => {
      const { segIds, selections, settle } = await setup();
      fireEvent.input(screen.getByLabelText('coordinates'), {
        target: { value: '3x3' },
      });
      await wait(SEGMENTED_TEXT_COORDS_DEBOUNCE + 100);
      await settle();
      expect(segIds('.selected')).toEqual([3, 4, 5]);
      expect(selections[0].range).toEqual({ at: 3, run: 3 });
    });
  });

  describe('copy', () => {
    it('should disable copy buttons without selection', async () => {
      await setup();
      expect(
        screen.getByRole('button', { name: 'copy selection text' }),
      ).toBeDisabled();
      expect(
        screen.getByRole('button', { name: 'copy selection coordinates' }),
      ).toBeDisabled();
    });

    it('should copy the selected text and coordinates', async () => {
      const { drag, settle } = await setup();
      drag(3, 5);
      await settle();
      fireEvent.click(
        screen.getByRole('button', { name: 'copy selection text' }),
      );
      expect(clipboard.copy).toHaveBeenLastCalledWith('c\nd');
      fireEvent.click(
        screen.getByRole('button', { name: 'copy selection coordinates' }),
      );
      expect(clipboard.copy).toHaveBeenLastCalledWith('3x3');
      expect(snackBar.open).toHaveBeenCalledTimes(2);
    });

    it('should copy a single char coordinates as its ID', async () => {
      const { c, click } = await setup();
      click(6);
      c.copyCoordinates();
      expect(clipboard.copy).toHaveBeenLastCalledWith('6');
    });

    it('should do nothing on copy without selection', async () => {
      const { c } = await setup();
      c.copySelection();
      c.copyCoordinates();
      expect(clipboard.copy).not.toHaveBeenCalled();
      expect(snackBar.open).not.toHaveBeenCalled();
    });

    it('should copy the selected text with ctrl+C', async () => {
      const { drag, viewport } = await setup();
      drag(3, 5);
      fireEvent.keyDown(viewport, { key: 'c', ctrlKey: true });
      expect(clipboard.copy).toHaveBeenLastCalledWith('c\nd');
    });
  });

  describe('picked IDs', () => {
    it('should collect, copy and clear double-clicked IDs', async () => {
      const { c, seg, settle } = await setup();
      fireEvent.dblClick(seg(3), { button: 0 });
      fireEvent.dblClick(seg(1), { button: 0 });
      await settle();
      expect(c.pickedIds()).toBe('3 1');
      expect(screen.getByText('3 1')).toBeTruthy();
      fireEvent.click(
        screen.getByRole('button', { name: 'copy collected IDs' }),
      );
      expect(clipboard.copy).toHaveBeenCalledWith('3 1');
      fireEvent.click(
        screen.getByRole('button', { name: 'clear collected IDs' }),
      );
      await settle();
      expect(c.pickedIds()).toBe('');
      expect(screen.queryByText('3 1')).toBeNull();
    });

    it('should not copy empty IDs', async () => {
      const { c } = await setup();
      c.copyPickedIds();
      expect(clipboard.copy).not.toHaveBeenCalled();
    });
  });
});
