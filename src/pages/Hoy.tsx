import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { mxDayBounds, mxNow } from '../../amplify/functions/shared/time';
import { attributionLabel, canUndo } from '../lib/attribution';
import { getClient } from '../lib/client';
import { useSession } from '../lib/session';
import { formatTime, hhmm, TZ } from '../lib/time';
import { doseToItem, itemStatus, nowIndex, nowLabel, sortTimeline, tvToItem, type TimelineItem } from '../lib/timeline';
import { snoozeLabel } from '../../amplify/functions/shared/dose-confirm';
import { elderAge, elderName, membersOf } from '../lib/types';
import { useElder } from '../lib/useElder';
import { useMedicationPhotos } from '../lib/useMedicationPhotos';
import { label, longDateIn, useT } from '../lib/i18n';
import QuickLog from '../components/QuickLog';
import Vitals from '../components/Vitals';
import BedCare from '../components/BedCare';
import Hygiene from '../components/Hygiene';
import Company from '../components/Company';
import Icon, { type IconName } from '../components/Icon';
import { bpLimits, bpToday, classifyBp, type VitalIn } from '../../amplify/functions/shared/vitals';
import { POSITIONS, dayCare, duration, postureStatus, repositionHours, type BedCareIn } from '../../amplify/functions/shared/bedcare';
import { bathEveryDays, dayHygiene, daysSince, diaperHours, diaperStatus, lastTask } from '../../amplify/functions/shared/hygiene';
import { dayCoverage, nextDays, type CoverageIn } from '../../amplify/functions/shared/coverage';
import { compartmentFor, compartmentLabel, COMPARTMENTS, DAY_COLORS } from '../../amplify/functions/shared/pastillero';
import { hhmmMx } from '../../amplify/functions/shared/time';
import ElderAvatar from '../components/ElderAvatar';
import { useElderPhoto } from '../lib/useElderPhoto';
import { ML, ML_DEFAULT, LIQUID_GOAL_ML } from '../../amplify/functions/shared/insights';
import { MEAL_RATINGS, MOODS, PAIN_INTENSITIES, PAIN_LOCATIONS, logAdvice, logAlert, logLabel, painSeverity, type QuickLogFields } from '../../amplify/functions/shared/quicklog';

type Dose = { id: string; medicationId: string; scheduledAt: string; status?: string | null; recordedBy?: string | null; recordedAt?: string | null; snoozeCount?: number | null };
type Med = { id: string; name: string; dose?: string | null; schedule?: (string | null)[] | null; compartments?: (string | null)[] | null };
type Tv = { id: string; phrase: string; description?: string | null; scheduledTime?: string | null; daysOfWeek?: (number | null)[] | null; active?: boolean | null };
type Log = Omit<QuickLogFields, 'type'> & { id: string; type?: string | null; recordedBy?: string | null; recordedAt?: string | null; createdAt: string };

type Tab = 'programa' | 'cuidados' | 'aseo' | 'presion' | 'compania' | 'registrar' | 'bitacora';
const TABS: [Tab, string, string, IconName][] = [
  ['programa', 'Programa', 'Schedule', 'calendar'],
  ['cuidados', 'Cuidados en cama', 'Bed care', 'rotate'],
  ['aseo', 'Aseo', 'Hygiene', 'clean'],
  ['presion', 'Presión y peso', 'Blood pressure & weight', 'heart'],
  ['compania', 'Compañía', 'Company', 'users'],
  ['registrar', 'Registrar', 'Log', 'plus'],
  ['bitacora', 'Bitácora', 'Activity', 'list'],
];
/** `box`: con pastillero, la cajita y el compartimento de la toma. */
type NowItem = { key: string; icon: IconName; what: string; when: string; box?: ReactNode; photo?: string; late: boolean; order: number; actions: ReactNode };

const DOSE_STATUS: Record<string, [string, string]> = { PENDING: ['Pendiente', 'Pending'], TAKEN: ['Tomada', 'Taken'], REFUSED: ['Rechazada', 'Refused'], MISSED: ['No se registró', 'Not logged'] };

/**
 * /hoy como tablero. Arriba, "Ahora toca": solo lo pendiente en este momento (tomas, cambio de postura, presión, cuidados
 * diarios olvidados), con su acción directa. Luego un mosaico de resumen por tema; cada mosaico abre su detalle en las
 * pestañas de abajo, donde viven los formularios completos. Horas en America/Mexico_City.
 */
