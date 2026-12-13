import { defineFunction } from '@aws-amplify/backend';

/**
 * Enlace "Ya voy" de los SMS de ayuda (shared/help.ts): una Function URL pública. El token es el id aleatorio del
 * NotificationLog de ese SMS (120 bits), vence en 24 horas y solo dice quién lo recibió y para qué alerta.
 */
export const helpAck = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'help-ack',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
