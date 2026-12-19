import { useEffect, useState } from 'react';
import {
  DAILY_DUE_HHMM, MOBILITY_PARTS, POSITIONS, SKIN_AREAS, SKIN_FINDINGS, bedCareLabel, dayCare, duration, postureStatus, repositionHours, skinAdvice, skinAlert,
  type Tone,
} from '../../amplify/functions/shared/bedcare';
import { mxNow } from '../../amplify/functions/shared/time';
import { attributionLabel } from '../lib/attribution';
import { useT } from '../lib/i18n';
import { formatTime, hhmm } from '../lib/time';
import { elderName, type ElderLite } from '../lib/types';
import { useBedCare } from '../lib/useBedCare';

type Props = { elder: ElderLite; recorder: string; names: ReadonlyMap<string, string>; disabled?: boolean; /** Se llama después de guardar (p. ej. para actualizar "Ahora toca"). */ onSaved?: () => void };

const ICON: Record<Tone, string> = { green: '✔', yellow: '⏰', red: '⚠', gray: '○' };
const label = (table: [string, string][], k?: string | null) => table.find(([key]) => key === k)?.[1] ?? '';

/** Consejo al guardar la piel, en inglés (el de español sale de shared/bedcare.ts). */
const skinAdviceEn = (finding: string): string | null =>
  finding === 'ENROJECIDA'
    ? 'The family was notified. Do not massage that area and keep her from lying on it: turn her to the side and use pillows so that spot stays free.'
    : finding === 'HERIDA'
      ? 'The family was notified. Cover the area with clean gauze, keep her from lying on it and ask her doctor or a nurse to check it.'
      : null;

/** "Skin: fine, cream applied (heels, hips)" */
const skinSummaryEn = (e: { skinFinding?: string | null; creamApplied?: boolean | null; linensOk?: boolean | null; areas?: (string | null)[] | null }, l: (es: string) => string) => {
  const short: Record<string, string> = { BIEN: 'fine', ENROJECIDA: 'red and does not fade when pressed', HERIDA: 'sore or blister' };
  const parts = [short[e.skinFinding ?? ''] ?? 'checked'];
  if (e.creamApplied) parts.push('cream applied');
  if (e.linensOk) parts.push('sheets dry and wrinkle-free');
  const zones = (e.areas ?? []).map((a) => l(label(SKIN_AREAS, a)).toLowerCase()).filter(Boolean);
  return `Skin: ${parts.join(', ')}${zones.length ? ` (${zones.join(', ')})` : ''}`;
};

