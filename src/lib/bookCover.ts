/** Dos letras del título (sin artículos), p. ej. "El murmullo de las abejas" → "MA". */
export function coverInitials(title: string): string {
  const words = title.split(/\s+/).filter((w) => w && !/^(el|la|los|las|un|una|de|del|y|en|a)$/i.test(w));
  const picked = (words.length ? words : title.split(/\s+/).filter(Boolean)).slice(0, 2);
  return picked.map((w) => [...w][0]?.toUpperCase() ?? '').join('') || '?';
}
