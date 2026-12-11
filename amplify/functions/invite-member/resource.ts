import { defineFunction } from '@aws-amplify/backend';

/**
 * inviteCareMember: crea (o encuentra) el usuario de Cognito del miembro, lo agrega a su grupo y al círculo, y le manda
 * el correo de invitación por SES. Ver docs/ARCHITECTURE.md ("Equipo de cuidado y Cognito").
 */
export const inviteMember = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'invite-member',
  entry: './handler.ts',
  // AppSync corta los resolvers a los 30 s; la invitación se puede repetir si un círculo enorme no alcanza.
  timeoutSeconds: 30,
  memoryMB: 256,
  runtime: 22,
  resourceGroupName: 'data',
});
