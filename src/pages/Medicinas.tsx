import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { minutesOf } from '../../amplify/functions/shared/time';
import { autoCompartment, compartmentFor, COMPARTMENTS, DAY_COLORS, type Compartment, type CompartmentChoice } from '../../amplify/functions/shared/pastillero';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { useRole } from '../lib/roles';
import { TZ } from '../lib/time';
import { elderName } from '../lib/types';
import { ELDERS_CHANGED, useElder } from '../lib/useElder';
import { useMedicationPhotos } from '../lib/useMedicationPhotos';
import MedicationPhoto from '../components/MedicationPhoto';
import Modal from '../components/Modal';
import Field from '../components/Field';
import SubmitButton from '../components/SubmitButton';
import FormStatus, { type Result } from '../components/FormStatus';
import { friendlyError } from '../lib/friendlyError';
import { MED_LIMITS, validateMedication, type MedErrors, type MedField } from '../../amplify/functions/shared/medication-validation';

type Med = { id: string; name: string; dose?: string | null; instructions?: string | null; purpose?: string | null; schedule?: (string | null)[] | null; compartments?: (string | null)[] | null; active?: boolean | null };
/** `compartments[i]` es el compartimento del pastillero de `schedule[i]` ('' = según la hora). */
type Form = { id?: string; name: string; dose: string; instructions: string; purpose: string; schedule: string[]; compartments: CompartmentChoice[]; active: boolean };
const EMPTY: Form = { name: '', dose: '', instructions: '', purpose: '', schedule: ['08:00'], compartments: [''], active: true };
const CHOICES: { id: CompartmentChoice; es: string; en: string }[] = [
  { id: 'MANANA', es: 'Mañana', en: 'Morning' },
  { id: 'TARDE', es: 'Tarde', en: 'Afternoon' },
  { id: 'NOCHE', es: 'Noche', en: 'Night' },
  { id: 'FUERA', es: 'Fuera del pastillero (gotas, insulina…)', en: 'Outside the pillbox (drops, insulin…)' },
];
const validTime = (t: string) => !Number.isNaN(minutesOf(t));

