import { useEffect, useState } from 'react';
import { alexaPhrase, programLabel, spokenTime, todaysProgram, type TvCategory } from '../../amplify/functions/shared/tv';
import { TV_LIMITS, validateTvRoutine, type TvErrors, type TvField } from '../../amplify/functions/shared/tv-validation';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { TZ } from '../lib/time';
import { elderName, type ElderLite } from '../lib/types';
import Field from './Field';
import FormStatus, { type Result } from './FormStatus';
import Modal from './Modal';
import SubmitButton from './SubmitButton';
import { useConfirm } from '../lib/confirm';

type Form = { id?: string; phrase: string; description: string; category: TvCategory; time: string; days: number[] };
type Routine = {
  id: string;
  phrase: string;
  description?: string | null;
  category?: TvCategory | null;
  scheduledTime?: string | null;
  daysOfWeek?: (number | null)[] | null;
  active?: boolean | null;
};

const DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CATEGORIES: Record<TvCategory, { es: string; en: string }> = {
  NEWS: { es: 'Noticias', en: 'News' },
  NOVELA: { es: 'Novela', en: 'Soap opera' },
  MUSIC: { es: 'Música', en: 'Music' },
  MOVIE: { es: 'Película', en: 'Movie' },
  OTHER: { es: 'Otro', en: 'Other' },
};

