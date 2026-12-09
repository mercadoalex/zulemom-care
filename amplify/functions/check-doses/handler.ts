import type { EventBridgeHandler } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/check-doses';
import type { Schema } from '../../data/resource';
import { runCheckDoses } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
// Autorización por IAM (vía getAmplifyDataClientConfig): la función está declarada con allow.resource(checkDoses).
const client = generateClient<Schema>();

/** Cada 15 minutos. La lógica (y su documentación) está en logic.ts. */
export const handler: EventBridgeHandler<'Scheduled Event', null, void> = async () => {
  await runCheckDoses(client);
};
