import { randomInt } from 'node:crypto';
import type { AppSyncResolverEvent } from 'aws-lambda';
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/invite-member';
import type { Schema } from '../../data/resource';
import { deactivateCareMember, deleteCareMember, inviteCareMember, makeTempPassword, type CognitoPort, type InviteArgs } from './logic';
import { fieldNameOf } from '../shared/appsync';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const idp = new CognitoIdentityProviderClient({});
const ses = new SESv2Client({});

/** USER_POOL_ID lo pone backend.ts; SES_SENDER_EMAIL y APP_URL son variables de entorno de build (como en daily-report). */
const poolId = () => {
  const id = process.env.USER_POOL_ID;
  if (!id) throw new Error('USER_POOL_ID no está definido');
  return id;
};
const attr = (attrs: { Name?: string; Value?: string }[] | undefined, name: string) => attrs?.find((a) => a.Name === name)?.Value ?? '';

const cognito: CognitoPort = {
  async findByEmail(email) {
    // El correo se valida antes (sin comillas ni espacios), así que es seguro dentro del filtro.
    const res = await idp.send(new ListUsersCommand({ UserPoolId: poolId(), Filter: `email = "${email.replace(/"/g, '')}"`, Limit: 2 }));
    const u = res.Users?.[0];
    return u?.Username ? { username: u.Username, sub: attr(u.Attributes, 'sub'), status: u.UserStatus ?? '' } : null;
  },
  async create(email, tempPassword) {
    const res = await idp.send(
      new AdminCreateUserCommand({
        UserPoolId: poolId(),
        Username: email,
        TemporaryPassword: tempPassword,
        MessageAction: 'SUPPRESS', // el correo lo manda la app, con la marca y en español
        UserAttributes: [{ Name: 'email', Value: email }, { Name: 'email_verified', Value: 'true' }],
      }),
    );
    const u = res.User;
    if (!u?.Username) throw new Error('Cognito no devolvió el usuario');
    return { username: u.Username, sub: attr(u.Attributes, 'sub') };
  },
  async setTempPassword(username, tempPassword) {
    await idp.send(new AdminSetUserPasswordCommand({ UserPoolId: poolId(), Username: username, Password: tempPassword, Permanent: false }));
  },
  async addToGroup(username, group) {
    await idp.send(new AdminAddUserToGroupCommand({ UserPoolId: poolId(), Username: username, GroupName: group }));
  },
};

export const handler = (event: AppSyncResolverEvent<InviteArgs>) =>
  fieldNameOf(event) === 'removeCareMember' ? deleteCareMember(client, event) : fieldNameOf(event) === 'deactivateCareMember' ? deactivateCareMember(client, event) : inviteCareMember(client, {
    cognito,
    tempPassword: () => makeTempPassword(randomInt),
    appUrl: process.env.APP_URL || undefined,
    sendEmail: async (m) => {
      const sender = process.env.SES_SENDER_EMAIL;
      if (!sender) throw new Error('SES_SENDER_EMAIL no está definido');
      await ses.send(
        new SendEmailCommand({
          FromEmailAddress: sender,
          Destination: { ToAddresses: [m.to] },
          Content: {
            Simple: {
              Subject: { Data: m.subject, Charset: 'UTF-8' },
              Body: { Text: { Data: m.text, Charset: 'UTF-8' }, Html: { Data: m.html, Charset: 'UTF-8' } },
            },
          },
        }),
      );
    },
  }, event);
