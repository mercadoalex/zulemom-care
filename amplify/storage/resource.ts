import { defineStorage } from '@aws-amplify/backend';

/**
 * Archivos de la app, una carpeta por identidad de Cognito:
 *   prescriptions/{entity_id}/<archivo>   fotos de recetas
 *   family-voices/{entity_id}/<archivo>   voces de la familia
 *   family-photos/{entity_id}/<archivo>   fotos de la familia (salvapantallas del modo Zulemom)
 * Solo quien sube puede leer/escribir/borrar en su carpeta. Las Lambdas leen con permisos
 * propios (ver backend.ts).
 */
export const storage = defineStorage({
  name: 'zulemomCareFiles',
  access: (allow) => ({
    'prescriptions/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
    ],
    // Voces de la familia (MP3). Quien graba escribe en su carpeta. La lectura por otros miembros
    // y por Alexa pasa por URLs prefirmadas que emiten las Lambdas voice-brain y media-url
    // tras comprobar la pertenencia al círculo (una regla de S3 no puede expresarlo).
    'family-voices/{entity_id}/*': [allow.entity('identity').to(['read', 'write', 'delete'])],
    // Fotos de la familia: igual que las voces. Las ven los demás con URLs prefirmadas de media-url (familyPhotos).
    'family-photos/{entity_id}/*': [allow.entity('identity').to(['read', 'write', 'delete'])],
    // Fotos de las medicinas (la caja o la pastilla): igual. Las ven los demás con URLs firmadas de media-url.
    'medication-photos/{entity_id}/*': [allow.entity('identity').to(['read', 'write', 'delete'])],
    // Foto de la persona que se cuida (para que quien cuida sepa a quién va a atender). Igual: la ven los demás con URL firmada.
    'elder-photos/{entity_id}/*': [allow.entity('identity').to(['read', 'write', 'delete'])],
  }),
});