/** Medications and their HH:mm schedules (America/Mexico_City). Family edits; caregivers read. */
export default function Medicinas() {
  const client = getClient();
  const { t, lang } = useT();
  const role = useRole();
  const canEdit = role === 'FAMILY';
  const { elders, elder, setElderId, loaded } = useElder();
  const [meds, setMeds] = useState<Med[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [errors, setErrors] = useState<MedErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const { photos, reload: reloadPhotos } = useMedicationPhotos(elder?.id);
  const load = useCallback(async () => {
    if (!elder) return;
    const { data } = await client.models.Medication.listMedicationByElderId({ elderId: elder.id });
    setMeds([...data].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name)));
  }, [client, elder]);

  useEffect(() => {
    void load();
  }, [load]);

  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : '');
  const asInput = (f: Form) => ({ name: f.name, dose: f.dose, instructions: f.instructions, purpose: f.purpose, schedule: f.schedule });
  function checkField(f: Form, field: MedField) {
    const e = validateMedication(asInput(f))[field];
    setErrors((prev) => {
      const next = { ...prev };
      if (e) next[field] = e;
      else delete next[field];
      return next;
    });
  }
  function openForm(f: Form) {
    setErrors({});
    setFormError('');
    setForm(f);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || !elder || saving) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const found = validateMedication(asInput(form));
    if (Object.keys(found).length) {
      setErrors(found);
      setFormError(t(`Revise ${Object.keys(found).length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de guardar.`, `Please fix ${Object.keys(found).length === 1 ? 'the field marked' : 'the fields marked'} before saving.`));
      const first = (['name', 'dose', 'instructions', 'purpose', 'schedule'] as MedField[]).find((k) => found[k]);
      document.getElementById(first === 'schedule' ? 'f-time-0' : `f-${first}`)?.focus();
      return;
    }
    setFormError('');
    // Cada hora con su compartimento, ordenadas por hora (las dos listas se guardan en el mismo orden).
    const pairs = form.schedule.map((time, i) => ({ time, c: form.compartments[i] ?? '' })).filter((p) => validTime(p.time)).sort((a, b) => a.time.localeCompare(b.time));
    const schedule = pairs.map((p) => p.time);
    const fields = { name: form.name.trim(), dose: form.dose.trim() || null, instructions: form.instructions.trim() || null, purpose: form.purpose.trim() || null, schedule, compartments: pairs.map((p) => p.c), active: form.active };
    setSaving(true);
    try {
      // El servidor lo guarda y lo anota en el historial ("Gaby cambió la dosis de Losartán…").
      const res = await client.mutations.saveMedication({ elderId: elder.id, medicationId: form.id ?? null, fields: JSON.stringify(fields) });
      if (res.errors?.length) return setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      setResult({ kind: 'ok', text: t(`Guardado: ${fields.name}. Las tomas de hoy aparecen en “Hoy” cuando corre la revisión de dosis (cada 15 minutos; en la demo, cada minuto).`, `Saved: ${fields.name}. Today's doses show up in “Today” when the dose check runs (every 15 minutes; in the demo, every minute).`) });
      setForm(null);
      void load();
    } catch (err) {
      setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setSaving(false);
    }
  }

  const setTime = (i: number, value: string) => form && setForm({ ...form, schedule: form.schedule.map((t, j) => (j === i ? value : t)) });
  const setBox = (i: number, value: CompartmentChoice) => form && setForm({ ...form, compartments: form.schedule.map((_, j) => (j === i ? value : (form.compartments[j] ?? ''))) });
  const pillbox = elder?.pillbox === true;
  // "08:00 (mañana)" con pastillero; "08:00" sin él.
  const boxName = (c: Compartment) => { const x = COMPARTMENTS.find((k) => k.id === c)!; return lang === 'en' ? x.en : x.label; };
  const timeText = (m: Med, hhmm: string) => {
    if (!pillbox) return hhmm;
    const c = compartmentFor(m, hhmm);
    return `${hhmm} (${c ? boxName(c) : t('fuera del pastillero', 'outside the pillbox')})`;
  };

  async function togglePillbox(on: boolean) {
    if (!elder) return;
    const { errors } = await client.mutations.saveElder({ elderId: elder.id, fields: JSON.stringify({ pillbox: on }) });
    if (errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo guardar', 'Could not save')}: ${friendlyError(errors[0].message, t)}` });
    window.dispatchEvent(new Event(ELDERS_CHANGED));
    setResult({ kind: 'ok', text: on ? t('Listo: la app ya indica el compartimento del pastillero en cada toma.', 'Done: the app now shows the pillbox compartment for each dose.') : t('Listo: la app ya no menciona el pastillero.', 'Done: the app no longer mentions the pillbox.') });
  }

  // Agregar o editar: ventana modal (regla de formularios, .kiro/steering/formularios.md).
  const modal = (
    <Modal open={!!form && canEdit} title={form?.id ? t(`Editar ${form.name}`, `Edit ${form.name}`) : t('Nueva medicina', 'New medication')} onClose={() => !saving && setForm(null)} busy={saving}>
      {form && (
        <form onSubmit={(e) => void save(e)} noValidate className="modal-form" aria-label={t('Medicina', 'Medication')}>
          <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <Field name="name" label={t('Nombre', 'Name')} required error={msg(errors.name)} hint={t(`Hasta ${MED_LIMITS.name} caracteres.`, `Up to ${MED_LIMITS.name} characters.`)}>
            {(p) => <input {...p} name="name" value={form.name} maxLength={MED_LIMITS.name} autoComplete="off" onChange={(e) => setForm({ ...form, name: e.target.value })} onBlur={() => checkField(form, 'name')} />}
          </Field>
          <Field name="dose" label={t('Dosis', 'Dose')} error={msg(errors.dose)} hint={t('Opcional. Por ejemplo 50 mg o 2 tabletas.', 'Optional. For example 50 mg or 2 tablets.')}>
            {(p) => <input {...p} name="dose" value={form.dose} maxLength={MED_LIMITS.dose} autoComplete="off" placeholder="50 mg" onChange={(e) => setForm({ ...form, dose: e.target.value })} onBlur={() => checkField(form, 'dose')} />}
          </Field>
          <Field name="instructions" label={t('Indicaciones', 'Instructions')} error={msg(errors.instructions)} hint={t(`Opcional. Hasta ${MED_LIMITS.instructions} caracteres.`, `Optional. Up to ${MED_LIMITS.instructions} characters.`)}>
            {(p) => <input {...p} name="instructions" value={form.instructions} maxLength={MED_LIMITS.instructions} autoComplete="off" placeholder={t('Con un vaso de agua', 'With a glass of water')} onChange={(e) => setForm({ ...form, instructions: e.target.value })} onBlur={() => checkField(form, 'instructions')} />}
          </Field>
          <Field name="purpose" label={t('Para qué es', 'What it is for')} error={msg(errors.purpose)} hint={t('Opcional. Se le dice en voz alta: «tu pastilla de la presión».', 'Optional. It is said out loud: “your blood pressure pill” (in Spanish).')}>
            {(p) => <input {...p} name="purpose" value={form.purpose} maxLength={MED_LIMITS.purpose} autoComplete="off" placeholder={t('la presión', 'blood pressure')} onChange={(e) => setForm({ ...form, purpose: e.target.value })} onBlur={() => checkField(form, 'purpose')} />}
          </Field>
          <fieldset className={errors.schedule ? 'has-error' : undefined} aria-describedby={errors.schedule ? 'f-schedule-err' : undefined}>
            <legend>{t('Horas (HH:mm)', 'Times (HH:mm)')}</legend>
            {form.schedule.map((time, i) => (
              <p key={i}>
                <label>
                  {t('Hora', 'Time')} {i + 1} <input id={`f-time-${i}`} type="time" required aria-invalid={!!errors.schedule && !validTime(time)} value={time} onChange={(e) => setTime(i, e.target.value)} onBlur={() => checkField(form, 'schedule')} />
                </label>{' '}
                {pillbox && (
                  <>
                    <label>
                      {t('Pastillero', 'Pillbox')}{' '}
                      <select value={form.compartments[i] ?? ''} onChange={(e) => setBox(i, e.target.value as CompartmentChoice)}>
                        <option value="">{t('Según la hora', 'By the time')} ({validTime(time) ? boxName(autoCompartment(time)) : '—'})</option>
                        {CHOICES.map((c) => <option key={c.id} value={c.id}>{t(c.es, c.en)}</option>)}
                      </select>
                    </label>{' '}
                  </>
                )}
                <button type="button" className="btn" onClick={() => setForm({ ...form, schedule: form.schedule.filter((_, j) => j !== i), compartments: form.compartments.filter((_, j) => j !== i) })}>
                  {t('Quitar hora', 'Remove time')} {i + 1}
                </button>
              </p>
            ))}
            <button type="button" className="btn" disabled={form.schedule.length >= MED_LIMITS.times} onClick={() => setForm({ ...form, schedule: [...form.schedule, '20:00'], compartments: [...form.schedule.map((_, j) => form.compartments[j] ?? ''), ''] })}>
              {t('Agregar hora', 'Add time')}
            </button>
            {errors.schedule && <p id="f-schedule-err" className="field-error" role="alert">{msg(errors.schedule)}</p>}
          </fieldset>
          <p>
            <label>
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> {t('Activa', 'Active')}
            </label>
          </p>
          <div className="modal-actions">
            <SubmitButton busy={saving}>{t('Guardar', 'Save')}</SubmitButton>
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setForm(null)}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      )}
    </Modal>
  );

  if (loaded && !elder) {
    return (
      <section aria-labelledby="t-medicinas">
        <h1 id="t-medicinas">{t('Medicinas', 'Medications')}</h1>
        <p className="empty">{t('Todavía no hay una persona registrada.', 'No person has been registered yet.')}</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="t-medicinas">
      <h1 id="t-medicinas">{elder ? t(`Medicinas de ${elder.name}`, `${elder.name}'s medications`) : t('Medicinas', 'Medications')}</h1>
      {elders.length > 1 && (
        <label>
          {t('Persona', 'Person')}{' '}
          <select value={elder?.id ?? ''} onChange={(e) => setElderId(e.target.value)}>
            {elders.map((e) => (
              <option key={e.id} value={e.id}>{elderName(e)}</option>
            ))}
          </select>
        </label>
      )}
      <p>{t(`Horarios en ${TZ}.`, `Times are in ${TZ}.`)}</p>
      <FormStatus result={result} />

      {elder && (
        <div className="ui-card pillbox-card">
          <h2>{t('Pastillero', 'Pillbox')}</h2>
          {canEdit ? (
            <label>
              <input type="checkbox" checked={pillbox} onChange={(e) => void togglePillbox(e.target.checked)} /> {t('Usamos pastillero semanal (mañana, tarde y noche; una cajita de color por día)', 'We use a weekly pillbox (morning, afternoon and night; one colored box per day)')}
            </label>
          ) : (
            <p>{pillbox ? t('La familia usa pastillero semanal.', 'The family uses a weekly pillbox.') : t('La familia no ha activado el pastillero.', 'The family has not turned on the pillbox.')}</p>
          )}
          {pillbox && (
            <>
              <p className="pillbox-days" aria-label={t('Colores de las cajitas', 'Box colors')}>
                {DAY_COLORS.map((d) => (
                  <span key={d.day} className="pillbox-day" style={{ background: d.bg, color: d.ink }}>{(lang === 'en' ? d.en : d.day).slice(0, 3)}</span>
                ))}
              </p>
              <p className="help">
                {t('Cada hora va en un compartimento según la hora (mañana antes de las 12:00, tarde de 12:00 a 18:00, noche desde las 18:00). Si alguna va en otro, o fuera del pastillero, cámbielo al editar la medicina. En «Hoy», la tableta y Alexa dirán qué cajita y qué compartimento toca.', 'Each time goes in a compartment by the hour (morning before 12:00, afternoon 12:00 to 18:00, night from 18:00). If one goes in another one, or outside the pillbox, change it when editing the medication. In “Today”, the tablet and Alexa say which box and compartment it is.')}
              </p>
              <p><Link to="/pastillero">{t('Guía para llenar el pastillero (imprimible)', 'Guide to fill the pillbox (printable)')}</Link></p>
            </>
          )}
        </div>
      )}

      {meds.length === 0 && <p className="empty">{t('Aún no hay medicinas registradas.', 'No medications registered yet.')}</p>}
      <ul className="med-list">
        {meds.map((m) => (
          <li key={m.id} className={m.active === false ? 'med inactive' : 'med'}>
            <>
            <p className="med-name">
              {m.name} {m.dose && <span className="med-dose">{m.dose}</span>}
              {m.active === false && <span className="tag">{t('Suspendida', 'Suspended')}</span>}
            </p>
            {m.instructions && <p>{m.instructions}</p>}
            <MedicationPhoto medicationId={m.id} name={m.name} url={photos[m.id]} canEdit={canEdit && m.active !== false} onChange={reloadPhotos} />
            <p>
              {t('Horas', 'Times')}:{' '}
              {(m.schedule ?? []).filter(Boolean).length ? (m.schedule ?? []).filter((x): x is string => !!x).map((x) => timeText(m, x)).join(', ') : t('sin horario fijo', 'no fixed schedule')}
            </p>
            {canEdit && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const schedule = (m.schedule ?? []).filter((x): x is string => !!x);
                  const compartments = schedule.map((x) => ((m.compartments ?? [])[(m.schedule ?? []).indexOf(x)] ?? '') as CompartmentChoice);
                  openForm({ id: m.id, name: m.name, dose: m.dose ?? '', instructions: m.instructions ?? '', purpose: m.purpose ?? '', schedule, compartments, active: m.active !== false });
                }}
              >
                {t('Editar', 'Edit')} {m.name}
              </button>
            )}
            </>
          </li>
        ))}
      </ul>

      {canEdit ? (
        (
          <p>
            <button type="button" className="btn" onClick={() => openForm({ ...EMPTY })}>{t('Agregar medicina', 'Add medication')}</button>{' '}
            <button type="button" className="btn" disabled aria-describedby="receta-help">
              {__DEMO__ ? t('Foto de receta (requiere AWS)', 'Prescription photo (needs AWS)') : t('Foto de receta (próximamente)', 'Prescription photo (coming soon)')}
            </button>
          </p>
        )
      ) : (
        <p className="empty">{t('Solo la familia puede agregar o cambiar medicinas.', 'Only the family can add or change medications.')}</p>
      )}
      {modal}
      {canEdit && !form && (
        <p id="receta-help" className="help">
          {t('Leer una receta con la cámara usa Amazon Bedrock y necesita el backend en AWS.', 'Reading a prescription with the camera uses Amazon Bedrock and needs the AWS backend.')}
        </p>
      )}
    </section>
  );
}
