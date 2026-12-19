/**
 * Listas largas en pantalla (por ejemplo "Notificaciones enviadas"): búsqueda sin acentos ni mayúsculas y páginas.
 * Son funciones puras, así que se prueban en scripts/list-view-tests.ts.
 */

/** "Falló" -> "fallo". Para comparar sin importar acentos ni mayúsculas. */
export const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Todas las palabras que escribió la persona deben aparecer en alguna parte del texto de la fila (en cualquier orden).
 * Una búsqueda vacía deja pasar todo.
 */
export function matchesQuery(fields: (string | null | undefined)[], query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fold(fields.filter(Boolean).join(' '));
  return words.every((w) => hay.includes(w));
}

export type PageView<T> = { items: T[]; page: number; pages: number; total: number; from: number; to: number };

/** Página `page` (desde 1) de `size` filas. Una página fuera de rango se acomoda a la última. */
export function paginate<T>(rows: T[], page: number, size: number): PageView<T> {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  const start = (p - 1) * size;
  const items = rows.slice(start, start + size);
  return { items, page: p, pages, total, from: total === 0 ? 0 : start + 1, to: start + items.length };
}
