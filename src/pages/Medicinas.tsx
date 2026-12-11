import { useCallback, useEffect, useState } from 'react';
import { minutesOf } from '../../amplify/functions/shared/time';
import { getClient } from '../lib/client';
import { useRole } from '../lib/roles';
import { TZ } from '../lib/time';
import { membersOf, elderName } from '../lib/types';
import { useElder } from '../lib/useElder';

type Med = { id: string; name: string; dose?: string | null; instructions?: string | null; purpose?: string | null; schedule?: (string | null)[] | null; active?: boolean | null };
type Form = { id?: string; name: string; dose: string; instructions: string; purpose: string; schedule: string[]; active: boolean };
const EMPTY: Form = { name: '', dose: '', instructions: '', purpose: '', schedule: ['08:00'], active: true };
const validTime = (t: string) => !Number.isNaN(minutesOf(t));

/** Medications and their HH:mm schedules (America/Mexico_City). Family edits; caregivers read. */
export default function Medicinas() {
  const client = getClient();
  const role = useRole();
  const canEdit = role === 'FAMILY';
  const { elders, elder, setElderId, loaded } = useElder();
  const [meds, setMeds] = useState<Med[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    if (!elder) return;
    const { data } = await client.models.Medication.listMedicationByElderId({ elderId: elder.id });
    setMeds([...data].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name)));
  }, [client, elder]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || !elder) return;
    const schedule = [...new Set(form.schedule.filter(validTime))].sort();
    if (!form.name.trim()) return setStatus('Escriba el nombre de la medicina.');
    if (schedule.length !== form.schedule.length) return setStatus('Revise las horas: deben tener el formato HH:mm y no repetirse.');
    const fields = { name: form.name.trim(), dose: form.dose.trim() || undefined, instructions: form.instructions.trim() || undefined, purpose: form.purpose.trim() || null, schedule, active: form.active };
    const res = form.id
      ? await client.models.Medication.update({ id: form.id, ...fields })
      : await client.models.Medication.create({ ...membersOf(elder), ...fields });
    if (res.errors?.length) return setStatus(`No se pudo guardar: ${res.errors[0].message}`);
    setStatus(`Guardado: ${fields.name}. Las tomas de hoy aparecen en “Hoy” cuando corre la revisión de dosis (cada 15 minutos; en la demo, cada minuto).`);
    setForm(null);
    void load();
  }

  const setTime = (i: number, value: string) => form && setForm({ ...form, schedule: form.schedule.map((t, j) => (j === i ? value : t)) });

  if (loaded && !elder) {
    return (
      <section aria-labelledby="t-medicinas">
        <h1 id="t-medicinas">Medicinas</h1>
        <p className="empty">Todavía no hay una persona registrada.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="t-medicinas">
      <h1 id="t-medicinas">Medicinas{elder ? ` de ${elder.name}` : ''}</h1>
      {elders.length > 1 && (
        <label>
          Persona{' '}
          <select value={elder?.id ?? ''} onChange={(e) => setElderId(e.target.value)}>
            {elders.map((e) => (
              <option key={e.id} value={e.id}>{elderName(e)}</option>
            ))}
          </select>
        </label>
      )}
      <p>Horarios en {TZ}.</p>
      <p role="status" aria-live="polite">{status}</p>

      {meds.length === 0 && <p className="empty">Aún no hay medicinas registradas.</p>}
      <ul className="med-list">
        {meds.map((m) => (
          <li key={m.id} className={m.active === false ? 'med inactive' : 'med'}>
            <p className="med-name">
              {m.name} {m.dose && <span className="med-dose">{m.dose}</span>}
              {m.active === false && <span className="tag">Suspendida</span>}
            </p>
            {m.instructions && <p>{m.instructions}</p>}
            <p>
              Horas:{' '}
              {(m.schedule ?? []).filter(Boolean).length ? (m.schedule ?? []).filter(Boolean).join(', ') : 'sin horario fijo'}
            </p>
            {canEdit && (
              <button
                type="button"
                className="btn"
                onClick={() => setForm({ id: m.id, name: m.name, dose: m.dose ?? '', instructions: m.instructions ?? '', purpose: m.purpose ?? '', schedule: (m.schedule ?? []).filter((t): t is string => !!t), active: m.active !== false })}
              >
                Editar {m.name}
              </button>
            )}
          </li>
        ))}
      </ul>

      {canEdit ? (
        form ? (
          <form className="med-form" onSubmit={(e) => void save(e)} aria-labelledby="t-form">
            <h2 id="t-form">{form.id ? `Editar ${form.name}` : 'Nueva medicina'}</h2>
            <p>
              <label>Nombre <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            </p>
            <p>
              <label>Dosis <input value={form.dose} onChange={(e) => setForm({ ...form, dose: e.target.value })} placeholder="50 mg" /></label>
            </p>
            <p>
              <label>Indicaciones <input size={40} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="Con un vaso de agua" /></label>
            </p>
            <p>
              <label>
                Para qué es <input size={30} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} placeholder="la presión" />
              </label>{' '}
              <small>Opcional. Se le dice en voz alta: «su pastilla de la presión».</small>
            </p>
            <fieldset>
              <legend>Horas (HH:mm)</legend>
              {form.schedule.map((t, i) => (
                <p key={i}>
                  <label>
                    Hora {i + 1} <input type="time" required value={t} onChange={(e) => setTime(i, e.target.value)} />
                  </label>{' '}
                  <button type="button" className="btn" onClick={() => setForm({ ...form, schedule: form.schedule.filter((_, j) => j !== i) })}>
                    Quitar hora {i + 1}
                  </button>
                </p>
              ))}
              <button type="button" className="btn" onClick={() => setForm({ ...form, schedule: [...form.schedule, '20:00'] })}>
                Agregar hora
              </button>
            </fieldset>
            <p>
              <label>
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Activa
              </label>
            </p>
            <button type="submit" className="btn">Guardar</button>{' '}
            <button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button>
          </form>
        ) : (
          <p>
            <button type="button" className="btn" onClick={() => setForm({ ...EMPTY })}>Agregar medicina</button>{' '}
            <button type="button" className="btn" disabled aria-describedby="receta-help">
              {__DEMO__ ? 'Foto de receta (requiere AWS)' : 'Foto de receta (próximamente)'}
            </button>
          </p>
        )
      ) : (
        <p className="empty">Solo la familia puede agregar o cambiar medicinas.</p>
      )}
      {canEdit && !form && (
        <p id="receta-help" className="help">
          Leer una receta con la cámara usa Amazon Bedrock y necesita el backend en AWS.
        </p>
      )}
    </section>
  );
}
