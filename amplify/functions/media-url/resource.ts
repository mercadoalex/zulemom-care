import { defineFunction } from '@aws-amplify/backend';

/** Devuelve una URL prefirmada para escuchar una FamilyVoice (solo miembros del círculo). */
export const mediaUrl = defineFunction({
  name: 'media-url',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
