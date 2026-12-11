import { defineFunction } from '@aws-amplify/backend';

/**
 * Recibe la key S3 de una foto de receta y usa Amazon Bedrock (Nova, multimodal)
 * para extraer los medicamentos. Se expone como mutation `parsePrescription`.
 */
export const parsePrescription = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'parse-prescription',
  entry: './handler.ts',
  timeoutSeconds: 60,
  memoryMB: 512,
  runtime: 22,
  resourceGroupName: 'data',
  environment: {
    // Perfil de inferencia de Nova (us-east-1). Cambiable sin tocar código.
    BEDROCK_MODEL_ID: 'us.amazon.nova-lite-v1:0',
  },
});
