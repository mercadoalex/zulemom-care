import { defineFunction } from '@aws-amplify/backend';

/**
 * Página pública del memorial (/memorial/<token>): una Function URL sin inicio de sesión. El token son 24 bytes al azar;
 * solo muestra lo que la familia puso en el memorial y deja encender una vela (una por visitante y por día).
 * Es pública: las velas tienen tope por día y por visitante. El límite de concurrencia queda anotado en PENDIENTES.md.
 */
export const memorialPublic = defineFunction({
  logging: { retention: '1 month' },
  name: 'memorial-public',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
