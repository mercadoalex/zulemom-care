import { defineFunction } from '@aws-amplify/backend';

/**
 * Se ejecuta con cada Alert nueva (DynamoDB Stream de la tabla Alert, conectado en backend.ts) y envía un SMS a los
 * miembros con smsAlerts = true si la gravedad es URGENT o DECISION. Ver docs/NOTIFICATIONS.md.
 */
export const alertNotifier = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'alert-notifier',
  entry: './handler.ts',
  timeoutSeconds: 30,
  runtime: 22,
  // Se agrupa con Data: la fuente de eventos del stream vive en la pila de Data (evita dependencias circulares).
  resourceGroupName: 'data',
});
