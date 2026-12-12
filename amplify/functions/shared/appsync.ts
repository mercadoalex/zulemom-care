/**
 * Nombre de la operación de AppSync que invocó a la Lambda. Amplify Gen 2 (a.handler.function) manda un payload propio
 * con `fieldName` y `typeName` arriba, sin el objeto `info` del tipo AppSyncResolverEvent. Se acepta también `info`
 * por si la Lambda se conecta directo a AppSync, y así lo usan las pruebas.
 */
export function fieldNameOf(event: unknown): string | undefined {
  const e = event as { fieldName?: string; info?: { fieldName?: string } } | null;
  return e?.fieldName ?? e?.info?.fieldName;
}
