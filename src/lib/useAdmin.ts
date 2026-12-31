import { useCallback, useEffect, useState } from 'react';
import { circleAdmin } from '../../amplify/functions/shared/membership';
import { getClient } from './client';
import { myIdentity, sameUser } from './identity';
import { useRole } from './roles';
import { useSession } from './session';
import { useElder } from './useElder';
import type { ElderLite } from './types';

export const ADMIN_CHANGED = 'zc:admin-changed';

/**
 * ¿Quien usa la app administra el círculo de la persona elegida? Uno solo por círculo: quien la registró
 * (CareCircle.adminIdentity; en círculos viejos, familyMembers[0]). Ver docs/ARCHITECTURE.md.
 *
 * `canSetup`: alguien de la familia que todavía no tiene a nadie registrado; entra a Configuración para registrar a
 * la primera persona y así queda como administrador.
 */
export function useAdmin() {
  const client = getClient();
  const session = useSession();
  const role = useRole();
  const { elder, elders, loaded: eldersLoaded } = useElder();
  const [state, setState] = useState<{ circleId: string; admin: string | null; me: string | null } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    window.addEventListener(ADMIN_CHANGED, reload);
    return () => window.removeEventListener(ADMIN_CHANGED, reload);
  }, [reload]);

  // Círculo SIN personas (se dio de baja a la última): sigue existiendo con su equipo, su historial y sus memoriales. `forElders`
  // guarda de qué lista de personas es la respuesta: si la lista cambia, la respuesta ya no vale hasta volver a preguntar.
  const [empty, setEmpty] = useState<{ forElders: ElderLite[]; id: string | null; admin: string | null; me: string | null } | null>(null);
  useEffect(() => {
    if (!eldersLoaded || elders.length > 0) return;
    let alive = true;
    Promise.all([client.models.CareCircle.list(), myIdentity(session)]).then(([{ data }, me]) => {
      if (!alive) return;
      const c = data[0];
      setEmpty({ forElders: elders, id: c?.id ?? null, admin: c ? circleAdmin(c) : null, me: me ?? null });
    });
    return () => {
      alive = false;
    };
  }, [client, eldersLoaded, elders, session, version]);
  const emptyFresh = elders.length === 0 && empty !== null && empty.forElders === elders ? empty : null;

  const circleId = elder?.careCircleId;
  useEffect(() => {
    if (!circleId) return;
    let alive = true;
    Promise.all([client.models.CareCircle.get({ id: circleId }), myIdentity(session)]).then(([{ data, errors }, me]) => {
      if (errors?.length) console.warn('CareCircle.get', errors.map((e) => e.message));
      if (alive) setState({ circleId, admin: data ? circleAdmin(data) : null, me: me ?? null });
    });
    return () => {
      alive = false;
    };
  }, [client, circleId, session, version]);

  const current = state && state.circleId === circleId ? state : null;
  return {
    /** Ya se sabe la respuesta (o no hay a quién preguntar). */
    loaded: eldersLoaded && (elders.length > 0 ? !circleId || current !== null : emptyFresh !== null),
    isAdmin: elders.length > 0 ? sameUser(current?.admin, current?.me) : emptyFresh ? sameUser(emptyFresh.admin, emptyFresh.me) : false,
    adminIdentity: current?.admin ?? emptyFresh?.admin ?? null,
    /** Alguien de la familia que todavía no tiene NINGÚN círculo: registra a la primera persona. */
    canSetup: eldersLoaded && elders.length === 0 && role === 'FAMILY' && emptyFresh !== null && emptyFresh.id === null,
    /** El círculo existe pero ya no tiene personas (se dio de baja a la última). */
    emptyCircleId: emptyFresh?.id ?? null,
    reload,
  };
}
