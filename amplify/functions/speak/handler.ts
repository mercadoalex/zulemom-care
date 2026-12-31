import type { AppSyncResolverHandler } from 'aws-lambda';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { speakText } from './logic';

const polly = new PollyClient({});
const s3 = new S3Client({});
const voiceId = process.env.POLLY_VOICE_ID ?? 'Mia';
const bucket = process.env.STORAGE_BUCKET_NAME;

/**
 * Devuelve el audio MP3 en base64 (string). El cliente cae a speechSynthesis si falla. Las frases se guardan en S3
 * (speech-cache/, vencen a los 30 días): una frase repetida no vuelve a pagarse a Polly. La lógica está en logic.ts.
 */
export const handler: AppSyncResolverHandler<{ text: string; alexaCommand?: boolean | null }, string> = (event) =>
  speakText(event.arguments.text, {
    voiceId,
    synthesize: async (text, ssml) => {
      const res = await polly.send(new SynthesizeSpeechCommand({ Text: ssml ?? text, ...(ssml ? { TextType: 'ssml' as const } : {}), OutputFormat: 'mp3', Engine: 'neural', LanguageCode: 'es-MX', VoiceId: voiceId as 'Mia' }));
      const bytes = await res.AudioStream?.transformToByteArray();
      if (!bytes) throw new Error('Polly no devolvió audio');
      return bytes;
    },
    ...(bucket
      ? {
          getCached: async (key: string) => {
            try {
              const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
              return (await res.Body?.transformToByteArray()) ?? null;
            } catch (e) {
              if ((e as { name?: string }).name === 'NoSuchKey' || (e as { name?: string }).name === 'NotFound') return null;
              throw e;
            }
          },
          putCached: async (key: string, bytes: Uint8Array) => void (await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: 'audio/mpeg' }))),
        }
      : {}),
    log: (m) => console.log(m),
  }, { alexaCommand: !!event.arguments.alexaCommand });
