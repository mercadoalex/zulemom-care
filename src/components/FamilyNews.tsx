import { useCallback, useEffect, useState } from 'react';
import { appliesOn, birthdayText, NEWS_FROM_HHMM } from '../../amplify/functions/shared/news';
import { mxNow } from '../../amplify/functions/shared/time';
import { validateNews, NEWS_LIMITS, type NewsErrors, type NewsField } from '../../amplify/functions/shared/news-validation';
import { friendlyError } from '../lib/friendlyError';
import Field from './Field';
import FormStatus, { type Result } from './FormStatus';
import Modal from './Modal';
import SubmitButton from './SubmitButton';
import { getClient } from '../lib/client';
import { dayNameIn, useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import { elderName, type ElderLite } from '../lib/types';
import { useConfirm } from '../lib/confirm';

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
  const ask = useConfirm();
  const dn = (ymd: string) => dayNameIn(lang, ymd);
  const { displayName } = useSession();
  const [items, setItems] = useState<News[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [errors, setErrors] = useState<NewsErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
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

  const asInput = (f: Form) => ({ kind: f.kind, name: f.name, text: f.text, startDate: f.date, endDate: f.endDate });
  const msg = (e?: { es: string; en: string }) => (e ? t(e.es, e.en) : undefined);
  const openForm = (kind: Form['kind']) => {
    setErrors({});
    setFormError('');
    setResult(null);
    setForm(newForm(kind));
  };
  // Un campo se revisa al salir de él, para que el error aparezca junto al campo y no hasta el final.
  const checkField = (f: Form, field: NewsField) => {
    const found = validateNews(asInput(f))[field];
    setErrors((prev) => ({ ...prev, [field]: found }));
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const found = validateNews(asInput(form));
    const keys = Object.keys(found) as NewsField[];
    if (keys.length) {
      setErrors(found);
      setFormError(t(`Revise ${keys.length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de guardar.`, `Please fix ${keys.length === 1 ? 'the field marked' : 'the fields marked'} before saving.`));
      const first = (['name', 'startDate', 'endDate', 'text'] as NewsField[]).find((k) => found[k]);
      document.getElementById(`f-news-${first}`)?.focus();
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const fields = { kind: form.kind, name: form.kind === 'CUMPLEANOS' ? form.name.trim() : undefined, text: form.text.trim(), startDate: form.date, endDate: form.kind === 'NOTICIA' && form.endDate ? form.endDate : null, createdByName: displayName || null };
      // El servidor la guarda (y repite las reglas).
      const res = await client.mutations.saveNews({ elderId: elder.id, fields: JSON.stringify(fields) });
      if (res.errors?.length) return setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      setResult({ kind: 'ok', text: t('Guardada. Se la dirán el día que toca, en su primera interacción desde las 11:30.', 'Saved. She will hear it on that day, at her first interaction after 11:30.') });
      setForm(null);
      reload();
    } catch (err) {
      setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setSaving(false);
    }
  }

  async function remove(n: News) {
    if (!(await ask({ title: t('¿Borrar esta noticia?', 'Delete this news item?'), body: `«${n.text}»`, confirmLabel: t('Borrar', 'Delete'), danger: true }))) return;
    const { errors } = await client.models.FamilyNews.delete({ id: n.id });
    if (errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo borrar', 'Could not delete')}: ${friendlyError(errors[0].message, t)}` });
    setResult({ kind: 'ok', text: t('Borrada.', 'Deleted.') });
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

      {canCreate && (
        <p>
          <button type="button" className="btn" onClick={() => openForm('CUMPLEANOS')}>{t('Agregar cumpleaños', 'Add birthday')}</button>{' '}
          <button type="button" className="btn" onClick={() => openForm('NOTICIA')}>{t('Agregar noticia', 'Add news')}</button>
        </p>
      )}
      <FormStatus result={result} />
      {/* Ventana modal (regla de formularios, .kiro/steering/formularios.md) */}
      <Modal open={!!form && canCreate} title={form?.kind === 'CUMPLEANOS' ? t('Nuevo cumpleaños', 'New birthday') : t('Nueva noticia', 'New news item')} onClose={() => !saving && setForm(null)} busy={saving}>
        {form && (
          <form onSubmit={(e) => void save(e)} noValidate className="modal-form" aria-label={t('Noticia', 'News item')}>
            <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            {form.kind === 'CUMPLEANOS' ? (
              <>
                <Field name="news-name" label={t('¿Quién cumple?', 'Whose birthday?')} required error={msg(errors.name)} hint={t(`Hasta ${NEWS_LIMITS.name} caracteres.`, `Up to ${NEWS_LIMITS.name} characters.`)}>
                  {(p) => <input {...p} name="name" value={form.name} maxLength={NEWS_LIMITS.name} autoComplete="off" placeholder="Alejandro" onChange={(e) => update({ name: e.target.value })} onBlur={() => checkField(form, 'name')} />}
                </Field>
                <Field name="news-relationship" label={t('Es su', 'Relationship')}>
                  {(p) => (
                    <select {...p} name="relationship" value={form.relationship} onChange={(e) => update({ relationship: e.target.value })}>
                      {RELATIONSHIPS.map((r) => <option key={r} value={r}>{r}</option>)}
                      <option value="">{t('(sin parentesco)', '(none)')}</option>
                    </select>
                  )}
                </Field>
                <Field name="news-startDate" label={t('Día', 'Date')} required error={msg(errors.startDate)}>
                  {(p) => <input {...p} type="date" name="date" value={form.date} onChange={(e) => update({ date: e.target.value })} onBlur={() => checkField(form, 'startDate')} />}
                </Field>
              </>
            ) : (
              <>
                <Field name="news-startDate" label={t('Desde', 'From')} required error={msg(errors.startDate)}>
                  {(p) => <input {...p} type="date" name="date" value={form.date} onChange={(e) => update({ date: e.target.value })} onBlur={() => checkField(form, 'startDate')} />}
                </Field>
                <Field name="news-endDate" label={t('Hasta (opcional)', 'To (optional)')} error={msg(errors.endDate)} hint={t('Si es un solo día, déjelo vacío.', 'For a single day, leave it empty.')}>
                  {(p) => <input {...p} type="date" name="endDate" value={form.endDate} min={form.date} onChange={(e) => update({ endDate: e.target.value })} onBlur={() => checkField(form, 'endDate')} />}
                </Field>
              </>
            )}
            <Field name="news-text" label={t('Lo que le dirán (de tú)', 'What she will hear')} required error={msg(errors.text)} hint={t(`Se dice tal como lo escriba. Hasta ${NEWS_LIMITS.text} caracteres.`, `It is read exactly as written. Up to ${NEWS_LIMITS.text} characters.`)}>
              {(p) => (
                <textarea
                  {...p}
                  name="text"
                  rows={3}
                  maxLength={NEWS_LIMITS.text}
                  value={form.text}
                  onChange={(e) => update({ text: e.target.value, edited: true })}
                  onBlur={() => checkField(form, 'text')}
                  placeholder={form.kind === 'NOTICIA' ? t('Hoy es el examen profesional de Fernanda.', "Today is Fernanda's thesis defense.") : ''}
                />
              )}
            </Field>
            <div className="modal-actions">
              <SubmitButton busy={saving}>{t('Guardar', 'Save')}</SubmitButton>
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setForm(null)}>{t('Cancelar', 'Cancel')}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
