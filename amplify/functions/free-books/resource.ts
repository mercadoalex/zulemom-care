import { defineFunction } from '@aws-amplify/backend';

/** Catálogo de audiolibros libres (LibriVox, dominio público): búsqueda y alta como BookProgress. */
export const freeBooks = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'free-books',
  entry: './handler.ts',
  timeoutSeconds: 20,
  runtime: 22,
  resourceGroupName: 'data',
});
