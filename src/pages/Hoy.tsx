import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { mxDayBounds, mxNow } from '../../amplify/functions/shared/time';
import { attributionLabel, canUndo } from '../lib/attribution';
import { getClient } from '../lib/client';
import { useSession } from '../lib/session';
import { formatTime, hhmm, longDate, TZ } from '../lib/time';
import { doseToItem, itemStatus, nowIndex, nowLabel, sortTimeline, tvToItem, type TimelineItem } from '../lib/timeline';
import { snoozeLabel } from '../../amplify/functions/shared/dose-confirm';
import { elderAge, elderName, membersOf } from '../lib/types';
import { useElder } from '../lib/useElder';
import QuickLog from '../components/QuickLog';
import Vitals from '../components/Vitals';
import BedCare from '../components/BedCare';
import Company from '../components/Company';
import { PAIN_INTENSITIES, PAIN_LOCATIONS, logAdvice, logAlert, logLabel, painSeverity, type QuickLogFields } from '../../amplify/functions/shared/quicklog';

type Dose = { id: string; medicationId: string; scheduledAt: string; status?: string | null; recordedBy?: string | null; recordedAt?: string | null; snoozeCount?: number | null };
type Med = { id: string; name: string; dose?: string | null };
type Tv = { id: string; phrase: string; description?: string | null; scheduledTime?: string | null; daysOfWeek?: (number | null)[] | null; active?: boolean | null };
type Log = Omit<QuickLogFields, 'type'> & { id: string; type?: string | null; recordedBy?: string | null; recordedAt?: string | null; createdAt: string };

const DOSE_STATUS: Record<string, string> = { PENDING: 'Pendiente', TAKEN: 'Tomada', REFUSED: 'Rechazada', MISSED: 'No se registró' };

