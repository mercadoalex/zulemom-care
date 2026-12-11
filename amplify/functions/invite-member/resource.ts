import { defineFunction } from '@aws-amplify/backend';

/**
 * Invitación de un miembro del equipo de cuidado. STUB de la mutación inviteCareMember:
 * la versión real con AWS está descrita en el TODO del handler y en docs/ARCHITECTURE.md.
 */
export const inviteMember = defineFunction({
  // Log group dentro de la pila (se borra con ella, sin huérfanos) y con vencimiento: ver docs/ARCHITECTURE.md.
  logging: { retention: '1 month' },
  name: 'invite-member',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 256,
  runtime: 22,
  resourceGroupName: 'data',
});
