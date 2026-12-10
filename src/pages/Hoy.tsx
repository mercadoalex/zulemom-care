import { useCallback, useEffect, useState } from 'react';
import { mxDayBounds, mxNow } from '../../amplify/functions/shared/time';
import { getClient } from '../lib/client';
import { useSession } from '../lib/session';
import { formatTime, longDate, TZ } from '../lib/time';
import { elderAge, elderName, membersOf } from '../lib/types';
import { useElder } from '../lib/useElder';

type Dose = { id: string; medicationId: string; scheduledAt: string; status?: string | null; recordedBy?: string | null };
type Med = { id: string; name: string; dose?: string | null };
type Log = { id: string; type?: string | null; value?: string | null; note?: string | null; recordedBy?: string | null; createdAt: string };

const DOSE_STATUS: Record<string, string> = { PENDING: 'Pendiente', TAKEN: 'Tomada', REFUSED: 'Rechazada', MISSED: 'No se registró' };
const LOG_LABEL: Record<string, string> = { MEAL: 'Comida', WATER: 'Agua', MOOD: 'Ánimo', SYMPTOM: 'Síntoma', NOTE: 'Nota' };
const MOODS = ['Contenta', 'Tranquila', 'Triste', 'Inquieta'];

/** Caregiver mode: today's doses with big buttons, quick logs and today's log list. High contrast. */
export default function Hoy() {
  const client = getClient();
  const { displayName } = useSession();
  const { elders, elder, setElderId, loaded } = useElder();
  const [doses, setDoses] = useState<Dose[]>([]);
  const [meds, setMeds] = useState<Map<string, Med>>(new Map());
  const [logs, setLogs] = useState<Log[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const who = displayName ?? 'Cuidador/a';

  const load = useCallback(async () => {
    if (!elder) return;
    // "Today" is the day in America/Mexico_City; the data is stored in UTC.
    const { start, end } = mxDayBounds(mxNow().ymd);
    const [d, m, l] = await Promise.all([
      client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({ elderId: elder.id, scheduledAt: { between: [start.toISOString(), end.toISOString()] } }),
      client.models.Medication.listMedicationByElderId({ elderId: elder.id }),
      client.models.CareLog.listCareLogByElderId({ elderId: elder.id }, { filter: { createdAt: { ge: start.toISOString() } } }),
    ]);
    setDoses([...d.data].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)));
    setMeds(new Map(m.data.map((x) => [x.id, x])));
    setLogs([...l.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, [client, elder]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(work: () => Promise<{ errors?: readonly { message: string }[] | null }>, done: string) {
    setBusy(true);
    try {
      const res = await work();
      setStatus(res.errors?.length ? `No se pudo guardar: ${res.errors[0].message}` : done);
      await load();
    } finally {
      setBusy(false);
    }
  }

  const markDose = (dose: Dose, value: 'TAKEN' | 'REFUSED') => {
    const name = meds.get(dose.medicationId)?.name ?? 'la medicina';
    return run(async () => {
      const res = await client.models.DoseEvent.update({ id: dose.id, status: value, recordedBy: who });
      // Same rule as the voice assistant: a refused dose needs a family decision.
      if (value === 'REFUSED' && !res.errors?.length && elder) {
        await client.models.Alert.create({ ...membersOf(elder), severity: 'DECISION', reason: `${elderName(elder)} no quiso tomar ${name} (registró ${who}).`, resolved: false });
      }
      return res;
    }, value === 'TAKEN' ? `Anotado: tomó ${name}.` : `Anotado: no quiso tomar ${name}. Se avisó a la familia.`);
  };

  const addLog = (type: 'MEAL' | 'WATER' | 'MOOD', value: string, note: string, done: string) =>
    run(() => client.models.CareLog.create({ ...membersOf(elder!), type, value, note, recordedBy: who }), done);

  if (loaded && !elder) {
    return (
      <section className="hoy" aria-labelledby="t-hoy">
        <h1 id="t-hoy">Hoy</h1>
        <p className="empty">Todavía no hay una persona registrada.</p>
      </section>
    );
  }

  const pending = doses.filter((d) => d.status === 'PENDING');

  return (
    <section className="hoy" aria-labelledby="t-hoy">
      <h1 id="t-hoy">Hoy{elder ? `, ${elderName(elder)}` : ''}</h1>
      {/* La fecha se calcula en America/Mexico_City (longDate), no en la zona del navegador. */}
      <p className="hoy-date">{longDate()}</p>
      {elders.length > 1 && (
        <label>
          Persona{' '}
          <select value={elder?.id ?? ''} onChange={(e) => setElderId(e.target.value)}>
            {elders.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </label>
      )}
      {elder && elderAge(elder) !== undefined && <p className="hoy-age">{elderName(elder)}, {elderAge(elder)} años</p>}
      <p className="hoy-status" role="status" aria-live="polite">{status}</p>

      <h2>Medicinas de hoy</h2>
      {doses.length === 0 && <p className="empty">No hay tomas programadas para hoy.</p>}
      <ul className="dose-list">
        {doses.map((d) => {
          const med = meds.get(d.medicationId);
          return (
            <li key={d.id} className={`dose dose-${(d.status ?? 'PENDING').toLowerCase()}`}>
              <p className="dose-head">
                <span className="dose-time">{formatTime(d.scheduledAt)}</span> {med?.name ?? 'Medicina'} {med?.dose ?? ''}
              </p>
              <p className="dose-state">
                {DOSE_STATUS[d.status ?? 'PENDING']}
                {d.recordedBy && d.status !== 'PENDING' ? `, por ${d.recordedBy}` : ''}
              </p>
              {d.status === 'PENDING' && (
                <div className="dose-actions">
                  <button type="button" className="big-btn" disabled={busy} onClick={() => void markDose(d, 'TAKEN')}>
                    Tomada
                  </button>
                  <button type="button" className="big-btn big-btn-alt" disabled={busy} onClick={() => void markDose(d, 'REFUSED')}>
                    Rechazada
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {pending.length > 0 && <p>{pending.length === 1 ? 'Queda 1 toma pendiente.' : `Quedan ${pending.length} tomas pendientes.`}</p>}

      <h2>Registro rápido</h2>
      <div className="quick-grid">
        <button type="button" className="big-btn" disabled={busy || !elder} onClick={() => void addLog('MEAL', 'yes', 'Comió', 'Anotado: comió.')}>
          Comió
        </button>
        <button type="button" className="big-btn" disabled={busy || !elder} onClick={() => void addLog('WATER', 'yes', 'Un vaso de agua', 'Anotado: tomó agua.')}>
          Agua
        </button>
      </div>
      <fieldset className="mood">
        <legend>Ánimo</legend>
        <div className="quick-grid">
          {MOODS.map((m) => (
            <button key={m} type="button" className="big-btn" disabled={busy || !elder} onClick={() => void addLog('MOOD', m.toLowerCase(), m, `Anotado: ánimo ${m.toLowerCase()}.`)}>
              {m}
            </button>
          ))}
        </div>
      </fieldset>

      <h2>Registros de hoy</h2>
      {logs.length === 0 && <p className="empty">Todavía no hay registros hoy.</p>}
      <ul className="log-list">
        {logs.map((l) => (
          <li key={l.id}>
            <strong>{formatTime(l.createdAt)}</strong> {LOG_LABEL[l.type ?? 'NOTE']}: {l.note ?? l.value}
            {l.recordedBy ? ` (${l.recordedBy})` : ''}
          </li>
        ))}
      </ul>
      <p className="hoy-foot">Horas en {TZ}.</p>
    </section>
  );
}
