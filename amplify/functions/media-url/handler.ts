import type { AppSyncResolverEvent } from 'aws-lambda';
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/media-url';
import type { Schema } from '../../data/resource';
import { presignGet } from '../shared/s3';
import { mediaUrl } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const s3 = new S3Client({});

const bucket = () => {
  const b = process.env.STORAGE_BUCKET_NAME;
  if (!b) throw new Error('STORAGE_BUCKET_NAME no configurada');
  return b;
};

/** voiceUrl, familyPhotos y removeFamilyPhoto. La lógica y las comprobaciones de permisos están en logic.ts. */
export const handler = (event: AppSyncResolverEvent<Record<string, string>>) =>
  mediaUrl(client, {
    signUrl: (key) => presignGet(bucket(), key),
    deleteObject: async (key) => void (await s3.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }))),
  }, event);
