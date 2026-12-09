import { defineFunction } from '@aws-amplify/backend';

/** Catálogo de audiolibros libres (LibriVox, dominio público): búsqueda y alta como BookProgress. */
export const freeBooks = defineFunction({
  name: 'free-books',
  entry: './handler.ts',
  timeoutSeconds: 20,
  runtime: 22,
  resourceGroupName: 'data',
});
