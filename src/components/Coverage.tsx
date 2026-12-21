import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, dayCoverage, dayPlan, hoursText, type Shift, mailUrl, monthGrid, monthName, monthStart, nextDays, replacementMessage, telUrl, whatsappUrl } from '../../amplify/functions/shared/coverage';
import { COVERAGE_LIMITS, validateCoverage } from '../../amplify/functions/shared/coverage-validation';
import { mxNow } from '../../amplify/functions/shared/time';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { dayNameIn, useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import { elderAge, elderName, type ElderLite } from '../lib/types';
import FormStatus, { type Result } from './FormStatus';
import Icon from './Icon';

const DAYS = 14;
const WEEK_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEK_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Hasta cuántos meses adelante se puede planear. */
const MAX_MONTHS_AHEAD = 6;
/** Días hacia atrás en que todavía se puede anotar una falta o una cobertura olvidada. Lo anterior solo se consulta. */
const EDIT_DAYS_BACK = 7;
type Entry = { id: string; date: string; kind?: 'DESCANSO' | 'CUBRE' | 'PENDIENTE' | null; who: string; memberId?: string | null; backupId?: string | null };
type Member = { id: string; displayName: string; role?: string | null; active?: boolean | null; workDays?: (number | null)[] | null; workFrom?: string | null; workTo?: string | null };
type Backup = { id: string; name: string; kind?: 'AGENCIA' | 'PERSONA' | null; phoneE164?: string | null; email?: string | null; website?: string | null; notes?: string | null; active?: boolean | null };

/**
 * "Cuidadora y respaldo" (/familia): un calendario del mes. Al tocar un día se marca si la cuidadora descansa (o falta)
 * y quién la cubre. El aviso de arriba mira los próximos 14 días. Un día sin cobertura sale en rojo con "Pedir reemplazo": mensaje ya escrito para las agencias o suplentes de
 * confianza (Configuración › Respaldo), por WhatsApp, teléfono o correo. La familia lo revisa y lo envía.
 */
export default function Coverage({ elder, canEdit }: { elder: ElderLite; canEdit: boolean }) {
  const client = getClient();
  const { t, lang } = useT();
  const dn = (ymd: string) => dayNameIn(lang, ymd);
  const { displayName } = useSession();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<string[] | null>(null);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<Result>(null);
  const [otherError, setOtherError] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const name = elderName(elder);
  // Los 14 días se fijan al abrir la pantalla (no cambian a medio uso).
  const [days] = useState(() => nextDays(new Date(), DAYS));
  const today = days[0];
  const editFrom = addDays(today, -EDIT_DAYS_BACK);
  const [month, setMonth] = useState(() => monthStart(today));
  const [selected, setSelected] = useState(today);
  const weeks = monthGrid(month);
  const first = weeks[0][0] < today ? weeks[0][0] : today;
  const lastGrid = weeks[weeks.length - 1][6];
  const last = lastGrid > days[days.length - 1] ? lastGrid : days[days.length - 1];

  useEffect(() => {
    let alive = true;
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
  }, [client, elder.id, elder.careCircleId, version, first, last]);

  const caregivers = members.filter((m) => m.role === 'CAREGIVER');
  // Horario de cada cuidadora: los días que no le tocan no son un descanso (no hay alerta), son días sin cuidadora.
  const shifts: Shift[] = caregivers.map((c) => ({ name: c.displayName, workDays: c.workDays, workFrom: c.workFrom, workTo: c.workTo }));
  const plan = (d: string) => dayPlan(shifts, entries, d);
  const isPending = (d: string) => entries.some((e) => e.date === d && e.kind === 'PENDIENTE');
  const family = members.filter((m) => m.role !== 'CAREGIVER');
  const gapDays = days.filter((d) => dayCoverage(entries, d).uncovered);

  /** Devuelve true si se guardó. Valida antes de enviar; el servidor (saveCoverage) repite las mismas reglas. */
  async function add(date: string, kind: 'DESCANSO' | 'CUBRE' | 'PENDIENTE', who: string, ids: { memberId?: string; backupId?: string } = {}): Promise<boolean> {
    if (saving) return false;
    const found = validateCoverage({ date, kind, who }, mxNow().ymd);
    if (found.who || found.date || found.kind) {
      const m = found.who ?? found.date ?? found.kind;
      if (found.who && kind === 'CUBRE') setOtherError((prev) => ({ ...prev, [date]: lang === 'en' ? found.who!.en : found.who!.es }));
      else setResult({ kind: 'error', text: m ? (lang === 'en' ? m.en : m.es) : '' });
      if (found.who && kind === 'CUBRE') document.getElementById(`f-cov-other-${date}`)?.focus();
      return false;
    }
    setOtherError((prev) => ({ ...prev, [date]: '' }));
    setSaving(true);
    try {
      const { errors } = await client.mutations.saveCoverage({ elderId: elder.id, fields: JSON.stringify({ date, kind, who: who.trim(), ...ids }) });
      if (errors?.length) {
        setResult({ kind: 'error', text: `${t('No se pudo guardar', 'Could not save')}: ${friendlyError(errors[0].message, t)}` });
        return false;
      }
      setResult({
        kind: 'ok',
        text:
          kind === 'DESCANSO'
            ? t(`Anotado: ${who} descansa el ${dn(date)}.`, `Saved: ${who} is off on ${dn(date)}.`)
            : kind === 'PENDIENTE'
              ? t(`Anotado: el ${dn(date)} queda por definir. Cuando alguien confirme, elíjalo en «¿Quién la cubre?».`, `Saved: ${dn(date)} is to be decided. When someone confirms, pick them in "Who covers?".`)
              : t(`Anotado: ${who} cubre el ${dn(date)}.`, `Saved: ${who} covers ${dn(date)}.`),
      });
      reload();
      return true;
    } finally {
      setSaving(false);
    }
  }
  async function remove(e: Entry) {
    const { errors } = await client.models.CareCoverage.delete({ id: e.id });
    if (errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo quitar', 'Could not remove')}: ${friendlyError(errors[0].message, t)}` });
    setResult({ kind: 'ok', text: t('Quitado.', 'Removed.') });
    reload();
  }
  async function cover(date: string) {
    const v = pick[date] ?? '';
    let saved = false;
    if (v.startsWith('m:')) {
      const m = members.find((x) => x.id === v.slice(2));
      if (m) saved = await add(date, 'CUBRE', m.displayName, { memberId: m.id });
    } else if (v.startsWith('b:')) {
      const b = backups.find((x) => x.id === v.slice(2));
      if (b) saved = await add(date, 'CUBRE', b.name, { backupId: b.id });
    } else if (v === 'otro') saved = await add(date, 'CUBRE', other[date] ?? '');
    else if (v === 'pendiente') saved = await add(date, 'PENDIENTE', t('Por definir', 'To be decided'));
    if (saved) setPick({ ...pick, [date]: '' });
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
          'Toque un día del calendario para marcar si la cuidadora descansa o falta, y quién la cubre. Si un día queda sin nadie, sale en rojo y la familia recibe un aviso el día antes.',
          'Tap a day on the calendar to mark whether the caregiver is off or absent, and who covers. If a day is left without anyone, it turns red and the family is notified the day before.',
        )}
      </p>
      {gapDays.length > 0 && (
        <div className="dose st-red" role="alert">
          <p className="st-badge"><span aria-hidden="true">⚠</span> {t('Sin cuidadora', 'No caregiver')}</p>
          <p className="dose-head">{t(`${gapDays.length === 1 ? 'Un día' : `${gapDays.length} días`} sin quien la cuide: ${gapDays.map((d) => `${dn(d)}${dayCoverage(entries, d).searching ? ' (por definir)' : ''}`).join(', ')}.`, `${gapDays.length} day(s) without care: ${gapDays.map((d) => `${dn(d)}${dayCoverage(entries, d).searching ? ' (to be decided)' : ''}`).join(', ')}.`)}</p>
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
                    {b.website && <a className="ui-btn ui-btn-ghost" href={b.website} target="_blank" rel="noopener noreferrer">{t('Sitio web', 'Website')}</a>}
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

      <div className="ui-card cov-cal">
        <div className="cov-cal-head">
          <button type="button" className="ui-btn ui-btn-ghost" aria-label={t('Mes anterior', 'Previous month')} disabled={month <= monthStart(today)} onClick={() => setMonth(monthStart(month, -1))}>‹</button>
          <h3 className="cov-month">{t(monthName(month), `${MONTHS_EN[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`)}</h3>
          <button type="button" className="ui-btn ui-btn-ghost" aria-label={t('Mes siguiente', 'Next month')} disabled={month >= monthStart(today, MAX_MONTHS_AHEAD)} onClick={() => setMonth(monthStart(month, 1))}>›</button>
        </div>
        <table className="cov-grid">
          <thead>
            <tr>{(lang === 'en' ? WEEK_EN : WEEK_ES).map((w) => <th key={w} scope="col">{w}</th>)}</tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w[0]}>
                {w.map((d) => {
                  const day = dayCoverage(entries, d);
                  const p = plan(d);
                  const noShift = p.noShift && shifts.length > 0;
                  const cls = [
                    'cov-cell',
                    d.slice(0, 7) !== month.slice(0, 7) ? 'is-other' : '',
                    d < today ? 'is-past' : '',
                    d < editFrom ? 'is-locked' : '',
                    d === today ? 'is-today' : '',
                    d === selected ? 'is-selected' : '',
                    (day.searching || (noShift && isPending(d))) && d >= today ? 'is-searching' : day.uncovered && d >= today ? 'is-gap' : day.covering.length ? 'is-covered' : day.resting.length ? 'is-off' : noShift ? 'is-noshift' : '',
                  ].filter(Boolean).join(' ');
                  const label = noShift && !isPending(d) ? t('no le toca a la cuidadora', 'no caregiver scheduled') : day.searching || (noShift && isPending(d)) ? t('sin cuidadora, por definir', 'no caregiver, to be decided') : day.uncovered ? t('sin cuidadora', 'no caregiver') : day.covering.length ? t(`cubre ${day.covering.join(', ')}`, `${day.covering.join(', ')} covers`) : day.resting.length ? t(`descansa ${day.resting.join(', ')}`, `${day.resting.join(', ')} off`) : '';
                  return (
                    <td key={d}>
                      <button type="button" className={cls} aria-pressed={d === selected} aria-label={`${dn(d)}${label ? `: ${label}` : ''}`} onClick={() => setSelected(d)}>
                        <span className="cov-num">{Number(d.slice(8))}</span>
                        {(day.searching || (noShift && isPending(d))) && d >= today ? <span className="cov-mark" aria-hidden="true">{t('por definir', 'TBD')}</span>
                          : day.uncovered && d >= today ? <span className="cov-mark" aria-hidden="true">{t('sin nadie', 'no one')}</span>
                          : day.covering.length ? <span className="cov-mark" aria-hidden="true">{day.covering[0].slice(0, 6)}</span>
                          : day.resting.length ? <span className="cov-mark" aria-hidden="true">{t('descansa', 'off')}</span> : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="cov-legend">
          <span className="cov-key is-off" aria-hidden="true" /> {t('Descansa', 'Off')}
          <span className="cov-key is-covered" aria-hidden="true" /> {t('Alguien la cubre', 'Someone covers')}
          <span className="cov-key is-searching" aria-hidden="true" /> {t('Por definir', 'To be decided')}
          <span className="cov-key is-gap" aria-hidden="true" /> {t('Sin cuidadora', 'No caregiver')}
          {shifts.length > 0 && <><span className="cov-key is-noshift" aria-hidden="true" /> {t('No le toca a la cuidadora', 'No caregiver scheduled')}</>}
          <span className="cov-key is-past" aria-hidden="true" /> {t('Ya pasó', 'Past')}
        </p>
      </div>

      {(() => {
        const d = selected;
        const day = dayCoverage(entries, d);
        const p = plan(d);
        const noShift = p.noShift && shifts.length > 0;
        const rows = entries.filter((e) => e.date === d);
        const hoursOf = (name: string) => hoursText(shifts.find((x) => x.name === name) ?? { name });
        const editable = canEdit && d >= editFrom;
        const past = d < today;
        return (
          <div className={`ui-card cov-day${day.searching && d >= today ? ' is-searching' : day.uncovered && d >= today ? ' is-gap' : ''}`}>
            <p className="cov-date">{d === today ? t('Hoy', 'Today') : d === days[1] ? t('Mañana', 'Tomorrow') : ''}{d === today || d === days[1] ? ', ' : ''}{dn(d)}</p>
            {past && (
              <p className="cfg-hint">
                {editable
                  ? t('Ya pasó. Si la cuidadora faltó y no se anotó, todavía lo puede corregir (hasta 7 días atrás).', "This day is over. If the caregiver was absent and it wasn't logged, you can still fix it (up to 7 days back).")
                  : t('Ya pasó: solo se puede consultar.', 'This day is over: view only.')}
              </p>
            )}
            <div className="cov-who">
              {rows.length === 0 && (
                <span className="cov-normal">
                  {noShift
                    ? t('No le toca a la cuidadora. Si alguien de la familia o una suplente la acompaña, anótelo en «¿Quién la cubre?».', 'No caregiver scheduled. If a family member or a stand-in is with her, note it in "Who covers?".')
                    : p.working.length
                      ? t(`Día normal: ${past ? 'vino' : 'viene'} ${p.working.join(' y ')}${p.working.length === 1 ? hoursOf(p.working[0]) : ''}.`, `Regular day: ${p.working.join(' and ')} ${past ? 'came' : 'comes'}.`)
                      : past ? t('Día normal: la cuidadora vino como siempre.', 'Regular day: the caregiver came as usual.') : t('Día normal: la cuidadora viene como siempre.', 'Regular day: the caregiver comes as usual.')}
                </span>
              )}
              {rows.map((e) => (
                <span key={e.id} className={`tag${e.kind === 'DESCANSO' ? ' tag-off' : e.kind === 'PENDIENTE' ? ' tag-pending' : ' tag-on'}`}>
                  {e.kind === 'DESCANSO' ? t(`${e.who} descansa`, `${e.who} off`) : e.kind === 'PENDIENTE' ? t('Por definir: buscando quién la cubra', 'To be decided: looking for cover') : t(`Cubre: ${e.who}`, `Covers: ${e.who}`)}
                  {editable && <button type="button" className="cov-x" aria-label={t('Quitar', 'Remove')} onClick={() => void remove(e)}>×</button>}
                </span>
              ))}
            </div>
            {editable && (
              <div className="cov-actions">
                {!day.resting.length && (caregivers.length ? caregivers.filter((c) => p.scheduled.includes(c.displayName)) : [{ id: '', displayName: t('La cuidadora', 'The caregiver') }]).map((c) => (
                  <button key={c.id || 'x'} type="button" className="ui-btn ui-btn-secondary" onClick={() => void add(d, 'DESCANSO', c.displayName, c.id ? { memberId: c.id } : {})}>
                    {past ? t(`${c.displayName} faltó este día`, `${c.displayName} was absent this day`) : t(`${c.displayName} descansa este día`, `${c.displayName} is off this day`)}
                  </button>
                ))}
                {(day.uncovered || (noShift && !day.covering.length)) && (
                  <>
                    <select value={pick[d] ?? ''} aria-label={t('Quién la cubre', 'Who covers')} onChange={(e) => setPick({ ...pick, [d]: e.target.value })}>
                      <option value="">{t('¿Quién la cubre?', 'Who covers?')}</option>
                      {!day.searching && !isPending(d) && <option value="pendiente">{t('Por definir (estamos buscando)', 'To be decided (looking)')}</option>}
                      {family.map((m) => <option key={m.id} value={`m:${m.id}`}>{m.displayName}</option>)}
                      {backups.map((b) => <option key={b.id} value={`b:${b.id}`}>{b.name}</option>)}
                      <option value="otro">{t('Otra persona…', 'Someone else…')}</option>
                    </select>
                    {pick[d] === 'otro' && (
                      <span className={`field${otherError[d] ? ' has-error' : ''}`}>
                        <input id={`f-cov-other-${d}`} aria-label={t('Nombre', 'Name')} aria-invalid={!!otherError[d]} aria-describedby={otherError[d] ? `f-cov-other-${d}-err` : undefined} maxLength={COVERAGE_LIMITS.who} autoComplete="off" value={other[d] ?? ''} onChange={(e) => { setOther({ ...other, [d]: e.target.value }); if (otherError[d]) setOtherError({ ...otherError, [d]: '' }); }} placeholder={t('Nombre', 'Name')} />
                        {otherError[d] && <span id={`f-cov-other-${d}-err`} className="field-error" role="alert">{otherError[d]}</span>}
                      </span>
                    )}
                    <button type="button" className="ui-btn ui-btn-secondary" disabled={!pick[d] || saving} aria-busy={saving} onClick={() => void cover(d)}>{saving ? t('Guardando…', 'Saving…') : t('Guardar', 'Save')}</button>
                    {!past && <button type="button" className="ui-btn ui-btn-primary" onClick={() => ask([d])}>{t('Pedir reemplazo', 'Request a replacement')}</button>}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })()}
      <FormStatus result={result} />
    </div>
  );
}
