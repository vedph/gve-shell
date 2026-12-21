import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/angular';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { DialogService } from '@myrmidon/ngx-mat-tools';

import {
  getSimulatorVersions,
  SimpleTextPaneComponent,
  SimpleTextSelection,
  SimpleTextVersion,
} from './simple-text-pane.component';
import { OperationType } from '../../models';
import { TextVersionSimulator } from '../../dsl/text-version-simulator';
import { TextSpan } from '../../services/text-ref.service';

// base "abc\nde" (IDs 1-6); v1 replaces "b" (ID 2) with "XY" (IDs 7-8)
function buildVersions(): SimpleTextVersion[] {
  const simulator = TextVersionSimulator.fromString('abc\nde');
  simulator.execute({
    id: 'r',
    type: OperationType.replace,
    at: 2,
    run: 1,
    value: 'XY',
  });
  return getSimulatorVersions(simulator);
}

describe('getSimulatorVersions', () => {
  it('should get all the versions in tag order with their nodes', () => {
    const versions = buildVersions();
    expect(versions.map((v) => v.tag)).toEqual(['v0', 'v1']);
    expect(versions[0].text.map((n) => n.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(versions[1].text.map((n) => n.data).join('')).toBe('aXYc\nde');
    expect(versions[1].text.map((n) => n.id)).toEqual([1, 7, 8, 3, 4, 5, 6]);
    expect(versions[1].text.map((n) => n.index)).toEqual([
      0, 1, 2, 3, 4, 5, 6,
    ]);
    // special characters get a printable label
    expect(versions[0].text[3].label).toBe('\u2193');
  });

  it('should get only the base text with no operations', () => {
    const versions = getSimulatorVersions(TextVersionSimulator.fromString(''));
    expect(versions).toEqual([{ tag: 'v0', text: [] }]);
  });
});

describe('SimpleTextPaneComponent', () => {
  let dialog: { confirm: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    dialog = { confirm: vi.fn(() => of(true)) };
  });

  async function setup(inputs: Record<string, unknown> = {}) {
    const texts: string[] = [];
    const runs: number[] = [];
    const selections: SimpleTextSelection[] = [];
    const result = await render(SimpleTextPaneComponent, {
      inputs: { versions: buildVersions(), ...inputs },
      on: {
        baseTextSet: (t: string) => texts.push(t),
        runRequest: () => runs.push(1),
        selectionChange: (s: SimpleTextSelection) => selections.push(s),
      },
      providers: [
        { provide: DialogService, useValue: dialog },
        { provide: Clipboard, useValue: { copy: () => true } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
      ],
    });
    await result.fixture.whenStable();
    const host = result.fixture.nativeElement as HTMLElement;
    const text = () =>
      Array.from(host.querySelectorAll('[data-seg-id]'))
        .map((e) => Number(e.getAttribute('data-seg-id')))
        .join(',');
    const seg = (id: number) =>
      host.querySelector(`[data-seg-id="${id}"]`) as HTMLElement;
    const fill = (id: number) =>
      (seg(id).querySelector('.text-rect') as SVGElement).style.fill;
    const settle = async () => {
      result.fixture.detectChanges();
      await result.fixture.whenStable();
    };
    return {
      ...result,
      c: result.fixture.componentInstance,
      host,
      text,
      seg,
      fill,
      settle,
      texts,
      runs,
      selections,
    };
  }

  describe('base text input', () => {
    it('should show the text input with no versions', async () => {
      const { host } = await setup({ versions: [] });
      expect(host.querySelector('textarea')).toBeTruthy();
      expect(host.querySelector('gve-base-text-view')).toBeNull();
      // no cancel without a text to return to
      expect(screen.queryByRole('button', { name: /cancel/ })).toBeNull();
      expect(
        screen.getByRole('button', { name: /set base text/ }),
      ).toBeDisabled();
    });

    it('should show the text input with an empty base text', async () => {
      const { host } = await setup({ versions: [{ tag: 'v0', text: [] }] });
      expect(host.querySelector('textarea')).toBeTruthy();
    });

    it('should emit a new text without confirmation if no operations', async () => {
      const { host, texts, settle } = await setup({ versions: [] });
      const area = host.querySelector('textarea')!;
      fireEvent.input(area, { target: { value: 'hello' } });
      await settle();
      fireEvent.click(screen.getByRole('button', { name: /set base text/ }));
      expect(dialog.confirm).not.toHaveBeenCalled();
      expect(texts).toEqual(['hello']);
    });

    it('should start a new text from the current one, and cancel it', async () => {
      const { host, c, settle } = await setup();
      fireEvent.click(screen.getByRole('button', { name: 'new base text' }));
      await settle();
      expect(c.editing()).toBe(true);
      expect(host.querySelector('textarea')!.value).toBe('abc\nde');
      fireEvent.click(screen.getByRole('button', { name: /cancel/ }));
      await settle();
      expect(host.querySelector('textarea')).toBeNull();
      expect(host.querySelector('gve-base-text-view')).toBeTruthy();
    });

    it('should confirm a new text when there are operations', async () => {
      const { host, texts, c, settle } = await setup({ hasOperations: true });
      c.newText();
      await settle();
      fireEvent.input(host.querySelector('textarea')!, {
        target: { value: 'new' },
      });
      await settle();
      fireEvent.click(screen.getByRole('button', { name: /set base text/ }));
      await settle();
      expect(dialog.confirm).toHaveBeenCalledTimes(1);
      expect(texts).toEqual(['new']);
      expect(c.editing()).toBe(false);
    });

    it('should not emit a new text when not confirmed', async () => {
      dialog.confirm.mockReturnValue(of(false));
      const { host, texts, c, settle } = await setup({ hasOperations: true });
      c.newText();
      await settle();
      fireEvent.input(host.querySelector('textarea')!, {
        target: { value: 'new' },
      });
      await settle();
      fireEvent.click(screen.getByRole('button', { name: /set base text/ }));
      await settle();
      expect(texts).toEqual([]);
      expect(c.editing()).toBe(true);
    });
  });

  describe('versions', () => {
    it('should show the first version by default', async () => {
      const { text } = await setup();
      expect(text()).toBe('1,2,3,4,5,6');
    });

    it('should show the version with the bound tag', async () => {
      const { text } = await setup({ tag: 'v1' });
      expect(text()).toBe('1,7,8,3,4,5,6');
    });

    it('should show the first version for an unknown tag', async () => {
      const { text } = await setup({ tag: 'v9' });
      expect(text()).toBe('1,2,3,4,5,6');
    });

    it('should step across versions', async () => {
      const { text, c, settle } = await setup();
      const prev = screen.getByRole('button', { name: 'previous version' });
      const next = screen.getByRole('button', { name: 'next version' });
      expect(prev).toBeDisabled();
      fireEvent.click(next);
      await settle();
      expect(c.tag()).toBe('v1');
      expect(text()).toBe('1,7,8,3,4,5,6');
      expect(next).toBeDisabled();
      expect(prev).not.toBeDisabled();
      fireEvent.click(prev);
      await settle();
      expect(c.tag()).toBe('v0');
    });

    it('should select a version', async () => {
      const { c, text, settle } = await setup();
      c.selectTag('v1');
      await settle();
      expect(text()).toBe('1,7,8,3,4,5,6');
    });
  });

  describe('highlights', () => {
    it('should highlight the spans of the version shown', async () => {
      const highlights: TextSpan[] = [
        { index: 1, length: 2 },
        { index: 5, length: 1 },
      ];
      const { fill, host } = await setup({
        tag: 'v1',
        highlights,
        highlightColors: ['#000080', '#008000'],
      });
      const navy = /000080|0, 0, 128/;
      const green = /008000|0, 128, 0/;
      // v1 = a(1) X(7) Y(8) c(3) LF(4) d(5) e(6)
      expect(fill(7)).toMatch(navy);
      expect(fill(8)).toMatch(navy);
      expect(fill(5)).toMatch(green);
      expect(fill(1)).not.toMatch(navy);
      expect(fill(3)).not.toMatch(navy);
      expect(host.querySelector('.sr-only')!.textContent).toContain(
        'version v1: 2 references highlighted',
      );
    });

    it('should let an earlier span win on overlaps', async () => {
      const { c } = await setup({
        highlights: [
          { index: 0, length: 2 },
          { index: 1, length: 2 },
        ],
        highlightColors: ['red', 'blue'],
      });
      const map = c.highlightMap();
      expect(map.get(1)).toBe('red');
      expect(map.get(2)).toBe('red');
      expect(map.get(3)).toBe('blue');
    });

    it('should clip spans out of the text', async () => {
      const { c } = await setup({
        highlights: [{ index: 4, length: 10 }],
      });
      expect([...c.highlightMap().keys()]).toEqual([5, 6]);
    });

    it('should have no color function without highlights', async () => {
      const { c } = await setup();
      expect(c.colorFn()).toBeUndefined();
    });
  });

  describe('run', () => {
    it('should request a run', async () => {
      const { runs } = await setup();
      fireEvent.click(screen.getByRole('button', { name: 'run operations' }));
      expect(runs).toEqual([1]);
    });

    it('should disable run when it cannot run', async () => {
      await setup({ canRun: false });
      expect(
        screen.getByRole('button', { name: 'run operations' }),
      ).toBeDisabled();
    });

    it('should show progress when busy', async () => {
      const { runs, c } = await setup({ busy: true });
      expect(
        screen.queryByRole('button', { name: 'run operations' }),
      ).toBeNull();
      expect(screen.getByLabelText('running operations')).toBeTruthy();
      c.run();
      expect(runs).toEqual([]);
      expect(
        screen.getByRole('button', { name: 'new base text' }),
      ).toBeDisabled();
    });
  });

  describe('selection', () => {
    it('should emit selections as spans of the version shown', async () => {
      const { seg, selections, settle } = await setup({ tag: 'v1' });
      fireEvent.pointerDown(seg(7), { button: 0 });
      fireEvent.pointerMove(seg(3));
      fireEvent.pointerUp(seg(3), { button: 0 });
      await settle();
      const last = selections[selections.length - 1];
      expect(last.tag).toBe('v1');
      expect(last.span).toEqual({ index: 1, length: 3 });
      expect(last.nodes.map((n) => n.id)).toEqual([7, 8, 3]);
    });
  });
});
