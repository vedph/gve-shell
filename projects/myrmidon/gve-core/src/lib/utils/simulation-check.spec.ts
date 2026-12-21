import { describe, expect, it } from 'vitest';

import { compareSimulation } from './simulation-check';
import { CharChainOperation, OperationType } from '../models';
import { GveBaseTextService } from '../services/gve-base-text.service';

describe('compareSimulation', () => {
  const text = () => GveBaseTextService.stringToBaseChars('abc');
  const del: CharChainOperation = {
    id: 'd',
    type: OperationType.delete,
    at: 2,
    run: 1,
  };

  it('should find no mismatch without operations', () => {
    expect(compareSimulation(text(), [], { v0: [1, 2, 3] })).toEqual([]);
  });

  it('should find no mismatch for matching versions', () => {
    expect(
      compareSimulation(text(), [del], { v0: [1, 2, 3], v1: [1, 3] }),
    ).toEqual([]);
  });

  it('should report a version with different nodes', () => {
    expect(
      compareSimulation(text(), [del], { v0: [1, 2, 3], v1: [1, 2] }),
    ).toEqual([{ tag: 'v1', simulated: [1, 3], actual: [1, 2] }]);
  });

  it('should report a version with the same nodes in another order', () => {
    expect(compareSimulation(text(), [], { v0: [3, 2, 1] })).toEqual([
      { tag: 'v0', simulated: [1, 2, 3], actual: [3, 2, 1] },
    ]);
  });

  it('should report a version missing in the backend', () => {
    expect(compareSimulation(text(), [del], { v0: [1, 2, 3] })).toEqual([
      { tag: 'v1', simulated: [1, 3], actual: undefined },
    ]);
  });

  it('should report a version missing in the simulation', () => {
    expect(
      compareSimulation(text(), [], { v0: [1, 2, 3], v1: [1] }),
    ).toEqual([{ tag: 'v1', simulated: undefined, actual: [1] }]);
  });
});
