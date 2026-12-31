import { alexaCommandSsml, isAlexaCommandText } from '../shared/alexa-command';

/**
 * Texto -> audio con caché. Casi todo lo que la tableta dice se repite ("¿Ya te tomaste tu pastilla?"), y Polly cobra por
 * carácter, así que cada frase se genera una vez y se guarda en S3 con el resumen (SHA-256) de su texto como nombre. Si
 * la caché falla, se habla igual: nunca se deja a la persona sin voz por un problema de ahorro.
 */
export const MAX_CHARS = 400; // límite de costo y de tamaño de respuesta de AppSync
export const CACHE_PREFIX = 'speech-cache/';

export type SpeakDeps = {
  voiceId: string;
  /** Genera el MP3 con Polly. */
  synthesize: (text: string, ssml?: string) => Promise<Uint8Array>;
  /** Lee un archivo de la caché; null si no existe. */
  getCached?: (key: string) => Promise<Uint8Array | null>;
  /** Guarda un archivo en la caché. */
  putCached?: (key: string, bytes: Uint8Array) => Promise<void>;
  log?: (m: string) => void;
};

/** El mismo texto con espacios de más o saltos de línea es la misma frase. */
export const normalizeText = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);

/** Clave de la caché: depende del texto y de la voz (si cambia la voz o el motor, se genera de nuevo). */
export async function cacheKey(text: string, voiceId: string, variant = ''): Promise<string> {
  const bytes = new TextEncoder().encode(`${voiceId}|neural|es-MX|${variant}${text}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return `${CACHE_PREFIX}${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')}.mp3`;
}

/** Devuelve el MP3 en base64. `hit` en el registro dice si salió de la caché. */
export async function speakText(rawText: unknown, deps: SpeakDeps, opts: { alexaCommand?: boolean } = {}): Promise<string> {
  const text = normalizeText(rawText);
  if (!text) throw new Error('Texto vacío');
  // Orden para el Echo: solo las formas fijas de shared/alexa-command.ts, dichas con "Alexa" y una pausa (SSML armado aquí).
  if (opts.alexaCommand && !isAlexaCommandText(text)) throw new Error('Orden no permitida');
  const ssml = opts.alexaCommand ? alexaCommandSsml(text) : undefined;
  const key = await cacheKey(text, deps.voiceId, ssml ? 'alexa-cmd|' : '');
  if (deps.getCached) {
    try {
      const hit = await deps.getCached(key);
      if (hit && hit.length > 0) {
        deps.log?.(`speak cache hit chars=${text.length}`);
        return toBase64(hit);
      }
    } catch (e) {
      deps.log?.(`speak cache read failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  const bytes = await deps.synthesize(text, ssml);
  deps.log?.(`speak cache miss chars=${text.length}`);
  if (deps.putCached) {
    try {
      await deps.putCached(key, bytes);
    } catch (e) {
      deps.log?.(`speak cache write failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  return toBase64(bytes);
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
