import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { minutesOf } from '../../amplify/functions/shared/time';
import { autoCompartment, compartmentFor, compartmentLabel, DAY_COLORS, type CompartmentChoice } from '../../amplify/functions/shared/pastillero';
import { getClient } from '../lib/client';
import { useRole } from '../lib/roles';
import { TZ } from '../lib/time';
import { elderName } from '../lib/types';
import { ELDERS_CHANGED, useElder } from '../lib/useElder';
import { useMedicationPhotos } from '../lib/useMedicationPhotos';
import MedicationPhoto from '../components/MedicationPhoto';

type Med = { id: string; name: string; dose?: string | null; instructions?: string | null; purpose?: string | null; schedule?: (string | null)[] | null; compartments?: (string | null)[] | null; active?: boolean | null };
/** `compartments[i]` es el compartimento del pastillero de `schedule[i]` ('' = según la hora). */
type Form = { id?: string; name: string; dose: string; instructions: string; purpose: string; schedule: string[]; compartments: CompartmentChoice[]; active: boolean };
const EMPTY: Form = { name: '', dose: '', instructions: '', purpose: '', schedule: ['08:00'], compartments: [''], active: true };
const CHOICES: { id: CompartmentChoice; label: string }[] = [
  { id: 'MANANA', label: 'Mañana' },
  { id: 'TARDE', label: 'Tarde' },
  { id: 'NOCHE', label: 'Noche' },
  { id: 'FUERA', label: 'Fuera del pastillero (gotas, insulina…)' },
];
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
  const { photos, reload: reloadPhotos } = useMedicationPhotos(elder?.id);
  const formRef = useRef<HTMLFormElement>(null);
  // Al abrir el formulario (editar o agregar), se lleva a la vista y el cursor va al nombre.
  const formKey = form ? (form.id ?? 'new') : null;
  useEffect(() => {
    if (!formKey) return;
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    formRef.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [formKey]);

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
    // Cada hora con su compartimento, ordenadas por hora (las dos listas se guardan en el mismo orden).
    const pairs = form.schedule.map((t, i) => ({ t, c: form.compartments[i] ?? '' })).filter((p) => validTime(p.t)).sort((a, b) => a.t.localeCompare(b.t));
    const schedule = pairs.map((p) => p.t);
    if (!form.name.trim()) return setStatus('Escriba el nombre de la medicina.');
    if (new Set(schedule).size !== form.schedule.length) return setStatus('Revise las horas: deben tener el formato HH:mm y no repetirse.');
    const fields = { name: form.name.trim(), dose: form.dose.trim() || null, instructions: form.instructions.trim() || null, purpose: form.purpose.trim() || null, schedule, compartments: pairs.map((p) => p.c), active: form.active };
    // El servidor lo guarda y lo anota en el historial ("Gaby cambió la dosis de Losartán…").
    const res = await client.mutations.saveMedication({ elderId: elder.id, medicationId: form.id ?? null, fields: JSON.stringify(fields) });
    if (res.errors?.length) return setStatus(`No se pudo guardar: ${res.errors[0].message}`);
    setStatus(`Guardado: ${fields.name}. Las tomas de hoy aparecen en “Hoy” cuando corre la revisión de dosis (cada 15 minutos; en la demo, cada minuto).`);
    setForm(null);
    void load();
  }

  const setTime = (i: number, value: string) => form && setForm({ ...form, schedule: form.schedule.map((t, j) => (j === i ? value : t)) });
  const setBox = (i: number, value: CompartmentChoice) => form && setForm({ ...form, compartments: form.schedule.map((_, j) => (j === i ? value : (form.compartments[j] ?? ''))) });
  const pillbox = elder?.pillbox === true;
  // "08:00 (mañana)" con pastillero; "08:00" sin él.
  const timeText = (m: Med, t: string) => {
    if (!pillbox) return t;
    const c = compartmentFor(m, t);
    return `${t} (${c ? compartmentLabel(c) : 'fuera del pastillero'})`;
  };

  async function togglePillbox(on: boolean) {
    if (!elder) return;
    const { errors } = await client.mutations.saveElder({ elderId: elder.id, fields: JSON.stringify({ pillbox: on }) });
    if (errors?.length) return setStatus(`No se pudo guardar: ${errors[0].message}`);
    window.dispatchEvent(new Event(ELDERS_CHANGED));
    setStatus(on ? 'Listo: la app ya indica el compartimento del pastillero en cada toma.' : 'Listo: la app ya no menciona el pastillero.');
  }

  // El formulario de editar sale en el lugar de la medicina (antes salía hasta abajo y parecía que no pasaba nada).
  const renderForm = () => form && (
      <form ref={formRef} className="med-form" onSubmit={(e) => void save(e)} aria-labelledby="t-form">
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
              {pillbox && (
                <>
                  <label>
                    Pastillero{' '}
                    <select value={form.compartments[i] ?? ''} onChange={(e) => setBox(i, e.target.value as CompartmentChoice)}>
                      <option value="">Según la hora ({validTime(t) ? compartmentLabel(autoCompartment(t)) : '—'})</option>
                      {CHOICES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </label>{' '}
                </>
              )}
              <button type="button" className="btn" onClick={() => setForm({ ...form, schedule: form.schedule.filter((_, j) => j !== i), compartments: form.compartments.filter((_, j) => j !== i) })}>
                Quitar hora {i + 1}
              </button>
            </p>
          ))}
          <button type="button" className="btn" onClick={() => setForm({ ...form, schedule: [...form.schedule, '20:00'], compartments: [...form.schedule.map((_, j) => form.compartments[j] ?? ''), ''] })}>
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
  );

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

      {elder && (
        <div className="ui-card pillbox-card">
          <h2>Pastillero</h2>
          {canEdit ? (
            <label>
              <input type="checkbox" checked={pillbox} onChange={(e) => void togglePillbox(e.target.checked)} /> Usamos pastillero semanal (mañana, tarde y noche; una cajita de color por día)
            </label>
          ) : (
            <p>{pillbox ? 'La familia usa pastillero semanal.' : 'La familia no ha activado el pastillero.'}</p>
          )}
          {pillbox && (
            <>
              <p className="pillbox-days" aria-label="Colores de las cajitas">
                {DAY_COLORS.map((d) => (
                  <span key={d.day} className="pillbox-day" style={{ background: d.bg, color: d.ink }}>{d.day.slice(0, 3)}</span>
                ))}
              </p>
              <p className="help">
                Cada hora va en un compartimento según la hora (mañana antes de las 12:00, tarde de 12:00 a 18:00, noche desde las 18:00). Si alguna va en otro, o fuera del pastillero, cámbielo al editar la medicina. En «Hoy», la tableta y Alexa dirán qué cajita y qué compartimento toca.
              </p>
              <p><Link to="/pastillero">Guía para llenar el pastillero (imprimible)</Link></p>
            </>
          )}
        </div>
      )}

      {meds.length === 0 && <p className="empty">Aún no hay medicinas registradas.</p>}
      <ul className="med-list">
        {meds.map((m) => (
          <li key={m.id} className={m.active === false ? 'med inactive' : 'med'}>
            {form?.id === m.id ? renderForm() : (
              <>
            <p className="med-name">
              {m.name} {m.dose && <span className="med-dose">{m.dose}</span>}
              {m.active === false && <span className="tag">Suspendida</span>}
            </p>
            {m.instructions && <p>{m.instructions}</p>}
            <MedicationPhoto medicationId={m.id} name={m.name} url={photos[m.id]} canEdit={canEdit && m.active !== false} onChange={reloadPhotos} />
            <p>
              Horas:{' '}
              {(m.schedule ?? []).filter(Boolean).length ? (m.schedule ?? []).filter((t): t is string => !!t).map((t) => timeText(m, t)).join(', ') : 'sin horario fijo'}
            </p>
            {canEdit && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const schedule = (m.schedule ?? []).filter((t): t is string => !!t);
                  const compartments = schedule.map((t) => ((m.compartments ?? [])[(m.schedule ?? []).indexOf(t)] ?? '') as CompartmentChoice);
                  setForm({ id: m.id, name: m.name, dose: m.dose ?? '', instructions: m.instructions ?? '', purpose: m.purpose ?? '', schedule, compartments, active: m.active !== false });
                }}
              >
                Editar {m.name}
              </button>
            )}
              </>
            )}
          </li>
        ))}
      </ul>

      {canEdit ? (
        form && !form.id ? (
          renderForm()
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
