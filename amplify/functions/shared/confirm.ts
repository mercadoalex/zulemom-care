import { fold } from './list-view';

/** La frase que hay que escribir para eliminar la cuenta. Se escribe a mano: la pantalla no deja pegarla. */
export const CONFIRM_PHRASE = 'Si entiendo';

/** ¿Escribió la frase? No importan mayúsculas, acentos ni espacios de más. El servidor lo vuelve a comprobar. */
export const isConfirmed = (text: unknown): boolean => typeof text === 'string' && fold(text).replace(/\s+/g, ' ') === fold(CONFIRM_PHRASE);
