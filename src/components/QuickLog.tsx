import { useRef, useState } from 'react';
import { mxNow } from '../../amplify/functions/shared/time';
import {
  BLOOD, BRISTOL, LIQUID_AMOUNTS, LIQUID_TYPES, MEAL_MOMENTS, MEAL_RATINGS, MOODS, PAIN_INTENSITIES, PAIN_LOCATIONS, SIGNS, SLEEP_HOURS, SLEEP_QUALITY, URINE, mealMomentFor,
  type QuickLogFields,
} from '../../amplify/functions/shared/quicklog';

type Panel =
  | { kind: 'MEAL'; rating: string }
  | { kind: 'LIQUID'; liquidType: string }
  | { kind: 'MOOD'; moodValue: string }
  | { kind: 'SLEEP'; hours: string }
  | { kind: 'BOWEL'; bristol: string }
  | null;

type Recognition = { lang: string; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start(): void; stop(): void };
const speechCtor = (): (new () => Recognition) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** Registro rápido: comida, líquidos y ánimo. Dos toques como mínimo: opción + Guardar (el ánimo simple guarda al tocar). */
export default function QuickLog({ disabled, onSave }: { disabled: boolean; onSave: (f: QuickLogFields) => Promise<void> }) {
  const [panel, setPanel] = useState<Panel>(null);
  const [moment, setMoment] = useState(() => mealMomentFor(mxNow().minutes));
  const [amount, setAmount] = useState('');
  const [place, setPlace] = useState('');
  const [intensity, setIntensity] = useState('');
  const [text, setText] = useState('');
  const [quality, setQuality] = useState('');
  const [blood, setBlood] = useState('NO');
  const [strain, setStrain] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const canDictate = typeof window !== 'undefined' && !!speechCtor();

  const open = (p: Panel) => {
    setPanel(p);
    setMoment(mealMomentFor(mxNow().minutes));
    setAmount('');
    setPlace('');
    setIntensity('');
    setText('');
    setQuality('');
    setBlood('NO');
    setStrain(false);
  };

  const dictate = () => {
    const C = speechCtor();
    if (!C) return;
    if (listening) return rec.current?.stop();
    const r = new C();
    r.lang = 'es-MX';
    r.interimResults = false;
    r.onresult = (e) => setText((prev) => `${prev} ${e.results[0][0].transcript}`.trim());
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  const save = async (f: QuickLogFields) => {
    await onSave({ ...f, text: f.text?.trim() || null });
    setPanel(null);
  };

  const chips = (items: [string, string][], value: string, set: (v: string) => void, label: string) => (
    <div className="quick-grid" role="group" aria-label={label}>
      {items.map(([k, l]) => (
        <button key={k} type="button" className={`big-btn${value === k ? ' selected' : ''}`} aria-pressed={value === k} disabled={disabled} onClick={() => set(value === k ? '' : k)}>
          {l}
        </button>
      ))}
    </div>
  );

  const textField = (label: string, required = false) => (
    <label className="quick-text">
      {label}
      <span className="quick-text-row">
        <input type="text" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} required={required} />
        {canDictate && (
          <button type="button" className="btn" aria-label={listening ? 'Detener dictado' : 'Dictar con el micrófono'} onClick={dictate}>
            {listening ? '⏹' : '🎤'}
          </button>
        )}
      </span>
    </label>
  );

  const pick = (items: [string, string][], active: string | undefined, onPick: (k: string) => void, label: string) => (
    <div className="quick-grid" role="group" aria-label={label}>
      {items.map(([k, l]) => (
        <button key={k} type="button" className={`big-btn${active === k ? ' selected' : ''}`} aria-pressed={active === k} disabled={disabled} onClick={() => onPick(k)}>
          {l}
        </button>
      ))}
    </div>
  );

  return (
    <div className="quicklog">
      <fieldset>
        <legend>Comida</legend>
        {pick(MEAL_RATINGS, panel?.kind === 'MEAL' ? panel.rating : undefined, (rating) => open({ kind: 'MEAL', rating }), 'Cómo comió')}
        {panel?.kind === 'MEAL' && (
          <div className="quick-panel">
            <p className="quick-reminder">Antes de darle de comer: incorporada a 45° o más.</p>
            {chips(MEAL_MOMENTS, moment, (v) => v && setMoment(v as typeof moment), 'Momento')}
            {textField('¿Qué comió?')}
            <button type="button" className="big-btn" disabled={disabled} onClick={() => void save({ type: 'MEAL', value: panel.rating === 'NO_COMIO' ? 'no' : 'yes', rating: panel.rating, mealMoment: moment, text })}>
              Guardar
            </button>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>Líquidos</legend>
        {pick(LIQUID_TYPES, panel?.kind === 'LIQUID' ? panel.liquidType : undefined, (liquidType) => open({ kind: 'LIQUID', liquidType }), 'Qué tomó')}
        {panel?.kind === 'LIQUID' && (
          <div className="quick-panel">
            {chips(LIQUID_AMOUNTS, amount, setAmount, 'Cantidad (opcional)')}
            {panel.liquidType === 'OTRO' && textField('¿Qué tomó?', true)}
            <button type="button" className="big-btn" disabled={disabled || (panel.liquidType === 'OTRO' && !text.trim())} onClick={() => void save({ type: 'LIQUID', value: panel.liquidType.toLowerCase(), liquidType: panel.liquidType, amount: amount || null, text: panel.liquidType === 'OTRO' ? text : null })}>
              Guardar
            </button>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>Sueño (anoche)</legend>
        {pick(SLEEP_HOURS.map(([k, l]) => [k, l] as [string, string]), panel?.kind === 'SLEEP' ? panel.hours : undefined, (hours) => open({ kind: 'SLEEP', hours }), 'Cuántas horas durmió')}
        {panel?.kind === 'SLEEP' && (
          <div className="quick-panel">
            {chips(SLEEP_QUALITY, quality, setQuality, 'Cómo durmió (opcional)')}
            <button type="button" className="big-btn" disabled={disabled} onClick={() => void save({ type: 'SLEEP', value: panel.hours, sleepHours: SLEEP_HOURS.find(([k]) => k === panel.hours)?.[2] ?? null, sleepQuality: quality || null })}>
              Guardar
            </button>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>Baño</legend>
        <p className="quick-sub">Evacuación: ¿cómo fue?</p>
        {pick(BRISTOL, panel?.kind === 'BOWEL' ? panel.bristol : undefined, (bristol) => open({ kind: 'BOWEL', bristol }), 'Cómo fue la evacuación')}
        {panel?.kind === 'BOWEL' && (
          <div className="quick-panel">
            {chips(BLOOD, blood, (v) => setBlood(v || 'NO'), '¿Tenía sangre?')}
            {chips([['SI', 'Con esfuerzo o dolor']], strain ? 'SI' : '', (v) => setStrain(v === 'SI'), 'Esfuerzo')}
            <button type="button" className="big-btn" disabled={disabled} onClick={() => void save({ type: 'BOWEL', value: panel.bristol, bowelType: Number(panel.bristol), blood, strain })}>
              Guardar
            </button>
          </div>
        )}
        <p className="quick-sub">Orina (un toque guarda)</p>
        {pick(URINE, undefined, (urine) => void save({ type: 'URINE', value: urine.toLowerCase(), urine }), 'Cómo fue la orina')}
      </fieldset>

      <fieldset>
        <legend>Señales que notó (un toque guarda)</legend>
        {pick(SIGNS, undefined, (sign) => void save({ type: 'SIGN', value: sign.toLowerCase(), sign }), 'Señales')}
        <p className="help">No son diagnósticos. Se guardan para verlas en Análisis y comentarlas con su médico.</p>
      </fieldset>

      <fieldset className="mood">
        <legend>Ánimo</legend>
        {pick(MOODS, panel?.kind === 'MOOD' ? panel.moodValue : undefined, (moodValue) => {
          if (moodValue === 'DOLOR' || moodValue === 'OTRO') open({ kind: 'MOOD', moodValue });
          else void save({ type: 'MOOD', value: moodValue.toLowerCase(), moodValue });
        }, 'Cómo está')}
        {panel?.kind === 'MOOD' && panel.moodValue === 'DOLOR' && (
          <div className="quick-panel">
            {chips(PAIN_LOCATIONS, place, setPlace, '¿Dónde le duele?')}
            {chips(PAIN_INTENSITIES, intensity, setIntensity, 'Intensidad (opcional)')}
            {textField('Más detalle (opcional)')}
            <button type="button" className="big-btn" disabled={disabled || !place} onClick={() => void save({ type: 'MOOD', value: 'dolor', moodValue: 'DOLOR', painLocation: place, painIntensity: intensity || null, text })}>
              Guardar
            </button>
          </div>
        )}
        {panel?.kind === 'MOOD' && panel.moodValue === 'OTRO' && (
          <div className="quick-panel">
            {textField('Explique cómo está', true)}
            <button type="button" className="big-btn" disabled={disabled || !text.trim()} onClick={() => void save({ type: 'MOOD', value: 'otro', moodValue: 'OTRO', text })}>
              Guardar
            </button>
          </div>
        )}
      </fieldset>
    </div>
  );
}
