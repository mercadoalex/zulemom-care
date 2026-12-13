import { defineFunction } from '@aws-amplify/backend';

/**
 * Cuenta de la tableta (shared/tablet.ts): canjea el código de /tableta (Function URL pública) y desvincula una tableta
 * (mutación unlinkTablet, solo el administrador).
 */
export const tabletLink = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'tablet-link',
  entry: './handler.ts',
  timeoutSeconds: 30,
  runtime: 22,
  resourceGroupName: 'data',
});
