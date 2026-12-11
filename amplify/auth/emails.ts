/**
 * Correos que manda Cognito, en español y con la marca (los de la app, como la invitación al equipo, están en
 * amplify/functions/invite-member/logic.ts):
 *  - Código de verificación: lo usa "¿Olvidó su contraseña?" (Cognito usa la misma plantilla).
 *  - Invitación de administrador: cuando una cuenta se crea por la terminal (admin-create-user), como la primera.
 * Los marcadores {####} (código o contraseña) y {username} los reemplaza Cognito. En este user pool se entra con el
 * correo y {username} es un identificador interno, así que solo va como referencia al final.
 * Cognito acepta HTML (hasta 20,000 caracteres).
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function layout(appUrl: string | undefined, title: string, body: string) {
  const button = appUrl
    ? `<p style="margin:0 0 20px"><a href="${esc(appUrl)}" style="display:inline-block;background:#D95D39;color:#fff;font-weight:bold;text-decoration:none;padding:14px 22px;border-radius:10px">Abrir Zulemom Care</a></p><p style="margin:0 0 16px;font-size:15px;color:#3f4a63">O copie esta dirección en su navegador: ${esc(appUrl)}</p>`
    : '';
  return `<div style="max-width:560px;margin:0 auto;padding:24px;background:#FAF4EC;font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:1.5;color:#1B2A4A"><h1 style="font-size:24px;margin:0 0 16px">${title}</h1>${body}${button}<p style="margin:16px 0 0;font-size:15px;color:#3f4a63">Si usted no lo pidió, puede ignorar este correo.</p><p style="margin:12px 0 0;font-style:italic;color:#D95D39">Cuidar juntos a quien nos cuidó.</p></div>`;
}

const code = (c: string) => `<p style="margin:0 0 20px;font-family:monospace;font-size:30px;font-weight:bold;letter-spacing:4px">${c}</p>`;

export const verificationSubject = 'Su código de Zulemom Care';
export const verificationBody = (appUrl: string | undefined) => (createCode: () => string) =>
  layout(appUrl, 'Su código', `<p style="margin:0 0 12px">Escriba este código en la app para continuar (por ejemplo, para crear una contraseña nueva):</p>${code(createCode())}`);

export const invitationSubject = 'Su cuenta de Zulemom Care';
export const invitationBody = (appUrl: string | undefined) => (username: () => string, createCode: () => string) =>
  layout(
    appUrl,
    'Bienvenido a Zulemom Care',
    `<p style="margin:0 0 12px">Ya tiene una cuenta. Para entrar, use <strong>su correo</strong> y esta contraseña temporal:</p>${code(createCode())}<p style="margin:0 0 16px">La app le pedirá crear su propia contraseña al entrar. La temporal vence en 7 días.</p><p style="margin:0 0 16px;font-size:13px;color:#6b7280">Referencia de la cuenta: ${username()}</p>`,
  );
