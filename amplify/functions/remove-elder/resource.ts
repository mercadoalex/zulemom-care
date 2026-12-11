import { defineFunction } from '@aws-amplify/backend';

/** removeElder: quita a una persona del círculo con todo su historial y sus archivos. Solo el administrador. */
export const removeElder = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'remove-elder',
  entry: './handler.ts',
  // AppSync corta los resolvers a los 30 s. Es idempotente: si una persona con mucho historial no alcanza, se repite.
  timeoutSeconds: 30,
  memoryMB: 256,
  runtime: 22,
  resourceGroupName: 'data',
});
