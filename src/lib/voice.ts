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

/** Reproduce con Polly (función speak); si falla, usa speechSynthesis del navegador. */
export async function speakText(text: string): Promise<void> {
  try {
    const { data, errors } = await getClient().queries.speak({ text });
    if (errors?.length || !data) throw new Error('speak falló');
    current?.pause();
    current = new Audio(`data:audio/mpeg;base64,${data}`);
    await current.play();
    return;
  } catch {
    // continúa con el respaldo del navegador
  }
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'es-MX';
    u.rate = 0.85;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }
}
