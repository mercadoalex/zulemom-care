/**
 * Cuentas de prueba para quien evalúa el proyecto. Viven en el círculo de ejemplo, NO son administradoras y sus avisos
 * están apagados. La contraseña va en el código a propósito: el formulario de entrada la trae puesta cuando se llega
 * desde /AmplifyYourIdeas, y quien evalúa solo pulsa "Entrar". Por eso estas cuentas no deben tener nada que cuidar.
 * Cambie la contraseña de las dos cuentas (y esta constante) al terminar el concurso. Ver docs/EVALUACION.md.
 */
export const REVIEWER_PASSWORD = 'Zulemom-Prueba-2027!';

export const REVIEWER_ACCOUNTS = {
  'family-test': { email: 'family-test@aroundk8s.com', es: 'Familiar de prueba', en: 'Test family member' },
  'caregiver-test': { email: 'caregiver-test@aroundk8s.com', es: 'Cuidadora de prueba', en: 'Test caregiver' },
} as const;

export type ReviewerKey = keyof typeof REVIEWER_ACCOUNTS;

/** La cuenta pedida en la dirección (`/?cuenta=family-test`), o null si no es una de las dos. */
export function reviewerFromSearch(search: string): ReviewerKey | null {
  const v = new URLSearchParams(search).get('cuenta');
  return v === 'family-test' || v === 'caregiver-test' ? v : null;
}
