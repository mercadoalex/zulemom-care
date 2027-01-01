import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/memorial-public';
import type { Schema } from '../../data/resource';
import { presignGet } from '../shared/s3';
import { lightCandle, viewByToken } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

const bucket = () => {
  const b = process.env.STORAGE_BUCKET_NAME;
  if (!b) throw new Error('STORAGE_BUCKET_NAME no configurada');
  return b;
};
const deps = { signUrl: (key: string) => presignGet(bucket(), key) };

const json = (statusCode: number, body: unknown): APIGatewayProxyResultV2 => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  body: JSON.stringify(body),
});

/**
 * Function URL pública (CORS en backend.ts, solo el dominio de la app). La página /memorial/<token> la llama:
 *   GET  ?t=<token>                        -> el memorial
 *   POST {"token": "...", "visitor": "...", "name"?: "...", "place"?: "..."} -> enciende una vela
 */
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const method = event.requestContext.http.method;
  try {
    if (method === 'GET') return json(200, await viewByToken(client as never, deps, event.queryStringParameters?.t ?? ''));
    if (method === 'POST') {
      const raw = event.isBase64Encoded && event.body ? Buffer.from(event.body, 'base64').toString('utf8') : (event.body ?? '');
      const parsed = JSON.parse(raw || '{}') as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json(400, { error: 'No se pudo encender la vela.' });
      const body = parsed as { token?: string; visitor?: string; name?: unknown; place?: unknown };
      return json(200, await lightCandle(client as never, deps, body.token, body.visitor, { name: body.name, place: body.place }));
    }
    return json(405, { error: 'Método no permitido' });
  } catch (e) {
    // Solo se devuelven los mensajes propios (en español, pensados para el visitante); nunca el texto de un error interno.
    const msg = e instanceof Error && !(e instanceof TypeError) && !(e instanceof SyntaxError) ? e.message : 'No se pudo completar. Inténtelo de nuevo.';
    return json(400, { error: msg });
  }
};
