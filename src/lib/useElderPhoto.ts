import { useCallback, useEffect, useState } from 'react';
import { getClient } from './client';

/** Las URLs firmadas vencen en 1 h: se piden otra vez cada 30 min. */
const REFRESH_MS = 30 * 60_000;

/** La foto de la persona (URL firmada) o undefined. La ven la familia y la cuidadora. `reload` tras cambiarla o quitarla. */
export function useElderPhoto(elderId: string | undefined) {
  const client = getClient();
  const [url, setUrl] = useState<string | undefined>();
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!elderId) return;
    let alive = true;
    const load = () =>
      client.queries
        .elderPhoto({ elderId })
        .then(({ data }) => {
          if (!alive) return;
          // a.json() llega como texto JSON ("https://…" o null); si no se puede leer como JSON, ya es la URL.
          let v: string | null = null;
          if (typeof data === 'string') {
            try {
              const parsed = JSON.parse(data) as unknown;
              v = typeof parsed === 'string' ? parsed : null;
            } catch {
              v = data;
            }
          }
          setUrl(v ?? undefined);
        })
        .catch((e) => console.error('elderPhoto', e));
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [client, elderId, version]);
  return { url: elderId ? url : undefined, reload };
}
