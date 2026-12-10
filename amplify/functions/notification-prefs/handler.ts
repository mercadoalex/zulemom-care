import type { AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/notification-prefs';
import type { Schema } from '../../data/resource';
import { saveNotificationPrefs, type SavePrefsArgs } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

export const handler = (event: AppSyncResolverEvent<SavePrefsArgs>) => saveNotificationPrefs(client, event);
