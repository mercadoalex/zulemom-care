/**
 * URL pública de la app, para los enlaces de los correos (Cognito, invitaciones, reporte diario) y los SMS.
 * APP_URL es una variable de entorno de build. Sin ella, en Amplify Hosting se usa la URL por defecto de la rama
 * (AWS_APP_ID y AWS_BRANCH existen en su build). En el sandbox local queda sin definir.
 */
export const appUrl: string | undefined =
  process.env.APP_URL ||
  (process.env.AWS_APP_ID && process.env.AWS_BRANCH ? `https://${process.env.AWS_BRANCH.replace(/[^a-zA-Z0-9-]/g, '-')}.${process.env.AWS_APP_ID}.amplifyapp.com` : undefined);

/** La URL por defecto de la rama en Amplify Hosting (sigue funcionando aunque se conecte un dominio propio). */
export const defaultBranchUrl: string | undefined =
  process.env.AWS_APP_ID && process.env.AWS_BRANCH ? `https://${process.env.AWS_BRANCH.replace(/[^a-zA-Z0-9-]/g, '-')}.${process.env.AWS_APP_ID}.amplifyapp.com` : undefined;

/**
 * Orígenes que pueden llamar a las Function URL públicas (memorial, tableta, "Ya voy"): el dominio propio (APP_URL), la URL
 * de Amplify (para que los enlaces ya compartidos sigan funcionando) y el servidor local. Sin ninguno, '*'.
 */
export const corsOrigins: string[] = [appUrl, defaultBranchUrl, 'http://localhost:5173'].filter((x, i, a): x is string => !!x && a.indexOf(x) === i);
