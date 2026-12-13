import { randomInt } from 'node:crypto';
import type { APIGatewayProxyEventV2, AppSyncResolverEvent } from 'aws-lambda';
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/tablet-link';
import type { Schema } from '../../data/resource';
import { makeTabletPassword } from '../shared/tablet';
import { linkTablet, unlinkTablet, type TabletCognitoPort, type TabletDeps } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const idp = new CognitoIdentityProviderClient({});

const poolId = () => {
  const id = process.env.USER_POOL_ID;
  if (!id) throw new Error('USER_POOL_ID no está definido');
  return id;
};

const cognito: TabletCognitoPort = {
  async createDevice(email, password) {
    const res = await idp.send(
      new AdminCreateUserCommand({
        UserPoolId: poolId(),
        Username: email,
        MessageAction: 'SUPPRESS', // la tableta no tiene correo
        UserAttributes: [{ Name: 'email', Value: email }, { Name: 'email_verified', Value: 'true' }],
      }),
    );
    const u = res.User;
    if (!u?.Username) throw new Error('Cognito no devolvió el usuario');
    // Contraseña permanente: la tableta entra sola, sin pantalla de "cambie su contraseña".
    await idp.send(new AdminSetUserPasswordCommand({ UserPoolId: poolId(), Username: u.Username, Password: password, Permanent: true }));
    return { username: u.Username, sub: u.Attributes?.find((a) => a.Name === 'sub')?.Value ?? '' };
  },
  async addToTabletGroup(username) {
    await idp.send(new AdminAddUserToGroupCommand({ UserPoolId: poolId(), Username: username, GroupName: 'TABLET' }));
  },
  async deleteUser(username) {
    await idp.send(new AdminDeleteUserCommand({ UserPoolId: poolId(), Username: username }));
  },
};
const deps: TabletDeps = { cognito, password: () => makeTabletPassword(randomInt) };

const json = (statusCode: number, body: unknown) => ({ statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) });

/**
 * Dos entradas:
 *  - Function URL (CORS solo la app, backend.ts): POST {"code": "K7QM-2XPA"} desde /tableta → la cuenta de la tableta.
 *  - AppSync: unlinkTablet(linkId).
 */
export const handler = async (event: APIGatewayProxyEventV2 | AppSyncResolverEvent<{ linkId: string }>) => {
  if ('requestContext' in event && 'http' in (event.requestContext as object)) {
    const e = event as APIGatewayProxyEventV2;
    if (e.requestContext.http.method !== 'POST') return json(405, { error: 'Método no permitido' });
    try {
      const raw = e.isBase64Encoded && e.body ? Buffer.from(e.body, 'base64').toString('utf8') : (e.body ?? '');
      const code = String((JSON.parse(raw || '{}') as { code?: unknown }).code ?? '').slice(0, 20);
      return json(200, await linkTablet(client, deps, code));
    } catch (err) {
      console.warn('tablet-link: no se pudo vincular', err instanceof Error ? err.message : err);
      return json(400, { error: err instanceof Error ? err.message : 'No se pudo vincular' });
    }
  }
  return unlinkTablet(client, deps, event as AppSyncResolverEvent<{ linkId: string }>);
};
