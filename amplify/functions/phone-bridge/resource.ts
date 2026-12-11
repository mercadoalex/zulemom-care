import { defineFunction } from '@aws-amplify/backend';

/** resolveCaller (quién llama) y logCall (registro + alerta por número desconocido). */
export const phoneBridge = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'phone-bridge',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
