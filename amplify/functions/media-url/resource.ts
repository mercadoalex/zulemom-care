import { defineFunction } from '@aws-amplify/backend';

/** URLs prefirmadas de voces y fotos de la familia, y borrado de fotos (solo miembros del círculo; ver logic.ts). */
export const mediaUrl = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'media-url',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
