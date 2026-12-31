/**
 * La orden que la tableta le dice al Echo en voz alta ("Alexa, reproduce <libro> de Audible"). La arma siempre el código,
 * con estas formas fijas: nadie puede mandar una orden cualquiera por aquí. Se probó que el Echo la obedece con la voz
 * neural de Polly (es-MX) y una pausa de 600 ms después de "Alexa"; sin la pausa, no la entendió.
 */
export const ALEXA_BREAK_MS = 600;
export type AudiobookCommand = 'play' | 'pause';

/** Sin acentos y en minúsculas, para buscar la palabra. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** "Alexa" como palabra suelta (el Echo despierta con ella). "Alexander" no cuenta. */
export const mentionsAlexa = (s: string) => /\balexa\b/.test(plain(s));

/** Lo que va después de "Alexa". */
export const commandText = (kind: AudiobookCommand, title?: string) => (kind === 'pause' ? 'pausa' : `reproduce ${(title ?? '').trim()} de Audible`);

/** Solo se aceptan estas formas, y sin la palabra "Alexa" adentro. */
export const isAlexaCommandText = (t: string) => (t === 'pausa' || /^reproduce .{1,200} de Audible$/.test(t)) && !mentionsAlexa(t) && !/[<>{}]/.test(t);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** SSML para Polly: "Alexa", una pausa y la orden. */
export const alexaCommandSsml = (t: string) => `<speak>Alexa.<break time="${ALEXA_BREAK_MS}ms"/>${esc(t)}</speak>`;
