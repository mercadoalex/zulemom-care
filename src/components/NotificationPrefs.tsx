import { useCallback, useEffect, useState } from 'react';
import { isE164, validatePrefs } from '../../amplify/functions/shared/notify';
import { getClient } from '../lib/client';
import { useSession } from '../lib/session';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import type { ElderLite } from '../lib/types';

type Member = { id: string; displayName: string; email?: string | null; phoneE164?: string | null; active?: boolean | null; cognitoSub?: string | null };
type Pref = { id: string; memberId: string; dailyEmail?: boolean | null; smsAlerts?: boolean | null; quietStart?: string | null; quietEnd?: string | null; language?: string | null; updatedAt: string };
type Draft = { dailyEmail: boolean; smsAlerts: boolean; quietStart: string; quietEnd: string; language: 'es' | 'en' };

/**
 * Avisos (Configuración › Avisos y Mi cuenta): correo diario a las 8 p. m. y SMS de alertas urgentes o que piden una decisión.
 * Cada miembro edita los suyos; la familia (FAMILY) edita los de todos. Las horas de silencio (CDMX) frenan los SMS de
 * "decisión"; las urgentes siempre se envían. Ver docs/NOTIFICATIONS.md.
 */
export default function NotificationPrefs({ elder, canEdit, onlyMine = false }: { elder: ElderLite; canEdit: boolean; onlyMine?: boolean }) {
  const client = getClient();
  const { sub } = useSession();
  const { t, lang } = useT();
  const [members, setMembers] = useState<Member[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [status, setStatus] = useState('');
  // El resultado de guardar sale junto al botón de esa persona (abajo de la lista no se ve en un celular).
  const [saved, setSaved] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, p] = await Promise.all([
      client.models.CareMember.list({ filter: { careCircleId: { eq: elder.careCircleId } } }),
      client.models.NotificationPreference.list({ filter: { careCircleId: { eq: elder.careCircleId } } }),
    ]);
    if (m.errors?.length) return setStatus(`${t('No se pudo cargar el equipo', 'Could not load the team')}: ${friendlyError(m.errors[0].message, t)}`);
    const list = m.data.filter((x) => x.active !== false && (!onlyMine || (!!sub && x.cognitoSub === sub))).sort((a, b) => a.displayName.localeCompare(b.displayName));
    setMembers(list);
    // El más reciente por miembro (si hubiera duplicados).
    const byMember = new Map<string, Pref>();
    for (const row of [...p.data].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) byMember.set(row.memberId, row as Pref);
    setDrafts(
      Object.fromEntries(
        list.map((x) => {
          const r = byMember.get(x.id);
          // Sin preferencia guardada: quien se edita a sí mismo parte de su idioma de pantalla; a los demás se les deja en español.
          const language: 'es' | 'en' = r?.language === 'en' ? 'en' : r?.language === 'es' ? 'es' : !!sub && x.cognitoSub === sub ? lang : 'es';
          return [x.id, { dailyEmail: r?.dailyEmail === true, smsAlerts: r?.smsAlerts === true, quietStart: r?.quietStart ?? '', quietEnd: r?.quietEnd ?? '', language }];
        }),
      ),
    );
  }, [client, elder.careCircleId, onlyMine, sub, t, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(m: Member) {
    const d = drafts[m.id];
    const fail = (text: string) => setSaved({ id: m.id, text, ok: false });
    const problem = validatePrefs(d);
    if (problem) return fail(problem);
    if (d.dailyEmail && !m.email) return fail(t(`${m.displayName} no tiene correo: agréguelo en el equipo de cuidado.`, `${m.displayName} has no email: add it in the care team.`));
    if (d.smsAlerts && !isE164(m.phoneE164)) return fail(t(`${m.displayName} necesita un teléfono con código de país (+525512345678) para recibir SMS.`, `${m.displayName} needs a phone number with country code (+525512345678) to get texts.`));
    setBusy(m.id);
    setSaved(null);
    try {
      // La Lambda comprueba en el servidor que usted sea de la familia o el propio miembro.
      const { errors } = await client.mutations.saveNotificationPrefs({ memberId: m.id, dailyEmail: d.dailyEmail, smsAlerts: d.smsAlerts, quietStart: d.quietStart || null, quietEnd: d.quietEnd || null, language: d.language });
      if (errors?.length) return fail(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(errors[0].message, t)}`);
      setSaved({ id: m.id, ok: true, text: t(`Avisos de ${m.displayName} guardados.`, `${m.displayName}'s notifications saved.`) });
      void load();
    } catch (e) {
      fail(`${t('No se pudo guardar', 'Could not save')}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  }

  const set = (id: string, patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [id]: { ...all[id], ...patch } }));

  return (
    <div className="notif-prefs">
      <p className="help">
        {t(
          'Correo con el resumen del día a las 8:00 p. m. (hora de la Ciudad de México), en el idioma que elija cada persona, y SMS (en español) cuando hay una alerta urgente o que necesita una decisión. En horas de silencio solo se envían las urgentes.',
          'An email with the day summary at 8:00 p.m. (Mexico City time), in the language each person picks, and a text (in Spanish) when an alert is urgent or needs a decision. During quiet hours only urgent ones are sent.',
        )}
      </p>
      {onlyMine && members.length === 0 && (
        <p className="empty">{t('Todavía no está en el equipo de cuidado de esta persona: pídale al administrador que lo agregue.', "You're not on this person's care team yet: ask the admin to add you.")}</p>
      )}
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
                {mine && <span className="tag">{t('Usted', 'You')}</span>}
              </p>
              <p className="dose-state">
                {m.email || t('sin correo', 'no email')} · {m.phoneE164 || t('sin teléfono', 'no phone')}
              </p>
              <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="sr-only">{t(`Avisos de ${m.displayName}`, `${m.displayName}'s notifications`)}</legend>
                <p>
                  <label>
                    <input type="checkbox" checked={d.dailyEmail} onChange={(e) => set(m.id, { dailyEmail: e.target.checked })} /> {t('Reporte diario por correo', 'Daily email report')}
                  </label>
                  <br />
                  <label>
                    <input type="checkbox" checked={d.smsAlerts} onChange={(e) => set(m.id, { smsAlerts: e.target.checked })} /> {t('SMS de alertas urgentes y de decisión', 'Texts for urgent and decision alerts')}
                  </label>
                </p>
                <p>
                  <label htmlFor={`${id}-l`}>{t('Idioma del correo', 'Email language')}</label>{' '}
                  <select id={`${id}-l`} value={d.language} onChange={(e) => set(m.id, { language: e.target.value === 'en' ? 'en' : 'es' })}>
                    <option value="es">Español</option>
                    <option value="en">English</option>
                  </select>
                </p>
                <p>
                  <label htmlFor={`${id}-s`}>{t('Silencio desde', 'Quiet from')}</label> <input id={`${id}-s`} type="time" value={d.quietStart} onChange={(e) => set(m.id, { quietStart: e.target.value })} />{' '}
                  <label htmlFor={`${id}-e`}>{t('hasta', 'to')}</label> <input id={`${id}-e`} type="time" value={d.quietEnd} onChange={(e) => set(m.id, { quietEnd: e.target.value })} />
                </p>
                {editable && (
                  <button type="button" className="btn" disabled={busy === m.id} onClick={() => void save(m)}>
                    {busy === m.id ? t('Guardando…', 'Saving…') : t(`Guardar avisos de ${m.displayName}`, `Save ${m.displayName}'s notifications`)}
                  </button>
                )}
                {saved?.id === m.id && (
                  <p role="status" className={saved.ok ? 'np-ok' : 'np-bad'}>{saved.ok ? '✓ ' : ''}{saved.text}</p>
                )}
              </fieldset>
            </li>
          );
        })}
      </ul>
      {!canEdit && !onlyMine && <p className="help">{t('Usted solo puede cambiar sus propios avisos.', 'You can only change your own notifications.')}</p>}
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
