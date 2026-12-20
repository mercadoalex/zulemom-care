import { useState } from 'react';
import { notifyEldersChanged } from '../lib/useElder';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { type ElderLite, type EmergencyContact } from '../lib/types';
import { DEFAULT_BP } from '../../amplify/functions/shared/vitals';
import Modal from './Modal';
import Field from './Field';
import SubmitButton from './SubmitButton';
import FormStatus, { type Result } from './FormStatus';
import { friendlyError } from '../lib/friendlyError';
import { ELDER_LIMITS, validateElder, type ElderErrors, type ElderField } from '../../amplify/functions/shared/elder-validation';
import { normalizePhone } from '../../amplify/functions/shared/member-validation';
import ElderPhotoControl from './ElderPhotoControl';
import { useElderPhoto } from '../lib/useElderPhoto';
import { addressOf, type Address } from '../../amplify/functions/shared/address';

type Contact = { name: string; relationship: string; phone: string };
type Form = {
  name: string;
  displayName: string;
  fullName: string;
  birthYear: string;
  healthConditions: string;
  allergies: string;
  doctorName: string;
  doctorPhone: string;
  notes: string;
  contacts: Contact[];
  bpHighSystolic: string;
  bpHighDiastolic: string;
  bpLowSystolic: string;
  bpLowDiastolic: string;
  repositionHours: string;
  diaperHours: string;
  bathEveryDays: string;
  address: Address;
};

const NOW_YEAR = new Date().getFullYear();

const fromElder = (e?: ElderLite | null): Form => ({
  name: e?.name ?? '',
  displayName: e?.displayName ?? '',
  fullName: e?.fullName ?? '',
  birthYear: e?.birthYear ? String(e.birthYear) : '',
  healthConditions: e?.healthConditions ?? '',
  allergies: e?.allergies ?? '',
  doctorName: e?.doctorName ?? '',
  doctorPhone: e?.doctorPhone ?? '',
  notes: e?.notes ?? '',
  bpHighSystolic: e?.bpHighSystolic != null ? String(e.bpHighSystolic) : '',
  bpHighDiastolic: e?.bpHighDiastolic != null ? String(e.bpHighDiastolic) : '',
  bpLowSystolic: e?.bpLowSystolic != null ? String(e.bpLowSystolic) : '',
  bpLowDiastolic: e?.bpLowDiastolic != null ? String(e.bpLowDiastolic) : '',
  repositionHours: e?.repositionHours === 3 ? '3' : '2',
  diaperHours: String(e?.diaperHours === 2 || e?.diaperHours === 4 ? e.diaperHours : 3),
  bathEveryDays: String(e?.bathEveryDays === 1 || e?.bathEveryDays === 3 ? e.bathEveryDays : 2),
  address: addressOf(e),
  contacts: (e?.emergencyContacts ?? []).filter((c): c is EmergencyContact => !!c).map((c) => ({ name: c.name, relationship: c.relationship ?? '', phone: c.phone })),
});


/**
 * "Datos de la persona" (Configuración). La página muestra un resumen; "Editar datos" abre una ventana con el formulario
 * (regla de formularios, .kiro/steering/formularios.md): se valida antes de enviar, con el error junto al campo, y al
 * guardar hay progreso y resultado. El servidor repite las mismas reglas (shared/elder-validation.ts).
 */
