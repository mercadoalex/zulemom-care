import { defineAuth } from '@aws-amplify/backend';
import { appUrl } from '../app-url';
import { invitationBody, invitationSubject, verificationBody, verificationSubject } from './emails';

/**
 * Login con email. Los grupos son el ROL global del usuario:
 *  - FAMILY:    familiares que deciden (acceso completo dentro de su CareCircle).
 *  - CAREGIVER: cuidadores que registran tomas y cuidados.
 * La pertenencia a un CareCircle concreto se resuelve en los datos
 * (campos familyMembers / caregiverMembers). Ver docs/ARCHITECTURE.md.
 *
 * Correos de Cognito en español y con la marca (amplify/auth/emails.ts). El remitente es la identidad de SES de la app
 * (SES_SENDER_EMAIL); se configura en amplify/backend.ts.
 */
export const auth = defineAuth({
  loginWith: {
    email: {
      verificationEmailStyle: 'CODE',
      verificationEmailSubject: verificationSubject,
      verificationEmailBody: verificationBody(appUrl),
      userInvitation: { emailSubject: invitationSubject, emailBody: invitationBody(appUrl) },
    },
  },
  groups: ['FAMILY', 'CAREGIVER'],
});
