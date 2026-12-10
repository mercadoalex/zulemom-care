import type { AppSyncResolverHandler } from 'aws-lambda';

/**
 * STUB: la mutación inviteCareMember todavía no crea usuarios reales.
 *
 * TODO (AWS real, en este orden):
 * 1. CognitoIdentityProvider.AdminCreateUser con el email del CareMember (llega una
 *    invitación por correo; la contraseña se pide en el primer inicio de sesión).
 * 2. AdminAddUserToGroup con el grupo del rol del miembro (FAMILY o CAREGIVER).
 * 3. Con el sub devuelto, agregar "sub::username" a familyMembers/caregiverMembers del
 *    CareCircle y de los Elder/registros existentes (las reglas de Amplify comparan contra
 *    esas listas; ver docs/ARCHITECTURE.md).
 * 4. Guardar el sub en CareMember.cognitoSub para que la UI muestre "ya aceptó".
 *
 * Requiere permisos cognito-idp:AdminCreateUser y cognito-idp:AdminAddUserToGroup
 * (mínimo privilegio, solo sobre el user pool de la app) y el Data client para el paso 3.
 */
export const handler: AppSyncResolverHandler<{ memberId: string }, Record<string, unknown>> = async (event) => {
  const { memberId } = event.arguments;
  console.log('inviteCareMember (stub)', JSON.stringify({ memberId }));
  return {
    status: 'STUB',
    memberId,
    message:
      'Invitación simulada. Falta el flujo real con Cognito (AdminCreateUser, AdminAddUserToGroup y agregar el sub a familyMembers/caregiverMembers). Ver el TODO en este handler y docs/ARCHITECTURE.md.',
  };
};
