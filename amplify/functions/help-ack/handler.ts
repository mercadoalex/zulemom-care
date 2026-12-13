import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/help-ack';
import type { Schema } from '../../data/resource';
import { ackHelp } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

const json = (statusCode: number, body: unknown): APIGatewayProxyResultV2 => ({ statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) });

/**
 * Function URL (CORS en backend.ts, solo el dominio de la app). La página /voy/<token> de la app la llama:
 *   GET  ?t=<token>          -> de qué se trata (no contesta)
 *   POST {"token": "<token>"} -> "Ya voy"
 */
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const method = event.requestContext.http.method;
  try {
    if (method === 'GET') return json(200, await ackHelp(client, event.queryStringParameters?.t ?? '', false));
    if (method === 'POST') {
      const raw = event.isBase64Encoded && event.body ? Buffer.from(event.body, 'base64').toString('utf8') : (event.body ?? '');
      const token = (JSON.parse(raw || '{}') as { token?: string }).token ?? '';
      return json(200, await ackHelp(client, token, true));
    }
    return json(405, { error: 'Método no permitido' });
  } catch (e) {
    return json(400, { error: e instanceof Error ? e.message : 'No se pudo' });
  }
};
