import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dayCoverage, dayName, mailUrl, nextDays, replacementMessage, telUrl, whatsappUrl } from '../../amplify/functions/shared/coverage';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import { elderAge, elderName, membersOf, type ElderLite } from '../lib/types';
import Icon from './Icon';

const DAYS = 14;
type Entry = { id: string; date: string; kind?: 'DESCANSO' | 'CUBRE' | null; who: string; memberId?: string | null; backupId?: string | null };
type Member = { id: string; displayName: string; role?: string | null; active?: boolean | null };
type Backup = { id: string; name: string; kind?: 'AGENCIA' | 'PERSONA' | null; phoneE164?: string | null; email?: string | null; notes?: string | null; active?: boolean | null };

/**
 * "Cuidadora y respaldo" (/familia): los próximos 14 días. Se marca cuándo descansa (o falta) la cuidadora y quién la
 * cubre. Un día sin cobertura sale en rojo con "Pedir reemplazo": mensaje ya escrito para las agencias o suplentes de
 * confianza (Configuración › Respaldo), por WhatsApp, teléfono o correo. La familia lo revisa y lo envía.
 */
export default function Coverage({ elder, canEdit }: { elder: ElderLite; canEdit: boolean }) {
  const client = getClient();
  const { t } = useT();
  const { displayName } = useSession();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<string[] | null>(null);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const name = elderName(elder);
  // Los 14 días se fijan al abrir la pantalla (no cambian a medio uso).
  const [days] = useState(() => nextDays(new Date(), DAYS));

  useEffect(() => {
    let alive = true;
    const [first, last] = [days[0], days[days.length - 1]];
    void Promise.all([
      client.models.CareCoverage.listCareCoverageByElderIdAndDate({ elderId: elder.id, date: { between: [first, last] } }),
      client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }),
      client.models.BackupContact.listBackupContactByCareCircleId({ careCircleId: elder.careCircleId }),
    ]).then(([c, m, b]) => {
      if (!alive) return;
      setEntries(c.data as Entry[]);
      setMembers((m.data as Member[]).filter((x) => x.active !== false));
      setBackups((b.data as Backup[]).filter((x) => x.active !== false));
    });
    return () => {
      alive = false;
    };
  }, [client, elder.id, elder.careCircleId, version, days]);

  const caregivers = members.filter((m) => m.role === 'CAREGIVER');
  const family = members.filter((m) => m.role !== 'CAREGIVER');
  const gapDays = days.filter((d) => dayCoverage(entries, d).uncovered);

  async function add(date: string, kind: 'DESCANSO' | 'CUBRE', who: string, ids: { memberId?: string; backupId?: string } = {}) {
    if (!who.trim()) return;
    const { errors } = await client.models.CareCoverage.create({ ...membersOf(elder), date, kind, who: who.trim(), ...ids });
    if (errors?.length) return setStatus(`${t('No se pudo guardar', 'Could not save')}: ${errors[0].message}`);
    setStatus(kind === 'DESCANSO' ? t(`Anotado: ${who} descansa el ${dayName(date)}.`, `Saved: ${who} is off on ${date}.`) : t(`Anotado: ${who} cubre el ${dayName(date)}.`, `Saved: ${who} covers ${date}.`));
    reload();
  }
  async function remove(e: Entry) {
    const { errors } = await client.models.CareCoverage.delete({ id: e.id });
    if (errors?.length) return setStatus(`${t('No se pudo quitar', 'Could not remove')}: ${errors[0].message}`);
    reload();
  }
  async function cover(date: string) {
    const v = pick[date] ?? '';
    if (v.startsWith('m:')) {
      const m = members.find((x) => x.id === v.slice(2));
      if (m) await add(date, 'CUBRE', m.displayName, { memberId: m.id });
    } else if (v.startsWith('b:')) {
      const b = backups.find((x) => x.id === v.slice(2));
      if (b) await add(date, 'CUBRE', b.name, { backupId: b.id });
    } else if (v === 'otro') await add(date, 'CUBRE', other[date] ?? '');
  }
  function ask(dates: string[]) {
    setAsking(dates);
    setMessage(replacementMessage({ from: displayName, elder: `mi mamá ${name}`, age: elderAge(elder), dates }));
  }

  const subject = t('Cuidadora de reemplazo', 'Replacement caregiver');

  return (
    <div className="coverage">
      <p className="photos-intro">
        {t(
          'Marque los días en que la cuidadora descansa o falta, y quién la cubre. Si un día queda sin nadie, sale en rojo y la familia recibe un aviso el día antes.',
          'Mark the days the caregiver is off or absent, and who covers. If a day is left without anyone, it turns red and the family is notified the day before.',
        )}
      </p>
      {gapDays.length > 0 && (
        <div className="dose st-red" role="alert">
          <p className="st-badge"><span aria-hidden="true">⚠</span> {t('Sin cuidadora', 'No caregiver')}</p>
          <p className="dose-head">{t(`${gapDays.length === 1 ? 'Un día' : `${gapDays.length} días`} sin quien la cuide: ${gapDays.map(dayName).join(', ')}.`, `${gapDays.length} day(s) without care: ${gapDays.join(', ')}.`)}</p>
          {canEdit && (
            <p><button type="button" className="ui-btn ui-btn-primary" onClick={() => ask(gapDays)}><Icon name="users" size={20} /> {t('Pedir reemplazo', 'Request a replacement')}</button></p>
          )}
        </div>
      )}

      {asking && (
        <div className="ui-card cov-ask">
          <h3>{t('Pedir reemplazo', 'Request a replacement')}</h3>
          <label className="cfg-field">
            <span className="cfg-label">{t('Mensaje (revíselo antes de enviarlo)', 'Message (review it before sending)')}</span>
            <textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} />
          </label>
          {backups.length === 0 ? (
            <p className="empty">
              {t('Todavía no hay agencias ni suplentes guardados. El administrador los agrega en ', 'No agencies or backup caregivers yet. The admin adds them in ')}
              <Link to="/configuracion/respaldo">{t('Configuración › Respaldo', 'Settings › Backup')}</Link>.
            </p>
          ) : (
            <ul className="cov-contacts">
              {backups.map((b) => (
                <li key={b.id}>
                  <p className="dose-head">{b.name} <span className="tag">{b.kind === 'PERSONA' ? t('Suplente', 'Backup caregiver') : t('Agencia', 'Agency')}</span></p>
                  {b.notes && <p className="dose-state">{b.notes}</p>}
                  <div className="cov-actions">
                    {b.phoneE164 && <a className="ui-btn ui-btn-primary" href={whatsappUrl(b.phoneE164, message)} target="_blank" rel="noreferrer">WhatsApp</a>}
                    {b.phoneE164 && <a className="ui-btn ui-btn-secondary" href={telUrl(b.phoneE164)}>{t('Llamar', 'Call')}</a>}
                    {b.email && <a className="ui-btn ui-btn-secondary" href={mailUrl(b.email, subject, message)}>{t('Correo', 'Email')}</a>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="cfg-hint">
            <Link to="/ficha">{t('Ficha para la cuidadora de reemplazo (PDF)', 'Sheet for the replacement caregiver (PDF)')}</Link>
            {t(': sus medicinas, horarios y cuidados, para mandarla a quien venga.', ': her medications, schedule and care, to send to whoever comes.')}
          </p>
          <p><button type="button" className="ui-btn ui-btn-ghost" onClick={() => setAsking(null)}>{t('Cerrar', 'Close')}</button></p>
        </div>
      )}

      <ul className="cov-days">
        {days.map((d, i) => {
          const day = dayCoverage(entries, d);
          const rows = entries.filter((e) => e.date === d);
          return (
            <li key={d} className={day.uncovered ? 'is-gap' : day.resting.length ? 'is-covered' : ''}>
              <p className="cov-date">{i === 0 ? t('Hoy', 'Today') : i === 1 ? t('Mañana', 'Tomorrow') : dayName(d)}</p>
              <div className="cov-who">
                {rows.length === 0 && <span className="cov-normal">{t('Día normal', 'Regular day')}</span>}
                {rows.map((e) => (
                  <span key={e.id} className={`tag${e.kind === 'DESCANSO' ? ' tag-off' : ' tag-on'}`}>
                    {e.kind === 'DESCANSO' ? t(`${e.who} descansa`, `${e.who} off`) : t(`Cubre: ${e.who}`, `Covers: ${e.who}`)}
                    {canEdit && <button type="button" className="cov-x" aria-label={t('Quitar', 'Remove')} onClick={() => void remove(e)}>×</button>}
                  </span>
                ))}
              </div>
              {canEdit && (
                <div className="cov-actions">
                  {!day.resting.length && (caregivers.length ? caregivers : [{ id: '', displayName: t('La cuidadora', 'The caregiver') }]).map((c) => (
                    <button key={c.id || 'x'} type="button" className="ui-btn ui-btn-secondary" onClick={() => void add(d, 'DESCANSO', c.displayName, c.id ? { memberId: c.id } : {})}>
                      {t(`${c.displayName} descansa`, `${c.displayName} is off`)}
                    </button>
                  ))}
                  {day.uncovered && (
                    <>
                      <select value={pick[d] ?? ''} aria-label={t('Quién la cubre', 'Who covers')} onChange={(e) => setPick({ ...pick, [d]: e.target.value })}>
                        <option value="">{t('¿Quién la cubre?', 'Who covers?')}</option>
                        {family.map((m) => <option key={m.id} value={`m:${m.id}`}>{m.displayName}</option>)}
                        {backups.map((b) => <option key={b.id} value={`b:${b.id}`}>{b.name}</option>)}
                        <option value="otro">{t('Otra persona…', 'Someone else…')}</option>
                      </select>
                      {pick[d] === 'otro' && <input aria-label={t('Nombre', 'Name')} value={other[d] ?? ''} onChange={(e) => setOther({ ...other, [d]: e.target.value })} placeholder={t('Nombre', 'Name')} />}
                      <button type="button" className="ui-btn ui-btn-secondary" disabled={!pick[d]} onClick={() => void cover(d)}>{t('Guardar', 'Save')}</button>
                      <button type="button" className="ui-btn ui-btn-primary" onClick={() => ask([d])}>{t('Pedir reemplazo', 'Request a replacement')}</button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
