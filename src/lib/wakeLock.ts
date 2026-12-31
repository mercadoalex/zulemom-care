import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Mantiene la pantalla de la tableta encendida mientras la página está abierta (Screen Wake Lock). El navegador la suelta
 * si la página deja de verse (otra app, bloqueo, ahorro de batería): se pide de nuevo al volver. `status` = 'off' solo
 * después de intentarlo: la pantalla puede mostrar "Toque para mantenerla encendida".
 */
export function useWakeLock() {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [status, setStatus] = useState<'idle' | 'on' | 'off'>('idle');
  const lock = useRef<WakeLockSentinel | null>(null);

  const request = useCallback(async () => {
    if (!supported) return;
    try {
      const l = await navigator.wakeLock.request('screen');
      lock.current = l;
      setStatus('on');
      l.addEventListener('release', () => setStatus('off'));
    } catch {
      setStatus('off');
    }
  }, [supported]);

  useEffect(() => {
    if (!supported) return;
    // Un instante después de montar (no dentro del efecto), para no actualizar el estado en cascada.
    const first = window.setTimeout(() => void request(), 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener('visibilitychange', onVisible);
      void lock.current?.release();
    };
  }, [supported, request]);

  return { supported, status, request };
}
