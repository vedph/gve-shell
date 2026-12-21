import { describe, expect, it } from 'vitest';

import { CharChainOperation, OperationType } from '../models';
import { TextVersionSimulator } from './text-version-simulator';

function op(
  type: OperationType,
  at: number,
  run = 1,
  extra: Partial<CharChainOperation> = {},
): CharChainOperation {
  return { id: 'x', type, at, run, ...extra } as CharChainOperation;
}

describe('TextVersionSimulator', () => {
  describe('base text', () => {
    it('should number nodes from 1', () => {
      const sim = TextVersionSimulator.fromString('abc');
      expect(sim.getIds('v0')).toEqual([1, 2, 3]);
      expect(sim.getText('v0')).toBe('abc');
      expect(sim.lastTag).toBe('v0');
      expect(sim.tags).toEqual(['v0']);
    });

    it('should make a node for each UTF-16 unit, like the backend', () => {
      const sim = TextVersionSimulator.fromString('a\u{1D504}b');
      expect(sim.getIds('v0')).toEqual([1, 2, 3, 4]);
      expect(sim.getText('v0')).toBe('a\u{1D504}b');
    });

    it('should keep the IDs of base nodes', () => {
      const sim = new TextVersionSimulator([
        { id: 10, data: 'a' },
        { id: 20, data: 'b' },
      ]);
      sim.execute(op(OperationType.addAfter, 20, 1, { value: 'c' }));
      expect(sim.getIds('v1')).toEqual([10, 20, 21]);
    });
  });

  describe('tags', () => {
    it('should increment the last tag', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.delete, 1));
      sim.execute(op(OperationType.delete, 2));
      expect(sim.tags).toEqual(['v0', 'v1', 'v2']);
      expect(sim.lastTag).toBe('v2');
    });

    it('should bump the next tag over the maximum', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.delete, 1, 1, { outputTag: 'v5' }));
      // from v0, v1 would be <= 5
      expect(sim.getNextTag('v0')).toBe('v6');
      expect(sim.getNextTag('x')).toBe('x');
      expect(sim.getNextTag('')).toBe('v0');
    });

    it('should use an explicit input tag', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.delete, 1));
      const step = sim.execute(op(OperationType.delete, 2, 1, { inputTag: 'v0' }));
      expect(step.inputTag).toBe('v0');
      expect(step.outputTag).toBe('v2');
      expect(sim.getText('v2')).toBe('acd');
    });

    it('should sort tags like the backend', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.delete, 1, 1, { outputTag: 'v10' }));
      sim.execute(op(OperationType.delete, 2, 1, { outputTag: 'v2' }));
      expect(sim.tags).toEqual(['v0', 'v2', 'v10']);
    });

    it('should fail reusing an existing output tag', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.delete, 1));
      const step = sim.execute(
        op(OperationType.delete, 2, 1, { inputTag: 'v0', outputTag: 'v1' }),
      );
      expect(step.error).toBe('The output version v1 already exists');
    });

    it('should fail for an unknown input tag', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(
        op(OperationType.delete, 1, 1, { inputTag: 'v7' }),
      );
      expect(step.error).toBe('Unknown input version: v7');
      expect(step.outputTag).toBe('v8');
      expect(sim.getIds(step.outputTag!)).toEqual([]);
    });
  });

  describe('operations', () => {
    it('should replace, with new IDs after the maximum', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.replace, 2, 2, { value: 'XYZ' }));
      expect(sim.getIds('v1')).toEqual([1, 5, 6, 7, 4]);
      expect(sim.getText('v1')).toBe('aXYZd');
      expect(sim.getChar(6)).toBe('Y');
    });

    it('should replace a single character with nothing', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(op(OperationType.replace, 2, 1, { value: '' }));
      expect(step.error).toBeUndefined();
      expect(sim.getText('v1')).toBe('acd');
    });

    it('should replace more characters with nothing, deleting them', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(op(OperationType.replace, 2, 2, { value: '' }));
      expect(step.error).toBeUndefined();
      expect(sim.getText('v1')).toBe('ad');
    });

    it('should delete', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(op(OperationType.delete, 2, 2));
      expect(step.spans).toEqual([{ index: 1, length: 2 }]);
      expect(sim.getText('v1')).toBe('ad');
    });

    it('should add before and after', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.addBefore, 1, 1, { value: 'X' }));
      sim.execute(op(OperationType.addAfter, 4, 0, { value: 'YZ' }));
      expect(sim.getIds('v2')).toEqual([5, 1, 2, 3, 4, 6, 7]);
      expect(sim.getText('v2')).toBe('XabcdYZ');
    });

    it('should skip an add without value', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(op(OperationType.addAfter, 1, 1, { value: '' }));
      expect(step.skipped).toBe(true);
      expect(step.outputTag).toBeUndefined();
      expect(sim.tags).toEqual(['v0']);
    });

    it('should fail adding with more characters', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(op(OperationType.addAfter, 1, 2, { value: 'X' }));
      expect(step.error).toBe('An add operation must refer to a single character');
    });

    it('should move before and after', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.moveBefore, 3, 2, { to: 1 }));
      expect(sim.getText('v1')).toBe('cdab');
      sim.execute(op(OperationType.moveAfter, 3, 1, { to: 2 }));
      expect(sim.getText('v2')).toBe('dabc');
    });

    it('should fail moving into the moved text', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(op(OperationType.moveBefore, 1, 3, { to: 2 }));
      expect(step.error).toBe('The move target is inside the moved text');
    });

    it('should keep a text already in place', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const after = sim.execute(op(OperationType.moveAfter, 2, 1, { to: 1 }));
      expect(after.error).toBeUndefined();
      expect(sim.getText('v1')).toBe('abcd');
      sim.execute(op(OperationType.moveBefore, 2, 2, { to: 4 }));
      expect(sim.getText('v2')).toBe('abcd');
    });

    it('should swap', () => {
      const sim = TextVersionSimulator.fromString('abcde');
      const step = sim.execute(
        op(OperationType.swap, 4, 2, { to: 1, toRun: 1 }),
      );
      expect(sim.getText('v1')).toBe('debca');
      expect(step.spans).toEqual([
        { index: 3, length: 2 },
        { index: 0, length: 1 },
      ]);
    });

    it('should fail swapping overlapping texts', () => {
      const sim = TextVersionSimulator.fromString('abcde');
      expect(
        sim.execute(op(OperationType.swap, 1, 2, { to: 2, toRun: 2 })).error,
      ).toBe('The swapped texts overlap');
      expect(
        sim.execute(op(OperationType.swap, 1, 1, { to: 1, toRun: 1 })).error,
      ).toBe('Cannot swap a text with itself');
    });

    it('should annotate without changing the text', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(op(OperationType.annotate, 2, 2));
      expect(step.spans).toEqual([{ index: 1, length: 2 }]);
      expect(sim.getText('v1')).toBe('abcd');
    });

    it('should annotate the whole text', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const step = sim.execute(op(OperationType.annotate, 0, 0));
      expect(step.error).toBeUndefined();
      expect(step.spans).toEqual([undefined]);
    });

    it('should annotate nodes found only in ancestor versions', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(op(OperationType.delete, 2));
      const step = sim.execute(op(OperationType.annotate, 2));
      expect(step.error).toBeUndefined();
      expect(step.spans).toEqual([undefined]);
      // but not nodes which never existed
      expect(sim.execute(op(OperationType.annotate, 9)).error).toBeTruthy();
    });

    it('should use indexes as coordinates', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      sim.execute(
        op(OperationType.replace, 0, 1, { value: 'XY', atAsIndex: true }),
      );
      sim.execute(
        op(OperationType.delete, 1, 2, { atAsIndex: true }),
      );
      expect(sim.getText('v2')).toBe('Xcd');
    });

    it('should keep simulating after an error', () => {
      const sim = TextVersionSimulator.fromString('abcd');
      const failed = sim.execute(op(OperationType.delete, 9));
      expect(failed.error).toBe('Character not found in v0: 9');
      sim.execute(op(OperationType.delete, 1));
      expect(sim.getText('v1')).toBe('abcd');
      expect(sim.getText('v2')).toBe('bcd');
      expect(sim.steps.length).toBe(2);
    });
  });

  describe('resolveCoords', () => {
    const sim = TextVersionSimulator.fromString('abcd');

    it('should resolve node IDs and indexes', () => {
      expect(sim.resolveCoords('v0', 2, 2)).toEqual({ index: 1, length: 2 });
      expect(sim.resolveCoords('v0', 3, 0)).toEqual({ index: 2, length: 1 });
      expect(sim.resolveCoords('v0', 0, 1, true)).toEqual({ index: 0, length: 1 });
    });

    it('should fail for out of range coordinates', () => {
      expect(sim.resolveCoords('v9', 1, 1)).toBe('Unknown version: v9');
      expect(sim.resolveCoords('v0', 4, 1, true)).toBe(
        'Character index out of range: 4',
      );
      expect(sim.resolveCoords('v0', 3, 3)).toBe('Run out of range: 3 from 3');
    });
  });
});