/** Guía para crear la Rutina de Alexa, rutinas registradas y programa del día. Ver docs/TV.md. */
export default function TvSection({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t, lang } = useT();
  const ask = useConfirm();
  const days = lang === 'en' ? DAYS_EN : DAYS;
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<TvErrors>({});
  const [formError, setFormError] = useState('');
  const [result, setResult] = useState<Result>(null);
  const [saving, setSaving] = useState(false);

  const load = () => client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }).then(({ data }) => setRoutines(data));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elder.id]);

  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : undefined);
  const fail = (m: string | undefined) => `${t('No se pudo guardar', 'Could not save')}: ${friendlyError(m, t)}`;
  const asInput = (f: Form) => ({ phrase: f.phrase, description: f.description, category: f.category, time: f.time, days: f.days });
  const checkField = (f: Form, field: TvField) => setErrors((prev) => ({ ...prev, [field]: validateTvRoutine(asInput(f))[field] }));
  const openForm = (r?: Routine) => {
    setErrors({});
    setFormError('');
    setResult(null);
    setForm(r
      ? { id: r.id, phrase: r.phrase, description: r.description ?? '', category: r.category ?? 'OTHER', time: r.scheduledTime ?? '', days: (r.daysOfWeek ?? []).filter((d): d is number => d !== null) }
      : { phrase: '', description: '', category: 'NEWS', time: '', days: [] });
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const found = validateTvRoutine(asInput(form));
    const keys = Object.keys(found) as TvField[];
    if (keys.length) {
      setErrors(found);
      setFormError(t(`Revise ${keys.length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de guardar.`, `Please fix ${keys.length === 1 ? 'the field marked' : 'the fields marked'} before saving.`));
      const first = (['phrase', 'description', 'category', 'time', 'days'] as TvField[]).find((k) => found[k]);
      document.getElementById(first === 'days' ? 'f-tv-day-0' : `f-tv-${first}`)?.focus();
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const res = await client.mutations.saveTvRoutine({ elderId: elder.id, routineId: form.id ?? null, fields: JSON.stringify({ phrase: form.phrase.trim(), description: form.description.trim(), category: form.category, time: form.time, days: form.days }) });
      if (res.errors?.length) return setFormError(fail(res.errors[0].message));
      setResult({ kind: 'ok', text: t(`Guardada: ${alexaPhrase(form.phrase)}`, `Saved: ${alexaPhrase(form.phrase)}`) });
      setForm(null);
      void load();
    } catch (err) {
      setFormError(fail(err instanceof Error ? err.message : undefined));
    } finally {
      setSaving(false);
    }
  }

  async function setActive(r: Routine) {
    const next = r.active === false;
    const res = await client.mutations.saveTvRoutine({ elderId: elder.id, routineId: r.id, fields: JSON.stringify({ active: next }) });
    if (res.errors?.length) return setResult({ kind: 'error', text: fail(res.errors[0].message) });
    setResult({ kind: 'ok', text: next ? t('Rutina activada.', 'Routine turned on.') : t('Rutina desactivada.', 'Routine turned off.') });
    void load();
  }

  async function remove(r: Routine) {
    if (!(await ask({ title: t(`¿Quitar la rutina «${r.phrase}»?`, `Remove the routine "${r.phrase}"?`), confirmLabel: t('Quitar', 'Remove'), danger: true }))) return;
    const { errors: errs } = await client.models.TvRoutine.delete({ id: r.id });
    if (errs?.length) return setResult({ kind: 'error', text: `${t('No se pudo quitar', 'Could not remove')}: ${friendlyError(errs[0].message, t)}` });
    setResult({ kind: 'ok', text: t('Rutina quitada.', 'Routine removed.') });
    void load();
  }

  const toggleDay = (d: number) =>
    setForm((f) => (f ? { ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() } : f));
  const program = todaysProgram(routines);

  return (
    <div>
      <p>
        {t('Alexa ya controla el Fire TV por su cuenta. Nuestra skill no puede controlarlo (Amazon no lo permite). La familia crea una ', 'Alexa already controls the Fire TV on its own. Our skill cannot control it (Amazon does not allow it). The family creates an ')}
        <strong>{t('Rutina de Alexa', 'Alexa Routine')}</strong>{t(` y aquí la registra para que la app se la sugiera a ${elderName(elder)}.`, ` and registers it here so the app suggests it to ${elderName(elder)}.`)}
      </p>

      <details>
        <summary>{t('Guía paso a paso para crear una Rutina de Alexa', 'Step-by-step guide to create an Alexa Routine')}</summary>
        <ol>
          <li>
            <strong>{t('Activar HDMI-CEC en la tele', 'Turn on HDMI-CEC on the TV')}</strong> {t('(así el Fire TV puede encender la tele). Cada marca le pone otro nombre, y el menú cambia según modelo y año:', '(so the Fire TV can turn the TV on). Each brand calls it something different, and the menu changes by model and year:')}
            <ul>
              <li>Samsung: <em>Anynet+ (HDMI-CEC)</em></li>
              <li>LG: <em>SIMPLINK (HDMI-CEC)</em></li>
              <li>Sony: <em>Bravia Sync</em> {t('o', 'or')} <em>{t('Control para HDMI', 'Control for HDMI')}</em></li>
              <li>{t('Otras marcas: busque “HDMI-CEC” o “Control HDMI”.', 'Other brands: look for “HDMI-CEC” or “HDMI Control”.')}</li>
            </ul>
          </li>
          <li>{t('En el Fire TV: Configuración, Pantalla y sonidos, y active el control de dispositivos HDMI-CEC.', 'On the Fire TV: Settings, Display & Sounds, and turn on HDMI-CEC device control.')}</li>
          <li>
            {t('Compruebe que Alexa lo ve: en la app de Alexa, Dispositivos, debe aparecer el Fire TV. Pruebe: “Alexa, enciende el Fire TV”.', 'Check that Alexa sees it: in the Alexa app, Devices, the Fire TV should appear. Try: “Alexa, turn on the Fire TV”.')}
          </li>
          <li>
            {t('En la app de Alexa: Más, Rutinas, “+”. En ', 'In the Alexa app: More, Routines, “+”. Under ')}<em>{t('Cuando', 'When')}</em> {t('elija', 'choose')} <em>{t('Tú dices', 'You say')}</em> {t('y escriba la frase sin la palabra Alexa, por ejemplo “quiero ver las noticias”.', 'and type the phrase without the word Alexa, for example “quiero ver las noticias”.')}
          </li>
          <li>
            {t('En ', 'Under ')}<em>{t('Acciones', 'Actions')}</em>: {t('(1) el Fire TV, encender; (2) si hace falta, una pausa de unos segundos; (3) una acción personalizada con lo que debe pasar, por ejemplo “abre YouTube y busca noticias en vivo”.', '(1) the Fire TV, turn on; (2) if needed, a pause of a few seconds; (3) a custom action with what should happen, for example “abre YouTube y busca noticias en vivo”.')}
          </li>
          <li>{t('Guarde la rutina. Pruebe la frase completa frente a la tele: “Alexa, quiero ver las noticias”.', 'Save the routine. Test the full phrase in front of the TV: “Alexa, quiero ver las noticias”.')}</li>
          <li>{t('Registre la rutina abajo con la ', 'Register the routine below with the ')}<strong>{t('misma frase', 'same phrase')}</strong>{t(', para que la app se la sugiera.', ', so the app suggests it to her.')}</li>
        </ol>
        <p>
          <strong>{t('Límites:', 'Limits:')}</strong> {t('los canales de cable o de Izzi con su propia caja normalmente no se controlan con Alexa: la caja se maneja con su propio control remoto. Lo que sí funciona bien: YouTube, Netflix, Prime Video y otras apps del Fire TV. Los nombres de las pantallas de la app de Alexa pueden variar con la versión.', 'cable or Izzi channels with their own box usually cannot be controlled with Alexa: the box is operated with its own remote. What does work well: YouTube, Netflix, Prime Video and other Fire TV apps. The screen names in the Alexa app may vary by version.')}
        </p>
      </details>

      <h3>{t('Rutinas registradas', 'Registered routines')}</h3>
      <p><button type="button" className="btn" onClick={() => openForm()}>{t('Registrar una rutina', 'Register a routine')}</button></p>
      <FormStatus result={result} />
      {routines.length === 0 && <p className="empty">{t('Todavía no hay rutinas.', 'No routines yet.')}</p>}
      <ul>
        {routines.map((r) => (
          <li key={r.id}>
            <em>{r.phrase}</em>{r.description ? `: ${r.description}` : ''} ({t(CATEGORIES[r.category ?? 'OTHER'].es, CATEGORIES[r.category ?? 'OTHER'].en)}
            {r.scheduledTime ? `, ${r.scheduledTime}` : ''}
            {r.daysOfWeek?.length ? `, ${r.daysOfWeek.map((d) => days[d ?? 0]).join(' ')}` : ''}){' '}
            <label>
              <input type="checkbox" checked={r.active !== false} onChange={() => void setActive(r)} /> {t('activa', 'active')}
            </label>{' '}
            <button type="button" className="btn btn-secondary" onClick={() => openForm(r)}>{t('Editar', 'Edit')}</button>{' '}
            <button type="button" className="btn btn-secondary" onClick={() => void remove(r)}>{t('Quitar', 'Remove')}</button>
          </li>
        ))}
      </ul>

      <h3>{t('Programa del día', "Today's schedule")}</h3>
      {program.length === 0 ? (
        <p className="empty">{t('Hoy no hay programas con hora. Al registrar una rutina, ponga la hora (por ejemplo 19:00 para su novela).', 'There are no timed shows today. When registering a routine, set the time (for example 19:00 for her soap opera).')}</p>
      ) : (
        <ul>
          {program.map((r) => (
            <li key={r.id}>
              <strong>{r.scheduledTime}</strong> {lang === 'en' ? `(${CATEGORIES[r.category ?? 'OTHER'].en}). She will say: ` : `(${spokenTime(r.scheduledTime!)}): ${programLabel(r.category, 'USTED')}. Ella dirá: `}<em>{r.phrase}</em>
            </li>
          ))}
        </ul>
      )}

      <Modal open={!!form} title={form?.id ? t('Editar rutina', 'Edit routine') : t('Registrar una rutina', 'Register a routine')} onClose={() => !saving && setForm(null)} busy={saving}>
        {form && (
          <form onSubmit={(e) => void save(e)} noValidate className="modal-form" aria-label={t('Rutina de tele', 'TV routine')}>
            <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <Field name="tv-phrase" label={t('Frase', 'Phrase')} required error={msg(errors.phrase)} hint={t('La misma que escribió en la Rutina de Alexa. Si no empieza con “Alexa,” se agrega sola.', 'The same one you typed in the Alexa Routine. “Alexa,” is added if missing.')}>
              {(p) => <input {...p} name="phrase" value={form.phrase} maxLength={TV_LIMITS.phrase} autoComplete="off" placeholder="Alexa, quiero ver las noticias" onChange={(e) => setForm({ ...form, phrase: e.target.value })} onBlur={() => checkField(form, 'phrase')} />}
            </Field>
            <Field name="tv-description" label={t('Qué hace', 'What it does')} error={msg(errors.description)} hint={t(`Opcional. Hasta ${TV_LIMITS.description} caracteres.`, `Optional. Up to ${TV_LIMITS.description} characters.`)}>
              {(p) => <input {...p} name="description" value={form.description} maxLength={TV_LIMITS.description} autoComplete="off" placeholder={t('Prende la tele y pone el noticiero en YouTube', 'Turns on the TV and plays the news on YouTube')} onChange={(e) => setForm({ ...form, description: e.target.value })} onBlur={() => checkField(form, 'description')} />}
            </Field>
            <Field name="tv-category" label={t('Tipo', 'Type')} required error={msg(errors.category)}>
              {(p) => (
                <select {...p} name="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TvCategory })}>
                  {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{t(v.es, v.en)}</option>)}
                </select>
              )}
            </Field>
            <Field name="tv-time" label={`${t('Hora', 'Time')} (${TZ})`} error={msg(errors.time)} hint={t('Opcional. Por ejemplo 19:00 para su novela.', 'Optional. For example 19:00 for her soap opera.')}>
              {(p) => <input {...p} name="time" type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} onBlur={() => checkField(form, 'time')} />}
            </Field>
            <fieldset className={errors.days ? 'has-error' : undefined}>
              <legend>{t('Días (vacío = todos)', 'Days (empty = all)')}</legend>
              {days.map((d, i) => (
                <label key={d}>
                  <input id={`f-tv-day-${i}`} type="checkbox" checked={form.days.includes(i)} onChange={() => toggleDay(i)} /> {d}{' '}
                </label>
              ))}
              {errors.days && <p className="field-error" role="alert">{msg(errors.days)}</p>}
            </fieldset>
            <div className="modal-actions">
              <SubmitButton busy={saving}>{t('Guardar rutina', 'Save routine')}</SubmitButton>
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setForm(null)}>{t('Cancelar', 'Cancel')}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
