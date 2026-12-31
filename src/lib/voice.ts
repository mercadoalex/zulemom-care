import { getClient } from './client';

/** Mínimo de la Web Speech API (no está en lib.dom de TypeScript). */
export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export function createRecognition(): SpeechRecognitionLike | null {
  const w = window as unknown as Record<string, new () => SpeechRecognitionLike>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  const r = new Ctor();
  r.lang = 'es-MX';
  r.interimResults = false;
  r.maxAlternatives = 1;
  return r;
}

let current: HTMLAudioElement | null = null;

/** Reproduce una URL de audio y resuelve cuando termina (o falla). */
export function playUrl(url: string): Promise<void> {
  stopAudio();
  const audio = new Audio(url);
  current = audio;
  return new Promise((resolve, reject) => {
    audio.onended = () => resolve();
    audio.onerror = () => reject(new Error('No se pudo reproducir el audio'));
    audio.play().catch(reject);
  });
}

export function stopAudio() {
  current?.pause();
  current = null;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

/**
 * Le dice una orden al Echo en voz alta ("Alexa, reproduce … de Audible"). El servidor arma el SSML con la pausa y solo
 * acepta las formas fijas de shared/alexa-command.ts. Sin respaldo del navegador: sin la voz de Polly el Echo no la entiende.
 */
export async function speakAlexaCommand(text: string): Promise<void> {
  const { data, errors } = await getClient().queries.speak({ text, alexaCommand: true });
  if (errors?.length || !data) throw new Error('speak falló');
  await playUrl(`data:audio/mpeg;base64,${data}`);
}

/** Habla con Polly (función speak); si falla, usa speechSynthesis del navegador. Resuelve al terminar. */
export async function speakText(text: string): Promise<void> {
  if (!text) return;
  try {
    const { data, errors } = await getClient().queries.speak({ text });
    if (errors?.length || !data) throw new Error('speak falló');
    await playUrl(`data:audio/mpeg;base64,${data}`);
    return;
  } catch {
    // continúa con el respaldo del navegador
  }
  if ('speechSynthesis' in window) {
    await new Promise<void>((resolve) => {
      // Some browsers never fire onend (no voice installed, background tab): resolve after an estimate
      // of the speaking time so the screen never stays stuck on "Pensando".
      const fallback = window.setTimeout(resolve, 2000 + text.length * 90);
      const done = () => {
        window.clearTimeout(fallback);
        resolve();
      };
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'es-MX';
      u.rate = 0.85;
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    });
  }
}
