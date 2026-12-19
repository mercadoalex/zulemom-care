import { useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { type ElderLite, type EmergencyContact } from '../lib/types';
import { DEFAULT_BP, validateLimits } from '../../amplify/functions/shared/vitals';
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
const YEAR = NOW_YEAR - 130;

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

const field = (label: string, value: string, onChange: (v: string) => void, type = 'text', hint?: string) => (
  <label className="cfg-field">
    <span className="cfg-label">{label}</span>
    <input type={type} value={value} onChange={(e) => onChange(e.target.value)} inputMode={type === 'number' ? 'numeric' : undefined} />
    {hint && <span className="cfg-hint">{hint}</span>}
  </label>
);

/**
 * "Configuración" de la persona mayor (/familia). Solo FAMILY edita: el resto ve un resumen
 * de solo lectura. Etiquetas grandes y contraste AA (ver .cfg-* en index.css).
 */
export default function ElderConfig({ elder }: { elder?: ElderLite | null }) {
  const client = getClient();
  const { t, lang } = useT();
  const [form, setForm] = useState<Form>(fromElder(elder));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!elder) return;
    if (!form.name.trim() || !form.displayName.trim()) return setStatus(t('Escriba el nombre y cómo la llamamos.', 'Enter the name and what we call her.'));
    const year = Number(form.birthYear);
    if (form.birthYear && (!Number.isInteger(year) || year < YEAR || year > new Date().getFullYear()))
      return setStatus(t('Revise el año de nacimiento.', 'Check the birth year.'));
    const bp = (s: string) => (s.trim() ? Number(s) : null);
    const limits = {
      bpHighSystolic: bp(form.bpHighSystolic),
      bpHighDiastolic: bp(form.bpHighDiastolic),
      bpLowSystolic: bp(form.bpLowSystolic),
      bpLowDiastolic: bp(form.bpLowDiastolic),
    };
    const limitsError = validateLimits({
      highSys: limits.bpHighSystolic ?? DEFAULT_BP.highSys,
      highDia: limits.bpHighDiastolic ?? DEFAULT_BP.highDia,
      lowSys: limits.bpLowSystolic ?? DEFAULT_BP.lowSys,
      lowDia: limits.bpLowDiastolic ?? DEFAULT_BP.lowDia,
    }, lang);
    if (limitsError) return setStatus(limitsError);
    const contacts = form.contacts
      .filter((c) => c.name.trim() && c.phone.trim())
      .map((c) => ({ name: c.name.trim(), relationship: c.relationship.trim() || null, phone: c.phone.trim() }));
    setBusy(true);
    try {
      const fields = {
        name: form.name.trim(),
        displayName: form.displayName.trim(),
        fullName: form.fullName.trim() || null,
        birthYear: form.birthYear ? year : null,
        healthConditions: form.healthConditions.trim() || null,
        allergies: form.allergies.trim() || null,
        doctorName: form.doctorName.trim() || null,
        doctorPhone: form.doctorPhone.trim() || null,
        notes: form.notes.trim() || null,
        emergencyContacts: contacts,
        ...limits,
        repositionHours: Number(form.repositionHours),
        diaperHours: Number(form.diaperHours),
        bathEveryDays: Number(form.bathEveryDays),
        address: form.address,
      };
      const res = await client.mutations.saveElder({ elderId: elder!.id, fields: JSON.stringify(fields) });
      setStatus(res.errors?.length ? `${t('No se pudo guardar', 'Could not save')}: ${res.errors[0].message}` : t('Guardado.', 'Saved.'));
    } finally {
      setBusy(false);
    }
  }

  const setContact = (i: number, patch: Partial<Contact>) =>
    set({ contacts: form.contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <form className="cfg" onSubmit={save} aria-labelledby="t-cfg">
      <h2 id="t-cfg">{t('Datos de la persona', "Person's details")}</h2>
      <p className="cfg-intro">
        {t('Cómo la app se dirige a la persona mayor y sus datos de salud. Solo la familia puede cambiarlos.', 'How the app addresses the older person, and her health details. Only the family can change them.')}
      </p>

      <div className="cfg-grid">
        {field(t('Nombre corto (cómo la llamamos)', 'Short name (what we call her)'), form.displayName, (v) => set({ displayName: v }), 'text', t('Aparece en saludos, respuestas de voz y avisos. Ejemplo: Zulemom o Doña Lupe.', 'Shown in greetings, voice replies and alerts. Example: Zulemom or Doña Lupe.'))}
        {field(t('Nombre completo', 'Full name'), form.fullName, (v) => set({ fullName: v }))}
        {field(t('Año de nacimiento', 'Birth year'), form.birthYear, (v) => set({ birthYear: v.replace(/\D/g, '').slice(0, 4) }), 'text', form.birthYear ? t(`Edad: ${NOW_YEAR - Number(form.birthYear)} años.`, `Age: ${NOW_YEAR - Number(form.birthYear)}.`) : t('Ejemplo: 1939', 'Example: 1939'))}
        {field(t('Padecimientos', 'Health conditions'), form.healthConditions, (v) => set({ healthConditions: v }), 'text', t('Ejemplo: diabetes, hipertensión, baja visión.', 'Example: diabetes, hypertension, low vision.'))}
        {field(t('Alergias', 'Allergies'), form.allergies, (v) => set({ allergies: v }))}
        {field(t('Doctor(a)', 'Doctor'), form.doctorName, (v) => set({ doctorName: v }))}
        {field(t('Teléfono del doctor(a)', "Doctor's phone"), form.doctorPhone, (v) => set({ doctorPhone: v }), 'text', t('Ejemplo: +525511112222', 'Example: +525511112222'))}
      </div>

      <label className="cfg-field">
        <span className="cfg-label">{t('Notas', 'Notes')}</span>
        <textarea rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>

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
          {field(t('Alta: número de arriba desde', 'High: top number from'), form.bpHighSystolic, (v) => set({ bpHighSystolic: v.replace(/\D/g, '').slice(0, 3) }), 'text', t(`Por defecto ${DEFAULT_BP.highSys}`, `Default ${DEFAULT_BP.highSys}`))}
          {field(t('Alta: número de abajo desde', 'High: bottom number from'), form.bpHighDiastolic, (v) => set({ bpHighDiastolic: v.replace(/\D/g, '').slice(0, 3) }), 'text', t(`Por defecto ${DEFAULT_BP.highDia}`, `Default ${DEFAULT_BP.highDia}`))}
          {field(t('Baja: número de arriba menor a', 'Low: top number below'), form.bpLowSystolic, (v) => set({ bpLowSystolic: v.replace(/\D/g, '').slice(0, 3) }), 'text', t(`Por defecto ${DEFAULT_BP.lowSys}`, `Default ${DEFAULT_BP.lowSys}`))}
          {field(t('Baja: número de abajo menor a', 'Low: bottom number below'), form.bpLowDiastolic, (v) => set({ bpLowDiastolic: v.replace(/\D/g, '').slice(0, 3) }), 'text', t(`Por defecto ${DEFAULT_BP.lowDia}`, `Default ${DEFAULT_BP.lowDia}`))}
        </div>
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>{t('Contactos de emergencia', 'Emergency contacts')}</legend>
        {form.contacts.map((c, i) => (
          <div className="cfg-contact" key={i}>
            <label>
              {t('Nombre', 'Name')}
              <input value={c.name} onChange={(e) => setContact(i, { name: e.target.value })} />
            </label>
            <label>
              {t('Parentesco', 'Relationship')}
              <input value={c.relationship} onChange={(e) => setContact(i, { relationship: e.target.value })} placeholder={t('hijo, vecina…', 'son, neighbor…')} />
            </label>
            <label>
              {t('Teléfono', 'Phone')}
              <input value={c.phone} onChange={(e) => setContact(i, { phone: e.target.value })} inputMode="tel" />
            </label>
            <button type="button" className="btn btn-secondary" onClick={() => set({ contacts: form.contacts.filter((_, j) => j !== i) })}>
              {t('Quitar', 'Remove')}
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-secondary" onClick={() => set({ contacts: [...form.contacts, { name: '', relationship: '', phone: '' }] })}>
          {t('Agregar contacto', 'Add contact')}
        </button>
      </fieldset>

      <p>
        <button type="submit" className="btn" disabled={busy}>
          {t('Guardar configuración', 'Save settings')}
        </button>{' '}
        <span role="status" aria-live="polite">{status}</span>
      </p>
    </form>
  );
}
