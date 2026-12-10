import { defineFunction } from '@aws-amplify/backend';

/** saveNotificationPrefs: guarda las preferencias de aviso de un miembro, verificando quién llama. */
export const notificationPrefs = defineFunction({
  name: 'notification-prefs',
  entry: './handler.ts',
  timeoutSeconds: 10,
  runtime: 22,
  resourceGroupName: 'data',
});
