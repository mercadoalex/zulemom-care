import { useEffect, useState } from 'react';
import {
  DAILY_DUE_HHMM, MOBILITY_PARTS, POSITIONS, SKIN_AREAS, SKIN_FINDINGS, bedCareLabel, dayCare, duration, postureStatus, repositionHours, skinAdvice, skinAlert,
  type Tone,
} from '../../amplify/functions/shared/bedcare';
import { mxNow } from '../../amplify/functions/shared/time';
import { attributionLabel } from '../lib/attribution';
import { formatTime, hhmm } from '../lib/time';
import { elderName, type ElderLite } from '../lib/types';
import { useBedCare } from '../lib/useBedCare';

type Props = { elder: ElderLite; recorder: string; names: ReadonlyMap<string, string>; disabled?: boolean; /** Se llama después de guardar (p. ej. para actualizar "Ahora toca"). */ onSaved?: () => void };

const ICON: Record<Tone, string> = { green: '✔', yellow: '⏰', red: '⚠', gray: '○' };
const label = (t: [string, string][], k?: string | null) => t.find(([key]) => key === k)?.[1] ?? '';

/** Cuidados en cama en /hoy: cambio de postura, piel y sábanas, movilización y comer incorporada. */
export default function BedCare({ elder, recorder, names, disabled, onSaved }: Props) {
  const { events, save } = useBedCare(elder, recorder);
  const [now, setNow] = useState(() => new Date());
  // Mensaje junto a la sección que se guardó (si quedara arriba, el consejo de la piel no se vería).
  const [msg, setMsg] = useState<{ where: 'POSTURA' | 'PIEL' | 'MOVILIZACION'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [skinAreas, setSkinAreas] = useState<string[]>([]);
  const [cream, setCream] = useState(false);
  const [linens, setLinens] = useState(false);
  const [finding, setFinding] = useState('');
  const [skinNote, setSkinNote] = useState('');
  const [parts, setParts] = useState<string[]>([]);
  const eName = elderName(elder);
  const hours = repositionHours(elder);
  const off = disabled || busy;

  // El estado de la postura cambia con el reloj: se recalcula cada 30 s.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const run = async (where: 'POSTURA' | 'PIEL' | 'MOVILIZACION', work: () => Promise<string | null>, done: string) => {
    setBusy(true);
    try {
      const error = await work();
      setMsg({ where, text: error ? `No se pudo guardar: ${error}` : done });
      setNow(new Date());
      if (!error) onSaved?.();
      return !error;
    } finally {
      setBusy(false);
    }
  };

  const posture = postureStatus(events, now, hours);
  const today = dayCare(events, mxNow(now).ymd, now);
  const toggle = (xs: string[], k: string) => (xs.includes(k) ? xs.filter((x) => x !== k) : [...xs, k]);

  const savePosture = (position: string) =>
    run('POSTURA', () => save({ kind: 'POSTURA', position }), `Anotado: ${label(POSITIONS, position).toLowerCase()}. Próximo cambio en ${hours} horas.`);

  const saveSkin = async () => {
    const row = { kind: 'PIEL', areas: skinAreas, creamApplied: cream, linensOk: linens, skinFinding: finding, note: skinNote.trim() || null };
    const alert = skinAlert(eName, { ...row, doneAt: '' });
    const ok = await run('PIEL', () => save(row, alert), skinAdvice({ ...row, doneAt: '' }) ?? 'Anotado: revisión de piel y cama.');
    if (ok) {
      setSkinAreas([]);
      setCream(false);
      setLinens(false);
      setFinding('');
      setSkinNote('');
    }
  };

  const saveMobility = async () => {
    const ok = await run('MOVILIZACION', () => save({ kind: 'MOVILIZACION', areas: parts }), 'Anotado: movilización.');
    if (ok) setParts([]);
  };

  const dailyTone = (done: boolean): Tone => (done ? 'green' : today.dailyDue ? 'red' : 'yellow');
  const dailyBadge = (done: boolean) => (done ? 'Hecho hoy' : today.dailyDue ? 'Olvidado' : 'Pendiente');
  const skinTone: Tone = today.skin && today.skin.skinFinding !== 'BIEN' ? 'red' : dailyTone(today.skinChecks > 0);

  const toggles = (items: [string, string][], value: string[], set: (v: string[]) => void, aria: string) => (
    <div className="quick-grid" role="group" aria-label={aria}>
      {items.map(([k, l]) => (
        <button key={k} type="button" className={`big-btn big-btn-alt${value.includes(k) ? ' selected' : ''}`} aria-pressed={value.includes(k)} disabled={off} onClick={() => set(toggle(value, k))}>
          {value.includes(k) && <span aria-hidden="true">✔ </span>}
          {l}
        </button>
      ))}
    </div>
  );
  const check = (on: boolean, set: (v: boolean) => void, text: string) => (
    <button type="button" className={`big-btn big-btn-alt${on ? ' selected' : ''}`} aria-pressed={on} disabled={off} onClick={() => set(!on)}>
      {on && <span aria-hidden="true">✔ </span>}
      {text}
    </button>
  );

  const msgFor = (where: 'POSTURA' | 'PIEL' | 'MOVILIZACION') => (
    <p className="hoy-status" role="status" aria-live="polite">{msg?.where === where ? msg.text : ''}</p>
  );

  const postureText = {
    SIN_REGISTRO: `Anote el primer cambio de postura del día. Cada ${hours} horas.`,
    AL_DIA: posture.dueAt ? `Próximo cambio a las ${hhmm(posture.dueAt)}: ${label(POSITIONS, posture.next).toLowerCase()}.` : 'Sin cambios pendientes.',
    TOCA: `Toca cambio de postura ahora: ${label(POSITIONS, posture.next).toLowerCase()}.`,
    ATRASADO: `Atrasado ${duration(posture.lateMin)}. Cámbiela ahora: ${label(POSITIONS, posture.next).toLowerCase()}.`,
    NOCHE: 'De noche: siga la indicación de su médico para los cambios de postura.',
  }[posture.state];
  const postureBadge = { SIN_REGISTRO: 'Sin registro hoy', AL_DIA: 'Al día', TOCA: 'Toca ahora', ATRASADO: 'Atrasado', NOCHE: 'Noche' }[posture.state];

  return (
    <div className="bedcare">
      <h3>Cambio de postura (cada {hours} horas)</h3>
      <div className={`dose st-${posture.tone}`} role={posture.state === 'ATRASADO' ? 'alert' : undefined}>
        <p className="st-badge"><span aria-hidden="true">{ICON[posture.tone]}</span> {postureBadge}</p>
        <p className="dose-head">{postureText}</p>
        {posture.last && (
          <p className="dose-state">
            Último: {label(POSITIONS, posture.last.position).toLowerCase() || 'sin anotar'}, {formatTime(posture.last.doneAt)}
            {posture.last.recordedBy ? ` · ${attributionLabel(posture.last.recordedBy, null, names, eName)}` : ''}
          </p>
        )}
        <p className="dose-state">
          Hoy: {today.postureChanges} {today.postureChanges === 1 ? 'cambio' : 'cambios'}
          {today.longestGapMin > 0 ? `. Mayor tiempo sin cambio: ${duration(today.longestGapMin)}.` : '.'}
        </p>
      </div>
      <div className="quick-grid" role="group" aria-label="Postura nueva">
        {POSITIONS.map(([k, l]) => (
          <button key={k} type="button" className={`big-btn${k === posture.next ? '' : ' big-btn-alt'}`} disabled={off} onClick={() => void savePosture(k)}>
            {l}
            {k === posture.next && <span className="bedcare-next"> (sugerido)</span>}
          </button>
        ))}
      </div>
      {msgFor('POSTURA')}
      <p className="help">
        Use almohadas entre las rodillas y bajo las pantorrillas para que los talones no toquen la cama. Un colchón de aire de presión alterna
        (antiescaras) ayuda mucho.
      </p>

      <h3>Piel y cama (una vez al día)</h3>
      <div className={`dose st-${skinTone}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[skinTone]}</span> {today.skin && today.skin.skinFinding !== 'BIEN' ? 'Revisar' : dailyBadge(today.skinChecks > 0)}</p>
        <p className="dose-head">{today.skin ? bedCareLabel(today.skin) : `Revise la piel, ponga crema y acomode las sábanas antes de las ${DAILY_DUE_HHMM}.`}</p>
      </div>
      <fieldset>
        <legend>Zonas revisadas (las de hueso que se apoyan)</legend>
        {toggles(SKIN_AREAS, skinAreas, setSkinAreas, 'Zonas revisadas')}
        <div className="quick-grid">
          {check(cream, setCream, 'Crema neutra aplicada')}
          {check(linens, setLinens, 'Sábanas secas y sin arrugas')}
        </div>
        <div className="quick-grid" role="group" aria-label="Cómo está la piel">
          {SKIN_FINDINGS.map(([k, l]) => (
            <button key={k} type="button" className={`big-btn big-btn-alt${finding === k ? ' selected' : ''}${k !== 'BIEN' ? ' bedcare-warn' : ''}`} aria-pressed={finding === k} disabled={off} onClick={() => setFinding(k)}>
              {finding === k && <span aria-hidden="true">✔ </span>}
              {l}
            </button>
          ))}
        </div>
        <label className="quick-text">
          Nota (opcional)
          <input value={skinNote} onChange={(e) => setSkinNote(e.target.value)} disabled={off} placeholder="Ej.: talón derecho más rojo que ayer" />
        </label>
        <button type="button" className="big-btn" disabled={off || !finding} onClick={() => void saveSkin()}>
          Guardar piel y cama
        </button>
        {!finding && <p className="help">Elija cómo está la piel para poder guardar.</p>}
        {msgFor('PIEL')}
      </fieldset>

      <h3>Movilización suave (una vez al día)</h3>
      <div className={`dose st-${dailyTone(today.mobility > 0)}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[dailyTone(today.mobility > 0)]}</span> {dailyBadge(today.mobility > 0)}</p>
        <p className="dose-head">{today.mobility > 0 ? `Hecha hoy${today.mobility > 1 ? ` (${today.mobility} veces)` : ''}.` : 'Mueva suavemente brazos, muñecas, piernas y tobillos.'}</p>
        <p className="dose-state">Pregunte a su médico o fisioterapeuta qué ejercicios hacer. Movimientos lentos, sin forzar y sin causar dolor.</p>
      </div>
      <fieldset>
        <legend>Qué movió</legend>
        {toggles(MOBILITY_PARTS, parts, setParts, 'Partes movilizadas')}
        <button type="button" className="big-btn" disabled={off || parts.length === 0} onClick={() => void saveMobility()}>
          Guardar movilización
        </button>
        {msgFor('MOVILIZACION')}
      </fieldset>

      <h3>Para comer y beber</h3>
      <div className="dose st-yellow">
        <p className="st-badge"><span aria-hidden="true">{ICON.yellow}</span> Siempre</p>
        <p className="dose-head">Incorpórela a 45° o más (mejor 90°) con almohadas o la cama articulada antes de darle comida o líquidos.</p>
        <p className="dose-state">Que siga así 30 minutos después de comer. Bocados pequeños y despacio, para evitar atragantamientos.</p>
      </div>
    </div>
  );
}
