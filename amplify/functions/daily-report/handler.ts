import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/daily-report';
import type { Schema } from '../../data/resource';
import { DAILY_SUMMARY_MAX_TOKENS, dailySummaryPrompt, DEFAULT_SUMMARY_MODEL_ID, summaryUserMessage } from '../shared/summary-prompt';
import { runDailyReport } from './logic';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const ses = new SESv2Client({});
const bedrock = new BedrockRuntimeClient({});

/**
 * Lo invoca EventBridge Scheduler todos los días a las 20:00 America/Mexico_City (ver backend.ts).
 * SES_SENDER_EMAIL (identidad verificada en SES) y APP_URL son variables de entorno de build; ver docs/NOTIFICATIONS.md.
 * Sin remitente configurado el reporte se arma y se guarda en DailySummary, pero no se envía ningún correo.
 * Evento opcional para repetir un día a mano: { "date": "2026-12-08" }.
 */
export const handler = async (event?: { date?: string }) => {
  const sender = process.env.SES_SENDER_EMAIL;
  const ymd = event?.date && /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? event.date : undefined;
  if (!sender) console.warn('daily-report: SES_SENDER_EMAIL no está definido; no se enviarán correos.');
  return runDailyReport(client, {
    ymd,
    appUrl: process.env.APP_URL,
    sendEmail: async (m) => {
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
    // Mismo modelo y prompt que la generación dailySummary, llamados directo a Bedrock (Converse). Si falla (modelo sin
    // acceso, retirado, permisos, cuota), composeReport lo registra y usa la plantilla: el reporte siempre llega.
    summarize: async (args) => {
      const res = await bedrock.send(
        new ConverseCommand({
          modelId: process.env.SUMMARY_MODEL_ID || DEFAULT_SUMMARY_MODEL_ID,
          system: [{ text: dailySummaryPrompt(args.lang) }],
          messages: [{ role: 'user', content: [{ text: summaryUserMessage(args) }] }],
          inferenceConfig: { maxTokens: DAILY_SUMMARY_MAX_TOKENS, temperature: 0.3 },
        }),
      );
      return res.output?.message?.content?.map((c) => c.text ?? '').join('').trim() || null;
    },
  });
};