/** Caregiver mode: today's doses with big buttons, quick logs and today's log list. Light theme. */
export default function Hoy() {
  const client = getClient();
  const { displayName, sub } = useSession();
  const { elders, elder, setElderId, loaded } = useElder();
  const [doses, setDoses] = useState<Dose[]>([]);
  const [meds, setMeds] = useState<Map<string, Med>>(new Map());
  const [tvs, setTvs] = useState<Tv[]>([]);
  const [team, setTeam] = useState<Map<string, { name: string; sub?: string | null }>>(new Map());
  const [logs, setLogs] = useState<Log[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const nowRef = useRef<HTMLLIElement | null>(null);
  const scrolledRef = useRef(false);
  const who = displayName ?? 'Cuidador/a';
  // Quien está conectado, como CareMember (por su sub de Cognito). Sin miembro ligado se guarda el nombre.
  const myId = sub ? [...team].find(([, m]) => m.sub === sub)?.[0] : undefined;
  const recorder = myId ?? who;
  const names = useMemo(() => new Map([...team].map(([id, m]) => [id, m.name])), [team]);
  const eName = elder ? elderName(elder) : 'la persona';

  const load = useCallback(async () => {
    if (!elder) return;
    // "Today" is the day in America/Mexico_City; the data is stored in UTC.
    const { start, end } = mxDayBounds(mxNow().ymd);
    const [d, m, t, l, cm] = await Promise.all([
      client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({ elderId: elder.id, scheduledAt: { between: [start.toISOString(), end.toISOString()] } }),
      client.models.Medication.listMedicationByElderId({ elderId: elder.id }),
      client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }),
      client.models.CareLog.listCareLogByElderId({ elderId: elder.id }, { filter: { createdAt: { ge: start.toISOString() } } }),
      client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }),
    ]);
    setDoses([...d.data].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)));
    setMeds(new Map(m.data.map((x) => [x.id, x])));
    setTvs([...t.data]);
    setTeam(new Map(cm.data.map((x) => [x.id, { name: x.displayName, sub: x.cognitoSub }])));
    setLogs([...l.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, [client, elder]);

  useEffect(() => {
    void load();
  }, [load]);

  // La línea de "ahora" se recalcula cada minuto (30 s de margen para no perderse un minuto por desfase).
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Timeline de hoy: tomas + programas de TV, orden cronológico (CDMX). La lógica vive en lib/timeline.ts.
  const timeline = useMemo(() => {
    const today = mxNow();
    return sortTimeline([
      ...doses.map((d) => doseToItem(d, meds.get(d.medicationId))),
      ...tvs.map((t) => tvToItem(t, today.ymd, today.weekday)).filter((x): x is TimelineItem => x !== null),
    ]);
  }, [doses, meds, tvs]);

  const markerIndex = nowIndex(timeline, now);

  // Al entrar, la línea de "ahora" queda visible sin que el cuidador tenga que buscarla.
  useEffect(() => {
    if (!scrolledRef.current && nowRef.current) {
      nowRef.current.scrollIntoView({ block: 'center' });
      scrolledRef.current = true;
    }
  }, [markerIndex]);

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
      const res = await client.models.DoseEvent.update({ id: dose.id, status: value, recordedBy: recorder, recordedAt: new Date().toISOString() });
      // Same rule as the voice assistant: a refused dose needs a family decision.
      if (value === 'REFUSED' && !res.errors?.length && elder) {
        await client.models.Alert.create({ ...membersOf(elder), severity: 'DECISION', reason: `${elderName(elder)} no quiso tomar ${name} (registró ${who}).`, resolved: false });
      }
      return res;
    }, value === 'TAKEN' ? `Anotado: tomó ${name}.` : `Anotado: no quiso tomar ${name}. Se avisó a la familia.`);
  };

  const undoDose = (dose: Dose) =>
    run(() => client.models.DoseEvent.update({ id: dose.id, status: 'PENDING', recordedBy: null, recordedAt: null }), 'Registro deshecho: la toma vuelve a pendiente.');

  const saveQuick = (f: QuickLogFields) =>
    run(async () => {
      const res = await client.models.CareLog.create({ ...membersOf(elder!), ...f, type: f.type as 'MEAL', recordedBy: recorder, recordedAt: new Date().toISOString() } as never);
      // Same rule as the voice assistant: chest pain or "Mucho" is urgent; any other pain needs a family decision.
      if (f.moodValue === 'DOLOR' && !res.errors?.length && elder) {
        const where = PAIN_LOCATIONS.find(([k]) => k === f.painLocation)?.[1].toLowerCase() ?? 'una zona';
        const how = f.painIntensity ? ` (${PAIN_INTENSITIES.find(([k]) => k === f.painIntensity)?.[1].toLowerCase()})` : '';
        await client.models.Alert.create({
          ...membersOf(elder),
          severity: painSeverity({ location: f.painLocation, intensity: f.painIntensity, text: f.text }),
          reason: `${eName} tiene dolor en ${where}${how}${f.text ? `: ${f.text}` : ''} (registró ${who}).`,
          resolved: false,
        });
      }
      // Baño y señales (shared/quicklog.ts logAlert): evacuación negra o con sangre, ardor, confusión, fiebre, falta de aire.
      const extra = !res.errors?.length && elder ? logAlert(eName, f) : null;
      if (extra) await client.models.Alert.create({ ...membersOf(elder!), severity: extra.severity, reason: `${extra.reason.replace(/\.$/, '')} (registró ${who}).`, resolved: false });
      return res;
    }, logAdvice(f) ?? (f.moodValue === 'DOLOR' || logAlert(eName, f) ? 'Anotado. Se avisó a la familia.' : 'Anotado.'));

  if (loaded && !elder) {
    return (
      <section className="hoy" aria-labelledby="t-hoy">
        <h1 id="t-hoy">Hoy</h1>
        <p className="empty">Todavía no hay una persona registrada. La familia la registra en <Link to="/configuracion">Configuración</Link>.</p>
      </section>
    );
  }

  const pending = doses.filter((d) => d.status === 'PENDING');
  const doseById = new Map(doses.map((d) => [d.id, d]));

  const renderItem = (item: TimelineItem) => {
    const dose = item.kind === 'dose' ? doseById.get(item.id) : undefined;
    const st = itemStatus(item, dose?.status, now);
    return (
      <li key={item.id} className={`tl-item tl-${item.kind} dose st-${st.key}`}>
        <p className="tl-time">{hhmm(new Date(item.startIso))}</p>
        <div className="tl-body">
          <p className="st-badge">
            <span aria-hidden="true">{st.icon}</span> {st.label}
          </p>
          {item.kind === 'dose' && dose ? (
            <>
              <p className="dose-head">
                {item.title} {item.detail ?? ''}
              </p>
              <p className="dose-state">{DOSE_STATUS[dose.status ?? 'PENDING']}</p>
              {snoozeLabel(dose) && <p className="dose-snooze">{snoozeLabel(dose)}</p>}
              {dose.recordedBy && dose.status !== 'PENDING' && (
                <p className="dose-by">{attributionLabel(dose.recordedBy, dose.recordedAt, names, eName)}</p>
              )}
              {canUndo(dose, myId, now) && (
                <button type="button" className="btn" disabled={busy} onClick={() => void undoDose(dose)}>
                  Deshacer
                </button>
              )}
              {dose.status === 'PENDING' && (
                <div className="dose-actions">
                  <button type="button" className="big-btn" disabled={busy} onClick={() => void markDose(dose, 'TAKEN')}>
                    Tomada
                  </button>
                  <button type="button" className="big-btn big-btn-alt" disabled={busy} onClick={() => void markDose(dose, 'REFUSED')}>
                    Rechazada
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="dose-head">
              <span aria-hidden="true">📺 </span>
              {item.title}
            </p>
          )}
        </div>
      </li>
    );
  };

  return (
    <section className="hoy" aria-labelledby="t-hoy">
      <h1 id="t-hoy">Bitácora de {elder ? elderName(elder) : who}</h1>
      {/* La fecha se calcula en America/Mexico_City (longDate), no en la zona del navegador. */}
      <p className="hoy-date">{longDate(now)}</p>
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
      {elder && elderAge(elder) !== undefined && <p className="hoy-age">{elderName(elder)}, {elderAge(elder)} años</p>}
      <p className="hoy-status" role="status" aria-live="polite">{status}</p>

      <h2>Programa de hoy</h2>
      {timeline.length === 0 && <p className="empty">No hay tomas programadas para hoy.</p>}
      {timeline.length > 0 && (
        <ol className="tl">
          {timeline.slice(0, markerIndex).map(renderItem)}
          <li ref={nowRef} className="tl-now" role="separator" aria-label={nowLabel(now)}>
            <p className="tl-time tl-now-time" aria-hidden="true">{hhmm(now)}</p>
            <div className="tl-now-line" aria-hidden="true">
              <span className="tl-now-label">{nowLabel(now)}</span>
            </div>
          </li>
          {timeline.slice(markerIndex).map(renderItem)}
        </ol>
      )}
      {pending.length > 0 && <p>{pending.length === 1 ? 'Queda 1 toma pendiente.' : `Quedan ${pending.length} tomas pendientes.`}</p>}

      <h2>Cuidados en cama</h2>
      {elder && <BedCare key={`bed-${elder.id}`} elder={elder} recorder={recorder} names={names} disabled={busy} />}

      <h2>Presión y peso</h2>
      {elder && <Vitals key={`vitals-${elder.id}`} elder={elder} recorder={recorder} names={names} disabled={busy} />}

      <h2>Compañía y ánimo</h2>
      {elder && <Company key={`company-${elder.id}`} elder={elder} recorder={recorder} names={names} disabled={busy} />}

      <h2>Registro rápido</h2>
      <QuickLog disabled={busy || !elder} onSave={saveQuick} />
      {/* Copia visible junto al registro (el aviso de arriba queda fuera de la pantalla); el lector de pantalla ya lo anunció. */}
      {status && <p className="hoy-status quick-result" aria-hidden="true">{status}</p>}

      <h2>Registros de hoy</h2>
      {logs.length === 0 && <p className="empty">Todavía no hay registros hoy.</p>}
      <ul className="log-list">
        {logs.map((l) => (
          <li key={l.id}>
            <strong>{formatTime(l.createdAt)}</strong> {logLabel({ ...l, type: (l.type ?? 'NOTE') as QuickLogFields['type'] })}
            {l.recordedBy ? ` · ${attributionLabel(l.recordedBy, l.recordedAt ?? l.createdAt, names, eName)}` : ''}
          </li>
        ))}
      </ul>
      <p className="hoy-foot">Horas en {TZ}.</p>
    </section>
  );
}
