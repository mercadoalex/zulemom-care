import { defineFunction } from '@aws-amplify/backend';

/** resolveCaller (quién llama) y logCall (registro + alerta por número desconocido). */
export const phoneBridge = defineFunction({
  name: 'phone-bridge',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
