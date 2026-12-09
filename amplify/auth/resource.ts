import { defineAuth } from '@aws-amplify/backend';

/**
 * Login con email. Los grupos son el ROL global del usuario:
 *  - FAMILY:    familiares que deciden (acceso completo dentro de su CareCircle).
 *  - CAREGIVER: cuidadores que registran tomas y cuidados.
 * La pertenencia a un CareCircle concreto se resuelve en los datos
 * (campos familyMembers / caregiverMembers). Ver docs/ARCHITECTURE.md.
 */
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
  groups: ['FAMILY', 'CAREGIVER'],
});
