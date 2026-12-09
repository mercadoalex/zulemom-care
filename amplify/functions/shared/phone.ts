/**
 * Normaliza un número telefónico de México a E.164.
 * Telmex puede entregar el CallerID como 10 dígitos nacionales ("5512345678"), con prefijos de
 * marcación ("01", "044", "045"), con "52"/"521" o ya en E.164. Devuelve '' si no hay número
 * (llamada con número oculto).
 */
export function toE164Mx(raw: string | undefined | null): string {
  const hadPlus = (raw ?? '').trim().startsWith('+');
  let d = (raw ?? '').replace(/\D/g, '');
  if (!d || /^(anonymous|unknown|restricted)$/i.test((raw ?? '').trim())) return '';
  if (d.startsWith('00')) return `+${d.slice(2)}`; // 00 + código de país
  if (hadPlus) {
    // +521XXXXXXXXXX (móvil, formato antiguo) -> +52XXXXXXXXXX
    if (/^521\d{10}$/.test(d)) d = `52${d.slice(3)}`;
    return `+${d}`;
  }
  if (/^(044|045)\d{10}$/.test(d)) d = d.slice(3);
  else if (/^01\d{10}$/.test(d)) d = d.slice(2);
  if (/^521\d{10}$/.test(d)) return `+52${d.slice(3)}`;
  if (/^52\d{10}$/.test(d)) return `+${d}`;
  if (/^\d{10}$/.test(d)) return `+52${d}`;
  return `+${d}`; // otro formato: se conserva con "+" para comparar de forma consistente
}
