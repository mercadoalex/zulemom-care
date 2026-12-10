import type { AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/phone-bridge';
import type { Schema } from '../../data/resource';
import { phoneBridge, type PhoneBridgeArgs } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

/** resolveCaller y logCall. La lógica (y su documentación) está en logic.ts. */
export const handler = (event: AppSyncResolverEvent<PhoneBridgeArgs>) => phoneBridge(client, event);
