import { PinpointSMSVoiceV2Client, SendTextMessageCommand } from '@aws-sdk/client-pinpoint-sms-voice-v2';
import type { DynamoDBStreamHandler } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/alert-notifier';
import type { Schema } from '../../data/resource';
import { notifyAlert } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const sms = new PinpointSMSVoiceV2Client({});

/**
 * Disparador: DynamoDB Stream de la tabla Alert (backend.ts), solo eventos INSERT. Una alerta por registro; los registros
 * se procesan en orden y un error en uno no lanza (el stream reintentaría y repetiría SMS). Ver docs/NOTIFICATIONS.md.
 *
 * Variables de entorno: SMS_ORIGINATION_IDENTITY (Sender ID, número, ID o ARN del pool de AWS End User Messaging SMS),
 * APP_URL. SMS_CONFIGURATION_SET (opcional, eventos de entrega).
 */
export const handler: DynamoDBStreamHandler = async (event) => {
  for (const record of event.Records) {
    if (record.eventName !== 'INSERT') continue;
    const alertId = record.dynamodb?.Keys?.id?.S;
    if (!alertId) continue;
    try {
      await notifyAlert(client, alertId, {
        appUrl: process.env.APP_URL,
        sendSms: async ({ to, body }) => {
          await sms.send(
            new SendTextMessageCommand({
              DestinationPhoneNumber: to,
              OriginationIdentity: process.env.SMS_ORIGINATION_IDENTITY || undefined,
              ConfigurationSetName: process.env.SMS_CONFIGURATION_SET || undefined,
              MessageBody: body,
              MessageType: 'TRANSACTIONAL',
              MaxPrice: '0.25', // tope en USD por mensaje (México cuesta ~0.10)
            }),
          );
        },
      });
    } catch (e) {
      console.error(`alert-notifier: falló la alerta ${alertId}`, e);
    }
  }
  return { batchItemFailures: [] };
};