/** Cuidados en cama en /hoy: cambio de postura, piel y sábanas, movilización y comer incorporada. */
export default function BedCare({ elder, recorder, names, disabled, onSaved }: Props) {
  const { t, l, lang } = useT();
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
      setMsg({ where, text: error ? `${t('No se pudo guardar', 'Could not save')}: ${error}` : done });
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
    run('POSTURA', () => save({ kind: 'POSTURA', position }), t(`Anotado: ${label(POSITIONS, position).toLowerCase()}. Próximo cambio en ${hours} horas.`, `Logged: ${l(label(POSITIONS, position)).toLowerCase()}. Next change in ${hours} hours.`));

  const saveSkin = async () => {
    const row = { kind: 'PIEL', areas: skinAreas, creamApplied: cream, linensOk: linens, skinFinding: finding, note: skinNote.trim() || null };
    const alert = skinAlert(eName, { ...row, doneAt: '' });
    const ok = await run('PIEL', () => save(row, alert), (lang === 'en' ? skinAdviceEn(finding) : skinAdvice({ ...row, doneAt: '' })) ?? t('Anotado: revisión de piel y cama.', 'Logged: skin and bed check.'));
    if (ok) {
      setSkinAreas([]);
      setCream(false);
      setLinens(false);
      setFinding('');
      setSkinNote('');
    }
  };

  const saveMobility = async () => {
    const ok = await run('MOVILIZACION', () => save({ kind: 'MOVILIZACION', areas: parts }), t('Anotado: movilización.', 'Logged: gentle movement.'));
    if (ok) setParts([]);
  };

  const dailyTone = (done: boolean): Tone => (done ? 'green' : today.dailyDue ? 'red' : 'yellow');
  const dailyBadge = (done: boolean) => (done ? t('Hecho hoy', 'Done today') : today.dailyDue ? t('Olvidado', 'Forgotten') : t('Pendiente', 'Pending'));
  const skinTone: Tone = today.skin && today.skin.skinFinding !== 'BIEN' ? 'red' : dailyTone(today.skinChecks > 0);

  const toggles = (items: [string, string][], value: string[], set: (v: string[]) => void, aria: string) => (
    <div className="quick-grid" role="group" aria-label={aria}>
      {items.map(([k, lab]) => (
        <button key={k} type="button" className={`big-btn big-btn-alt${value.includes(k) ? ' selected' : ''}`} aria-pressed={value.includes(k)} disabled={off} onClick={() => set(toggle(value, k))}>
          {value.includes(k) && <span aria-hidden="true">✔ </span>}
          {l(lab)}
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
    SIN_REGISTRO: t(`Anote el primer cambio de postura del día. Cada ${hours} horas.`, `Log the first position change of the day. Every ${hours} hours.`),
    AL_DIA: posture.dueAt ? t(`Próximo cambio a las ${hhmm(posture.dueAt)}: ${label(POSITIONS, posture.next).toLowerCase()}.`, `Next change at ${hhmm(posture.dueAt)}: ${l(label(POSITIONS, posture.next)).toLowerCase()}.`) : t('Sin cambios pendientes.', 'No changes pending.'),
    TOCA: t(`Toca cambio de postura ahora: ${label(POSITIONS, posture.next).toLowerCase()}.`, `Time to change her position now: ${l(label(POSITIONS, posture.next)).toLowerCase()}.`),
    ATRASADO: t(`Atrasado ${duration(posture.lateMin)}. Cámbiela ahora: ${label(POSITIONS, posture.next).toLowerCase()}.`, `${duration(posture.lateMin)} late. Change her now: ${l(label(POSITIONS, posture.next)).toLowerCase()}.`),
    NOCHE: t('De noche: siga la indicación de su médico para los cambios de postura.', "At night: follow her doctor's instructions for position changes."),
  }[posture.state];
  const postureBadge = { SIN_REGISTRO: t('Sin registro hoy', 'Nothing logged today'), AL_DIA: t('Al día', 'On schedule'), TOCA: t('Toca ahora', 'Due now'), ATRASADO: t('Atrasado', 'Late'), NOCHE: t('Noche', 'Night') }[posture.state];

  return (
    <div className="bedcare">
      <h3>{t(`Cambio de postura (cada ${hours} horas)`, `Position change (every ${hours} hours)`)}</h3>
      <div className={`dose st-${posture.tone}`} role={posture.state === 'ATRASADO' ? 'alert' : undefined}>
        <p className="st-badge"><span aria-hidden="true">{ICON[posture.tone]}</span> {postureBadge}</p>
        <p className="dose-head">{postureText}</p>
        {posture.last && (
          <p className="dose-state">
            {t('Último', 'Last')}: {(lang === 'en' ? l(label(POSITIONS, posture.last.position)) : label(POSITIONS, posture.last.position)).toLowerCase() || t('sin anotar', 'not logged')}, {formatTime(posture.last.doneAt)}
            {posture.last.recordedBy ? ` · ${attributionLabel(posture.last.recordedBy, null, names, eName, lang)}` : ''}
          </p>
        )}
        <p className="dose-state">
          {t('Hoy', 'Today')}: {today.postureChanges} {today.postureChanges === 1 ? t('cambio', 'change') : t('cambios', 'changes')}
          {today.longestGapMin > 0 ? `. ${t('Mayor tiempo sin cambio', 'Longest time without a change')}: ${duration(today.longestGapMin)}.` : '.'}
        </p>
      </div>
      <div className="quick-grid" role="group" aria-label={t('Postura nueva', 'New position')}>
        {POSITIONS.map(([k, lab]) => (
          <button key={k} type="button" className={`big-btn${k === posture.next ? '' : ' big-btn-alt'}`} disabled={off} onClick={() => void savePosture(k)}>
            {l(lab)}
            {k === posture.next && <span className="bedcare-next"> ({t('sugerido', 'suggested')})</span>}
          </button>
        ))}
      </div>
      {msgFor('POSTURA')}
      <p className="help">
        {t('Use almohadas entre las rodillas y bajo las pantorrillas para que los talones no toquen la cama. Un colchón de aire de presión alterna (antiescaras) ayuda mucho.', 'Use pillows between the knees and under the calves so the heels do not touch the bed. An alternating-pressure air mattress (anti-bedsore) helps a lot.')}
      </p>

      <h3>{t('Piel y cama (una vez al día)', 'Skin and bed (once a day)')}</h3>
      <div className={`dose st-${skinTone}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[skinTone]}</span> {today.skin && today.skin.skinFinding !== 'BIEN' ? t('Revisar', 'Check') : dailyBadge(today.skinChecks > 0)}</p>
        <p className="dose-head">{today.skin ? (lang === 'en' ? skinSummaryEn(today.skin, l) : bedCareLabel(today.skin)) : t(`Revise la piel, ponga crema y acomode las sábanas antes de las ${DAILY_DUE_HHMM}.`, `Check her skin, apply cream and straighten the sheets before ${DAILY_DUE_HHMM}.`)}</p>
      </div>
      <fieldset>
        <legend>{t('Zonas revisadas (las de hueso que se apoyan)', 'Areas checked (the bony ones that press on the bed)')}</legend>
        {toggles(SKIN_AREAS, skinAreas, setSkinAreas, t('Zonas revisadas', 'Areas checked'))}
        <div className="quick-grid">
          {check(cream, setCream, t('Crema neutra aplicada', 'Neutral cream applied'))}
          {check(linens, setLinens, t('Sábanas secas y sin arrugas', 'Sheets dry and wrinkle-free'))}
        </div>
        <div className="quick-grid" role="group" aria-label={t('Cómo está la piel', 'How the skin is')}>
          {SKIN_FINDINGS.map(([k, lab]) => (
            <button key={k} type="button" className={`big-btn big-btn-alt${finding === k ? ' selected' : ''}${k !== 'BIEN' ? ' bedcare-warn' : ''}`} aria-pressed={finding === k} disabled={off} onClick={() => setFinding(k)}>
              {finding === k && <span aria-hidden="true">✔ </span>}
              {l(lab)}
            </button>
          ))}
        </div>
        <label className="quick-text">
          {t('Nota (opcional)', 'Note (optional)')}
          <input value={skinNote} onChange={(e) => setSkinNote(e.target.value)} disabled={off} placeholder={t('Ej.: talón derecho más rojo que ayer', 'E.g.: right heel redder than yesterday')} />
        </label>
        <button type="button" className="big-btn" disabled={off || !finding} onClick={() => void saveSkin()}>
          {t('Guardar piel y cama', 'Save skin and bed')}
        </button>
        {!finding && <p className="help">{t('Elija cómo está la piel para poder guardar.', 'Choose how the skin is in order to save.')}</p>}
        {msgFor('PIEL')}
      </fieldset>

      <h3>{t('Movilización suave (una vez al día)', 'Gentle movement (once a day)')}</h3>
      <div className={`dose st-${dailyTone(today.mobility > 0)}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[dailyTone(today.mobility > 0)]}</span> {dailyBadge(today.mobility > 0)}</p>
        <p className="dose-head">{today.mobility > 0 ? t(`Hecha hoy${today.mobility > 1 ? ` (${today.mobility} veces)` : ''}.`, `Done today${today.mobility > 1 ? ` (${today.mobility} times)` : ''}.`) : t('Mueva suavemente brazos, muñecas, piernas y tobillos.', 'Gently move arms, wrists, legs and ankles.')}</p>
        <p className="dose-state">{t('Pregunte a su médico o fisioterapeuta qué ejercicios hacer. Movimientos lentos, sin forzar y sin causar dolor.', 'Ask her doctor or physiotherapist which exercises to do. Slow movements, without forcing and without causing pain.')}</p>
      </div>
      <fieldset>
        <legend>{t('Qué movió', 'What you moved')}</legend>
        {toggles(MOBILITY_PARTS, parts, setParts, t('Partes movilizadas', 'Parts moved'))}
        <button type="button" className="big-btn" disabled={off || parts.length === 0} onClick={() => void saveMobility()}>
          {t('Guardar movilización', 'Save movement')}
        </button>
        {msgFor('MOVILIZACION')}
      </fieldset>

      <h3>{t('Para comer y beber', 'For eating and drinking')}</h3>
      <div className="dose st-yellow">
        <p className="st-badge"><span aria-hidden="true">{ICON.yellow}</span> {t('Siempre', 'Always')}</p>
        <p className="dose-head">{t('Incorpórela a 45° o más (mejor 90°) con almohadas o la cama articulada antes de darle comida o líquidos.', 'Sit her up at 45° or more (ideally 90°) with pillows or the adjustable bed before giving food or fluids.')}</p>
        <p className="dose-state">{t('Que siga así 30 minutos después de comer. Bocados pequeños y despacio, para evitar atragantamientos.', 'Keep her that way for 30 minutes after eating. Small bites, slowly, to avoid choking.')}</p>
      </div>
    </div>
  );
}
