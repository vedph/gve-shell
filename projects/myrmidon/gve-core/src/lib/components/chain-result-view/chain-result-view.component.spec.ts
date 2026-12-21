import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import { ChainResultViewComponent } from './chain-result-view.component';
import {
  ChainOperationContextStep,
  CharChainResult,
} from '../../services/gve-api.service';
import { BaseTextRange, Feature, OperationType } from '../../models';

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
// longer than the tag change debounce time
const DEBOUNCE = 250;

const feat = (name: string, value = '1'): Feature => ({
  name,
  value,
  setPolicy: 0,
});

/**
 * Base text "abc" (IDs 1-3). v1 replaces b with X (ID 4), v2 annotates.
 * So v1 and v2 have node IDs [1,4,3].
 */
function getResult(): CharChainResult {
  return {
    steps: [
      {
        operation: { id: 'o1', type: OperationType.replace, at: 2, run: 1 },
        inputTag: 'v0',
        outputTag: 'v1',
        result: 'aXc',
        refNodeIds: [],
      },
      {
        operation: { id: 'o2', type: OperationType.annotate, at: 1, run: 3 },
        inputTag: 'v1',
        outputTag: 'v2',
        result: 'aXc',
        refNodeIds: [],
      },
    ],
    chainDump: '',
    chainTags: ['', 'v0', 'v1', 'v2'],
    nodes: [
      {
        id: 1,
        label: 'a',
        data: 'a',
        sourceTag: 'v0',
        features: {
          v1: [feat('$seg-out')],
          v2: [feat('f'), feat('g'), feat('h')],
        },
      },
      { id: 2, label: 'b', data: 'b', sourceTag: 'v0', features: null },
      {
        id: 3,
        label: 'c',
        data: 'c',
        sourceTag: 'v0',
        features: { v2: [feat('h')] },
      },
      {
        id: 4,
        label: 'X',
        data: 'X',
        sourceTag: 'v1',
        features: { v2: [feat('f'), feat('h')] },
      },
    ],
    versionNodeIds: { v0: [1, 2, 3], v1: [1, 4, 3], v2: [1, 4, 3] },
    globalFeatures: {
      v0: [],
      v1: [feat('version', 'draft')],
      v2: [feat('version', 'final'), feat('g', 'x')],
    },
  };
}

async function setup(inputs: Record<string, unknown> = {}) {
  const stepPick = vi.fn<(s: ChainOperationContextStep) => void>();
  const rangePick = vi.fn<(r: BaseTextRange) => void>();
  const result = await render(ChainResultViewComponent, {
    inputs,
    on: { stepPick, rangePick },
  });
  return {
    ...result,
    c: result.fixture.componentInstance,
    stepPick,
    rangePick,
    settle: async () => {
      await wait(DEBOUNCE);
      await result.fixture.whenStable();
    },
  };
}

