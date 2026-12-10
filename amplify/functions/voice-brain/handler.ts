import type { AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/voice-brain';
import type { Schema } from '../../data/resource';
import { respond } from './logic';
import { presignGet } from '../shared/s3';
import type { VoiceBrainInput, VoiceBrainOutput } from './types';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
// Acceso por IAM (allow.resource(voiceBrain) en el schema): por eso la autorización
// de miembros se comprueba a mano en assertMember().
const client = generateClient<Schema>();

const signAudioUrl = (s3Key: string) => {
  const bucket = process.env.STORAGE_BUCKET_NAME;
  if (!bucket) throw new Error('STORAGE_BUCKET_NAME no configurada');
  return presignGet(bucket, s3Key);
};

export const handler = (event: AppSyncResolverEvent<VoiceBrainInput> | VoiceBrainInput): Promise<VoiceBrainOutput> =>
  respond(client, event, { signAudioUrl });
