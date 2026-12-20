import type { AppSyncResolverEvent } from 'aws-lambda';
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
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

/** voiceUrl, familyPhotos, fotos de medicinas y borrados. La lógica y las comprobaciones de permisos están en logic.ts. */
export const handler = (event: AppSyncResolverEvent<Record<string, string>>) =>
  mediaUrl(client, {
    signUrl: (key) => presignGet(bucket(), key),
    deleteObject: async (key) => void (await s3.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }))),
    copyObject: async (from, to) => void (await s3.send(new CopyObjectCommand({ Bucket: bucket(), CopySource: `${bucket()}/${from}`, Key: to }))),
    // Tamaño (HeadObject) y los primeros 16 bytes (GetObject con Range): no se descarga la foto completa.
    inspectObject: async (key) => {
      try {
        const head = await s3.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
        const part = await s3.send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: 'bytes=0-15' }));
        return { size: head.ContentLength ?? 0, head: part.Body ? await part.Body.transformToByteArray() : new Uint8Array() };
      } catch (e) {
        if ((e as { name?: string }).name === 'NotFound' || (e as { name?: string }).name === 'NoSuchKey') return null;
        throw e;
      }
    },
  }, event);
