import { useEffect, useState } from 'react';
import { BOOK_LIMITS, bookPhrase, bookUrlError, validateBook, type BookErrors, type BookField } from '../../amplify/functions/shared/book-validation';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import { elderName, type ElderLite } from '../lib/types';
import BookCover from './BookCover';
import Field from './Field';
import Icon from './Icon';
import FormStatus, { type Result } from './FormStatus';
import Modal from './Modal';
import SubmitButton from './SubmitButton';

type Suggestion = { id: string; title: string; author?: string | null; suggestedByName: string; status?: string | null; note?: string | null; description?: string | null; url?: string | null; source?: string | null; ownedConfirmed?: boolean | null; testedAt?: string | null; testedByName?: string | null; isCurrent?: boolean | null; alexaPhrase?: string | null };
type Form = { title: string; author: string; by: string; note: string; description: string; url: string; time: string; source: 'AUDIBLE' | 'FREE'; owned: boolean };
const STATUS: Record<string, { es: string; en: string }> = { SUGGESTED: { es: 'Sugerido', en: 'Suggested' }, STARTED: { es: 'Empezado', en: 'Started' }, LIKED: { es: 'Le gustó', en: 'Liked it' }, DISLIKED: { es: 'No le gustó', en: 'Did not like it' } };

/**
 * Librero de la persona mayor: la familia sugiere libros (Audible o libres). Alexa los reproduce. Agregar se hace en una
 * ventana modal (regla de formularios, .kiro/steering/formularios.md); el servidor (saveBookSuggestion) repite la validación.
 */
