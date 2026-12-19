import { useCallback, useEffect, useState } from 'react';
import { appliesOn, birthdayText, NEWS_FROM_HHMM } from '../../amplify/functions/shared/news';
import { mxNow } from '../../amplify/functions/shared/time';
import { getClient } from '../lib/client';
import { dayNameIn, useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import { elderName, membersOf, type ElderLite } from '../lib/types';

type News = { id: string; kind?: 'CUMPLEANOS' | 'NOTICIA' | null; text: string; startDate: string; endDate?: string | null; createdByName?: string | null; toldOn?: string | null };
type Form = { kind: 'CUMPLEANOS' | 'NOTICIA'; name: string; relationship: string; date: string; endDate: string; text: string; edited: boolean };

const RELATIONSHIPS = ['hijo', 'hija', 'nieto', 'nieta', 'bisnieto', 'bisnieta', 'hermano', 'hermana', 'sobrino', 'sobrina', 'yerno', 'nuera', 'amiga', 'amigo'];

/** Próxima vez (hoy o después) que toca un cumpleaños, para ordenar la lista. */
function nextBirthday(md: string, today: string): string {
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-${md}`;
  return thisYear >= today ? thisYear : `${year + 1}-${md}`;
}

/**
 * "Noticias para Zulemom" (/familia): cumpleaños (cada año) y noticias de uno o varios días. La familia y la cuidadora
 * las escriben; solo la familia las borra. La tableta y Alexa se las dicen una vez al día, en su primera interacción
 * desde las 11:30, y se las repiten si pregunta "¿qué hay de nuevo?". El texto se dice tal cual (le hablamos de tú).
 */
export default function FamilyNews({ elder, canCreate, canDelete }: { elder: ElderLite; canCreate: boolean; canDelete: boolean }) {
  const client = getClient();
  const { t, lang } = useT();
  const dn = (ymd: string) => dayNameIn(lang, ymd);
  const { displayName } = useSession();
  const [items, setItems] = useState<News[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [status, setStatus] = useState('');
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const today = mxNow().ymd;
  const name = elderName(elder);

  useEffect(() => {
    let alive = true;
    void client.models.FamilyNews.listFamilyNewsByElderId({ elderId: elder.id }).then(({ data }) => {
      if (alive) setItems(data as News[]);
    });
    return () => {
      alive = false;
    };
  }, [client, elder.id, version]);

  // Cumpleaños, por la próxima fecha; noticias que todavía no terminan, por su fecha.
  const when = (n: News) => (n.kind === 'CUMPLEANOS' ? nextBirthday(n.startDate.slice(5), today) : n.startDate < today ? today : n.startDate);
  const shown = items.filter((n) => n.kind === 'CUMPLEANOS' || (n.endDate || n.startDate) >= today).sort((a, b) => when(a).localeCompare(when(b)));

  const newForm = (kind: Form['kind']): Form => ({ kind, name: '', relationship: 'hijo', date: today, endDate: '', text: '', edited: false });
  // El texto de un cumpleaños se arma solo hasta que la persona lo cambia a mano.
  const update = (patch: Partial<Form>) =>
    setForm((f) => {
      if (!f) return f;
      const next = { ...f, ...patch };
      if (next.kind === 'CUMPLEANOS' && !next.edited) next.text = next.name.trim() ? birthdayText({ name: next.name, relationship: next.relationship, date: next.date }) : '';
      return next;
    });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const text = form.text.trim();
    if (!text) return setStatus(t('Escriba lo que quiere que le digan.', 'Write what she should be told.'));
    if (form.kind === 'NOTICIA' && form.endDate && form.endDate < form.date) return setStatus(t('El último día no puede ser antes del primero.', 'The last day cannot be before the first one.'));
    const { errors } = await client.models.FamilyNews.create({
      ...membersOf(elder),
      kind: form.kind,
      text,
      startDate: form.date,
      endDate: form.kind === 'NOTICIA' && form.endDate ? form.endDate : null,
      createdByName: displayName || null,
    });
    if (errors?.length) return setStatus(`${t('No se pudo guardar', 'Could not save')}: ${errors[0].message}`);
    setStatus(t('Guardada. Se la dirán el día que toca, en su primera interacción desde las 11:30.', 'Saved. She will hear it on that day, at her first interaction after 11:30.'));
    setForm(null);
    reload();
  }

  async function remove(n: News) {
    if (!window.confirm(t(`¿Borrar «${n.text}»?`, `Delete "${n.text}"?`))) return;
    const { errors } = await client.models.FamilyNews.delete({ id: n.id });
    if (errors?.length) return setStatus(`${t('No se pudo borrar', 'Could not delete')}: ${errors[0].message}`);
    reload();
  }

  return (
    <div className="team">
      <p className="photos-intro">
        {t(
          `Cumpleaños y noticias de la familia para ${name}. Su tableta y su Alexa se las dicen una vez, en su primera interacción del día desde las ${NEWS_FROM_HHMM}, y se las repiten cuando pregunta "¿qué hay de nuevo?". Se dicen tal como las escriban.`,
          `Birthdays and family news for ${name}. Her tablet and Alexa tell her once, at her first interaction of the day after ${NEWS_FROM_HHMM}, and repeat them when she asks "what's new?". They are read exactly as written.`,
        )}
      </p>
      {shown.length === 0 && <p className="empty">{t('Todavía no hay noticias.', 'No news yet.')}</p>}
      <ul className="team-list">
        {shown.map((n) => {
          const isToday = appliesOn(n, today);
          const dates = n.kind === 'CUMPLEANOS'
            ? t(`Cada año, ${dn(nextBirthday(n.startDate.slice(5), today)).replace(/^\S+ /, '')}`, `Every year on ${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' }).format(new Date(`2000-${n.startDate.slice(5)}T12:00:00Z`))}`)
            : n.endDate && n.endDate !== n.startDate
              ? t(`Del ${dn(n.startDate)} al ${dn(n.endDate)}`, `${dn(n.startDate)} to ${dn(n.endDate)}`)
              : dn(n.startDate);
          return (
            <li key={n.id} className="med">
              <p className="dose-head">
                {n.text}{' '}
                {n.kind === 'CUMPLEANOS' && <span className="tag">{t('Cumpleaños', 'Birthday')}</span>}{' '}
                {isToday && <span className="tag tag-on">{n.toldOn === today ? t('Hoy · ya se la dijeron', 'Today · already told') : t('Hoy', 'Today')}</span>}
              </p>
              <p className="dose-state">
                {dates}
                {n.createdByName ? ` · ${t('la escribió', 'written by')} ${n.createdByName}` : ''}
              </p>
              {canDelete && (
                <div className="dose-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => void remove(n)}>{t('Borrar', 'Delete')}</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {canCreate && (form ? (
        <form onSubmit={save} aria-label={t('Nueva noticia', 'New news item')}>
          {form.kind === 'CUMPLEANOS' ? (
            <p>
              <label>{t('¿Quién cumple?', 'Whose birthday?')} <input required value={form.name} onChange={(e) => update({ name: e.target.value })} placeholder="Alejandro" /></label>{' '}
              <label>
                {t('Es su', 'Relationship')}{' '}
                <select value={form.relationship} onChange={(e) => update({ relationship: e.target.value })}>
                  {RELATIONSHIPS.map((r) => <option key={r} value={r}>{r}</option>)}
                  <option value="">{t('(sin parentesco)', '(none)')}</option>
                </select>
              </label>{' '}
              <label>{t('Día', 'Date')} <input type="date" required value={form.date} onChange={(e) => update({ date: e.target.value })} /></label>
            </p>
          ) : (
            <p>
              <label>{t('Desde', 'From')} <input type="date" required value={form.date} onChange={(e) => update({ date: e.target.value })} /></label>{' '}
              <label>{t('Hasta (opcional)', 'To (optional)')} <input type="date" value={form.endDate} min={form.date} onChange={(e) => update({ endDate: e.target.value })} /></label>
            </p>
          )}
          <label className="cfg-field">
            <span className="cfg-label">{t('Lo que le dirán (de tú)', 'What she will hear')}</span>
            <textarea
              rows={2}
              required
              maxLength={300}
              value={form.text}
              onChange={(e) => update({ text: e.target.value, edited: true })}
              placeholder={form.kind === 'NOTICIA' ? t('Hoy es el examen profesional de Fernanda.', "Today is Fernanda's thesis defense.") : ''}
            />
          </label>
          <p>
            <button type="submit" className="btn">{t('Guardar', 'Save')}</button>{' '}
            <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>{t('Cancelar', 'Cancel')}</button>
          </p>
        </form>
      ) : (
        <p>
          <button type="button" className="btn" onClick={() => setForm(newForm('CUMPLEANOS'))}>{t('Agregar cumpleaños', 'Add birthday')}</button>{' '}
          <button type="button" className="btn" onClick={() => setForm(newForm('NOTICIA'))}>{t('Agregar noticia', 'Add news')}</button>
        </p>
      ))}
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
