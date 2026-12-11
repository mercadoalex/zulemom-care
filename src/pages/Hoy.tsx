import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
import Icon, { type IconName } from '../components/Icon';
import { bpLimits, bpToday, classifyBp, type VitalIn } from '../../amplify/functions/shared/vitals';
import { POSITIONS, dayCare, duration, postureStatus, repositionHours, type BedCareIn } from '../../amplify/functions/shared/bedcare';
import { ML, ML_DEFAULT, LIQUID_GOAL_ML } from '../../amplify/functions/shared/insights';
import { MEAL_RATINGS, MOODS, PAIN_INTENSITIES, PAIN_LOCATIONS, logAdvice, logAlert, logLabel, painSeverity, type QuickLogFields } from '../../amplify/functions/shared/quicklog';

type Dose = { id: string; medicationId: string; scheduledAt: string; status?: string | null; recordedBy?: string | null; recordedAt?: string | null; snoozeCount?: number | null };
type Med = { id: string; name: string; dose?: string | null };
type Tv = { id: string; phrase: string; description?: string | null; scheduledTime?: string | null; daysOfWeek?: (number | null)[] | null; active?: boolean | null };
type Log = Omit<QuickLogFields, 'type'> & { id: string; type?: string | null; recordedBy?: string | null; recordedAt?: string | null; createdAt: string };

type Tab = 'programa' | 'cuidados' | 'presion' | 'compania' | 'registrar' | 'bitacora';
const TABS: [Tab, string, IconName][] = [
  ['programa', 'Programa', 'calendar'],
  ['cuidados', 'Cuidados en cama', 'rotate'],
  ['presion', 'Presión y peso', 'heart'],
  ['compania', 'Compañía', 'users'],
  ['registrar', 'Registrar', 'plus'],
  ['bitacora', 'Bitácora', 'list'],
];
type NowItem = { key: string; icon: IconName; what: string; when: string; late: boolean; order: number; actions: ReactNode };
const posLabel = (k?: string | null) => (POSITIONS.find(([x]) => x === k)?.[1] ?? '').toLowerCase();

const DOSE_STATUS: Record<string, string> = { PENDING: 'Pendiente', TAKEN: 'Tomada', REFUSED: 'Rechazada', MISSED: 'No se registró' };