export default function Hoy() {
  const client = getClient();
  const { displayName, sub } = useSession();
  const { elders, elder, setElderId, loaded } = useElder();
  const { t, l, lang } = useT();
  const [doses, setDoses] = useState<Dose[]>([]);
  const { photos: medPhotos } = useMedicationPhotos(elder?.id);
  const [meds, setMeds] = useState<Map<string, Med>>(new Map());
  const [tvs, setTvs] = useState<Tv[]>([]);
  const [team, setTeam] = useState<Map<string, { name: string; sub?: string | null }>>(new Map());
  const [logs, setLogs] = useState<Log[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [vitals, setVitals] = useState<VitalIn[]>([]);
  const [bedcare, setBedcare] = useState<BedCareIn[]>([]);
  // Aseo de 14 días: el baño, el cabello y las uñas no son diarios (shared/hygiene.ts).
  const [aseo, setAseo] = useState<BedCareIn[]>([]);
  // Plan de respaldo: hoy y mañana (shared/coverage.ts).
  const [coverage, setCoverage] = useState<CoverageIn[]>([]);
  const [tab, setTab] = useState<Tab>('programa');
  /** Cambia después de registrar desde "Ahora toca": los paneles de detalle se vuelven a montar y releen sus datos. */
  const [rev, setRev] = useState(0);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const who = displayName ?? t('Cuidador/a', 'Caregiver');
  // Quien está conectado, como CareMember (por su sub de Cognito). Sin miembro ligado se guarda el nombre.
  const myId = sub ? [...team].find(([, m]) => m.sub === sub)?.[0] : undefined;
  const recorder = myId ?? who;
  const names = useMemo(() => new Map([...team].map(([id, m]) => [id, m.name])), [team]);
  const eName = elder ? elderName(elder) : t('la persona', 'the person');
  const elderPhoto = useElderPhoto(elder?.id);

  const load = useCallback(async () => {
    if (!elder) return;
    // "Today" is the day in America/Mexico_City; the data is stored in UTC.
    const { start, end } = mxDayBounds(mxNow().ymd);
    const since24 = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const aseoSince = new Date(Date.now() - 14 * 86_400_000).toISOString();
    const [today, tomorrow] = nextDays(new Date(), 2);
    const [d, m, t, l, cm, v, b, a, cv] = await Promise.all([
      client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({ elderId: elder.id, scheduledAt: { between: [start.toISOString(), end.toISOString()] } }),
      client.models.Medication.listMedicationByElderId({ elderId: elder.id }),
      client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }),
      client.models.CareLog.listCareLogByElderId({ elderId: elder.id }, { filter: { createdAt: { ge: start.toISOString() } } }),
      client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }),
      client.models.VitalReading.listVitalReadingByElderIdAndMeasuredAt({ elderId: elder.id, measuredAt: { ge: start.toISOString() } }),
      client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: { ge: since24 } }),
      client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: { ge: aseoSince } }, { filter: { kind: { eq: 'ASEO' } }, limit: 1000 }),
      client.models.CareCoverage.listCareCoverageByElderIdAndDate({ elderId: elder.id, date: { between: [today, tomorrow] } }),
    ]);
    setCoverage(cv.data as CoverageIn[]);
    setVitals(v.data as VitalIn[]);
    setBedcare(b.data as BedCareIn[]);
    setAseo(a.data as BedCareIn[]);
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

  async function run(work: () => Promise<{ errors?: readonly { message: string }[] | null; notice?: string }>, done: string) {
    setBusy(true);
    try {
      const res = await work();
      setStatus(res.errors?.length ? `${t('No se pudo guardar', 'Could not save')}: ${res.errors[0].message}` : (res.notice ?? done));
      await load();
    } finally {
      setBusy(false);
    }
  }

  const markDose = (dose: Dose, value: 'TAKEN' | 'REFUSED') => {
    const name = meds.get(dose.medicationId)?.name ?? t('la medicina', 'the medication');
    return run(async () => {
      // Otro dispositivo pudo registrarla hace un momento: no se pisa su registro.
      const current = (await client.models.DoseEvent.get({ id: dose.id })).data;
      if (current && current.status !== 'PENDING') {
        return { notice: t(`Esta toma ya estaba registrada${current.recordedBy ? ` por ${current.recordedBy}` : ''}. Se actualizó la lista.`, `This dose was already logged${current.recordedBy ? ` by ${current.recordedBy}` : ''}. The list was refreshed.`) };
      }
      const res = await client.models.DoseEvent.update({ id: dose.id, status: value, recordedBy: recorder, recordedAt: new Date().toISOString() });
      // Same rule as the voice assistant: a refused dose needs a family decision.
      if (value === 'REFUSED' && !res.errors?.length && elder) {
        await client.models.Alert.create({ ...membersOf(elder), severity: 'DECISION', reason: `${elderName(elder)} no quiso tomar ${name} (registró ${who}).`, resolved: false });
      }
      return res;
    }, value === 'TAKEN' ? t(`Anotado: tomó ${name}.`, `Logged: took ${name}.`) : t(`Anotado: no quiso tomar ${name}. Se avisó a la familia.`, `Logged: refused ${name}. The family was notified.`));
  };

  const undoDose = (dose: Dose) =>
    run(() => client.models.DoseEvent.update({ id: dose.id, status: 'PENDING', recordedBy: null, recordedAt: null }), t('Registro deshecho: la toma vuelve a pendiente.', 'Undone: the dose is pending again.'));

  const posName = (k?: string | null) => (POSITIONS.find(([x]) => x === k)?.[1] ?? '').toLowerCase();
  const savePosture = (position: string) =>
    run(async () => {
      const at = new Date().toISOString();
      const res = await client.models.BedCareEvent.create({ ...membersOf(elder!), kind: 'POSTURA', position, doneAt: at, recordedBy: recorder, recordedAt: at });
      setRev((r) => r + 1);
      return res;
    }, t(`Anotado: ${posName(position)}. Próximo cambio en ${repositionHours(elder)} horas.`, `Logged: ${l(POSITIONS.find(([x]) => x === position)?.[1] ?? '').toLowerCase()}. Next change in ${repositionHours(elder)} hours.`));

  const saveDiaper = () =>
    run(async () => {
      const at = new Date().toISOString();
      const res = await client.models.BedCareEvent.create({ ...membersOf(elder!), kind: 'ASEO', areas: ['PANAL', 'ASEO_INTIMO'], doneAt: at, recordedBy: recorder, recordedAt: at });
      setRev((r) => r + 1);
      return res;
    }, t('Anotado: cambio de pañal y aseo.', 'Logged: diaper change and cleaning.'));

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
    }, (lang === 'es' ? logAdvice(f) : null) ?? (f.moodValue === 'DOLOR' || logAlert(eName, f) ? t('Anotado. Se avisó a la familia.', 'Logged. The family was notified.') : t('Anotado.', 'Logged.')));

  if (loaded && !elder) {
    return (
      <section className="hoy" aria-labelledby="t-hoy">
        <h1 id="t-hoy">{t('Hoy', 'Today')}</h1>
        <p className="empty">
          {t('Todavía no hay una persona registrada. La familia la registra en', 'Nobody has been registered yet. The family adds them in')}{' '}
          <Link to="/configuracion">{t('Configuración', 'Settings')}</Link>.
        </p>
      </section>
    );
  }

  const posLabel = (k?: string | null) => l(POSITIONS.find(([x]) => x === k)?.[1] ?? '').toLowerCase();
  const pending = doses.filter((d) => d.status === 'PENDING');
  const doseById = new Map(doses.map((d) => [d.id, d]));
  const ymd = mxNow(now).ymd;
  const hours = repositionHours(elder);
  const posture = postureStatus(bedcare, now, hours);
  const bp = bpToday(vitals, now);
  const care = dayCare(bedcare, ymd, now);
  const limits = bpLimits(elder);
  // Aseo: el reloj del pañal y lo diario solo cuentan si la familia ya usa el registro de aseo (si no, no se insiste).
  const allCare = [...bedcare.filter((e) => e.kind !== 'ASEO'), ...aseo];
  const usesAseo = aseo.length > 0;
  const usesDiaper = aseo.some((e) => (e.areas ?? []).includes('PANAL'));
  const dHours = diaperHours(elder);
  const diaper = diaperStatus(allCare, now, dHours);
  const hyg = dayHygiene(allCare, ymd, now);
  const lastBath = lastTask(aseo, 'BANO');
  const bathDue = usesAseo && (!lastBath || daysSince(lastBath.doneAt, now) >= bathEveryDays(elder));

  // --- "Ahora toca"
  const nowItems: NowItem[] = [];
  // Con pastillero: "Jueves · cajita azul claro · tarde", con el color de la cajita del día de la toma.
  const pillboxChip = (med: Med | undefined, scheduledAt: string) => {
    if (!med) return undefined;
    const at = new Date(scheduledAt);
    const c = compartmentFor(med, hhmmMx(at));
    if (!c) return <p className="now-box">{t('Fuera del pastillero', 'Not in the pill organizer')}</p>;
    const d = DAY_COLORS[mxNow(at).weekday];
    const label = lang === 'en' ? COMPARTMENTS.find((x) => x.id === c)!.en : compartmentLabel(c);
    return (
      <p className="now-box">
        <span className="pillbox-day" style={{ background: d.bg, color: d.ink }}>{lang === 'en' ? d.en : d.day}</span>{' '}
        {t(`cajita ${d.color} · compartimento de la ${label}`, `${d.colorEn} box · ${label} compartment`)}
      </p>
    );
  };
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
      box: elder?.pillbox ? pillboxChip(meds.get(dose.medicationId), dose.scheduledAt) : undefined,
      photo: medPhotos[dose.medicationId],
      when: late ? t(`Atrasada ${duration(mins)} · era a las ${hhmm(new Date(item.startIso))}`, `${duration(mins)} late · was due at ${hhmm(new Date(item.startIso))}`) : mins > 0 ? t(`Toca ahora · ${hhmm(new Date(item.startIso))}`, `Due now · ${hhmm(new Date(item.startIso))}`) : t(`A las ${hhmm(new Date(item.startIso))}`, `At ${hhmm(new Date(item.startIso))}`),
      late,
      order: 1,
      actions: (
        <>
          <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void markDose(dose, 'TAKEN')}>
            <Icon name="check" /> {t('Tomada', 'Taken')}
          </button>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={busy} onClick={() => void markDose(dose, 'REFUSED')}>
            {t('No quiso', 'Refused')}
          </button>
        </>
      ),
    });
  }
  if (posture.state === 'TOCA' || posture.state === 'ATRASADO' || posture.state === 'SIN_REGISTRO') {
    nowItems.push({
      key: 'postura',
      icon: 'rotate',
      what: t(`Cambio de postura: ${posLabel(posture.next)}`, `Reposition: ${posLabel(posture.next)}`),
      when: posture.state === 'ATRASADO' ? t(`Atrasado ${duration(posture.lateMin)} · cada ${hours} horas`, `${duration(posture.lateMin)} late · every ${hours} hours`) : posture.state === 'TOCA' ? t(`Toca ahora · cada ${hours} horas`, `Due now · every ${hours} hours`) : t('Todavía no hay cambios registrados hoy', 'No changes logged yet today'),
      late: posture.state === 'ATRASADO',
      order: 0,
      actions: (
        <>
          <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void savePosture(posture.next)}>
            <Icon name="check" /> {t('Listo', 'Done')}: {posLabel(posture.next)}
          </button>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={busy} onClick={() => openTab('cuidados')}>
            {t('Otra postura', 'Other position')}
          </button>
        </>
      ),
    });
  }
  if (diaper.state === 'PIDE' || (usesDiaper && (diaper.state === 'TOCA' || diaper.state === 'ATRASADO' || diaper.state === 'SIN_REGISTRO'))) {
    nowItems.push({
      key: 'panal',
      icon: 'clean',
      what: diaper.state === 'PIDE' ? t(`${eName} pide que la cambien`, `${eName} asked to be changed`) : t('Revisar y cambiar el pañal', 'Check and change the diaper'),
      when: diaper.state === 'PIDE' && diaper.request ? t(`Lo pidió a las ${hhmm(new Date(diaper.request.doneAt))}`, `Asked at ${hhmm(new Date(diaper.request.doneAt))}`) : diaper.state === 'ATRASADO' ? t(`Atrasado ${duration(diaper.lateMin)} · cada ${dHours} horas`, `${duration(diaper.lateMin)} late · every ${dHours} hours`) : diaper.state === 'TOCA' ? t(`Toca ahora · cada ${dHours} horas`, `Due now · every ${dHours} hours`) : t('Todavía no hay cambios registrados hoy', 'No changes logged yet today'),
      late: diaper.state === 'PIDE' || diaper.state === 'ATRASADO',
      order: diaper.state === 'PIDE' ? -1 : 0,
      actions: (
        <>
          <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void saveDiaper()}>
            <Icon name="check" /> {t('Listo: cambiada', 'Done: changed')}
          </button>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={busy} onClick={() => openTab('aseo')}>
            {t('Con protector u otra cosa', 'With protector or more')}
          </button>
        </>
      ),
    });
  }
  if (bp.state !== 'DONE') {
    nowItems.push({
      key: 'presion',
      icon: 'heart',
      what: t('Tomar la presión de hoy', "Take today's blood pressure"),
      when: bp.state === 'MISSED' ? t('Olvidada: tocaba antes de las 12:00', 'Missed: due before 12:00') : t('Antes de las 12:00', 'Before 12:00'),
      late: bp.state === 'MISSED',
      order: 2,
      actions: (
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => openTab('presion')}>
          {t('Anotar presión', 'Log blood pressure')}
        </button>
      ),
    });
  }
  if (care.dailyDue && care.skinChecks === 0)
    nowItems.push({ key: 'piel', icon: 'bed', what: t('Revisar la piel y las sábanas', 'Check skin and sheets'), when: t('Olvidado: es una vez al día', 'Missed: once a day'), late: true, order: 3, actions: <button type="button" className="ui-btn ui-btn-secondary" onClick={() => openTab('cuidados')}>{t('Revisar', 'Check')}</button> });
  if (care.dailyDue && care.mobility === 0)
    nowItems.push({ key: 'movilizacion', icon: 'users', what: t('Movilización suave', 'Gentle range-of-motion'), when: t('Olvidado: es una vez al día', 'Missed: once a day'), late: true, order: 4, actions: <button type="button" className="ui-btn ui-btn-secondary" onClick={() => openTab('cuidados')}>{t('Anotar', 'Log')}</button> });
  if (usesAseo && hyg.dailyDue && hyg.dentures === 0)
    nowItems.push({ key: 'dentadura', icon: 'clean', what: t('Limpiar la dentadura y la boca', 'Clean dentures and mouth'), when: t('Olvidado: dos veces al día', 'Missed: twice a day'), late: true, order: 5, actions: <button type="button" className="ui-btn ui-btn-secondary" onClick={() => openTab('aseo')}>{t('Anotar', 'Log')}</button> });
  if (usesAseo && hyg.dailyDue && !hyg.feetChecked)
    nowItems.push({ key: 'pies', icon: 'clean', what: t('Revisar los pies (diabetes)', 'Check her feet (diabetes)'), when: t('Olvidado: es una vez al día', 'Missed: once a day'), late: true, order: 6, actions: <button type="button" className="ui-btn ui-btn-secondary" onClick={() => openTab('aseo')}>{t('Revisar', 'Check')}</button> });
  if (bathDue && hyg.dailyDue)
    nowItems.push({ key: 'bano', icon: 'clean', what: t('Baño completo', 'Full bath'), when: lastBath ? t(`Último: hace ${daysSince(lastBath.doneAt, now)} días`, `Last: ${daysSince(lastBath.doneAt, now)} days ago`) : t('Sin baño anotado en 2 semanas', 'No bath logged in 2 weeks'), late: false, order: 7, actions: <button type="button" className="ui-btn ui-btn-secondary" onClick={() => openTab('aseo')}>{t('Anotar', 'Log')}</button> });
  // Plan de respaldo: hoy o mañana sin cuidadora.
  nextDays(now, 2).forEach((d, i) => {
    const c = dayCoverage(coverage, d);
    if (!c.uncovered) return;
    nowItems.push({
      key: `cobertura-${d}`, icon: 'users', late: i === 0, order: i === 0 ? -2 : 8,
      what: i === 0 ? t('Hoy no hay quien la cuide', 'No caregiver today') : t('Mañana no hay quien la cuide', 'No caregiver tomorrow'),
      when: t(`Descansa ${c.resting.join(' y ')} y nadie la cubre`, `${c.resting.join(' and ')} is off and nobody covers`),
      actions: <Link className="ui-btn ui-btn-primary" to="/familia/cobertura">{t('Pedir reemplazo', 'Request a replacement')}</Link>,
    });
  });
  nowItems.sort((a, b) => Number(b.late) - Number(a.late) || a.order - b.order);

  // Lo siguiente, para cuando no hay nada pendiente.
  const nextDose = timeline.find((it) => it.kind === 'dose' && doseById.get(it.id)?.status === 'PENDING' && new Date(it.startIso) > now);
  const nextText = [
    nextDose && t(`${nextDose.title} a las ${hhmm(new Date(nextDose.startIso))}`, `${nextDose.title} at ${hhmm(new Date(nextDose.startIso))}`),
    posture.dueAt && posture.state === 'AL_DIA' && t(`cambio de postura a las ${hhmm(posture.dueAt)}`, `reposition at ${hhmm(posture.dueAt)}`),
  ].filter(Boolean).join(' · ');

  // --- Resumen del día
  const taken = doses.filter((d) => d.status === 'TAKEN').length;
  const bad = doses.filter((d) => d.status === 'REFUSED' || d.status === 'MISSED').length;
  const meals = logs.filter((l) => l.type === 'MEAL');
  const lastMeal = meals[0];
  const ml = logs.filter((l) => l.type === 'LIQUID' || l.type === 'WATER').reduce((n, l) => n + (ML[l.amount ?? ''] ?? ML_DEFAULT), 0);
  const lastMood = logs.find((l) => l.type === 'MOOD');
  const bpTone = bp.reading?.systolic != null && bp.reading?.diastolic != null ? classifyBp(bp.reading.systolic, bp.reading.diastolic, limits) : undefined;
  const plural = (n: number, es1: string, esN: string, en1: string, enN: string) => `${n} ${n === 1 ? t(es1, en1) : t(esN, enN)}`;
  const tiles: { tab: Tab; icon: IconName; label: string; value: string; sub: string; tone: 'ok' | 'warn' | 'bad' | '' }[] = [
    { tab: 'programa', icon: 'pill', label: t('Medicinas', 'Medications'), value: t(`${taken} de ${doses.length}`, `${taken} of ${doses.length}`), sub: bad ? t(`${bad} sin tomar`, `${bad} not taken`) : pending.length ? plural(pending.length, 'pendiente', 'pendientes', 'pending', 'pending') : doses.length ? t('Todas tomadas', 'All taken') : t('Sin tomas hoy', 'No doses today'), tone: bad ? 'bad' : nowItems.some((n) => n.icon === 'pill' && n.late) ? 'warn' : doses.length && !pending.length ? 'ok' : '' },
    { tab: 'presion', icon: 'heart', label: t('Presión', 'Blood pressure'), value: bp.reading ? `${bp.reading.systolic}/${bp.reading.diastolic}` : bp.state === 'MISSED' ? t('Olvidada', 'Missed') : t('Pendiente', 'Pending'), sub: bpTone ? l(bpTone.label) : t('Una vez al día', 'Once a day'), tone: bp.state === 'MISSED' || bpTone?.tone === 'red' ? 'bad' : bp.reading ? 'ok' : 'warn' },
    { tab: 'cuidados', icon: 'rotate', label: t('Postura', 'Position'), value: plural(care.postureChanges, 'cambio', 'cambios', 'change', 'changes'), sub: posture.state === 'ATRASADO' ? t(`Atrasado ${duration(posture.lateMin)}`, `${duration(posture.lateMin)} late`) : posture.dueAt && posture.state === 'AL_DIA' ? t(`Próximo ${hhmm(posture.dueAt)}`, `Next ${hhmm(posture.dueAt)}`) : posture.state === 'NOCHE' ? t('Noche', 'Night') : t('Toca ahora', 'Due now'), tone: posture.state === 'ATRASADO' ? 'bad' : posture.state === 'AL_DIA' ? 'ok' : 'warn' },
    { tab: 'aseo', icon: 'clean', label: t('Aseo', 'Hygiene'), value: plural(hyg.diaperChanges, 'cambio', 'cambios', 'change', 'changes'), sub: diaper.state === 'PIDE' ? t('Pide que la cambien', 'Asked to be changed') : diaper.state === 'ATRASADO' ? t(`Atrasado ${duration(diaper.lateMin)}`, `${duration(diaper.lateMin)} late`) : diaper.dueAt && diaper.state === 'AL_DIA' ? t(`Revisar ${hhmm(diaper.dueAt)}`, `Check ${hhmm(diaper.dueAt)}`) : usesAseo ? t('Toca revisar', 'Check now') : t('Sin anotar', 'Not logged'), tone: diaper.state === 'PIDE' || diaper.state === 'ATRASADO' || hyg.findings.length ? 'bad' : diaper.state === 'AL_DIA' ? 'ok' : usesAseo ? 'warn' : '' },
    { tab: 'registrar', icon: 'meal', label: t('Comida', 'Meals'), value: plural(meals.length, 'comida', 'comidas', 'meal', 'meals'), sub: lastMeal ? `${t('Última', 'Last')}: ${l(MEAL_RATINGS.find(([k]) => k === lastMeal.rating)?.[1] ?? t('anotada', 'logged')).toLowerCase()}` : t('Sin anotar', 'Not logged'), tone: meals.length ? 'ok' : '' },
    { tab: 'registrar', icon: 'drop', label: t('Líquidos', 'Fluids'), value: `~${(ml / 1000).toFixed(1)} L`, sub: `${t('Meta', 'Goal')} ${LIQUID_GOAL_ML / 1000} L`, tone: ml >= LIQUID_GOAL_ML ? 'ok' : mxNow(now).minutes >= 18 * 60 && ml < 1000 ? 'warn' : '' },
    { tab: 'compania', icon: 'smile', label: t('Ánimo', 'Mood'), value: lastMood ? l((MOODS.find(([k]) => k === lastMood.moodValue)?.[1] ?? t('Anotado', 'Logged')).replace(' (explica)', '')) : '—', sub: care.company.length ? plural(care.company.length, 'rato de compañía', 'ratos de compañía', 'visit', 'visits') : t('Sin compañía anotada', 'No company logged'), tone: lastMood?.moodValue === 'DOLOR' || lastMood?.moodValue === 'TRISTE' ? 'warn' : care.company.length ? 'ok' : '' },
  ];


  const renderItem = (item: TimelineItem) => {
    const dose = item.kind === 'dose' ? doseById.get(item.id) : undefined;
    const st = itemStatus(item, dose?.status, now);
    return (
      <li key={item.id} className={`tl-item tl-${item.kind} dose st-${st.key}`}>
        <p className="tl-time">{hhmm(new Date(item.startIso))}</p>
        <div className="tl-body">
          <p className="st-badge">
            <span aria-hidden="true">{st.icon}</span> {l(st.label)}
          </p>
          {item.kind === 'dose' && dose ? (
            <>
              <p className="dose-head">
                {item.title} {item.detail ?? ''}
              </p>
              <p className="dose-state">{t(...DOSE_STATUS[dose.status ?? 'PENDING'])}</p>
              {snoozeLabel(dose) && <p className="dose-snooze">{snoozeLabel(dose)}</p>}
              {dose.recordedBy && dose.status !== 'PENDING' && (
                <p className="dose-by">{attributionLabel(dose.recordedBy, dose.recordedAt, names, eName, lang)}</p>
              )}
              {canUndo(dose, myId, now) && (
                <button type="button" className="btn" disabled={busy} onClick={() => void undoDose(dose)}>
                  {t('Deshacer', 'Undo')}
                </button>
              )}
              {dose.status === 'PENDING' && (
                <div className="dose-actions">
                  <button type="button" className="big-btn" disabled={busy} onClick={() => void markDose(dose, 'TAKEN')}>
                    {t('Tomada', 'Taken')}
                  </button>
                  <button type="button" className="big-btn big-btn-alt" disabled={busy} onClick={() => void markDose(dose, 'REFUSED')}>
                    {t('Rechazada', 'Refused')}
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

  const panel = (p: Tab, content: ReactNode) => (
    <div role="tabpanel" id={`panel-${p}`} aria-labelledby={`tab-${p}`} hidden={tab !== p} className="tabpanel">
      {tab === p && content}
    </div>
  );

  return (
    <section className="hoy today" aria-labelledby="t-hoy">
      <header className="today-head">
        <div className="today-title">
          {elder && <ElderAvatar name={eName} url={elderPhoto.url} size={64} />}
          <div>
          {/* La fecha se calcula en America/Mexico_City (longDate), no en la zona del navegador. */}
          <p className="today-eyebrow">
            {longDateIn(lang, now, TZ)}
            {elder && elderAge(elder) !== undefined && ` · ${elderAge(elder)} ${t('años', 'years old')}`}
          </p>
          <h1 id="t-hoy">{t(`Hoy con ${eName}`, `Today with ${eName}`)}</h1>
          </div>
        </div>
        <div className="today-person">
          {elders.length > 1 && (
            <label>
              <span className="sr-only">{t('Persona', 'Person')}</span>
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
          <Icon name="clock" /> {t('Ahora toca', 'Up next')} {nowItems.length > 0 && <span className="count">{nowItems.length}</span>}
        </h2>
        {nowItems.length === 0 ? (
          <>
            <p className="now-clear"><Icon name="checkCircle" size={32} /> {t('Todo al día. Buen trabajo.', 'All caught up. Nice work.')}</p>
            {nextText && <p className="now-next">{t('Lo siguiente', 'Next')}: {nextText}.</p>}
          </>
        ) : (
          <ul className="now-list">
            {nowItems.map((n) => (
              <li key={n.key} className={`now-item${n.late ? ' is-late' : ''}`}>
                {n.photo ? (
                  <a href={n.photo} target="_blank" rel="noreferrer" className="now-photo" title={t('Ver la foto en grande', 'See the photo')}>
                    <img src={n.photo} alt={t(`Foto de ${n.what}`, `Photo of ${n.what}`)} />
                  </a>
                ) : (
                  <span className="now-ico"><Icon name={n.late ? 'alert' : n.icon} /></span>
                )}
                <div className="now-text">
                  <p className="now-what">{n.what}</p>
                  <p className="now-when">{n.when}</p>
                  {n.box}
                </div>
                <div className="now-actions">{n.actions}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <h2 className="sr-only">{t('Resumen del día', "Today's summary")}</h2>
      <ul className="tiles">
        {tiles.map((tl) => (
          <li key={tl.icon}>
            <button type="button" className={`tile${tl.tone ? ` is-${tl.tone}` : ''}`} aria-current={tab === tl.tab} onClick={() => openTab(tl.tab)}>
              <span className="tile-label"><Icon name={tl.icon} size={20} /> {tl.label}</span>
              <span className="tile-value">{tl.value}</span>
              <span className="tile-sub">{tl.sub}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="tabs" ref={tabsRef}>
        <div role="tablist" aria-label={t('Detalle del día', "Today's details")} className="tablist">
          {TABS.map(([tb, es, en, icon]) => (
            <button key={tb} type="button" role="tab" id={`tab-${tb}`} aria-controls={`panel-${tb}`} aria-selected={tab === tb} tabIndex={tab === tb ? 0 : -1} className="tab" onClick={() => setTab(tb)}
              onKeyDown={(e) => {
                const i = TABS.findIndex(([x]) => x === tb);
                const next = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i - 1 + TABS.length) % TABS.length] : null;
                if (next) {
                  e.preventDefault();
                  setTab(next[0]);
                  document.getElementById(`tab-${next[0]}`)?.focus();
                }
              }}>
              <Icon name={icon} size={20} /> {t(es, en)}
            </button>
          ))}
        </div>

        {panel('programa', (
          <>
            {timeline.length === 0 && <p className="empty">{t('No hay tomas programadas para hoy.', 'No doses scheduled today.')}</p>}
            {timeline.length > 0 && (
              <ol className="tl">
                {timeline.slice(0, markerIndex).map(renderItem)}
                <li className="tl-now">
                  {/* Un <li> normal (una lista solo puede tener <li>); el texto visible ya dice "Ahora 10:30". */}
                  <p className="tl-time tl-now-time" aria-hidden="true">{hhmm(now)}</p>
                  <div className="tl-now-line">
                    <span className="tl-now-label">{t(nowLabel(now), `Now ${hhmm(now)}`)}</span>
                  </div>
                </li>
                {timeline.slice(markerIndex).map(renderItem)}
              </ol>
            )}
          </>
        ))}
        {panel('cuidados', elder && <BedCare key={`bed-${elder.id}-${rev}`} elder={elder} recorder={recorder} names={names} disabled={busy} onSaved={panelSaved} />)}
        {panel('aseo', elder && <Hygiene key={`aseo-${elder.id}-${rev}`} elder={elder} recorder={recorder} names={names} disabled={busy} onSaved={panelSaved} />)}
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
            {logs.length === 0 && <p className="empty">{t('Todavía no hay registros hoy.', 'Nothing logged yet today.')}</p>}
            <ul className="log-list">
              {logs.map((l) => (
                <li key={l.id}>
                  <strong>{formatTime(l.createdAt)}</strong> {logLabel({ ...l, type: (l.type ?? 'NOTE') as QuickLogFields['type'] }, lang, (es) => label(lang, es))}
                  {l.recordedBy ? ` · ${attributionLabel(l.recordedBy, l.recordedAt ?? l.createdAt, names, eName, lang)}` : ''}
                </li>
              ))}
            </ul>
          </>
        ))}
      </div>
      <p className="today-foot">{t('Horas en', 'Times in')} {TZ}.</p>
    </section>
  );
}
