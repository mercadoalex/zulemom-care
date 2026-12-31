import type { AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/circle-write';
import type { Schema } from '../../data/resource';
import { fieldNameOf } from '../shared/appsync';
import { markVerified, renameMe, saveElder, saveMedication, saveMember, saveBackupContact, saveBookSuggestion, markBookTested, setCurrentBook, saveCoverage, saveNews, savePhoneContact, saveTvRoutine, transferAdmin, type CircleAdminArgs } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

/** Una sola Lambda para once mutaciones: el campo que se llamó decide cuál. */
export const handler = (event: AppSyncResolverEvent<CircleAdminArgs>) => {
  // Amplify Gen 2 manda `fieldName` arriba, sin `info` (ver shared/appsync.ts): leer el campo desde `info` truena.
  const field = fieldNameOf(event);
  switch (field) {
    case 'saveElder':
      return saveElder(client, event);
    case 'saveMedication':
      return saveMedication(client, event);
    case 'saveNews':
      return saveNews(client, event);
    case 'savePhoneContact':
      return savePhoneContact(client, event);
    case 'saveBackupContact':
      return saveBackupContact(client, event);
    case 'saveBookSuggestion':
      return saveBookSuggestion(client, event);
    case 'markBookTested':
      return markBookTested(client, event);
    case 'setCurrentBook':
      return setCurrentBook(client, event);
    case 'saveTvRoutine':
      return saveTvRoutine(client, event);
    case 'saveCoverage':
      return saveCoverage(client, event);
    case 'saveMember':
      return saveMember(client, event);
    case 'transferAdmin':
      return transferAdmin(client, event);
    case 'markVerified':
      return markVerified(client, event);
    case 'renameMe':
      return renameMe(client, event);
    default:
      throw new Error(`Operación desconocida: ${field}`);
  }
};
