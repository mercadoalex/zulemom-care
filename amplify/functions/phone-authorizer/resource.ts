import { defineFunction } from '@aws-amplify/backend';

/**
 * Autorizador Lambda de AppSync para el puente telefónico (Asterisk en casa), que no es un usuario de Cognito.
 * Compara el header Authorization con un token guardado en SSM Parameter Store (SecureString):
 *   /zulemom-care/phone-bridge-token
 * Si el parámetro no existe, rechaza todo (falla cerrado). No usa secret() de Amplify para que el
 * despliegue base no falle cuando la telefonía no está configurada.
 */
export const phoneAuthorizer = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'phone-authorizer',
  entry: './handler.ts',
  timeoutSeconds: 5,
  runtime: 22,
  resourceGroupName: 'data',
});
