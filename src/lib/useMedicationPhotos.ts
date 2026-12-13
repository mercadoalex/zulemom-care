import { useCallback, useEffect, useState } from 'react';
import { getClient } from './client';

/** Las URLs firmadas vencen en 1 h: se piden otra vez cada 30 min. */
const REFRESH_MS = 30 * 60_000;

/**
 * Fotos de las medicinas de una persona: { [medicationId]: url } (media-url › medicationPhotos). La ven la familia y la
 * cuidadora. `reload` después de poner, cambiar o quitar una foto.
 */
export function useMedicationPhotos(elderId: string | undefined) {
  const client = getClient();
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!elderId) return;
    let alive = true;
    const load = () =>
      client.queries
        .medicationPhotos({ elderId })
        .then(({ data }) => {
          if (!alive) return;
          const v = typeof data === 'string' ? (JSON.parse(data) as Record<string, string>) : ((data as Record<string, string> | null) ?? {});
          setPhotos(v);
        })
        .catch((e) => console.error('medicationPhotos', e));
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [client, elderId, version]);

  return { photos, reload };
}
