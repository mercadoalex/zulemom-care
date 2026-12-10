/**
 * In-memory Data client for the logic tests. The engine lives in src/demo/memoryModels.ts and is the
 * same one demo mode uses. It does NOT emulate AppSync or its authorization rules.
 */
import { createMemoryModels } from '../src/demo/memoryModels';

export function createFakeClient() {
  const store = createMemoryModels();
  return {
    client: { models: store.models } as never,
    /** Direct access to the rows, to seed data and check results. */
    rows: store.rows,
    seed: store.seed,
  };
}
