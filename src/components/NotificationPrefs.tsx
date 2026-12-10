import { useCallback, useEffect, useState } from 'react';
import { isE164, validatePrefs } from '../../amplify/functions/shared/notify';
import { getClient } from '../lib/client';
import { useSession } from '../lib/session';
import type { ElderLite } from '../lib/types';

type Member = { id: string; displayName: string; email?: string | null; phoneE164?: string | null; active?: boolean | null; cognitoSub?: string | null };
type Pref = { id: string; memberId: string; owner?: string | null; dailyEmail?: boolean | null; smsAlerts?: boolean | null; quietStart?: string | null; quietEnd?: string | null; updatedAt: string };
type Draft = { dailyEmail: boolean; smsAlerts: boolean; quietStart: string; quietEnd: string };

/**
 * "Avisos a la familia" (/familia): correo diario a las 8 p. m. y SMS de alertas urgentes o que piden una decisión.
 * Cada miembro edita los suyos; la familia (FAMILY) edita los de todos. Las horas de silencio (CDMX) frenan los SMS de
 * "decisión"; las urgentes siempre se envían. Ver docs/NOTIFICATIONS.md.
 */
export default function NotificationPrefs({ elder, canEdit }: { elder: ElderLite; canEdit: boolean }) {
  const client = getClient();
  const { sub } = useSession();
  const [members, setMembers] = useState<Member[]>([]);
  const [prefs, setPrefs] = useState<Map<string, Pref>>(new Map());
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    const [m, p] = await Promise.all([
      client.models.CareMember.list({ filter: { careCircleId: { eq: elder.careCircleId } } }),
      client.models.NotificationPreference.list({ filter: { careCircleId: { eq: elder.careCircleId } } }),
    ]);
    if (m.errors?.length) return setStatus(`No se pudo cargar el equipo: ${m.errors[0].message}`);
    const list = m.data.filter((x) => x.active !== false).sort((a, b) => a.displayName.localeCompare(b.displayName));
    setMembers(list);
    // El más reciente por miembro (si hubiera duplicados).
    const byMember = new Map<string, Pref>();
    for (const row of [...p.data].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) byMember.set(row.memberId, row as Pref);
    setPrefs(byMember);
    setDrafts(
      Object.fromEntries(
        list.map((x) => {
          const r = byMember.get(x.id);
          return [x.id, { dailyEmail: r?.dailyEmail === true, smsAlerts: r?.smsAlerts === true, quietStart: r?.quietStart ?? '', quietEnd: r?.quietEnd ?? '' }];
        }),
      ),
    );
  }, [client, elder.careCircleId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(m: Member) {
    const d = drafts[m.id];
    const problem = validatePrefs(d);
    if (problem) return setStatus(problem);
    if (d.dailyEmail && !m.email) return setStatus(`${m.displayName} no tiene correo: agréguelo en el equipo de cuidado.`);
    if (d.smsAlerts && !isE164(m.phoneE164)) return setStatus(`${m.displayName} necesita un teléfono con código de país (+525512345678) para recibir SMS.`);
    const fields = { dailyEmail: d.dailyEmail, smsAlerts: d.smsAlerts, quietStart: d.quietStart || null, quietEnd: d.quietEnd || null };
    const existing = prefs.get(m.id);
    const res = existing
      ? await client.models.NotificationPreference.update({ id: existing.id, ...fields })
      : await client.models.NotificationPreference.create({ careCircleId: elder.careCircleId, memberId: m.id, familyMembers: elder.familyMembers, ...fields });
    if (res.errors?.length) return setStatus(`No se pudo guardar: ${res.errors[0].message}`);
    setStatus(`Avisos de ${m.displayName} guardados.`);
    void load();
  }

  const set = (id: string, patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [id]: { ...all[id], ...patch } }));

  return (
    <div className="notif-prefs">
      <p className="help">
        Correo con el resumen del día a las 8:00 p. m. (hora de la Ciudad de México) y SMS cuando hay una alerta urgente o que necesita una decisión.
        En horas de silencio solo se envían las urgentes.
      </p>
      <ul className="team-list">
        {members.map((m) => {
          const d = drafts[m.id];
          if (!d) return null;
          const mine = !!sub && m.cognitoSub === sub;
          const editable = canEdit || mine;
          const id = `np-${m.id}`;
          return (
            <li key={m.id} className="med">
              <p className="dose-head">
                {m.displayName}
                {mine && <span className="tag">Usted</span>}
              </p>
              <p className="dose-state">
                {m.email || 'sin correo'} · {m.phoneE164 || 'sin teléfono'}
              </p>
              <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="sr-only">Avisos de {m.displayName}</legend>
                <p>
                  <label>
                    <input type="checkbox" checked={d.dailyEmail} onChange={(e) => set(m.id, { dailyEmail: e.target.checked })} /> Reporte diario por correo
                  </label>
                  <br />
                  <label>
                    <input type="checkbox" checked={d.smsAlerts} onChange={(e) => set(m.id, { smsAlerts: e.target.checked })} /> SMS de alertas urgentes y de decisión
                  </label>
                </p>
                <p>
                  <label htmlFor={`${id}-s`}>Silencio desde</label> <input id={`${id}-s`} type="time" value={d.quietStart} onChange={(e) => set(m.id, { quietStart: e.target.value })} />{' '}
                  <label htmlFor={`${id}-e`}>hasta</label> <input id={`${id}-e`} type="time" value={d.quietEnd} onChange={(e) => set(m.id, { quietEnd: e.target.value })} />
                </p>
                {editable && (
                  <button type="button" className="btn" onClick={() => void save(m)}>
                    Guardar avisos de {m.displayName}
                  </button>
                )}
              </fieldset>
            </li>
          );
        })}
      </ul>
      {!canEdit && <p className="help">Usted solo puede cambiar sus propios avisos. La familia puede cambiar los de todos.</p>}
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
