/** Validación de la configuración SIP de la tableta (se guarda solo en el navegador de esa tableta; no hay servidor). */
import type { SipSettings } from './config';

export type SipErrors = Partial<Record<keyof SipSettings, { es: string; en: string }>>;
const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const USER_RE = /^[A-Za-z0-9._-]{1,64}$/;

export function validateSip(s: SipSettings): SipErrors {
  const e: SipErrors = {};
  const url = s.wssUrl.trim();
  let ok = false;
  try {
    const u = new URL(url);
    ok = u.protocol === 'wss:' && !!u.hostname;
  } catch {
    ok = false;
  }
  if (!url) e.wssUrl = { es: 'Escriba la dirección del servidor.', en: 'Enter the server address.' };
  else if (!ok) e.wssUrl = { es: 'Debe empezar con wss:// , por ejemplo wss://pbx.casa.example:8089/ws', en: 'It must start with wss:// , for example wss://pbx.home.example:8089/ws' };
  const d = s.domain.trim();
  if (!d) e.domain = { es: 'Escriba el dominio.', en: 'Enter the domain.' };
  else if (!HOST_RE.test(d)) e.domain = { es: 'Un dominio como pbx.casa.example (sin http:// ni espacios).', en: 'A domain like pbx.home.example (no http:// or spaces).' };
  const u = s.user.trim();
  if (!u) e.user = { es: 'Escriba el usuario.', en: 'Enter the user.' };
  else if (!USER_RE.test(u)) e.user = { es: 'Solo letras, números, punto, guion y guion bajo (máximo 64).', en: 'Letters, numbers, period, hyphen and underscore only (at most 64).' };
  if (!s.password) e.password = { es: 'Escriba la contraseña.', en: 'Enter the password.' };
  else if (s.password.length > 128) e.password = { es: 'La contraseña es muy larga (máximo 128).', en: 'The password is too long (at most 128).' };
  return e;
}
