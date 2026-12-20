/** Los años de vida: "1938 – 2026", "1938 – " (sin fecha) o vacío. */
export function lifeSpan(v: { birthYear?: number | null; deathDate?: string | null }): string {
  const death = v.deathDate ? v.deathDate.slice(0, 4) : '';
  return [v.birthYear ?? '', death].some(Boolean) ? `${v.birthYear ?? ''} – ${death}`.trim() : '';
}
