import type { EventBridgeHandler } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/check-doses';
import type { Schema } from '../../data/resource';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
// Autorización por IAM (vía getAmplifyDataClientConfig): la función está declarada con allow.resource(checkDoses).
const client = generateClient<Schema>();

export const handler: EventBridgeHandler<'Scheduled Event', null, void> = async () => {
  const now = new Date();
  console.log(`check-doses ejecutada a las ${now.toISOString()}`);

  // TODO(1): Para cada Medication activa, generar los DoseEvent PENDING del día
  //          a partir de `schedule` ("HH:mm") si todavía no existen.
  // TODO(2): Listar DoseEvent con status PENDING y scheduledAt < now - GRACE_MINUTES
  //          (query `doseEventsByStatus`, con paginación).
  // TODO(3): Marcarlos MISSED (update) y crear una Alert { severity: 'DECISION',
  //          reason, resolved: false } copiando los miembros del DoseEvent.
  // TODO(4): Idempotencia: no crear una segunda Alert para el mismo DoseEvent.
  // TODO(5): Zona horaria: definir la TZ del Elder (hoy todo se interpreta en UTC).
  void client;
};
