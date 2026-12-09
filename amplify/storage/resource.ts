import { defineStorage } from '@aws-amplify/backend';

/**
 * Fotos de recetas. Una carpeta por identidad de Cognito:
 *   prescriptions/{entity_id}/<archivo>
 * Solo quien la sube puede leer/escribir/borrar en su carpeta.
 * La función parsePrescription lee con permisos propios (ver backend.ts).
 */
export const storage = defineStorage({
  name: 'zulemomCarePrescriptions',
  access: (allow) => ({
    'prescriptions/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
    ],
  }),
});
