import { useCallback, useEffect, useState } from 'react';
import {
  ARMS, BP_DUE_HHMM, POSITIONS, bpLimits, bpToday, classifyBp, classifyPulse, validateVitals, vitalsAdvice, vitalsAlert, vitalsLabel, weightTrend,
  type Tone, type VitalIn,
} from '../../amplify/functions/shared/vitals';
import { attributionLabel } from '../lib/attribution';
import { getClient } from '../lib/client';
import { formatTime, TZ } from '../lib/time';
import { elderName, membersOf, type ElderLite } from '../lib/types';

type Reading = VitalIn & { id: string };
type Props = { elder: ElderLite; recorder: string; names: ReadonlyMap<string, string>; disabled?: boolean; /** Se llama después de guardar (p. ej. para actualizar "Ahora toca"). */ onSaved?: () => void };

/** Lecturas de los últimos 60 días: alcanzan para la tendencia del peso (~30 días) y el historial. */
const HISTORY_DAYS = 60;
const SHOWN = 10;

// Mismos íconos que el timeline de /hoy (src/lib/timeline.ts): el estado nunca depende solo del color.
const ICON: Record<Tone, string> = { green: '✔', yellow: '⏰', red: '⚠' };
const daysAgo = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
const parseNum = (s: string): number | null => {
  const t = s.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Presión arterial (diaria), pulso y peso en /hoy. La cuidadora anota; si la lectura sale de los límites
 * (Elder.bp*, ver shared/vitals.ts) se crea una Alert y la familia recibe el SMS.
 */
export default function Vitals({ elder, recorder, names, disabled, onSaved }: Props) {
  const client = getClient();
  const [readings, setReadings] = useState<Reading[]>([]);
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [pulse, setPulse] = useState('');
  const [weight, setWeight] = useState('');
  const [position, setPosition] = useState('ACOSTADA');
  const [arm, setArm] = useState('IZQUIERDO');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const limits = bpLimits(elder);
  const eName = elderName(elder);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
    const { data } = await client.models.VitalReading.listVitalReadingByElderIdAndMeasuredAt({ elderId: elder.id, measuredAt: { ge: since } });
    setReadings([...data].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)));
  }, [client, elder.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const v = { systolic: parseNum(sys), diastolic: parseNum(dia), pulse: parseNum(pulse), weightKg: parseNum(weight) };
    if (Object.values(v).some((n) => Number.isNaN(n))) return setStatus('Escriba solo números.');
    const error = validateVitals(v);
    if (error) return setStatus(error);
    const now = new Date().toISOString();
    const hasBp = v.systolic !== null;
    const reading: VitalIn = {
      ...v,
      measuredAt: now,
      position: hasBp ? position : null,
      arm: hasBp ? arm : null,
      note: note.trim() || null,
    };
    setBusy(true);
    try {
      const res = await client.models.VitalReading.create({ ...membersOf(elder), ...reading, recordedBy: recorder, recordedAt: now });
      if (res.errors?.length) return setStatus(`No se pudo guardar: ${res.errors[0].message}`);
      const alert = vitalsAlert(eName, reading, limits, readings);
      if (alert) {
        await client.models.Alert.create({ ...membersOf(elder), severity: alert.severity, reason: alert.reason, resolved: false });
      }
      const advice = vitalsAdvice(reading, limits);
      setStatus(advice ?? (alert ? 'Anotado. Se avisó a la familia.' : 'Anotado.'));
      setSys('');
      setDia('');
      setPulse('');
      setWeight('');
      setNote('');
      await load();
      onSaved?.();
    } finally {
      setBusy(false);
    }
  }

  const today = bpToday(readings);
  const todayBp = today.reading && today.reading.systolic != null && today.reading.diastolic != null ? classifyBp(today.reading.systolic, today.reading.diastolic, limits) : undefined;
  const trend = weightTrend(readings);
  const off = disabled || busy;

  const choice = (items: [string, string][], value: string, set: (v: string) => void, label: string) => (
    <div className="quick-grid" role="group" aria-label={label}>
      {items.map(([k, l]) => (
        <button key={k} type="button" className={`big-btn big-btn-alt${value === k ? ' selected' : ''}`} aria-pressed={value === k} disabled={off} onClick={() => set(k)}>
          {value === k && <span aria-hidden="true">✔ </span>}
          {l}
        </button>
      ))}
    </div>
  );

  return (
    <div className="vitals">
      {today.state === 'DONE' && today.reading ? (
        <div className={`dose st-${todayBp?.tone ?? 'green'}`}>
          <p className="st-badge">
            <span aria-hidden="true">{ICON[todayBp?.tone ?? 'green']}</span> Presión de hoy: {todayBp?.label ?? 'anotada'}
          </p>
          <p className="dose-head">
            {today.reading.systolic}/{today.reading.diastolic}
            {today.reading.pulse != null && <span className="vitals-pulse"> · pulso {today.reading.pulse}</span>}
          </p>
          <p className="dose-by">{attributionLabel(today.reading.recordedBy ?? '', today.reading.measuredAt, names, eName)}</p>
        </div>
      ) : (
        <div className={`dose st-${today.state === 'MISSED' ? 'red' : 'yellow'}`} role={today.state === 'MISSED' ? 'alert' : undefined}>
          <p className="st-badge">
            <span aria-hidden="true">{today.state === 'MISSED' ? ICON.red : ICON.yellow}</span> {today.state === 'MISSED' ? 'Olvidada' : 'Pendiente'}
          </p>
          <p className="dose-head">{today.state === 'MISSED' ? `Falta la presión de hoy. Tómela ahora.` : `Tome la presión de hoy antes de las ${BP_DUE_HHMM}.`}</p>
        </div>
      )}

      <div className={`dose st-${trend.finding ? 'red' : trend.latest && daysAgo(trend.latest.at) <= 10 ? 'green' : 'yellow'}`}>
        <p className="st-badge">
          <span aria-hidden="true">{trend.finding ? ICON.red : trend.latest && daysAgo(trend.latest.at) <= 10 ? ICON.green : ICON.yellow}</span> Peso
        </p>
        {trend.latest ? (
          <>
            <p className="dose-head">
              {trend.latest.kg} kg{' '}
              <span className="vitals-when">({daysAgo(trend.latest.at) === 0 ? 'hoy' : daysAgo(trend.latest.at) === 1 ? 'ayer' : `hace ${daysAgo(trend.latest.at)} días`})</span>
            </p>
            {trend.finding && <p className="dose-state"><strong>{trend.finding.label}.</strong> Coméntelo con su médico.</p>}
            {!trend.finding && trend.deltaMonthKg !== undefined && <p className="dose-state">Cambio en un mes: {trend.deltaMonthKg > 0 ? '+' : ''}{trend.deltaMonthKg} kg.</p>}
            {daysAgo(trend.latest.at) > 10 && <p className="dose-state">Toca pesarla: una vez por semana, a la misma hora.</p>}
          </>
        ) : (
          <p className="dose-head">Todavía no hay peso. Pésela una vez por semana, a la misma hora y con ropa ligera.</p>
        )}
      </div>

      <form className="vitals-form" onSubmit={save} aria-label="Anotar presión y peso">
        <fieldset>
          <legend>Presión arterial</legend>
          <div className="vitals-grid">
            <label>
              Número de arriba <span className="help">(sistólica)</span>
              <input inputMode="numeric" value={sys} onChange={(e) => setSys(e.target.value)} placeholder="120" disabled={off} />
            </label>
            <label>
              Número de abajo <span className="help">(diastólica)</span>
              <input inputMode="numeric" value={dia} onChange={(e) => setDia(e.target.value)} placeholder="80" disabled={off} />
            </label>
            <label>
              Pulso <span className="help">(por minuto)</span>
              <input inputMode="numeric" value={pulse} onChange={(e) => setPulse(e.target.value)} placeholder="72" disabled={off} />
            </label>
          </div>
          {choice(POSITIONS, position, setPosition, 'Posición')}
          {choice(ARMS, arm, setArm, 'Brazo')}
        </fieldset>
        <fieldset>
          <legend>Peso (una vez por semana)</legend>
          <div className="vitals-grid">
            <label>
              Kilos
              <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="58.5" disabled={off} />
            </label>
          </div>
        </fieldset>
        <label className="quick-text">
          Nota (opcional)
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: estaba nerviosa, acababa de comer" disabled={off} />
        </label>
        <button type="submit" className="big-btn" disabled={off}>
          Guardar medición
        </button>
        <p className="hoy-status" role="status" aria-live="polite">{status}</p>
      </form>

      <details className="vitals-help">
        <summary>Cómo tomar bien la presión</summary>
        <ol>
          <li>Que descanse 5 minutos antes, sin hablar. Sin café ni cigarro 30 minutos antes, y que haya orinado.</li>
          <li>En cama: boca arriba, con el brazo apoyado en una almohada a la altura del corazón. Si puede sentarse: espalda apoyada y pies en el piso.</li>
          <li>El brazalete va sobre la piel, no sobre la ropa, dos dedos arriba del codo.</li>
          <li>Todos los días a la misma hora y en el mismo brazo, para poder comparar.</li>
          <li>Si sale alta o baja, espere 5 minutos y mida otra vez. Anote las dos.</li>
        </ol>
        <p className="help">
          Avisos con los límites de {eName}: alta desde {limits.highSys}/{limits.highDia}, baja por debajo de {limits.lowSys}/{limits.lowDia}. La familia
          los ajusta en Familia &gt; Configuración, con lo que indique su médico. Esta app no diagnostica.
        </p>
      </details>

      <h3>Últimas mediciones</h3>
      {readings.length === 0 && <p className="empty">Todavía no hay mediciones.</p>}
      <ul className="log-list">
        {readings.slice(0, SHOWN).map((r) => {
          const bp = r.systolic != null && r.diastolic != null ? classifyBp(r.systolic, r.diastolic, limits) : undefined;
          const p = r.pulse != null ? classifyPulse(r.pulse) : undefined;
          const bad = bp?.tone === 'red' || p?.tone === 'red';
          return (
            <li key={r.id} className={bad ? 'vitals-bad' : undefined}>
              <strong>{daysAgo(r.measuredAt) === 0 ? formatTime(r.measuredAt) : `${new Date(r.measuredAt).toLocaleDateString('es-MX', { timeZone: TZ, day: 'numeric', month: 'short' })}, ${formatTime(r.measuredAt)}`}</strong>{' '}
              {vitalsLabel(r)}
              {bad && <span className="vitals-flag"> · {[bp?.tone === 'red' ? `presión ${bp.label.toLowerCase()}` : '', p?.tone === 'red' ? p.label.toLowerCase() : ''].filter(Boolean).join(', ')}</span>}
              {r.recordedBy ? ` · ${attributionLabel(r.recordedBy, null, names, eName)}` : ''}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
