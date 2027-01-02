import { PinpointSMSVoiceV2Client, SendTextMessageCommand } from '@aws-sdk/client-pinpoint-sms-voice-v2';
import type { Context, DynamoDBStreamEvent } from 'aws-lambda';
import { CreateScheduleCommand, SchedulerClient } from '@aws-sdk/client-scheduler';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/alert-notifier';
import type { Schema } from '../../data/resource';
import { escalateHelp, notifyAlert, type AlertNotifierDeps } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const sms = new PinpointSMSVoiceV2Client({});
const scheduler = new SchedulerClient({});

/**
 * Disparador: DynamoDB Stream de la tabla Alert (backend.ts), solo eventos INSERT. Una alerta por registro; los registros
 * se procesan en orden y un error en uno no lanza (el stream reintentaría y repetiría SMS). Ver docs/NOTIFICATIONS.md.
 *
 * Variables de entorno: SMS_ORIGINATION_IDENTITY (Sender ID, número, ID o ARN del pool de AWS End User Messaging SMS),
 * APP_URL. SMS_CONFIGURATION_SET (opcional, eventos de entrega).
 */
const sendSms: AlertNotifierDeps['sendSms'] = async ({ to, body }) => {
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
};

/**
 * Revisión de "nadie contestó": un horario de EventBridge Scheduler de una sola vez que vuelve a invocar esta Lambda
 * con { escalateAlertId } y se borra solo. Rol: HELP_SCHEDULER_ROLE_ARN (backend.ts).
 */
const scheduleEscalation = (functionArn: string) => async (alertId: string, at: Date) => {
  const role = process.env.HELP_SCHEDULER_ROLE_ARN;
  if (!role) throw new Error('HELP_SCHEDULER_ROLE_ARN no definido');
  await scheduler.send(
    new CreateScheduleCommand({
      Name: `zc-ayuda-${alertId}`.slice(0, 64),
      ScheduleExpression: `at(${at.toISOString().slice(0, 19)})`,
      ScheduleExpressionTimezone: 'UTC',
      FlexibleTimeWindow: { Mode: 'OFF' },
      ActionAfterCompletion: 'DELETE',
      Target: { Arn: functionArn, RoleArn: role, Input: JSON.stringify({ escalateAlertId: alertId }) },
    }),
  );
};

/**
 * Disparadores:
 *  - DynamoDB Stream de la tabla Alert (backend.ts), solo INSERT. Un error en un registro no lanza (el stream
 *    reintentaría y repetiría SMS).
 *  - { escalateAlertId }: la revisión de 5 minutos de una alerta "necesita algo" (shared/help.ts).
 * Ver docs/NOTIFICATIONS.md.
 *
 * Variables de entorno: SMS_ORIGINATION_IDENTITY (Sender ID, número, ID o ARN del pool de AWS End User Messaging SMS),
 * APP_URL, HELP_SCHEDULER_ROLE_ARN. SMS_CONFIGURATION_SET (opcional, eventos de entrega).
 */
export const handler = async (event: DynamoDBStreamEvent | { escalateAlertId: string }, context: Context) => {
  const deps: AlertNotifierDeps = { appUrl: process.env.APP_URL, sendSms, scheduleEscalation: scheduleEscalation(context.invokedFunctionArn) };
  if ('escalateAlertId' in event) {
    const r = await escalateHelp(client, event.escalateAlertId, deps);
    console.log(`alert-notifier: revisión de ${event.escalateAlertId}: ${JSON.stringify(r)}`);
    return r;
  }
  for (const record of event.Records) {
    if (record.eventName !== 'INSERT') continue;
    const alertId = record.dynamodb?.Keys?.id?.S;
    if (!alertId) continue;
    try {
      await notifyAlert(client, alertId, deps);
    } catch (e) {
      console.error('alert-notifier: falló la alerta %s', alertId, e);
    }
  }
  return { batchItemFailures: [] };
};
