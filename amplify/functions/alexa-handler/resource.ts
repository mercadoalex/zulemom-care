import { defineFunction } from '@aws-amplify/backend';

/**
 * Endpoint de la skill de Alexa (es-MX). Valida el skill ID, resuelve el Elder del
 * dispositivo (modelo AlexaLink) y reenvía a voice-brain con channel "alexa".
 * El skill ID llega por la variable de entorno de build ALEXA_SKILL_ID (ver backend.ts).
 */
export const alexaHandler = defineFunction({
  name: 'alexa-handler',
  entry: './handler.ts',
  timeoutSeconds: 8, // Alexa corta a ~8 s
  memoryMB: 512,
  runtime: 22,
  resourceGroupName: 'data',
});
