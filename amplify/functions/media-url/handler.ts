import type { AppSyncResolverHandler } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/media-url';
import type { Schema } from '../../data/resource';
import { assertMember } from '../shared/auth';
import { presignGet } from '../shared/s3';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

export const handler: AppSyncResolverHandler<{ voiceId: string }, string> = async (event) => {
  const { data: voice } = await client.models.FamilyVoice.get({ id: event.arguments.voiceId });
  if (!voice) throw new Error('Mensaje no encontrado');
  assertMember(voice, event.identity);
  const bucket = process.env.STORAGE_BUCKET_NAME;
  if (!bucket) throw new Error('STORAGE_BUCKET_NAME no configurada');
  return presignGet(bucket, voice.s3Key);
};