export default function ElderConfig({ elder }: { elder?: ElderLite | null }) {
  const client = getClient();
  const { t, lang } = useT();
  const [form, setForm] = useState<Form>(fromElder(elder));
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<ElderErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const photo = useElderPhoto(elder?.id);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : '');

  const asInput = (f: Form) => ({
    name: f.name, displayName: f.displayName, fullName: f.fullName, birthYear: f.birthYear, healthConditions: f.healthConditions, allergies: f.allergies,
    doctorName: f.doctorName, doctorPhone: f.doctorPhone, notes: f.notes, contacts: f.contacts,
    bpHighSystolic: f.bpHighSystolic, bpHighDiastolic: f.bpHighDiastolic, bpLowSystolic: f.bpLowSystolic, bpLowDiastolic: f.bpLowDiastolic,
  });
  function checkField(f: Form, field: ElderField) {
    const e = validateElder(asInput(f), { partial: true })[field];
    setErrors((prev) => {
      const next = { ...prev };
      if (e) next[field] = e;
      else delete next[field];
      return next;
    });
  }
  function openForm() {
    setForm(fromElder(elder));
    setErrors({});
    setFormError('');
    setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!elder || saving) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const found = validateElder(asInput(form), { partial: true });
    if (Object.keys(found).length) {
      setErrors(found);
      setFormError(t(`Revise ${Object.keys(found).length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de guardar.`, `Please fix ${Object.keys(found).length === 1 ? 'the field marked' : 'the fields marked'} before saving.`));
      const first = (['displayName', 'fullName', 'birthYear', 'healthConditions', 'allergies', 'doctorName', 'doctorPhone', 'notes', 'bp', 'contacts'] as ElderField[]).find((k) => found[k]);
      document.getElementById(first === 'bp' ? 'f-bpHighSystolic' : first === 'contacts' ? 'f-contact-0' : `f-${first}`)?.focus();
      return;
    }
    setFormError('');
    const bp = (s: string) => (s.trim() ? Number(s) : null);
    const contacts = form.contacts
      .filter((c) => c.name.trim() || c.phone.trim() || c.relationship.trim())
      .map((c) => ({ name: c.name.trim(), relationship: c.relationship.trim() || null, phone: normalizePhone(c.phone) }));
    const fields = {
      name: form.name.trim(),
      displayName: form.displayName.trim(),
      fullName: form.fullName.trim() || null,
      birthYear: form.birthYear ? Number(form.birthYear) : null,
      healthConditions: form.healthConditions.trim() || null,
      allergies: form.allergies.trim() || null,
      doctorName: form.doctorName.trim() || null,
      doctorPhone: normalizePhone(form.doctorPhone) || null,
      notes: form.notes.trim() || null,
      emergencyContacts: contacts,
      bpHighSystolic: bp(form.bpHighSystolic), bpHighDiastolic: bp(form.bpHighDiastolic), bpLowSystolic: bp(form.bpLowSystolic), bpLowDiastolic: bp(form.bpLowDiastolic),
      repositionHours: Number(form.repositionHours),
      diaperHours: Number(form.diaperHours),
      bathEveryDays: Number(form.bathEveryDays),
      address: form.address,
    };
    setSaving(true);
    try {
      const res = await client.mutations.saveElder({ elderId: elder.id, fields: JSON.stringify(fields) });
      if (res.errors?.length) return setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      setResult({ kind: 'ok', text: t('Guardado. Los datos de la persona ya están al día.', "Saved. The person's details are up to date.") });
      setOpen(false);
      notifyEldersChanged();
    } catch (err) {
      setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setSaving(false);
    }
  }

  const setContact = (i: number, patch: Partial<Contact>) =>
    set({ contacts: form.contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const onBlur = (k: ElderField) => () => checkField(form, k);
  const txt = (name: ElderField, label: string, value: string, onChange: (v: string) => void, opts: { required?: boolean; hint?: string; max?: number; tel?: boolean; numeric?: boolean } = {}) => (
    <Field name={name} label={label} required={opts.required} hint={opts.hint} error={msg(errors[name])}>
      {(p) => <input {...p} name={name} value={value} maxLength={opts.max} autoComplete="off" inputMode={opts.tel ? 'tel' : opts.numeric ? 'numeric' : undefined} onChange={(e) => onChange(e.target.value)} onBlur={onBlur(name)} />}
    </Field>
  );

  // ---- Resumen en la página ----
  const row = (label: string, value?: string | number | null) => (
    <>
      <dt>{label}</dt>
      <dd>{value || value === 0 ? value : '—'}</dd>
    </>
  );
  const contacts = (elder?.emergencyContacts ?? []).filter((c): c is EmergencyContact => !!c);
  const hasBp = elder && (elder.bpHighSystolic || elder.bpHighDiastolic || elder.bpLowSystolic || elder.bpLowDiastolic);

  return (
    <section className="cfg" aria-labelledby="t-cfg">
      <h2 id="t-cfg">{t('Datos de la persona', "Person's details")}</h2>
      <p className="cfg-intro">
        {t('Cómo la app se dirige a la persona mayor y sus datos de salud. Solo la familia puede cambiarlos.', 'How the app addresses the older person, and her health details. Only the family can change them.')}
      </p>
      <FormStatus result={result} />
      {elder && (
        <>
          <ElderPhotoControl elderId={elder.id} name={elder.displayName || elder.name} url={photo.url} onChange={photo.reload} />
          <dl className="cfg-summary">
            {row(t('Nombre corto', 'Short name'), elder.displayName)}
            {row(t('Nombre completo', 'Full name'), elder.fullName)}
            {row(t('Año de nacimiento', 'Birth year'), elder.birthYear ? `${elder.birthYear} (${NOW_YEAR - elder.birthYear} ${t('años', 'years old')})` : null)}
            {row(t('Padecimientos', 'Health conditions'), elder.healthConditions)}
            {row(t('Alergias', 'Allergies'), elder.allergies)}
            {row(t('Doctor(a)', 'Doctor'), [elder.doctorName, elder.doctorPhone].filter(Boolean).join(' · '))}
            {row(t('Notas', 'Notes'), elder.notes)}
            {row(t('Cómo le hablamos', 'How we address her'), addressOf(elder) === 'USTED' ? t('De usted', 'Formal (usted)') : t('De tú', 'Informal (tú)'))}
            {row(t('Postura', 'Position'), t(`Cada ${elder.repositionHours === 3 ? 3 : 2} horas`, `Every ${elder.repositionHours === 3 ? 3 : 2} hours`))}
            {row(t('Aseo', 'Hygiene'), t(`Pañal cada ${elder.diaperHours === 2 || elder.diaperHours === 4 ? elder.diaperHours : 3} horas; baño cada ${elder.bathEveryDays === 1 || elder.bathEveryDays === 3 ? elder.bathEveryDays : 2} días`, `Diaper every ${elder.diaperHours === 2 || elder.diaperHours === 4 ? elder.diaperHours : 3} hours; bath every ${elder.bathEveryDays === 1 || elder.bathEveryDays === 3 ? elder.bathEveryDays : 2} days`))}
            {row(t('Límites de presión', 'Blood pressure limits'), hasBp ? `${t('alta', 'high')} ${elder.bpHighSystolic ?? DEFAULT_BP.highSys}/${elder.bpHighDiastolic ?? DEFAULT_BP.highDia} · ${t('baja', 'low')} ${elder.bpLowSystolic ?? DEFAULT_BP.lowSys}/${elder.bpLowDiastolic ?? DEFAULT_BP.lowDia}` : t('los de siempre', 'defaults'))}
            {row(t('Contactos de emergencia', 'Emergency contacts'), contacts.length ? contacts.map((c) => `${c.name}${c.relationship ? ` (${c.relationship})` : ''} ${c.phone}`).join('; ') : null)}
          </dl>
          <p><button type="button" className="btn" onClick={openForm}>{t('Editar datos', 'Edit details')}</button></p>
        </>
      )}

      <Modal open={open} title={t('Editar datos de la persona', "Edit the person's details")} onClose={() => !saving && setOpen(false)} busy={saving}>
        <form onSubmit={save} noValidate className="modal-form cfg" aria-label={t('Datos de la persona', "Person's details")}>
          <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="cfg-grid">
            {txt('displayName', t('Nombre corto (cómo la llamamos)', 'Short name (what we call her)'), form.displayName, (v) => set({ displayName: v }), { required: true, max: ELDER_LIMITS.displayName, hint: t('Aparece en saludos, respuestas de voz y avisos. Ejemplo: Zulemom o Doña Lupe.', 'Shown in greetings, voice replies and alerts. Example: Zulemom or Doña Lupe.') })}
            {txt('fullName', t('Nombre completo', 'Full name'), form.fullName, (v) => set({ fullName: v }), { max: ELDER_LIMITS.fullName, hint: t('Opcional.', 'Optional.') })}
            {txt('birthYear', t('Año de nacimiento', 'Birth year'), form.birthYear, (v) => set({ birthYear: v.replace(/\D/g, '').slice(0, 4) }), { numeric: true, max: 4, hint: form.birthYear.length === 4 ? t(`Edad: ${NOW_YEAR - Number(form.birthYear)} años.`, `Age: ${NOW_YEAR - Number(form.birthYear)}.`) : t('Opcional. Cuatro cifras, por ejemplo 1939.', 'Optional. Four digits, for example 1939.') })}
            {txt('healthConditions', t('Padecimientos', 'Health conditions'), form.healthConditions, (v) => set({ healthConditions: v }), { max: ELDER_LIMITS.text, hint: t('Opcional. Ejemplo: diabetes, hipertensión, baja visión.', 'Optional. Example: diabetes, hypertension, low vision.') })}
            {txt('allergies', t('Alergias', 'Allergies'), form.allergies, (v) => set({ allergies: v }), { max: ELDER_LIMITS.text, hint: t('Opcional.', 'Optional.') })}
            {txt('doctorName', t('Doctor(a)', 'Doctor'), form.doctorName, (v) => set({ doctorName: v }), { max: ELDER_LIMITS.doctorName, hint: t('Opcional.', 'Optional.') })}
            {txt('doctorPhone', t('Teléfono del doctor(a)', "Doctor's phone"), form.doctorPhone, (v) => set({ doctorPhone: v }), { tel: true, max: 24, hint: t('Opcional. Con + y el código del país, por ejemplo +525511112222.', 'Optional. With + and the country code, for example +525511112222.') })}
          </div>
          <Field name="notes" label={t('Notas', 'Notes')} hint={t(`Opcional. Hasta ${ELDER_LIMITS.notes} caracteres (${form.notes.length}).`, `Optional. Up to ${ELDER_LIMITS.notes} characters (${form.notes.length}).`)} error={msg(errors.notes)}>
            {(p) => <textarea {...p} name="notes" rows={3} maxLength={ELDER_LIMITS.notes} value={form.notes} onChange={(e) => set({ notes: e.target.value })} onBlur={onBlur('notes')} />}
          </Field>

      <fieldset className="cfg-contacts">
        <legend>{t('Cómo le hablamos', 'How we address her')}</legend>
        <p className="cfg-hint">
          {t(`Lo que la tableta y Alexa le dicen a ${form.displayName.trim() || 'la persona'} (la pregunta de la pastilla, las respuestas de voz y los recordatorios de Alexa). Los avisos para la familia y las cuidadoras siempre van de usted. Los recordatorios de Alexa se actualizan la próxima vez que se abre la skill.`, `What the tablet and Alexa say to ${form.displayName.trim() || 'her'} (the pill question, voice replies and Alexa reminders). Alerts for the family and caregivers always use the formal “usted”. Alexa reminders update the next time the skill is opened. The voice always speaks Spanish.`)}
        </p>
        <div className="quick-grid" role="group" aria-label={t('Cómo le hablamos', 'How we address her')}>
          {([['TU', t('De tú: “¿Ya te tomaste tu pastilla?”', 'Informal (tú): “¿Ya te tomaste tu pastilla?”')], ['USTED', t('De usted: “¿Ya se tomó su pastilla?”', 'Formal (usted): “¿Ya se tomó su pastilla?”')]] as const).map(([k, lab]) => (
            <button key={k} type="button" className={`btn${form.address === k ? ' cfg-on' : ''}`} aria-pressed={form.address === k} onClick={() => set({ address: k })}>
              {lab}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>{t('Cambio de postura en cama', 'Position changes in bed')}</legend>
        <p className="cfg-hint">{t('Cada cuántas horas, de día (7:00 a 22:00). Si se atrasa más de una hora, la familia recibe un aviso.', 'How often, by day (7:00 to 22:00). If it falls more than an hour behind, the family gets an alert.')}</p>
        <div className="quick-grid" role="group" aria-label={t('Cada cuántas horas', 'How many hours apart')}>
          {(['2', '3'] as const).map((h) => (
            <button key={h} type="button" className={`btn${form.repositionHours === h ? ' cfg-on' : ''}`} aria-pressed={form.repositionHours === h} onClick={() => set({ repositionHours: h })}>
              {t(`Cada ${h} horas`, `Every ${h} hours`)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>{t('Aseo', 'Hygiene')}</legend>
        <p className="cfg-hint">
          {t('Revisar el pañal cada cuántas horas, si no se sabe antes (de día). Si se atrasa más de una hora, la familia recibe un aviso. Y cada cuántos días toca el baño completo.', 'How often to check the diaper, if not known earlier (by day). If it falls more than an hour behind, the family gets an alert. And how many days apart the full bath is.')}
        </p>
        <div className="quick-grid" role="group" aria-label={t('Pañal cada cuántas horas', 'Diaper every how many hours')}>
          {(['2', '3', '4'] as const).map((h) => (
            <button key={h} type="button" className={`btn${form.diaperHours === h ? ' cfg-on' : ''}`} aria-pressed={form.diaperHours === h} onClick={() => set({ diaperHours: h })}>
              {t(`Pañal cada ${h} horas`, `Diaper every ${h} hours`)}
            </button>
          ))}
        </div>
        <div className="quick-grid" role="group" aria-label={t('Baño cada cuántos días', 'Bath every how many days')}>
          {(['1', '2', '3'] as const).map((d) => (
            <button key={d} type="button" className={`btn${form.bathEveryDays === d ? ' cfg-on' : ''}`} aria-pressed={form.bathEveryDays === d} onClick={() => set({ bathEveryDays: d })}>
              {d === '1' ? t('Baño diario', 'Daily bath') : t(`Baño cada ${d} días`, `Bath every ${d} days`)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>{t('Límites de presión para avisar', 'Blood pressure limits for alerts')}</legend>
        <p className="cfg-hint">
          {t('Pregúntele a su médico. Si una medición sale de estos límites, la familia recibe un aviso. Vacío = valor por defecto. Siempre es urgente arriba de 180/120 o con el número de arriba por debajo de 80.', 'Ask her doctor. If a reading goes outside these limits, the family gets an alert. Empty = default value. It is always urgent above 180/120 or with the top number below 80.')}
        </p>
        <div className="cfg-grid">
          {([['bpHighSystolic', 'Alta: número de arriba desde', 'High: top number from', DEFAULT_BP.highSys], ['bpHighDiastolic', 'Alta: número de abajo desde', 'High: bottom number from', DEFAULT_BP.highDia], ['bpLowSystolic', 'Baja: número de arriba menor a', 'Low: top number below', DEFAULT_BP.lowSys], ['bpLowDiastolic', 'Baja: número de abajo menor a', 'Low: bottom number below', DEFAULT_BP.lowDia]] as const).map(([k, es, en, def]) => (
            <label className="cfg-field" key={k}>
              <span className="cfg-label">{t(es, en)}</span>
              <input id={`f-${k}`} name={k} inputMode="numeric" value={form[k]} maxLength={3} autoComplete="off" aria-invalid={!!errors.bp} aria-describedby={errors.bp ? 'f-bp-err' : undefined}
                onChange={(e) => set({ [k]: e.target.value.replace(/\D/g, '').slice(0, 3) } as Partial<Form>)} onBlur={onBlur('bp')} />
              <span className="cfg-hint">{t(`Por defecto ${def}`, `Default ${def}`)}</span>
            </label>
          ))}
        </div>
        {errors.bp && <p id="f-bp-err" className="field-error" role="alert">{msg(errors.bp)}</p>}
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>{t('Contactos de emergencia', 'Emergency contacts')}</legend>
        <p className="cfg-hint">{t(`Nombre y teléfono con + y el código del país. Hasta ${ELDER_LIMITS.contacts} contactos.`, `Name and phone with + and the country code. Up to ${ELDER_LIMITS.contacts} contacts.`)}</p>
        {form.contacts.map((c, i) => (
          <div className="cfg-contact" key={i}>
            <label>
              {t('Nombre', 'Name')} <span className="req" aria-hidden="true">*</span>
              <input id={`f-contact-${i}`} value={c.name} maxLength={ELDER_LIMITS.name} autoComplete="off" aria-invalid={!!errors.contacts} onChange={(e) => setContact(i, { name: e.target.value })} onBlur={onBlur('contacts')} />
            </label>
            <label>
              {t('Parentesco', 'Relationship')}
              <input value={c.relationship} maxLength={ELDER_LIMITS.relationship} autoComplete="off" onChange={(e) => setContact(i, { relationship: e.target.value })} placeholder={t('hijo, vecina…', 'son, neighbor…')} onBlur={onBlur('contacts')} />
            </label>
            <label>
              {t('Teléfono', 'Phone')} <span className="req" aria-hidden="true">*</span>
              <input value={c.phone} maxLength={24} autoComplete="off" onChange={(e) => setContact(i, { phone: e.target.value })} inputMode="tel" placeholder="+525512345678" aria-invalid={!!errors.contacts} onBlur={onBlur('contacts')} />
            </label>
            <button type="button" className="btn btn-secondary" onClick={() => set({ contacts: form.contacts.filter((_, j) => j !== i) })}>
              {t('Quitar', 'Remove')}
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-secondary" disabled={form.contacts.length >= ELDER_LIMITS.contacts} onClick={() => set({ contacts: [...form.contacts, { name: '', relationship: '', phone: '' }] })}>
          {t('Agregar contacto', 'Add contact')}
        </button>
        {errors.contacts && <p className="field-error" role="alert">{msg(errors.contacts)}</p>}
      </fieldset>

          <div className="modal-actions">
            <SubmitButton busy={saving}>{t('Guardar', 'Save')}</SubmitButton>
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setOpen(false)}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
