/**
 * Cómo se le habla a la persona mayor: de tú o de usted. Lo decide el administrador por persona (Elder.address).
 * Una persona sin el ajuste (las que ya existían) sigue de tú. Solo aplica a lo que ELLA oye o lee (la voz de la tableta y
 * de Alexa, los recordatorios); los textos para la familia y las cuidadoras van siempre de usted.
 *
 * Cada frase para ella se escribe en las dos formas, junta: u('te tomaste tu pastilla', 'se tomó su pastilla').
 * Así no hay que adivinar conjugaciones, y una prueba revisa que ninguna respuesta mezcle las dos formas.
 */
export type Address = 'TU' | 'USTED';

export const ADDRESS_LABEL: Record<Address, { es: string; en: string }> = {
  TU: { es: 'De tú', en: 'Informal (tú)' },
  USTED: { es: 'De usted', en: 'Formal (usted)' },
};

/** La forma de trato de una persona. Sin el ajuste, de tú (así estaban las que ya existían). */
export const addressOf = (elder?: { address?: string | null } | null): Address => (elder?.address === 'USTED' ? 'USTED' : 'TU');

/** u(tú, usted): el texto de la forma pedida. */
export const pick = (a: Address) => (tu: string, usted: string): string => (a === 'USTED' ? usted : tu);
