/** Telefonía: prototipo detrás de un feature flag. VITE_ENABLE_PHONE=true para activarlo. */
export const phoneEnabled = import.meta.env.VITE_ENABLE_PHONE === 'true';
/** VITE_PHONE_MOCK=true usa un teléfono simulado (sin Asterisk) para probar la pantalla. */
export const phoneMock = import.meta.env.VITE_PHONE_MOCK === 'true';
/**
 * Colgar por voz (palabras clave). Apagado por defecto: durante la llamada el micrófono capta también
 * al interlocutor por el altavoz, y una palabra suya podría colgar la llamada. Ver docs/TELEPHONY.md.
 */
export const voiceHangupEnabled = import.meta.env.VITE_PHONE_VOICE_HANGUP === 'true';

export type SipSettings = { wssUrl: string; domain: string; user: string; password: string };

const KEY = 'zc.sip';

/**
 * Las credenciales SIP de la tableta se guardan SOLO en el navegador de esa tableta (localStorage).
 * No van en variables VITE_*: todo lo que empieza con VITE_ queda dentro del JavaScript público.
 */
export function loadSipSettings(): SipSettings | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SipSettings) : null;
  } catch {
    return null;
  }
}
export const saveSipSettings = (s: SipSettings) => localStorage.setItem(KEY, JSON.stringify(s));
