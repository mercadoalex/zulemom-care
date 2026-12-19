import type { AppSyncResolverEvent } from 'aws-lambda';
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { AdminDeleteUserCommand, CognitoIdentityProviderClient, ListUsersCommand } from '@aws-sdk/client-cognito-identity-provider';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/delete-circle';
import type { Schema } from '../../data/resource';
import { deleteCircleAndData, type DeleteCircleArgs } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const s3 = new S3Client({});
const idp = new CognitoIdentityProviderClient({});

const poolId = () => {
  const id = process.env.USER_POOL_ID;
  if (!id) throw new Error('USER_POOL_ID no está definido');
  return id;
};

export const handler = (event: AppSyncResolverEvent<DeleteCircleArgs>) =>
  deleteCircleAndData(
    client,
    {
      deleteObject: async (key) => {
        const bucket = process.env.STORAGE_BUCKET_NAME;
        if (!bucket) throw new Error('STORAGE_BUCKET_NAME no configurada');
        await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      },
      usernameBySub: async (sub) => {
        // El sub viene de un CareMember de la base, pero se limpia igual antes de ponerlo en el filtro.
        const res = await idp.send(new ListUsersCommand({ UserPoolId: poolId(), Filter: `sub = "${sub.replace(/[^A-Za-z0-9-]/g, '')}"`, Limit: 2 }));
        return res.Users?.[0]?.Username ?? null;
      },
      deleteUser: async (username) => {
        try {
          await idp.send(new AdminDeleteUserCommand({ UserPoolId: poolId(), Username: username }));
        } catch (e) {
          if ((e as { name?: string }).name !== 'UserNotFoundException') throw e; // ya no existe: nada que borrar
        }
      },
      now: () => Date.now(),
    },
    event,
  );