export default function BookShelf({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t, lang } = useT();
  const { displayName } = useSession();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<BookErrors>({});
  const [formError, setFormError] = useState('');
  const [result, setResult] = useState<Result>(null);
  const [saving, setSaving] = useState(false);
  const [testBook, setTestBook] = useState<Suggestion | null>(null);
  const [testFailed, setTestFailed] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [testError, setTestError] = useState('');

  const load = () => client.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id }).then(({ data }) => setItems(data));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elder.id]);

  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : undefined);
  const asInput = (f: Form) => ({ title: f.title, author: f.author, by: f.by, time: f.time, source: f.source, note: f.note, description: f.description, url: f.url, owned: f.owned });
  const checkField = (f: Form, field: BookField) => setErrors((prev) => ({ ...prev, [field]: validateBook(asInput(f))[field] }));
  const openForm = () => {
    setErrors({});
    setFormError('');
    setResult(null);
    setForm({ title: '', author: '', by: displayName ?? '', note: '', description: '', url: '', time: '', source: 'AUDIBLE', owned: false });
  };

  const day = (iso: string) => new Date(iso).toLocaleDateString(lang === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' });
  /** El libro actual es el que la tableta le pide al Echo con "Mi audiolibro". Solo uno por persona. */
  async function setCurrent(b: Suggestion, current: boolean) {
    setResult(null);
    const res = await client.mutations.setCurrentBook({ elderId: elder.id, bookId: b.id, current });
    if (res.errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo cambiar', 'Could not change it')}: ${friendlyError(res.errors[0].message, t)}` });
    setResult({ kind: 'ok', text: current ? t(`«${b.title}» es ahora el libro actual de ${elderName(elder)}. Su tableta tendrá el botón “Mi audiolibro”.`, `“${b.title}” is now ${elderName(elder)}'s current book. Her tablet will show the “My audiobook” button.`) : t(`«${b.title}» ya no es el libro actual.`, `“${b.title}” is no longer the current book.`) });
    void load();
  }
  const openTest = (b: Suggestion) => {
    setTestFailed(false);
    setTestError('');
    setTestBook(b);
  };
  /** La familia dice la frase frente al Echo y declara si sonó. Solo se guarda cuándo y quién; Zulemom no puede comprobarlo. */
  async function answerTest(worked: boolean) {
    if (!testBook || testBusy) return;
    setTestBusy(true);
    setTestError('');
    try {
      const res = await client.mutations.markBookTested({ bookId: testBook.id, worked, by: (displayName ?? '').trim() });
      if (res.errors?.length) return setTestError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      void load();
      if (worked) {
        setResult({ kind: 'ok', text: t(`Probado: ${testBook.title}. Quedó anotado que sonó.`, `Tested: ${testBook.title}. It was recorded that it played.`) });
        setTestBook(null);
      } else {
        setTestFailed(true);
      }
    } catch (err) {
      setTestError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setTestBusy(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const found = validateBook(asInput(form));
    const keys = Object.keys(found) as BookField[];
    if (keys.length) {
      setErrors(found);
      setFormError(t(`Revise ${keys.length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de guardar.`, `Please fix ${keys.length === 1 ? 'the field marked' : 'the fields marked'} before saving.`));
      const first = (['title', 'author', 'url', 'description', 'by', 'time', 'source', 'owned', 'note'] as BookField[]).find((k) => found[k]);
      document.getElementById(`f-book-${first}`)?.focus();
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const res = await client.mutations.saveBookSuggestion({ elderId: elder.id, fields: JSON.stringify({ title: form.title.trim(), author: form.author.trim(), by: form.by.trim(), time: form.time, source: form.source, note: form.note.trim(), description: form.description.trim(), url: form.url.trim(), owned: form.owned }) });
      if (res.errors?.length) return setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      setResult({ kind: 'ok', text: t(`Agregado al librero: ${form.title.trim()}.`, `Added to the shelf: ${form.title.trim()}.`) });
      setForm(null);
      void load();
    } catch (err) {
      setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <p className="book-rule" role="note">
        <Icon name="alert" size={20} />
        <span>
          {t(
            'Agregue solo libros que ya estén comprados o incluidos en su plan Audible Premium Plus, y el plan debe estar activo. Zulemom no puede comprobarlo: si el libro no está en su biblioteca, Alexa no lo va a reproducir. Escriba el título exactamente como aparece en Audible.',
            'Add only books that are already purchased or included in your Audible Premium Plus plan, and the plan must be active. Zulemom cannot check this: if the book is not in your library, Alexa will not play it. Type the title exactly as it appears in Audible.',
          )}
        </span>
      </p>
      <p>
        {t(
          `Anote aquí los libros que ya tiene en su biblioteca de Audible. Zulemom no se conecta a Audible ni guarda su cuenta: solo le dice a ${elderName(elder)} el título, el autor y cómo pedirlo (“Alexa, reproduce <título> de Audible”). Comprar y elegir el libro se hace en Audible.`,
          `Note here the books you already have in your Audible library. Zulemom does not connect to Audible or store your account: it only tells ${elderName(elder)} the title, the author and how to ask for it (“Alexa, reproduce <title> de Audible”). Buying and choosing the book happens in Audible.`,
        )}
      </p>
      <p><button type="button" className="btn" onClick={openForm}>{t('Agregar al librero', 'Add to the shelf')}</button></p>
      <FormStatus result={result} />
      {items.length === 0 && <p className="empty">{t('Todavía no hay libros en el librero.', 'No books on the shelf yet.')}</p>}
      <ul>
        {items.map((b) => (
          <li key={b.id} className="book-row">
            <BookCover title={b.title} />
            <div className="book-info">
            <strong>{b.title}</strong>
            {b.author ? ` ${t('de', 'by')} ${b.author}` : ''} · {t('sugerido por', 'from')} {b.suggestedByName}: {t(STATUS[b.status ?? 'SUGGESTED'].es, STATUS[b.status ?? 'SUGGESTED'].en)}. <em>{b.alexaPhrase}</em>
            {b.source === 'AUDIBLE' && <span className="cfg-hint" style={{ display: 'block' }}>{b.ownedConfirmed ? t(`${b.suggestedByName} confirmó que está en su biblioteca de Audible.`, `${b.suggestedByName} confirmed it is in their Audible library.`) : t('Sin confirmar que esté en su biblioteca de Audible.', 'Not confirmed as being in the Audible library.')}</span>}
            {b.source === 'AUDIBLE' && (
              <span style={{ display: 'block' }}>
                {b.testedAt ? <span className="book-ok">✓ {t(`Probado el ${day(b.testedAt)} por ${b.testedByName ?? '—'}: sonó en el Echo (lo confirmó una persona).`, `Tested on ${day(b.testedAt)} by ${b.testedByName ?? '—'}: it played on the Echo (confirmed by a person).`)}</span> : <span className="cfg-hint">{t('Sin probar en el Echo.', 'Not tested on the Echo yet.')}</span>}{' '}
                {b.isCurrent && <strong className="book-ok">★ {t('Libro actual', 'Current book')} </strong>}
                {b.ownedConfirmed && <button type="button" className="btn btn-secondary" onClick={() => void setCurrent(b, !b.isCurrent)}>{b.isCurrent ? t('Quitar como actual', 'Remove as current') : t('Marcar como actual', 'Set as current')}</button>}{' '}
                <button type="button" className="btn btn-secondary" onClick={() => openTest(b)}>{b.testedAt ? t('Probar de nuevo', 'Test again') : t('Probar en el Echo', 'Test on the Echo')}</button>
              </span>
            )}
            {b.description && <span className="cfg-hint" style={{ display: 'block' }}>{b.description}</span>}
            {b.url && bookUrlError(b.url) === null && (
              <>
                {' '}
                <a href={b.url} target="_blank" rel="noopener noreferrer">{t('Abrir en Audible', 'Open in Audible')}</a>
              </>
            )}
            </div>
          </li>
        ))}
      </ul>

      <Modal open={!!testBook} title={testBook ? t(`Probar «${testBook.title}» en el Echo`, `Test “${testBook.title}” on the Echo`) : ''} onClose={() => !testBusy && setTestBook(null)} busy={testBusy}>
        {testBook && !testFailed && (
          <div className="confirm">
            <ol>
              <li>{t(`Párese frente al Echo de ${elderName(elder)}.`, `Stand in front of ${elderName(elder)}'s Echo.`)}</li>
              <li>{t('Diga, en voz alta:', 'Say out loud:')} <strong>{testBook.alexaPhrase ?? bookPhrase(testBook.source, testBook.title)}</strong></li>
              <li>{t('Escuche unos segundos. ¿Empezó a sonar el libro?', 'Listen for a few seconds. Did the book start playing?')}</li>
            </ol>
            <p className="cfg-hint">{t('Zulemom no puede comprobarlo por su cuenta: usted lo confirma. Se anota la fecha y quién lo probó.', 'Zulemom cannot check this by itself: you confirm it. The date and who tested it are recorded.')}</p>
            {testError && <p className="form-error" role="alert">{testError}</p>}
            <div className="modal-actions">
              <button type="button" className="btn" disabled={testBusy} onClick={() => void answerTest(true)}>{t('Sí, sonó', 'Yes, it played')}</button>
              <button type="button" className="btn btn-secondary" disabled={testBusy} onClick={() => void answerTest(false)}>{t('No sonó', 'It did not play')}</button>
              <button type="button" className="btn btn-secondary" disabled={testBusy} onClick={() => setTestBook(null)}>{t('Cancelar', 'Cancel')}</button>
            </div>
          </div>
        )}
        {testBook && testFailed && (
          <div className="confirm">
            <p className="form-error" role="status">{t('Anotado: no sonó. Revise esto y vuelva a probar:', 'Noted: it did not play. Check this and test again:')}</p>
            <ul>
              <li>{t('El Echo y la cuenta de Audible son de la misma cuenta de Amazon (mismo correo).', 'The Echo and the Audible account belong to the same Amazon account (same email).')}</li>
              <li>{t('Audible está vinculado en la app de Alexa.', 'Audible is linked in the Alexa app.')}</li>
              <li>{t('El libro está en su biblioteca (comprado o incluido en su plan activo).', 'The book is in your library (purchased or included in your active plan).')}</li>
              <li>{t('El título está escrito exactamente como aparece en Audible.', 'The title is typed exactly as it appears in Audible.')}</li>
              <li>{t('El Echo está encendido y con internet.', 'The Echo is on and online.')}</li>
            </ul>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setTestFailed(false)}>{t('Probar otra vez', 'Test again')}</button>
              <button type="button" className="btn btn-secondary" onClick={() => setTestBook(null)}>{t('Cerrar', 'Close')}</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!form} title={t('Agregar un libro', 'Add a book')} onClose={() => !saving && setForm(null)} busy={saving}>
        {form && (
          <form onSubmit={(e) => void add(e)} noValidate className="modal-form" aria-label={t('Libro', 'Book')}>
            <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <Field name="book-title" label={t('Título', 'Title')} required error={msg(errors.title)} hint={t(`Hasta ${BOOK_LIMITS.title} caracteres. Escríbalo como en Audible; es lo que ella dirá.`, `Up to ${BOOK_LIMITS.title} characters. Write it as it appears in Audible; it is what she will say.`)}>
              {(p) => <input {...p} name="title" value={form.title} maxLength={BOOK_LIMITS.title} autoComplete="off" onChange={(e) => setForm({ ...form, title: e.target.value })} onBlur={() => checkField(form, 'title')} />}
            </Field>
            <Field name="book-author" label={t('Autor', 'Author')} error={msg(errors.author)} hint={t('Opcional.', 'Optional.')}>
              {(p) => <input {...p} name="author" value={form.author} maxLength={BOOK_LIMITS.author} autoComplete="off" onChange={(e) => setForm({ ...form, author: e.target.value })} onBlur={() => checkField(form, 'author')} />}
            </Field>
            <Field name="book-url" label={t('Enlace del libro', 'Book link')} error={msg(errors.url)} hint={t('Opcional. El enlace de la ficha en Audible o Amazon (empieza con https://).', 'Optional. The link to the book page on Audible or Amazon (starts with https://).')}>
              {(p) => <input {...p} name="url" type="url" inputMode="url" value={form.url} maxLength={BOOK_LIMITS.url} autoComplete="off" placeholder="https://www.audible.com/..." onChange={(e) => setForm({ ...form, url: e.target.value })} onBlur={() => checkField(form, 'url')} />}
            </Field>
            <Field name="book-description" label={t('Descripción corta', 'Short description')} error={msg(errors.description)} hint={t(`Opcional, con sus palabras (hasta ${BOOK_LIMITS.description} caracteres). Si es corta, Alexa se la dice a ella.`, `Optional, in your own words (up to ${BOOK_LIMITS.description} characters). If it is short, Alexa tells it to her.`)}>
              {(p) => <textarea {...p} name="description" rows={3} value={form.description} maxLength={BOOK_LIMITS.description} onChange={(e) => setForm({ ...form, description: e.target.value })} onBlur={() => checkField(form, 'description')} />}
            </Field>
            <Field name="book-by" label={t('De parte de', 'From')} required error={msg(errors.by)}>
              {(p) => <input {...p} name="by" value={form.by} maxLength={BOOK_LIMITS.by} autoComplete="off" placeholder="Alejandro" onChange={(e) => setForm({ ...form, by: e.target.value })} onBlur={() => checkField(form, 'by')} />}
            </Field>
            <Field name="book-time" label={t('Hora sugerida', 'Suggested time')} error={msg(errors.time)} hint={t('Opcional. Por ejemplo 16:30.', 'Optional. For example 16:30.')}>
              {(p) => <input {...p} name="time" type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} onBlur={() => checkField(form, 'time')} />}
            </Field>
            <Field name="book-source" label={t('Origen', 'Source')} required error={msg(errors.source)}>
              {(p) => (
                <select {...p} name="source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value as Form['source'] })}>
                  <option value="AUDIBLE">Audible</option>
                  <option value="FREE">{t('Libre', 'Free')}</option>
                </select>
              )}
            </Field>
            {form.source === 'AUDIBLE' && (
              <div className={`field${errors.owned ? ' has-error' : ''}`}>
                <label htmlFor="f-book-owned">
                  <input id="f-book-owned" type="checkbox" checked={form.owned} aria-invalid={!!errors.owned} aria-describedby={errors.owned ? 'f-book-owned-err' : undefined} onChange={(e) => { const f = { ...form, owned: e.target.checked }; setForm(f); checkField(f, 'owned'); }} />{' '}
                  {t('Confirmo que este libro ya está en mi biblioteca de Audible (comprado o incluido en mi plan Premium Plus activo).', 'I confirm this book is already in my Audible library (purchased or included in my active Premium Plus plan).')} <span className="req" aria-hidden="true">*</span>
                </label>
                {errors.owned && <p id="f-book-owned-err" className="field-error" role="alert">{msg(errors.owned)}</p>}
              </div>
            )}
            <Field name="book-note" label={t('Nota', 'Note')} error={msg(errors.note)} hint={t(`Opcional. Hasta ${BOOK_LIMITS.note} caracteres.`, `Optional. Up to ${BOOK_LIMITS.note} characters.`)}>
              {(p) => <input {...p} name="note" value={form.note} maxLength={BOOK_LIMITS.note} autoComplete="off" placeholder={t('Mamá, este te va a encantar', 'Mom, you are going to love this one')} onChange={(e) => setForm({ ...form, note: e.target.value })} onBlur={() => checkField(form, 'note')} />}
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
