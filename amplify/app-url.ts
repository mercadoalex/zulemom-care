/**
 * URL pública de la app, para los enlaces de los correos (Cognito, invitaciones, reporte diario) y los SMS.
 * APP_URL es una variable de entorno de build. Sin ella, en Amplify Hosting se usa la URL por defecto de la rama
 * (AWS_APP_ID y AWS_BRANCH existen en su build). En el sandbox local queda sin definir.
 */
export const appUrl: string | undefined =
  process.env.APP_URL ||
  (process.env.AWS_APP_ID && process.env.AWS_BRANCH ? `https://${process.env.AWS_BRANCH.replace(/[^a-zA-Z0-9-]/g, '-')}.${process.env.AWS_APP_ID}.amplifyapp.com` : undefined);
