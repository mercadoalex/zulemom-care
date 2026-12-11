import { useCallback, useEffect, useState } from 'react';
import { getClient } from './client';
import type { ElderLite } from './types';

/** Evento que avisa a todas las pantallas que cambió la lista de personas (p. ej. al registrar una). */
export const ELDERS_CHANGED = 'zc:elders-changed';
export const notifyEldersChanged = () => window.dispatchEvent(new Event(ELDERS_CHANGED));

/** Elders visible to the user and the selected one (the first by default). */
export function useElder() {
  const [elders, setElders] = useState<ElderLite[]>([]);
  const [elderId, setElderId] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getClient()
      .models.Elder.list()
      .then(({ data }) => {
        if (!active) return;
        setElders(data);
        setElderId((id) => id || data[0]?.id || '');
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [version]);

  /** Vuelve a leer la lista (p. ej. después de registrar a una persona). */
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    window.addEventListener(ELDERS_CHANGED, reload);
    return () => window.removeEventListener(ELDERS_CHANGED, reload);
  }, [reload]);

  return { elders, elder: elders.find((e) => e.id === elderId), setElderId, loaded, reload };
}
