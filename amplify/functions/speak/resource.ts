import { defineFunction } from '@aws-amplify/backend';

/** Texto -> audio MP3 (base64) con Amazon Polly, voz neural es-MX. */
export const speak = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'speak',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 256,
  runtime: 22,
  resourceGroupName: 'data',
  environment: {
    // Voces neurales es-MX: "Mia" (mujer) y "Andrés" (hombre). Verifica la vigente en la consola de Polly.
    POLLY_VOICE_ID: 'Mia',
  },
});
