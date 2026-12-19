import { useRef, useState } from 'react';
import { useT } from '../lib/i18n';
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
  const { t, l } = useT();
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
      {items.map(([k, lab]) => (
        <button key={k} type="button" className={`big-btn${value === k ? ' selected' : ''}`} aria-pressed={value === k} disabled={disabled} onClick={() => set(value === k ? '' : k)}>
          {l(lab)}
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
          <button type="button" className="btn" aria-label={listening ? t('Detener dictado', 'Stop dictation') : t('Dictar con el micrófono', 'Dictate with the microphone')} onClick={dictate}>
            {listening ? '⏹' : '🎤'}
          </button>
        )}
      </span>
    </label>
  );

  const pick = (items: [string, string][], active: string | undefined, onPick: (k: string) => void, label: string) => (
    <div className="quick-grid" role="group" aria-label={label}>
      {items.map(([k, lab]) => (
        <button key={k} type="button" className={`big-btn${active === k ? ' selected' : ''}`} aria-pressed={active === k} disabled={disabled} onClick={() => onPick(k)}>
          {l(lab)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="quicklog">
      <fieldset>
        <legend>{t('Comida', 'Food')}</legend>
        {pick(MEAL_RATINGS, panel?.kind === 'MEAL' ? panel.rating : undefined, (rating) => open({ kind: 'MEAL', rating }), t('Cómo comió', 'How she ate'))}
        {panel?.kind === 'MEAL' && (
          <div className="quick-panel">
            <p className="quick-reminder">{t('Antes de darle de comer: incorporada a 45° o más.', 'Before feeding her: sitting up at 45° or more.')}</p>
            {chips(MEAL_MOMENTS, moment, (v) => v && setMoment(v as typeof moment), t('Momento', 'Meal'))}
            {textField(t('¿Qué comió?', 'What did she eat?'))}
            <button type="button" className="big-btn" disabled={disabled} onClick={() => void save({ type: 'MEAL', value: panel.rating === 'NO_COMIO' ? 'no' : 'yes', rating: panel.rating, mealMoment: moment, text })}>
              {t('Guardar', 'Save')}
            </button>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>{t('Líquidos', 'Fluids')}</legend>
        {pick(LIQUID_TYPES, panel?.kind === 'LIQUID' ? panel.liquidType : undefined, (liquidType) => open({ kind: 'LIQUID', liquidType }), t('Qué tomó', 'What she drank'))}
        {panel?.kind === 'LIQUID' && (
          <div className="quick-panel">
            {chips(LIQUID_AMOUNTS, amount, setAmount, t('Cantidad (opcional)', 'Amount (optional)'))}
            {panel.liquidType === 'OTRO' && textField(t('¿Qué tomó?', 'What did she drink?'), true)}
            <button type="button" className="big-btn" disabled={disabled || (panel.liquidType === 'OTRO' && !text.trim())} onClick={() => void save({ type: 'LIQUID', value: panel.liquidType.toLowerCase(), liquidType: panel.liquidType, amount: amount || null, text: panel.liquidType === 'OTRO' ? text : null })}>
              {t('Guardar', 'Save')}
            </button>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>{t('Sueño (anoche)', 'Sleep (last night)')}</legend>
        {pick(SLEEP_HOURS.map(([k, l]) => [k, l] as [string, string]), panel?.kind === 'SLEEP' ? panel.hours : undefined, (hours) => open({ kind: 'SLEEP', hours }), t('Cuántas horas durmió', 'How many hours she slept'))}
        {panel?.kind === 'SLEEP' && (
          <div className="quick-panel">
            {chips(SLEEP_QUALITY, quality, setQuality, t('Cómo durmió (opcional)', 'How she slept (optional)'))}
            <button type="button" className="big-btn" disabled={disabled} onClick={() => void save({ type: 'SLEEP', value: panel.hours, sleepHours: SLEEP_HOURS.find(([k]) => k === panel.hours)?.[2] ?? null, sleepQuality: quality || null })}>
              {t('Guardar', 'Save')}
            </button>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>{t('Baño', 'Bathroom')}</legend>
        <p className="quick-sub">{t('Evacuación: ¿cómo fue?', 'Bowel movement: how was it?')}</p>
        {pick(BRISTOL, panel?.kind === 'BOWEL' ? panel.bristol : undefined, (bristol) => open({ kind: 'BOWEL', bristol }), t('Cómo fue la evacuación', 'How the bowel movement was'))}
        {panel?.kind === 'BOWEL' && (
          <div className="quick-panel">
            {chips(BLOOD, blood, (v) => setBlood(v || 'NO'), t('¿Tenía sangre?', 'Was there blood?'))}
            {chips([['SI', t('Con esfuerzo o dolor', 'With straining or pain')]], strain ? 'SI' : '', (v) => setStrain(v === 'SI'), t('Esfuerzo', 'Straining'))}
            <button type="button" className="big-btn" disabled={disabled} onClick={() => void save({ type: 'BOWEL', value: panel.bristol, bowelType: Number(panel.bristol), blood, strain })}>
              {t('Guardar', 'Save')}
            </button>
          </div>
        )}
        <p className="quick-sub">{t('Orina (un toque guarda)', 'Urine (one tap saves)')}</p>
        {pick(URINE, undefined, (urine) => void save({ type: 'URINE', value: urine.toLowerCase(), urine }), t('Cómo fue la orina', 'How the urine was'))}
      </fieldset>

      <fieldset>
        <legend>{t('Señales que notó (un toque guarda)', 'Signs she noticed (one tap saves)')}</legend>
        {pick(SIGNS, undefined, (sign) => void save({ type: 'SIGN', value: sign.toLowerCase(), sign }), t('Señales', 'Signs'))}
        <p className="help">{t('No son diagnósticos. Se guardan para verlas en Análisis y comentarlas con su médico.', 'These are not diagnoses. They are saved so you can see them in Insights and talk about them with her doctor.')}</p>
      </fieldset>

      <fieldset className="mood">
        <legend>{t('Ánimo', 'Mood')}</legend>
        {pick(MOODS, panel?.kind === 'MOOD' ? panel.moodValue : undefined, (moodValue) => {
          if (moodValue === 'DOLOR' || moodValue === 'OTRO') open({ kind: 'MOOD', moodValue });
          else void save({ type: 'MOOD', value: moodValue.toLowerCase(), moodValue });
        }, t('Cómo está', 'How she is'))}
        {panel?.kind === 'MOOD' && panel.moodValue === 'DOLOR' && (
          <div className="quick-panel">
            {chips(PAIN_LOCATIONS, place, setPlace, t('¿Dónde le duele?', 'Where does it hurt?'))}
            {chips(PAIN_INTENSITIES, intensity, setIntensity, t('Intensidad (opcional)', 'Intensity (optional)'))}
            {textField(t('Más detalle (opcional)', 'More detail (optional)'))}
            <button type="button" className="big-btn" disabled={disabled || !place} onClick={() => void save({ type: 'MOOD', value: 'dolor', moodValue: 'DOLOR', painLocation: place, painIntensity: intensity || null, text })}>
              {t('Guardar', 'Save')}
            </button>
          </div>
        )}
        {panel?.kind === 'MOOD' && panel.moodValue === 'OTRO' && (
          <div className="quick-panel">
            {textField(t('Explique cómo está', 'Explain how she is'), true)}
            <button type="button" className="big-btn" disabled={disabled || !text.trim()} onClick={() => void save({ type: 'MOOD', value: 'otro', moodValue: 'OTRO', text })}>
              {t('Guardar', 'Save')}
            </button>
          </div>
        )}
      </fieldset>
    </div>
  );
}
