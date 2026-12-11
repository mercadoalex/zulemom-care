import { useCallback, useEffect, useState } from 'react';
import { getClient } from './client';
import type { ElderLite } from './types';

/** Evento que avisa a todas las pantallas que cambió la lista de personas (p. ej. al registrar una). */
export const ELDERS_CHANGED = 'zc:elders-changed';
export const notifyEldersChanged = () => window.dispatchEvent(new Event(ELDERS_CHANGED));

/** La persona elegida se recuerda (en este navegador) y es la misma en todas las pantallas y en el encabezado. */
const SELECTED_KEY = 'zc.elderId';
const ELDER_SELECTED = 'zc:elder-selected';
const readSelected = () => {
  try {
    return localStorage.getItem(SELECTED_KEY) ?? '';
  } catch {
    return '';
  }
};

/** Elders visible to the user and the selected one (the remembered one, else the first). */
export function useElder() {
  const [elders, setElders] = useState<ElderLite[]>([]);
  const [selected, setSelected] = useState(readSelected);
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getClient()
      .models.Elder.list()
      .then(({ data }) => {
        if (!active) return;
        setElders(data);
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [version]);

  /** Vuelve a leer la lista (p. ej. después de registrar a una persona). */
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    const onSelected = () => setSelected(readSelected());
    window.addEventListener(ELDERS_CHANGED, reload);
    window.addEventListener(ELDER_SELECTED, onSelected);
    return () => {
      window.removeEventListener(ELDERS_CHANGED, reload);
      window.removeEventListener(ELDER_SELECTED, onSelected);
    };
  }, [reload]);

  const setElderId = useCallback((id: string) => {
    try {
      localStorage.setItem(SELECTED_KEY, id);
    } catch {
      /* sin almacenamiento: solo esta pantalla */
    }
    setSelected(id);
    window.dispatchEvent(new Event(ELDER_SELECTED));
  }, []);

  // Si la recordada ya no existe (o es de otra cuenta), se usa la primera.
  const elder = elders.find((e) => e.id === selected) ?? elders[0];
  return { elders, elder, elderId: elder?.id ?? '', setElderId, loaded, reload };
}
