import { useState } from 'react';
import { getClient } from '../lib/client';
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

const YEAR = new Date().getFullYear() - 130;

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
  const [form, setForm] = useState<Form>(fromElder(elder));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!elder) return;
    if (!form.name.trim() || !form.displayName.trim()) return setStatus('Escriba el nombre y cómo la llamamos.');
    const year = Number(form.birthYear);
    if (form.birthYear && (!Number.isInteger(year) || year < YEAR || year > new Date().getFullYear()))
      return setStatus('Revise el año de nacimiento.');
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
    });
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
      setStatus(res.errors?.length ? `No se pudo guardar: ${res.errors[0].message}` : 'Guardado.');
    } finally {
      setBusy(false);
    }
  }

  const setContact = (i: number, patch: Partial<Contact>) =>
    set({ contacts: form.contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <form className="cfg" onSubmit={save} aria-labelledby="t-cfg">
      <h2 id="t-cfg">Datos de la persona</h2>
      <p className="cfg-intro">
        Cómo la app se dirige a la persona mayor y sus datos de salud. Solo la familia puede cambiarlos.
      </p>

      <div className="cfg-grid">
        {field('Nombre corto (cómo la llamamos)', form.displayName, (v) => set({ displayName: v }), 'text', 'Aparece en saludos, respuestas de voz y avisos. Ejemplo: Zulemom o Doña Lupe.')}
        {field('Nombre completo', form.fullName, (v) => set({ fullName: v }))}
        {field('Año de nacimiento', form.birthYear, (v) => set({ birthYear: v.replace(/\D/g, '').slice(0, 4) }), 'text', form.birthYear ? `Edad: ${new Date().getFullYear() - Number(form.birthYear)} años.` : 'Ejemplo: 1939')}
        {field('Padecimientos', form.healthConditions, (v) => set({ healthConditions: v }), 'text', 'Ejemplo: diabetes, hipertensión, baja visión.')}
        {field('Alergias', form.allergies, (v) => set({ allergies: v }))}
        {field('Doctor(a)', form.doctorName, (v) => set({ doctorName: v }))}
        {field('Teléfono del doctor(a)', form.doctorPhone, (v) => set({ doctorPhone: v }), 'text', 'Ejemplo: +525511112222')}
      </div>

      <label className="cfg-field">
        <span className="cfg-label">Notas</span>
        <textarea rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>

      <fieldset className="cfg-contacts">
        <legend>Cómo le hablamos</legend>
        <p className="cfg-hint">
          Lo que la tableta y Alexa le dicen a {form.displayName.trim() || 'la persona'} (la pregunta de la pastilla, las respuestas de voz y los recordatorios de Alexa). Los avisos para la familia y las
          cuidadoras siempre van de usted. Los recordatorios de Alexa se actualizan la próxima vez que se abre la skill.
        </p>
        <div className="quick-grid" role="group" aria-label="Cómo le hablamos">
          {([['TU', 'De tú: “¿Ya te tomaste tu pastilla?”'], ['USTED', 'De usted: “¿Ya se tomó su pastilla?”']] as const).map(([k, label]) => (
            <button key={k} type="button" className={`btn${form.address === k ? ' cfg-on' : ''}`} aria-pressed={form.address === k} onClick={() => set({ address: k })}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>Cambio de postura en cama</legend>
        <p className="cfg-hint">Cada cuántas horas, de día (7:00 a 22:00). Si se atrasa más de una hora, la familia recibe un aviso.</p>
        <div className="quick-grid" role="group" aria-label="Cada cuántas horas">
          {(['2', '3'] as const).map((h) => (
            <button key={h} type="button" className={`btn${form.repositionHours === h ? ' cfg-on' : ''}`} aria-pressed={form.repositionHours === h} onClick={() => set({ repositionHours: h })}>
              Cada {h} horas
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>Aseo</legend>
        <p className="cfg-hint">
          Revisar el pañal cada cuántas horas, si no se sabe antes (de día). Si se atrasa más de una hora, la familia recibe un aviso. Y cada
          cuántos días toca el baño completo.
        </p>
        <div className="quick-grid" role="group" aria-label="Pañal cada cuántas horas">
          {(['2', '3', '4'] as const).map((h) => (
            <button key={h} type="button" className={`btn${form.diaperHours === h ? ' cfg-on' : ''}`} aria-pressed={form.diaperHours === h} onClick={() => set({ diaperHours: h })}>
              Pañal cada {h} horas
            </button>
          ))}
        </div>
        <div className="quick-grid" role="group" aria-label="Baño cada cuántos días">
          {(['1', '2', '3'] as const).map((d) => (
            <button key={d} type="button" className={`btn${form.bathEveryDays === d ? ' cfg-on' : ''}`} aria-pressed={form.bathEveryDays === d} onClick={() => set({ bathEveryDays: d })}>
              {d === '1' ? 'Baño diario' : `Baño cada ${d} días`}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>Límites de presión para avisar</legend>
        <p className="cfg-hint">
          Pregúntele a su médico. Si una medición sale de estos límites, la familia recibe un aviso. Vacío = valor por defecto.
          Siempre es urgente arriba de 180/120 o con el número de arriba por debajo de 80.
        </p>
        <div className="cfg-grid">
          {field('Alta: número de arriba desde', form.bpHighSystolic, (v) => set({ bpHighSystolic: v.replace(/\D/g, '').slice(0, 3) }), 'text', `Por defecto ${DEFAULT_BP.highSys}`)}
          {field('Alta: número de abajo desde', form.bpHighDiastolic, (v) => set({ bpHighDiastolic: v.replace(/\D/g, '').slice(0, 3) }), 'text', `Por defecto ${DEFAULT_BP.highDia}`)}
          {field('Baja: número de arriba menor a', form.bpLowSystolic, (v) => set({ bpLowSystolic: v.replace(/\D/g, '').slice(0, 3) }), 'text', `Por defecto ${DEFAULT_BP.lowSys}`)}
          {field('Baja: número de abajo menor a', form.bpLowDiastolic, (v) => set({ bpLowDiastolic: v.replace(/\D/g, '').slice(0, 3) }), 'text', `Por defecto ${DEFAULT_BP.lowDia}`)}
        </div>
      </fieldset>

      <fieldset className="cfg-contacts">
        <legend>Contactos de emergencia</legend>
        {form.contacts.map((c, i) => (
          <div className="cfg-contact" key={i}>
            <label>
              Nombre
              <input value={c.name} onChange={(e) => setContact(i, { name: e.target.value })} />
            </label>
            <label>
              Parentesco
              <input value={c.relationship} onChange={(e) => setContact(i, { relationship: e.target.value })} placeholder="hijo, vecina…" />
            </label>
            <label>
              Teléfono
              <input value={c.phone} onChange={(e) => setContact(i, { phone: e.target.value })} inputMode="tel" />
            </label>
            <button type="button" className="btn btn-secondary" onClick={() => set({ contacts: form.contacts.filter((_, j) => j !== i) })}>
              Quitar
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-secondary" onClick={() => set({ contacts: [...form.contacts, { name: '', relationship: '', phone: '' }] })}>
          Agregar contacto
        </button>
      </fieldset>

      <p>
        <button type="submit" className="btn" disabled={busy}>
          Guardar configuración
        </button>{' '}
        <span role="status" aria-live="polite">{status}</span>
      </p>
    </form>
  );
}
