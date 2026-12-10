import { useState } from 'react';
import { getClient } from '../lib/client';
import { type ElderLite, type EmergencyContact } from '../lib/types';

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
      };
      const res = await client.models.Elder.update({ id: elder!.id, ...fields });
      setStatus(res.errors?.length ? `No se pudo guardar: ${res.errors[0].message}` : 'Guardado.');
    } finally {
      setBusy(false);
    }
  }

  const setContact = (i: number, patch: Partial<Contact>) =>
    set({ contacts: form.contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <form className="cfg" onSubmit={save} aria-labelledby="t-cfg">
      <h2 id="t-cfg">Configuración</h2>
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
