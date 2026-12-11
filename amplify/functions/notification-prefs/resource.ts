import { defineFunction } from '@aws-amplify/backend';

/** saveNotificationPrefs: guarda las preferencias de aviso de un miembro, verificando quién llama. */
export const notificationPrefs = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'notification-prefs',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
