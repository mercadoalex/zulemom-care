import { defineFunction } from '@aws-amplify/backend';

/**
 * deleteCircle: elimina el círculo completo con todos sus datos, archivos y cuentas de acceso. Solo el administrador,
 * y solo si escribe "Si entiendo". No se puede deshacer.
 */
export const deleteCircle = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'delete-circle',
  entry: './handler.ts',
  // AppSync corta los resolvers a los 30 s. La lógica se detiene a los ~20 s y devuelve done: false; la pantalla repite.
  timeoutSeconds: 30,
  memoryMB: 256,
  runtime: 22,
  resourceGroupName: 'data',
});