/**
 * /hoy como tablero. Arriba, "Ahora toca": solo lo pendiente en este momento (tomas, cambio de postura, presión, cuidados
 * diarios olvidados), con su acción directa. Luego un mosaico de resumen por tema; cada mosaico abre su detalle en las
 * pestañas de abajo, donde viven los formularios completos. Horas en America/Mexico_City.
 */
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
  const [vitals, setVitals] = useState<VitalIn[]>([]);
  const [bedcare, setBedcare] = useState<BedCareIn[]>([]);
  const [tab, setTab] = useState<Tab>('programa');
  /** Cambia después de registrar desde "Ahora toca": los paneles de detalle se vuelven a montar y releen sus datos. */
  const [rev, setRev] = useState(0);
  const tabsRef = useRef<HTMLDivElement | null>(null);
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
    const since24 = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const [d, m, t, l, cm, v, b] = await Promise.all([
      client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({ elderId: elder.id, scheduledAt: { between: [start.toISOString(), end.toISOString()] } }),
      client.models.Medication.listMedicationByElderId({ elderId: elder.id }),
      client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }),
      client.models.CareLog.listCareLogByElderId({ elderId: elder.id }, { filter: { createdAt: { ge: start.toISOString() } } }),
      client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }),
      client.models.VitalReading.listVitalReadingByElderIdAndMeasuredAt({ elderId: elder.id, measuredAt: { ge: start.toISOString() } }),
      client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: { ge: since24 } }),
    ]);
    setVitals(v.data as VitalIn[]);
    setBedcare(b.data as BedCareIn[]);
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

  const savePosture = (position: string) =>
    run(async () => {
      const at = new Date().toISOString();
      const res = await client.models.BedCareEvent.create({ ...membersOf(elder!), kind: 'POSTURA', position, doneAt: at, recordedBy: recorder, recordedAt: at });
      setRev((r) => r + 1);
      return res;
    }, `Anotado: ${posLabel(position)}. Próximo cambio en ${repositionHours(elder)} horas.`);

  const openTab = (t: Tab) => {
    setTab(t);
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const panelSaved = () => void load();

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
  const ymd = mxNow(now).ymd;
  const hours = repositionHours(elder);
  const posture = postureStatus(bedcare, now, hours);
  const bp = bpToday(vitals, now);
  const care = dayCare(bedcare, ymd, now);
  const limits = bpLimits(elder);

  // --- "Ahora toca"
  const nowItems: NowItem[] = [];
  for (const item of timeline) {
    if (item.kind !== 'dose') continue;
    const dose = doseById.get(item.id);
    if (!dose || dose.status !== 'PENDING') continue;
    const st = itemStatus(item, dose.status, now);
    if (st.key !== 'yellow' && st.key !== 'red') continue;
    const late = st.key === 'red';
    const mins = Math.round((now.getTime() - new Date(item.startIso).getTime()) / 60_000);
    nowItems.push({
      key: dose.id,
      icon: 'pill',
      what: `${item.title}${item.detail ? ` ${item.detail}` : ''}`,
      when: late ? `Atrasada ${duration(mins)} · era a las ${hhmm(new Date(item.startIso))}` : mins > 0 ? `Toca ahora · ${hhmm(new Date(item.startIso))}` : `A las ${hhmm(new Date(item.startIso))}`,
      late,
      order: 1,
      actions: (
        <>
          <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void markDose(dose, 'TAKEN')}>
            <Icon name="check" /> Tomada
          </button>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={busy} onClick={() => void markDose(dose, 'REFUSED')}>
            No quiso
          </button>
        </>
      ),
    });
  }
  if (posture.state === 'TOCA' || posture.state === 'ATRASADO' || posture.state === 'SIN_REGISTRO') {
    nowItems.push({
      key: 'postura',
      icon: 'rotate',
      what: `Cambio de postura: ${posLabel(posture.next)}`,
      when: posture.state === 'ATRASADO' ? `Atrasado ${duration(posture.lateMin)} · cada ${hours} horas` : posture.state === 'TOCA' ? `Toca ahora · cada ${hours} horas` : 'Todavía no hay cambios registrados hoy',
      late: posture.state === 'ATRASADO',
      order: 0,
      actions: (
        <>
          <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void savePosture(posture.next)}>
            <Icon name="check" /> Listo: {posLabel(posture.next)}
          </button>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={busy} onClick={() => openTab('cuidados')}>
            Otra postura
          </button>
        </>
      ),
    });
  }
  if (bp.state !== 'DONE') {
    nowItems.push({
      key: 'presion',
      icon: 'heart',
      what: 'Tomar la presión de hoy',
      when: bp.state === 'MISSED' ? 'Olvidada: tocaba antes de las 12:00' : 'Antes de las 12:00',
      late: bp.state === 'MISSED',
      order: 2,
      actions: (
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => openTab('presion')}>
          Anotar presión
        </button>
      ),
    });
  }
  if (care.dailyDue && care.skinChecks === 0)
    nowItems.push({ key: 'piel', icon: 'bed', what: 'Revisar la piel y las sábanas', when: 'Olvidado: es una vez al día', late: true, order: 3, actions: <button type="button" className="ui-btn ui-btn-secondary" onClick={() => openTab('cuidados')}>Revisar</button> });
  if (care.dailyDue && care.mobility === 0)
    nowItems.push({ key: 'movilizacion', icon: 'users', what: 'Movilización suave', when: 'Olvidado: es una vez al día', late: true, order: 4, actions: <button type="button" className="ui-btn ui-btn-secondary" onClick={() => openTab('cuidados')}>Anotar</button> });
  nowItems.sort((a, b) => Number(b.late) - Number(a.late) || a.order - b.order);

  // Lo siguiente, para cuando no hay nada pendiente.
  const nextDose = timeline.find((it) => it.kind === 'dose' && doseById.get(it.id)?.status === 'PENDING' && new Date(it.startIso) > now);
  const nextText = [
    nextDose && `${nextDose.title} a las ${hhmm(new Date(nextDose.startIso))}`,
    posture.dueAt && posture.state === 'AL_DIA' && `cambio de postura a las ${hhmm(posture.dueAt)}`,
  ].filter(Boolean).join(' · ');

  // --- Resumen del día
  const taken = doses.filter((d) => d.status === 'TAKEN').length;
  const bad = doses.filter((d) => d.status === 'REFUSED' || d.status === 'MISSED').length;
  const meals = logs.filter((l) => l.type === 'MEAL');
  const lastMeal = meals[0];
  const ml = logs.filter((l) => l.type === 'LIQUID' || l.type === 'WATER').reduce((n, l) => n + (ML[l.amount ?? ''] ?? ML_DEFAULT), 0);
  const lastMood = logs.find((l) => l.type === 'MOOD');
  const bpTone = bp.reading?.systolic != null && bp.reading?.diastolic != null ? classifyBp(bp.reading.systolic, bp.reading.diastolic, limits) : undefined;
  const tiles: { tab: Tab; icon: IconName; label: string; value: string; sub: string; tone: 'ok' | 'warn' | 'bad' | '' }[] = [
    { tab: 'programa', icon: 'pill', label: 'Medicinas', value: `${taken} de ${doses.length}`, sub: bad ? `${bad} sin tomar` : pending.length ? `${pending.length} ${pending.length === 1 ? 'pendiente' : 'pendientes'}` : doses.length ? 'Todas tomadas' : 'Sin tomas hoy', tone: bad ? 'bad' : nowItems.some((n) => n.icon === 'pill' && n.late) ? 'warn' : doses.length && !pending.length ? 'ok' : '' },
    { tab: 'presion', icon: 'heart', label: 'Presión', value: bp.reading ? `${bp.reading.systolic}/${bp.reading.diastolic}` : bp.state === 'MISSED' ? 'Olvidada' : 'Pendiente', sub: bpTone ? bpTone.label : 'Una vez al día', tone: bp.state === 'MISSED' || bpTone?.tone === 'red' ? 'bad' : bp.reading ? 'ok' : 'warn' },
    { tab: 'cuidados', icon: 'rotate', label: 'Postura', value: `${care.postureChanges} ${care.postureChanges === 1 ? 'cambio' : 'cambios'}`, sub: posture.state === 'ATRASADO' ? `Atrasado ${duration(posture.lateMin)}` : posture.dueAt && posture.state === 'AL_DIA' ? `Próximo ${hhmm(posture.dueAt)}` : posture.state === 'NOCHE' ? 'Noche' : 'Toca ahora', tone: posture.state === 'ATRASADO' ? 'bad' : posture.state === 'AL_DIA' ? 'ok' : 'warn' },
    { tab: 'registrar', icon: 'meal', label: 'Comida', value: `${meals.length} ${meals.length === 1 ? 'comida' : 'comidas'}`, sub: lastMeal ? `Última: ${(MEAL_RATINGS.find(([k]) => k === lastMeal.rating)?.[1] ?? 'anotada').toLowerCase()}` : 'Sin anotar', tone: meals.length ? 'ok' : '' },
    { tab: 'registrar', icon: 'drop', label: 'Líquidos', value: `~${(ml / 1000).toFixed(1)} L`, sub: `Meta ${LIQUID_GOAL_ML / 1000} L`, tone: ml >= LIQUID_GOAL_ML ? 'ok' : mxNow(now).minutes >= 18 * 60 && ml < 1000 ? 'warn' : '' },
    { tab: 'compania', icon: 'smile', label: 'Ánimo', value: lastMood ? (MOODS.find(([k]) => k === lastMood.moodValue)?.[1] ?? 'Anotado').replace(' (explica)', '') : '—', sub: care.company.length ? `${care.company.length} ${care.company.length === 1 ? 'rato' : 'ratos'} de compañía` : 'Sin compañía anotada', tone: lastMood?.moodValue === 'DOLOR' || lastMood?.moodValue === 'TRISTE' ? 'warn' : care.company.length ? 'ok' : '' },
  ];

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
              <Icon name="tablet" size={20} /> {item.title}
            </p>
          )}
        </div>
      </li>
    );
  };

  const panel = (t: Tab, content: ReactNode) => (
    <div role="tabpanel" id={`panel-${t}`} aria-labelledby={`tab-${t}`} hidden={tab !== t} className="tabpanel">
      {tab === t && content}
    </div>
  );

  return (
    <section className="hoy today" aria-labelledby="t-hoy">
      <header className="today-head">
        <div>
          {/* La fecha se calcula en America/Mexico_City (longDate), no en la zona del navegador. */}
          <p className="today-eyebrow">
            {longDate(now)}
            {elder && elderAge(elder) !== undefined && ` · ${elderAge(elder)} años`}
          </p>
          <h1 id="t-hoy">Hoy con {eName}</h1>
        </div>
        <div className="today-person">
          {elders.length > 1 && (
            <label>
              <span className="sr-only">Persona</span>
              <select value={elder?.id ?? ''} onChange={(e) => setElderId(e.target.value)}>
                {elders.map((e) => (
                  <option key={e.id} value={e.id}>{elderName(e)}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </header>
      <p className="today-status" role="status" aria-live="polite">{status}</p>

      <section className="now" aria-labelledby="t-now">
        <h2 id="t-now" className="now-title">
          <Icon name="clock" /> Ahora toca {nowItems.length > 0 && <span className="count">{nowItems.length}</span>}
        </h2>
        {nowItems.length === 0 ? (
          <>
            <p className="now-clear"><Icon name="checkCircle" size={32} /> Todo al día. Buen trabajo.</p>
            {nextText && <p className="now-next">Lo siguiente: {nextText}.</p>}
          </>
        ) : (
          <ul className="now-list">
            {nowItems.map((n) => (
              <li key={n.key} className={`now-item${n.late ? ' is-late' : ''}`}>
                <span className="now-ico"><Icon name={n.late ? 'alert' : n.icon} /></span>
                <div className="now-text">
                  <p className="now-what">{n.what}</p>
                  <p className="now-when">{n.when}</p>
                </div>
                <div className="now-actions">{n.actions}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <h2 className="sr-only">Resumen del día</h2>
      <ul className="tiles">
        {tiles.map((t) => (
          <li key={t.label}>
            <button type="button" className={`tile${t.tone ? ` is-${t.tone}` : ''}`} aria-current={tab === t.tab} onClick={() => openTab(t.tab)}>
              <span className="tile-label"><Icon name={t.icon} size={20} /> {t.label}</span>
              <span className="tile-value">{t.value}</span>
              <span className="tile-sub">{t.sub}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="tabs" ref={tabsRef}>
        <div role="tablist" aria-label="Detalle del día" className="tablist">
          {TABS.map(([t, label, icon]) => (
            <button key={t} type="button" role="tab" id={`tab-${t}`} aria-controls={`panel-${t}`} aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} className="tab" onClick={() => setTab(t)}
              onKeyDown={(e) => {
                const i = TABS.findIndex(([x]) => x === t);
                const next = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i - 1 + TABS.length) % TABS.length] : null;
                if (next) {
                  e.preventDefault();
                  setTab(next[0]);
                  document.getElementById(`tab-${next[0]}`)?.focus();
                }
              }}>
              <Icon name={icon} size={20} /> {label}
            </button>
          ))}
        </div>

        {panel('programa', (
          <>
            {timeline.length === 0 && <p className="empty">No hay tomas programadas para hoy.</p>}
            {timeline.length > 0 && (
              <ol className="tl">
                {timeline.slice(0, markerIndex).map(renderItem)}
                <li className="tl-now" role="separator" aria-label={nowLabel(now)}>
                  <p className="tl-time tl-now-time" aria-hidden="true">{hhmm(now)}</p>
                  <div className="tl-now-line" aria-hidden="true">
                    <span className="tl-now-label">{nowLabel(now)}</span>
                  </div>
                </li>
                {timeline.slice(markerIndex).map(renderItem)}
              </ol>
            )}
          </>
        ))}
        {panel('cuidados', elder && <BedCare key={`bed-${elder.id}-${rev}`} elder={elder} recorder={recorder} names={names} disabled={busy} onSaved={panelSaved} />)}
        {panel('presion', elder && <Vitals key={`vitals-${elder.id}-${rev}`} elder={elder} recorder={recorder} names={names} disabled={busy} onSaved={panelSaved} />)}
        {panel('compania', elder && <Company key={`company-${elder.id}-${rev}`} elder={elder} recorder={recorder} names={names} disabled={busy} onSaved={panelSaved} />)}
        {panel('registrar', (
          <>
            <QuickLog disabled={busy || !elder} onSave={saveQuick} />
            {/* Copia visible junto al registro; el lector de pantalla ya lo anunció arriba. */}
            {status && <p className="hoy-status quick-result" aria-hidden="true">{status}</p>}
          </>
        ))}
        {panel('bitacora', (
          <>
            {logs.length === 0 && <p className="empty">Todavía no hay registros hoy.</p>}
            <ul className="log-list">
              {logs.map((l) => (
                <li key={l.id}>
                  <strong>{formatTime(l.createdAt)}</strong> {logLabel({ ...l, type: (l.type ?? 'NOTE') as QuickLogFields['type'] })}
                  {l.recordedBy ? ` · ${attributionLabel(l.recordedBy, l.recordedAt ?? l.createdAt, names, eName)}` : ''}
                </li>
              ))}
            </ul>
          </>
        ))}
      </div>
      <p className="today-foot">Horas en {TZ}.</p>
    </section>
  );
}
