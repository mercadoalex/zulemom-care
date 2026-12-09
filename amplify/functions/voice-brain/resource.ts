import { defineFunction } from '@aws-amplify/backend';

/**
 * Cerebro de voz compartido (Modo Zulemom web y skill de Alexa).
 * Entrada/salida: ver types.ts. Se invoca desde AppSync (mutation voiceBrain)
 * y directamente desde alexa-handler.
 */
export const voiceBrain = defineFunction({
  name: 'voice-brain',
  entry: './handler.ts',
  timeoutSeconds: 30,
  memoryMB: 512,
  runtime: 22,
  resourceGroupName: 'data',
  environment: {
    // Para la clasificación con Bedrock (TODO). Perfil de inferencia de Nova en us-east-1.
    BEDROCK_MODEL_ID: 'us.amazon.nova-lite-v1:0',
  },
});