describe('ChainResultViewComponent', () => {
  it('should render nothing without result', async () => {
    const { container } = await setup();
    expect(container.querySelector('#container')).toBeNull();
  });

  it('should set tags and version tags from the result', async () => {
    const { c } = await setup({ result: getResult() });
    expect(c.tags()).toEqual(['v1', 'v2']);
    expect(c.versionTags()).toEqual(['draft', 'final']);
  });

  it('should select the initial step by negative index', async () => {
    const result = getResult();
    const { c, stepPick, settle } = await setup({
      result,
      initialStepIndex: -1,
    });
    expect(c.step()).toBe(result.steps[1]);
    await settle();
    expect(c.form.tag().value()).toBe('v2');
    expect(stepPick).toHaveBeenCalledWith(result.steps[1]);
  });

  it('should select the initial step by positive index', async () => {
    const result = getResult();
    const { c, settle } = await setup({ result, initialStepIndex: 0 });
    await settle();
    expect(c.step()).toBe(result.steps[0]);
    expect(c.form.tag().value()).toBe('v1');
  });

  it('should select the last step from the map without initial index', async () => {
    const result = getResult();
    const { c, settle } = await setup({ result });
    expect(c.step()).toBeUndefined();
    await settle();
    // the steps map auto-selects the last step
    expect(c.step()).toBe(result.steps[1]);
  });

  it('should ignore an out of range initial step', async () => {
    const result = getResult();
    const { c, settle } = await setup({ result, initialStepIndex: 5 });
    expect(c.step()).toBeUndefined();
    await settle();
    // only the steps map auto-selection applies
    expect(c.step()).toBe(result.steps[1]);
  });

  it('should render the step text in version order with global features', async () => {
    const { container, c, settle } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    await settle();
    expect(c.stepNodes().map((n) => n.id)).toEqual([1, 4, 3]);
    const labels = Array.from(
      container.querySelectorAll('cadmus-text-segment-view'),
    ).map((e) => e.getAttribute('aria-label'));
    expect(labels).toEqual(['a', 'X', 'c']);
    expect(c.stepGlobalFeatures()).toEqual([
      feat('version', 'final'),
      feat('g', 'x'),
    ]);
    expect(container.querySelector('#g-feats')).toHaveTextContent('v2');
  });

  it('should reset when the result is cleared', async () => {
    const { c, fixture, container } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    fixture.componentRef.setInput('result', undefined);
    await fixture.whenStable();
    expect(c.step()).toBeUndefined();
    expect(c.tags()).toEqual([]);
    expect(c.versionTags()).toEqual([]);
    expect(c.stepNodes()).toEqual([]);
    expect(c.stepGlobalFeatures()).toEqual([]);
    expect(container.querySelector('#container')).toBeNull();
  });

  it('should pick a step by tag', async () => {
    const result = getResult();
    const { c, stepPick, settle } = await setup({ result });
    await settle();
    c.form.tag().value.set('v1');
    await settle();
    expect(c.step()).toBe(result.steps[0]);
    expect(stepPick).toHaveBeenCalledWith(result.steps[0]);
  });

  it('should pick a step by staged version', async () => {
    const result = getResult();
    const { c, settle } = await setup({ result });
    await settle();
    c.form.versionTag().value.set('draft');
    await settle();
    await settle();
    expect(c.form.tag().value()).toBe('v1');
    expect(c.step()).toBe(result.steps[0]);
    c.form.versionTag().value.set(null);
    await settle();
    await settle();
    expect(c.form.tag().value()).toBeNull();
    expect(c.step()).toBeUndefined();
  });

  it('should ignore an unknown staged version', async () => {
    const { c, settle } = await setup({ result: getResult() });
    await settle();
    c.form.versionTag().value.set('nope');
    await settle();
    expect(c.form.tag().value()).toBeNull();
  });

  it('should pick a step from the steps map', async () => {
    const result = getResult();
    const { c, container, settle } = await setup({
      result,
      initialStepIndex: -1,
    });
    await settle();
    await userEvent.click(container.querySelectorAll('.step')[0]);
    await settle();
    expect(c.step()).toBe(result.steps[0]);
    // an undefined step is ignored
    c.onStepChange(undefined);
    expect(c.form.tag().value()).toBe('v1');
  });

  it('should color chars with segment features', async () => {
    const { c, container, settle } = await setup({
      result: getResult(),
      initialStepIndex: 0,
    });
    await settle();
    expect(c.getCharColor({ id: 1, label: 'a', data: 'a' })).toBe('orange');
    expect(c.getCharColor({ id: 4, label: 'X', data: 'X' })).toBeNull();
    // the color is rendered, with a contrasting text color
    const rect = (id: number) =>
      container.querySelector(
        `[data-seg-id="${id}"] .text-rect`,
      ) as SVGElement;
    const text = (id: number) =>
      container.querySelector(`[data-seg-id="${id}"] .text`) as SVGElement;
    expect(rect(1).style.fill).toBe('orange');
    expect(text(1).style.fill).toMatch(/^(#000000|rgb\(0, 0, 0\))$/);
    expect(rect(4).style.fill).not.toBe('orange');
  });

  it('should show the features of a picked char', async () => {
    const user = userEvent.setup();
    const { c, container, settle } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    await settle();
    const chars = container.querySelectorAll('cadmus-text-segment-view');
    await user.click(chars[1]);
    expect(c.selection()).toBe('X (v1)');
    expect(c.selectionFeatures()).toEqual([feat('f'), feat('h')]);
    expect(c.selectionRange()).toEqual({ at: 4, run: 1 });
    expect(container.querySelector('#n-feats')).toHaveTextContent('X (v1)');
  });

  it('should intersect the features of a picked range in version order', async () => {
    const { c, settle } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    await settle();
    // a (ID 1) + X (ID 4): IDs are not contiguous in v2
    c.onTextRangePick({ at: 1, run: 2 });
    expect(c.selection()).toBe('1×2');
    expect(c.selectionFeatures()).toEqual([feat('f'), feat('h')]);
    // a + X + c
    c.onTextRangePick({ at: 1, run: 3 });
    expect(c.selectionFeatures()).toEqual([feat('h')]);
    // X + c
    c.onTextRangePick({ at: 4, run: 2 });
    expect(c.selectionFeatures()).toEqual([feat('h')]);
  });

  it('should use the current step even if picked by initial index only', async () => {
    const { c } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    // tag control not yet set (before the view init timeout)
    expect(c.form.tag().value()).toBeNull();
    c.onTextRangePick({ at: 1, run: 2 });
    expect(c.selectionFeatures()).toEqual([feat('f'), feat('h')]);
  });

  it('should handle selections from the text view', async () => {
    const { c, container, settle } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    await settle();
    const nodes = c.stepNodes();
    // a range: a + X
    c.onTextSelectionChange({
      nodes: nodes.slice(0, 2),
      range: { at: 1, run: 2 },
    });
    expect(c.selection()).toBe('1×2');
    expect(c.selectionFeatures()).toEqual([feat('f'), feat('h')]);
    expect(c.selectionRange()).toEqual({ at: 1, run: 2 });
    // a single char: X
    c.onTextSelectionChange({ nodes: [nodes[1]], range: { at: 4, run: 1 } });
    expect(c.selection()).toBe('X (v1)');
    expect(c.selectionRange()).toEqual({ at: 4, run: 1 });
    // cleared
    c.onTextSelectionChange({ nodes: [] });
    expect(c.selection()).toBeUndefined();
    expect(c.selectionFeatures()).toEqual([]);
    expect(c.selectionRange()).toBeUndefined();
    await settle();
    expect(container.querySelector('.range')).toBeNull();
  });

  it('should select a range by dragging in the text', async () => {
    const { c, container, settle } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    await settle();
    const chars = container.querySelectorAll('cadmus-text-segment-view');
    fireEvent.pointerDown(chars[1], { button: 0 });
    fireEvent.pointerMove(chars[2]);
    fireEvent.pointerUp(chars[2], { button: 0 });
    // X + c
    expect(c.selectionRange()).toEqual({ at: 4, run: 2 });
    expect(c.selectionFeatures()).toEqual([feat('h')]);
  });

  it('should ignore single-char range picks and unknown ranges', async () => {
    const { c, settle } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    await settle();
    c.onTextRangePick({ at: 1, run: 1 });
    expect(c.selection()).toBeUndefined();
    c.onTextRangePick({ at: 2, run: 2 });
    expect(c.selectionFeatures()).toEqual([]);
  });

  describe('unknown input versions', () => {
    /**
     * A result whose second step has an unknown input tag, as returned by
     * the backend: output to that tag, with an empty text.
     */
    function getBadResult(): CharChainResult {
      const result = getResult();
      result.steps[1] = {
        ...result.steps[1],
        inputTag: 'nope',
        outputTag: 'nope',
        result: '',
      };
      result.chainTags = ['v0', 'v1'];
      delete result.versionNodeIds['v2'];
      return result;
    }

    it('should warn when the current step has an unknown input version', async () => {
      const { c, container, settle } = await setup({
        result: getBadResult(),
        initialStepIndex: -1,
      });
      await settle();
      expect(c.stepInputUnknown()).toBe(true);
      const warning = container.querySelector('#step .warning');
      expect(warning).toHaveTextContent('nope');
      expect(warning).toHaveTextContent('o2');
      // the step is also flagged in the map
      const steps = container.querySelectorAll('gve-steps-map .step');
      expect(steps[0]).not.toHaveClass('invalid');
      expect(steps[1]).toHaveClass('invalid');
    });

    it('should not warn for a valid step', async () => {
      const { c, container, settle } = await setup({
        result: getBadResult(),
        initialStepIndex: 0,
      });
      await settle();
      expect(c.stepInputUnknown()).toBe(false);
      expect(container.querySelector('#step .warning')).toBeNull();
    });
  });

  it('should limit the height of the step text', async () => {
    const { container, fixture, settle } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    await settle();
    const text = () =>
      container.querySelector('gve-base-text-view') as HTMLElement;
    expect(text().style.maxHeight).toBe('45vh');
    fixture.componentRef.setInput('textMaxHeight', '');
    await fixture.whenStable();
    expect(text().style.maxHeight).toBe('');
  });

  describe('re-runs', () => {
    /**
     * A result like getResult, with the same tags but new objects and a
     * different text for v2 (X replaced by Y, ID 5).
     */
    function getRerunResult(): CharChainResult {
      const result = getResult();
      result.steps[1].result = 'aYc';
      result.nodes.push({ id: 5, label: 'Y', data: 'Y', sourceTag: 'v2' });
      result.versionNodeIds['v2'] = [1, 5, 3];
      return result;
    }

    const labels = (container: Element) =>
      Array.from(container.querySelectorAll('#text cadmus-text-segment-view'))
        .map((e) => e.getAttribute('aria-label'))
        .join('');
    const mapTexts = (container: Element) =>
      Array.from(container.querySelectorAll('gve-steps-map .step .text')).map(
        (e) => e.textContent!.trim(),
      );
    const mapSelection = (container: Element) =>
      Array.from(container.querySelectorAll('gve-steps-map .step')).findIndex(
        (e) => e.classList.contains('selected'),
      );

    it('should follow a new result after a step was picked in the map', async () => {
      const { c, container, fixture, settle } = await setup({
        result: getResult(),
        initialStepIndex: -1,
      });
      await settle();
      await userEvent.click(container.querySelectorAll('.step')[0]);
      await settle();
      expect(labels(container)).toBe('aXc');

      const result2 = getRerunResult();
      fixture.componentRef.setInput('result', result2);
      await settle();
      await settle();
      expect(c.step()).toBe(result2.steps[1]);
      expect(labels(container)).toBe('aYc');
      expect(mapTexts(container)).toEqual(['aXc', 'aYc']);
      expect(mapSelection(container)).toBe(1);
    });

    it('should ignore map selections of steps from another result', async () => {
      const old = getResult();
      const { c, fixture, settle } = await setup({
        result: old,
        initialStepIndex: -1,
      });
      await settle();
      const result2 = getRerunResult();
      fixture.componentRef.setInput('result', result2);
      await settle();
      c.onStepChange(old.steps[0]);
      await settle();
      expect(c.step()).toBe(result2.steps[1]);
    });

    it('should pick the right step among steps with the same output tag', async () => {
      // o3 has input tag v1, so it outputs to v1 again
      const result = getResult();
      result.steps.push({
        operation: { id: 'o3', type: OperationType.annotate, at: 1, run: 1 },
        inputTag: 'v1',
        outputTag: 'v1',
        result: 'aXc!',
        refNodeIds: [],
      });
      const { c, container, stepPick, settle } = await setup({
        result,
        initialStepIndex: -1,
      });
      await settle();
      expect(c.step()).toBe(result.steps[2]);
      expect(mapTexts(container)).toEqual(['aXc', 'aXc', 'aXc!']);

      // pick the first v1 step, while the current (last) step is v1 too
      stepPick.mockClear();
      await userEvent.click(container.querySelectorAll('.step')[0]);
      await settle();
      expect(c.step()).toBe(result.steps[0]);
      expect(stepPick).toHaveBeenCalledWith(result.steps[0]);
      expect(mapSelection(container)).toBe(0);

      // and back to the last v1 step
      await userEvent.click(container.querySelectorAll('.step')[2]);
      await settle();
      expect(c.step()).toBe(result.steps[2]);
      expect(mapSelection(container)).toBe(2);
    });
  });

  it('should emit the picked range when enabled', async () => {
    const user = userEvent.setup();
    const { c, rangePick, fixture, settle } = await setup({
      result: getResult(),
      initialStepIndex: -1,
    });
    await settle();
    // nothing selected: no-op
    c.pickRange();
    expect(rangePick).not.toHaveBeenCalled();

    c.onTextRangePick({ at: 1, run: 2 });
    await fixture.whenStable();
    // disabled by default
    expect(
      screen.queryByRole('button', {
        name: 'Pick this range for the edited operation',
      }),
    ).toBeNull();
    fixture.componentRef.setInput('disabledRangePick', false);
    await fixture.whenStable();
    await user.click(
      screen.getByRole('button', {
        name: 'Pick this range for the edited operation',
      }),
    );
    expect(rangePick).toHaveBeenCalledWith({ at: 1, run: 2 });
  });
});
