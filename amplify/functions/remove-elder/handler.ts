import type { AppSyncResolverEvent } from 'aws-lambda';
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/remove-elder';
import type { Schema } from '../../data/resource';
import { removeElderFromCircle, type RemoveElderArgs } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const s3 = new S3Client({});

export const handler = (event: AppSyncResolverEvent<RemoveElderArgs>) =>
  removeElderFromCircle(client, {
    deleteObject: async (key) => {
      const bucket = process.env.STORAGE_BUCKET_NAME;
      if (!bucket) throw new Error('STORAGE_BUCKET_NAME no configurada');
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  }, event);
