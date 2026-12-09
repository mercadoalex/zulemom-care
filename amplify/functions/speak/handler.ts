import type { AppSyncResolverHandler } from 'aws-lambda';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';

const polly = new PollyClient({});
const MAX_CHARS = 400; // límite de costo y de tamaño de respuesta de AppSync

/** Devuelve el audio MP3 en base64 (string). El cliente cae a speechSynthesis si falla. */
export const handler: AppSyncResolverHandler<{ text: string }, string> = async (event) => {
  const text = String(event.arguments.text ?? '').trim().slice(0, MAX_CHARS);
  if (!text) throw new Error('Texto vacío');

  const res = await polly.send(
    new SynthesizeSpeechCommand({
      Text: text,
      OutputFormat: 'mp3',
      Engine: 'neural',
      LanguageCode: 'es-MX',
      VoiceId: (process.env.POLLY_VOICE_ID ?? 'Mia') as 'Mia',
    }),
  );
  const bytes = await res.AudioStream?.transformToByteArray();
  if (!bytes) throw new Error('Polly no devolvió audio');
  // TODO: cachear por hash del texto (S3) para frases repetidas y ahorrar costo.
  return Buffer.from(bytes).toString('base64');
};
