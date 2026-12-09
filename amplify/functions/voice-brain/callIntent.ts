import { normalize } from './classify';

export type CallContext = 'incoming_call' | 'in_call';
export type CallIntent = 'ANSWER_CALL' | 'DECLINE_CALL' | 'HANG_UP';

const NO = /\b(no|nel|rechaza|rechazar|despues|luego|ahorita no|no contestes|no quiero|no la quiero)\b/;
const YES = /\b(contesta|contestar|contestala|contestalo|responde|responder|acepto|aceptar|pasamela|pasamelo|si|bueno|alo|ok|vale|claro|diga)\b/;
const HANG = /\b(cuelga|cuelgue|colgar|termina|terminar|finaliza|finalizar)\b/;

/**
 * Orden de seguridad: ante la duda no se contesta (rechazar es seguro; contestar a un estafador, no).
 * Este módulo es TypeScript puro y lo importan tanto voice-brain como la tableta (respuesta sin latencia de red).
 *
 * - incoming_call: cualquier "no" gana. "sí/contesta" solo vale en frases cortas (<= 5 palabras).
 * - in_call: HANG_UP solo con la frase "la llamada" o si la frase es muy corta (<= 3 palabras), para no
 *   colgar por una palabra suelta de la conversación o de la persona al otro lado.
 */
export function classifyCall(utterance: string, context: CallContext): CallIntent | undefined {
  const t = normalize(utterance).replace(/[¿?¡!.,]/g, '');
  const words = t.split(' ').filter(Boolean);
  if (words.length === 0) return undefined;
  if (context === 'incoming_call') {
    if (NO.test(t)) return 'DECLINE_CALL';
    if (words.length <= 5 && YES.test(t)) return 'ANSWER_CALL';
    return undefined;
  }
  if (HANG.test(t) && (/\bla llamada\b/.test(t) || words.length <= 3)) return 'HANG_UP';
  return undefined;
}
