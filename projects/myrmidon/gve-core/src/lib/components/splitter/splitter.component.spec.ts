import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import { SplitterComponent } from './splitter.component';

const KEY = 'test.split';

describe('SplitterComponent', () => {
  afterEach(() => localStorage.clear());

  async function setup(inputs: Record<string, unknown> = {}) {
    const result = await render(
      `<gve-splitter
        [direction]="direction"
        [defaultSize]="defaultSize"
        [minSize]="minSize"
        [storageKey]="storageKey"
        [swapped]="swapped"
        ariaLabel="Resize test panes"
      >
        <div splitFirst>first</div>
        <div splitSecond>second</div>
      </gve-splitter>`,
      {
        imports: [SplitterComponent],
        componentProperties: {
          direction: 'rows',
          defaultSize: 50,
          minSize: 10,
          storageKey: undefined,
          swapped: false,
          ...inputs,
        },
      },
    );
    const gutter = screen.getByRole('separator', { name: 'Resize test panes' });
    const host = result.container.querySelector('gve-splitter') as HTMLElement;
    return { ...result, gutter, host };
  }

  it('should project both panes', async () => {
    await setup();
    expect(screen.getByText('first')).toBeTruthy();
    expect(screen.getByText('second')).toBeTruthy();
  });

  it('should expose a focusable separator with its value', async () => {
    const { gutter } = await setup({ defaultSize: 40 });
    expect(gutter).toHaveAttribute('tabindex', '0');
    expect(gutter).toHaveAttribute('aria-valuenow', '40');
    expect(gutter).toHaveAttribute('aria-valuemin', '0');
    expect(gutter).toHaveAttribute('aria-valuemax', '100');
  });

  it('should lay out rows with a horizontal separator', async () => {
    const { gutter, host } = await setup();
    expect(gutter).toHaveAttribute('aria-orientation', 'horizontal');
    expect(host.style.gridTemplateRows).toContain('50fr');
    expect(host.classList).toContain('rows');
  });

  it('should lay out columns with a vertical separator', async () => {
    const { gutter, host } = await setup({ direction: 'columns' });
    expect(gutter).toHaveAttribute('aria-orientation', 'vertical');
    expect(host.style.gridTemplateColumns).toContain('50fr');
    expect(host.classList).toContain('columns');
  });

  it('should resize with the keyboard within its limits', async () => {
    const user = userEvent.setup();
    const { gutter, fixture } = await setup({ minSize: 20 });
    gutter.focus();
    await user.keyboard('{ArrowDown}');
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '52');
    await user.keyboard('{PageUp}');
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '42');
    await user.keyboard('{Home}');
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '20');
    await user.keyboard('{End}');
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '80');
    await user.keyboard('{Enter}');
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '50');
  });

  it('should use left and right arrows for columns', async () => {
    const user = userEvent.setup();
    const { gutter, fixture } = await setup({ direction: 'columns' });
    gutter.focus();
    await user.keyboard('{ArrowLeft}');
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '48');
    await user.keyboard('{ArrowDown}');
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '48');
  });

  describe('swapped', () => {
    it('should place the panes in reverse order, keeping the DOM', async () => {
      const { host, gutter } = await setup({
        direction: 'columns',
        defaultSize: 30,
        swapped: true,
      });
      expect(host.classList).toContain('swapped');
      // the second pane comes first, with the remaining size
      expect(host.style.gridTemplateColumns).toMatch(
        /^minmax\(0, 70fr\).*30fr\)$/,
      );
      expect(gutter).toHaveAttribute('aria-valuenow', '70');
      expect(gutter).toHaveAttribute(
        'aria-valuetext',
        '70% for the second pane',
      );
      const panes = host.querySelectorAll('.pane');
      expect(panes[0].textContent).toBe('first');
      expect(panes[1].textContent).toBe('second');
    });

    it('should move the gutter on screen with the keyboard', async () => {
      const user = userEvent.setup();
      const { gutter, fixture } = await setup({
        direction: 'columns',
        defaultSize: 30,
        minSize: 20,
        swapped: true,
      });
      const splitter = fixture.debugElement.query(
        (d) => d.componentInstance instanceof SplitterComponent,
      ).componentInstance as SplitterComponent;
      gutter.focus();
      // left: the leading (second) pane shrinks, the first grows
      await user.keyboard('{ArrowLeft}');
      await fixture.whenStable();
      expect(gutter).toHaveAttribute('aria-valuenow', '68');
      expect(splitter.size()).toBe(32);
      await user.keyboard('{Home}');
      await fixture.whenStable();
      expect(gutter).toHaveAttribute('aria-valuenow', '20');
      expect(splitter.size()).toBe(80);
      await user.keyboard('{End}');
      await fixture.whenStable();
      expect(gutter).toHaveAttribute('aria-valuenow', '80');
      expect(splitter.size()).toBe(20);
    });

    it('should not be swapped by default', async () => {
      const { host } = await setup({ direction: 'columns', swapped: false });
      expect(host.classList).not.toContain('swapped');
    });
  });

  it('should reset to the default size on double click', async () => {
    const user = userEvent.setup();
    const { gutter, fixture } = await setup({ defaultSize: 30 });
    gutter.focus();
    await user.keyboard('{ArrowDown}');
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '32');
    await user.dblClick(gutter);
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '30');
  });

  it('should save its size', async () => {
    const user = userEvent.setup();
    const { gutter, fixture } = await setup({ storageKey: KEY });
    gutter.focus();
    await user.keyboard('{PageDown}');
    await fixture.whenStable();
    expect(localStorage.getItem('gve-splitter:' + KEY)).toBe('60');
    // resetting removes the saved size
    await user.keyboard('{Enter}');
    await fixture.whenStable();
    expect(localStorage.getItem('gve-splitter:' + KEY)).toBeNull();
  });

  it('should restore its saved size', async () => {
    localStorage.setItem('gve-splitter:' + KEY, '60');
    const { gutter, fixture } = await setup({ storageKey: KEY });
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '60');
  });

  it('should ignore an invalid saved size', async () => {
    localStorage.setItem('gve-splitter:' + KEY, 'abc');
    const { gutter, fixture } = await setup({ storageKey: KEY });
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '50');
  });

  it('should clamp a saved size out of limits', async () => {
    localStorage.setItem('gve-splitter:' + KEY, '99');
    const { gutter, fixture } = await setup({ storageKey: KEY });
    await fixture.whenStable();
    expect(gutter).toHaveAttribute('aria-valuenow', '90');
  });
});
