/**
 * Cuenta de la tableta de la persona. TypeScript puro (la web, tablet-link y las pruebas).
 *
 * La familia genera en Configuración un código de 8 letras y números (sin los que se confunden: 0/O, 1/I/L), que vence
 * en 15 minutos. En la tableta se abre /tableta y se escribe una sola vez. tablet-link crea una cuenta solo para esa
 * tableta (grupo TABLET), con una contraseña larga al azar que se queda guardada en la tableta, y la agrega al círculo
 * como lectora (en caregiverMembers). La tableta solo abre la pantalla de Zulemom.
 */
export const TABLET_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TABLET_CODE_MIN = 15;

/** "K7QM-2XPA". `rand(n)`: entero al azar en [0, n), de crypto. 31^8 ≈ 8.5 × 10^11 combinaciones. */
export function makeTabletCode(rand: (n: number) => number): string {
  const pick = () => TABLET_CODE_ALPHABET[rand(TABLET_CODE_ALPHABET.length)];
  const block = () => Array.from({ length: 4 }, pick).join('');
  return `${block()}-${block()}`;
}

/** Como lo escriba la persona ("k7qm 2xpa", "K7QM2XPA") al formato guardado; null si no puede ser un código. */
export function normalizeTabletCode(raw: string): string | null {
  const t = raw.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  // 0 y 1 no están en el alfabeto: si los escribió, no es un código válido.
  if (t.length !== 8 || [...t].some((c) => !TABLET_CODE_ALPHABET.includes(c))) return null;
  return `${t.slice(0, 4)}-${t.slice(4)}`;
}

/** Contraseña de la cuenta de la tableta: 32 caracteres con mayúscula, minúscula, número y símbolo. */
export function makeTabletPassword(rand: (n: number) => number): string {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '-_.!'];
  return Array.from({ length: 32 }, (_, i) => {
    const set = sets[i % sets.length];
    return set[rand(set.length)];
  }).join('');
}

/** Correo de la cuenta de la tableta (Cognito entra con correo). El dominio .invalid no existe: nunca recibe correos. */
export const tabletEmail = (id: string) => `tableta-${id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)}@dispositivos.zulemom.invalid`;
