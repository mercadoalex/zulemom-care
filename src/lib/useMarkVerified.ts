import { useEffect } from 'react';
import { getClient } from './client';
import { myIdentity } from './identity';
import { useRole } from './roles';
import { useSession } from './session';

const KEY = 'zc.verified.';

/**
 * Cuando alguien de la familia o una cuidadora entra a la app, marca como verificadas sus propias filas del equipo
 * (markVerified): así quien administra ve que la invitación llegó y se usó. Una vez por persona y por sesión del
 * navegador; si falla, se reintenta en la siguiente carga y no se avisa (no afecta lo que la persona está haciendo).
 */
export function useMarkVerified() {
  const role = useRole();
  const session = useSession();
  useEffect(() => {
    if (role !== 'FAMILY' && role !== 'CAREGIVER') return;
    let alive = true;
    void (async () => {
      const me = await myIdentity(session);
      if (!me || !alive) return;
      const key = KEY + me.split('::')[0];
      try {
        if (sessionStorage.getItem(key)) return;
      } catch {
        /* sin almacenamiento: se intenta igual */
      }
      const { errors } = await getClient().mutations.markVerified();
      if (errors?.length) return console.warn('markVerified', errors.map((e) => e.message));
      try {
        sessionStorage.setItem(key, '1');
      } catch {
        /* sin almacenamiento */
      }
    })();
    return () => {
      alive = false;
    };
  }, [role, session]);
}
