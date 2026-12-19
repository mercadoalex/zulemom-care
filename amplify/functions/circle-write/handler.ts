import type { AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/circle-write';
import type { Schema } from '../../data/resource';
import { renameMe, saveElder, saveMedication, saveMember, transferAdmin, type CircleAdminArgs } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

/** Una sola Lambda para cinco mutaciones: el campo que se llamó decide cuál. */
export const handler = (event: AppSyncResolverEvent<CircleAdminArgs>) => {
  switch (event.info.fieldName) {
    case 'saveElder':
      return saveElder(client, event);
    case 'saveMedication':
      return saveMedication(client, event);
    case 'saveMember':
      return saveMember(client, event);
    case 'transferAdmin':
      return transferAdmin(client, event);
    case 'renameMe':
      return renameMe(client, event);
    default:
      throw new Error(`Operación desconocida: ${event.info.fieldName}`);
  }
};
