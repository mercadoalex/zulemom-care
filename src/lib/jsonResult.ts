/** El `id` que devuelve una mutación de tipo JSON (saveElder, saveMember): llega como texto JSON o como objeto. */
export function idOf(data: unknown): string | undefined {
  try {
    const v = typeof data === 'string' ? (JSON.parse(data) as unknown) : data;
    const id = (v as { id?: unknown } | null)?.id;
    return typeof id === 'string' && id ? id : undefined;
  } catch {
    return undefined;
  }
}
