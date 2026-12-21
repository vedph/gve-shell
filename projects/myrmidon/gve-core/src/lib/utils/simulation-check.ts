import { CharChainOperation } from '../models';
import { SimulatedNode, TextVersionSimulator } from '../dsl/text-version-simulator';

/**
 * A difference between the simulated versions of a text and those produced
 * by the backend.
 */
export interface SimulationMismatch {
  /**
   * The version tag.
   */
  tag: string;
  /**
   * The node IDs of the simulated version, or undefined when the simulation
   * has no such version.
   */
  simulated?: readonly number[];
  /**
   * The node IDs of the backend version, or undefined when the backend has
   * no such version.
   */
  actual?: readonly number[];
}

const sameIds = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Compare the versions produced by the backend running the specified
 * operations with those simulated in the browser (see
 * `TextVersionSimulator`), which the simple editor relies on to resolve
 * text references. Any difference means that the simulation does not
 * mirror the backend, e.g. because of a bug in either.
 *
 * @param baseText The base text nodes.
 * @param operations The operations run.
 * @param versionNodeIds The node IDs of each version, as returned by the
 * backend.
 * @returns The differences, empty if none.
 */
export function compareSimulation(
  baseText: readonly SimulatedNode[],
  operations: readonly CharChainOperation[],
  versionNodeIds: { [tag: string]: number[] },
): SimulationMismatch[] {
  const sim = new TextVersionSimulator(baseText);
  for (const op of operations) {
    sim.execute(op);
  }
  const mismatches: SimulationMismatch[] = [];
  const tags = new Set([...sim.tags, ...Object.keys(versionNodeIds)]);
  for (const tag of tags) {
    const simulated = sim.getIds(tag);
    const actual = versionNodeIds[tag];
    if (!simulated || !actual || !sameIds(simulated, actual)) {
      mismatches.push({ tag, simulated, actual });
    }
  }
  return mismatches;
}
