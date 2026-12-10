import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../amplify/data/resource';

export type DataClient = ReturnType<typeof generateClient<Schema>>;

let real: DataClient | undefined;
let override: DataClient | undefined;

/**
 * Typed Data client. A single instance: components use it as an effect dependency, and a new client
 * per render would re-run those effects forever.
 */
export const getClient = (): DataClient => override ?? (real ??= generateClient<Schema>());

/** Demo mode only: replace the AppSync client with an in-memory one (src/demo). */
export const setClientOverride = (client: DataClient) => {
  override = client;
};
