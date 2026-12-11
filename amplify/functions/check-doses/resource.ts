import { defineFunction } from '@aws-amplify/backend';

/**
 * Se ejecuta cada 15 minutos. Marcará como MISSED las dosis PENDING vencidas
 * y creará una Alert para la familia.
 */
export const checkDoses = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'check-doses',
  entry: './handler.ts',
  schedule: 'every 15m',
  timeoutSeconds: 60,
  runtime: 22,
  // Se agrupa con Data para evitar dependencias circulares (Data <-> función).
  resourceGroupName: 'data',
});
