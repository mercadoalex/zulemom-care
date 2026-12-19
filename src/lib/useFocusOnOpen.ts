import { useEffect, useRef } from 'react';

/**
 * Cuando un formulario "en la misma página" se abre (Editar, Agregar), lo lleva a la vista y pone el cursor en el primer
 * campo. Sin esto, el formulario aparece debajo de la lista y parece que el botón no hizo nada.
 * `openKey`: cambia al abrir otro registro, pero no mientras se escribe (null = cerrado).
 */
export function useFocusOnOpen<T extends HTMLElement>(openKey: string | null) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (openKey === null || !el) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    el.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea')?.focus({ preventScroll: true });
  }, [openKey]);
  return ref;
}
