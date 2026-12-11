import { defineFunction } from '@aws-amplify/backend';

/** Devuelve una URL prefirmada para escuchar una FamilyVoice (solo miembros del círculo). */
export const mediaUrl = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'media-url',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
