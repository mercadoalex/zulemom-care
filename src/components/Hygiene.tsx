import { useEffect, useState } from 'react';
import { HYGIENE_FINDINGS, duration, type BedCareIn, type Tone } from '../../amplify/functions/shared/bedcare';
import {
  DENTURE_TIMES, bathEveryDays, dayHygiene, daysSince, diaperHours, diaperStatus, hygieneAdviceParts, hygieneAlert, lastTask,
} from '../../amplify/functions/shared/hygiene';
import { mxNow } from '../../amplify/functions/shared/time';
import { attributionLabel } from '../lib/attribution';
import { useT } from '../lib/i18n';
import { formatTime, hhmm } from '../lib/time';
import { elderName, type ElderLite } from '../lib/types';
import { useBedCare } from '../lib/useBedCare';

type Props = { elder: ElderLite; recorder: string; names: ReadonlyMap<string, string>; disabled?: boolean; onSaved?: () => void };
type Where = 'PANAL' | 'BOCA' | 'PIES' | 'BANO' | 'OTROS';

const ICON: Record<Tone, string> = { green: '✔', yellow: '⏰', red: '⚠', gray: '○' };
const findingLabel = (k: string) => HYGIENE_FINDINGS.find(([x]) => x === k)?.[1] ?? k;

/**
 * Aseo en /hoy (pestaña "Aseo"): pañal y protector de cama (con su reloj), dentadura y boca, revisión de pies, baño,
 * ropa y sábanas, cabello y uñas. Botones grandes, un toque por cuidado. Lo que se nota y conviene que sepa la familia
 * (pies, boca, orina) manda un aviso. Lógica en amplify/functions/shared/hygiene.ts.
 */
export default function Hygiene({ elder, recorder, names, disabled, onSaved }: Props) {
  const { t, l, lang } = useT();
  const { events, aseo, save } = useBedCare(elder, recorder);
  const [now, setNow] = useState(() => new Date());
  const [msg, setMsg] = useState<{ where: Where; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [diaperNotes, setDiaperNotes] = useState<string[]>([]);
  const eName = elderName(elder);
  const hours = diaperHours(elder);
  const bathDays = bathEveryDays(elder);
  const off = disabled || busy;

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const all: BedCareIn[] = [...events.filter((e) => e.kind !== 'ASEO'), ...aseo];
  const diaper = diaperStatus(all, now, hours);
  const day = dayHygiene(all, mxNow(now).ymd, now);
  const lastBath = lastTask(aseo, 'BANO');
  const lastHair = lastTask(aseo, 'CABELLO');
  const lastNails = lastTask(aseo, 'UNAS');
  const bathAgo = lastBath ? daysSince(lastBath.doneAt, now) : undefined;
  const bathDue = bathAgo === undefined || bathAgo >= bathDays;

  /** Guarda un registro de aseo con lo hecho y lo notado; avisa a la familia si hace falta y muestra el consejo. */
  const record = async (where: Where, areas: string[], findings: string[], done: string) => {
    setBusy(true);
    try {
      const row = { kind: 'ASEO', areas, findings };
      const error = await save(row, hygieneAlert(eName, { ...row, doneAt: '' }));
      const advice = hygieneAdviceParts({ ...row, doneAt: '' }).map(l).join(' ');
      setMsg({ where, text: error ? `${t('No se pudo guardar', 'Could not save')}: ${error}` : `${done}${advice ? ` ${advice}` : ''}` });
      setNow(new Date());
      if (!error) onSaved?.();
      return !error;
    } finally {
      setBusy(false);
    }
  };

  const change = async (areas: string[], done: string) => {
    if (await record('PANAL', areas, diaperNotes, done)) setDiaperNotes([]);
  };

  const msgFor = (where: Where) => <p className="hoy-status" role="status" aria-live="polite">{msg?.where === where ? msg.text : ''}</p>;
  const toggleNote = (k: string) => setDiaperNotes((xs) => (xs.includes(k) ? xs.filter((x) => x !== k) : [...xs, k]));
  const by = (e?: BedCareIn) => (e?.recordedBy ? ` · ${attributionLabel(e.recordedBy, null, names, eName, lang)}` : '');
  const ago = (e?: BedCareIn) => {
    if (!e) return t('sin registro en 2 semanas', 'not logged in 2 weeks');
    const d = daysSince(e.doneAt, now);
    return d === 0 ? t('hoy', 'today') : d === 1 ? t('ayer', 'yesterday') : t(`hace ${d} días`, `${d} days ago`);
  };
  const dailyTone = (done: boolean): Tone => (done ? 'green' : day.dailyDue ? 'red' : 'yellow');
  const mouthTone: Tone = day.findings.includes('BOCA_LLAGA') ? 'red' : dailyTone(day.dentures > 0);
  const feetTone: Tone = day.findings.includes('PIES_HERIDA') ? 'red' : dailyTone(day.feetChecked);
  const dailyBadge = (done: boolean) => (done ? t('Hecho hoy', 'Done today') : day.dailyDue ? t('Olvidado', 'Missed') : t('Pendiente', 'Pending'));

  const diaperText = {
    PIDE: t(`${eName} pidió que la cambien${diaper.request ? ` a las ${hhmm(new Date(diaper.request.doneAt))}` : ''}. Cámbiela ahora.`, `${eName} asked to be changed${diaper.request ? ` at ${hhmm(new Date(diaper.request.doneAt))}` : ''}. Change her now.`),
    SIN_REGISTRO: t(`Anote el primer cambio del día. Si no sabe antes, cada ${hours} horas.`, `Log the first change of the day. If you don't know sooner, every ${hours} hours.`),
    AL_DIA: diaper.dueAt ? t(`Próxima revisión a las ${hhmm(diaper.dueAt)}, o antes si hace falta.`, `Next check at ${hhmm(diaper.dueAt)}, or sooner if needed.`) : '',
    TOCA: t('Toca revisar el pañal ahora.', 'Time to check the diaper now.'),
    ATRASADO: t(`Atrasado ${duration(diaper.lateMin)}. Revísela y cámbiela ahora.`, `${duration(diaper.lateMin)} late. Check and change her now.`),
    NOCHE: t('De noche: cámbiela cada vez que haga falta.', 'At night: change her whenever needed.'),
  }[diaper.state];
  const diaperBadge = { PIDE: t('Pide cambio', 'Asked to be changed'), SIN_REGISTRO: t('Sin registro hoy', 'Not logged today'), AL_DIA: t('Al día', 'Up to date'), TOCA: t('Toca ahora', 'Due now'), ATRASADO: t('Atrasado', 'Late'), NOCHE: t('Noche', 'Night') }[diaper.state];

  const btn = (text: string, onClick: () => void, alt = true, warn = false) => (
    <button type="button" className={`big-btn${alt ? ' big-btn-alt' : ''}${warn ? ' bedcare-warn' : ''}`} disabled={off} onClick={onClick}>
      {text}
    </button>
  );

  return (
    <div className="bedcare hygiene">
      <h3>{t(`Pañal y protector de cama (revisar cada ${hours} horas)`, `Diaper and bed protector (check every ${hours} hours)`)}</h3>
      <div className={`dose st-${diaper.tone}`} role={diaper.state === 'PIDE' || diaper.state === 'ATRASADO' ? 'alert' : undefined}>
        <p className="st-badge"><span aria-hidden="true">{ICON[diaper.tone]}</span> {diaperBadge}</p>
        <p className="dose-head">{diaperText}</p>
        {diaper.last && (
          <p className="dose-state">
            {t('Último cambio', 'Last change')}: {formatTime(diaper.last.doneAt)}{by(diaper.last)}
          </p>
        )}
        <p className="dose-state">
          {t('Hoy', 'Today')}: {day.diaperChanges} {day.diaperChanges === 1 ? t('cambio de pañal', 'diaper change') : t('cambios de pañal', 'diaper changes')}
          {day.protectorChanges ? t(`, ${day.protectorChanges} del protector`, `, ${day.protectorChanges} of the bed protector`) : ''}.
        </p>
      </div>
      <div className="quick-grid" role="group" aria-label={t('Qué notó al cambiarla (opcional)', 'What you noticed (optional)')}>
        {['PIEL_IRRITADA', 'ORINA_OLOR'].map((k) => (
          <button key={k} type="button" className={`big-btn big-btn-alt bedcare-warn${diaperNotes.includes(k) ? ' selected' : ''}`} aria-pressed={diaperNotes.includes(k)} disabled={off} onClick={() => toggleNote(k)}>
            {diaperNotes.includes(k) && <span aria-hidden="true">✔ </span>}
            {l(findingLabel(k))}
          </button>
        ))}
      </div>
      <div className="quick-grid" role="group" aria-label={t('Cambio', 'Change')}>
        {btn(t('Cambio de pañal y aseo', 'Diaper change and cleaning'), () => void change(['PANAL', 'ASEO_INTIMO'], t('Anotado: cambio de pañal y aseo.', 'Logged: diaper change and cleaning.')), false)}
        {btn(t('Pañal y protector de cama', 'Diaper and bed protector'), () => void change(['PANAL', 'ASEO_INTIMO', 'PROTECTOR'], t('Anotado: cambio de pañal, aseo y protector de cama.', 'Logged: diaper, cleaning and bed protector.')))}
        {btn(t('Solo el protector de cama', 'Bed protector only'), () => void change(['PROTECTOR'], t('Anotado: protector de cama.', 'Logged: bed protector.')))}
      </div>
      {msgFor('PANAL')}
      <p className="help">
        {t(
          'Si no le da tiempo de ir al baño, cámbiela en cuanto se moje o se ensucie: la humedad sobre la piel causa irritación, llagas e infecciones. Limpie de adelante hacia atrás, seque bien sin tallar y cambie también el protector si se mojó.',
          "If she can't make it to the bathroom, change her as soon as she is wet or soiled: moisture on the skin causes irritation, sores and infections. Clean front to back, pat dry, and change the bed protector too if it got wet.",
        )}
      </p>

      <h3>{t(`Dentadura y boca (${DENTURE_TIMES} veces al día)`, `Dentures and mouth (${DENTURE_TIMES} times a day)`)}</h3>
      <div className={`dose st-${mouthTone}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[mouthTone]}</span> {day.findings.includes('BOCA_LLAGA') ? t('Revisar', 'Check') : t(`${day.dentures} de ${DENTURE_TIMES} hoy`, `${day.dentures} of ${DENTURE_TIMES} today`)}</p>
        <p className="dose-head">{t('Quite la dentadura, cepíllela con agua y jabón neutro, y limpie encías y lengua con una gasa húmeda. De noche, déjela en un vaso con agua limpia.', 'Take out the dentures, brush them with water and mild soap, and wipe gums and tongue with a damp gauze. At night, keep them in a glass of clean water.')}</p>
      </div>
      <div className="quick-grid">
        {btn(t('Dentadura y boca limpias', 'Dentures and mouth cleaned'), () => void record('BOCA', ['DENTADURA'], [], t('Anotado: dentadura y boca.', 'Logged: dentures and mouth.')), false)}
        {btn(t('Llagas, sangrado o dolor en la boca', 'Sores, bleeding or pain in the mouth'), () => void record('BOCA', ['DENTADURA'], ['BOCA_LLAGA'], t('Anotado: dentadura y boca, con llagas o sangrado.', 'Logged: dentures and mouth, with sores or bleeding.')), true, true)}
      </div>
      {msgFor('BOCA')}

      <h3>{t('Revisión de pies (todos los días, por la diabetes)', 'Foot check (every day, because of diabetes)')}</h3>
      <div className={`dose st-${feetTone}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[feetTone]}</span> {day.findings.includes('PIES_HERIDA') ? t('Revisar', 'Check') : dailyBadge(day.feetChecked)}</p>
        <p className="dose-head">{t('Mire planta, talón y entre los dedos. Seque bien entre los dedos y ponga crema, pero no entre ellos.', 'Look at the sole, heel and between the toes. Dry well between the toes and apply lotion, but not between them.')}</p>
      </div>
      <div className="quick-grid">
        {btn(t('Pies bien', 'Feet OK'), () => void record('PIES', ['PIES'], [], t('Anotado: pies revisados.', 'Logged: feet checked.')), false)}
        {btn(t('Herida, ampolla o cambio de color', 'Sore, blister or color change'), () => void record('PIES', ['PIES'], ['PIES_HERIDA'], t('Anotado: pies con herida o ampolla.', 'Logged: feet with a sore or blister.')), true, true)}
      </div>
      {msgFor('PIES')}

      <h3>{t(`Baño completo (cada ${bathDays === 1 ? 'día' : `${bathDays} días`})`, `Full bath (every ${bathDays === 1 ? 'day' : `${bathDays} days`})`)}</h3>
      <div className={`dose st-${bathDue ? (day.dailyDue ? 'red' : 'yellow') : 'green'}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[bathDue ? (day.dailyDue ? 'red' : 'yellow') : 'green']}</span> {bathDue ? t('Toca hoy', 'Due today') : t('Al día', 'Up to date')}</p>
        <p className="dose-head">{t('Último baño', 'Last bath')}: {ago(lastBath)}{by(lastBath)}.</p>
        <p className="dose-state">{t('En cama: con agua tibia, por partes, tapando lo que no se está lavando para que no tenga frío.', 'In bed: with warm water, one part at a time, keeping the rest covered so she stays warm.')}</p>
      </div>
      <div className="quick-grid">
        {btn(t('Baño completo', 'Full bath'), () => void record('BANO', ['BANO', 'ROPA'], [], t('Anotado: baño, ropa y sábanas limpias.', 'Logged: bath, clean clothes and sheets.')), false)}
        {btn(t('Ropa y sábanas limpias', 'Clean clothes and sheets'), () => void record('BANO', ['ROPA'], [], t('Anotado: ropa y sábanas limpias.', 'Logged: clean clothes and sheets.')))}
      </div>
      {msgFor('BANO')}

      <h3>{t('Cabello y uñas', 'Hair and nails')}</h3>
      <div className="dose st-gray">
        <p className="dose-head">{t('Cabello', 'Hair')}: {ago(lastHair)}{by(lastHair)} · {t('Uñas', 'Nails')}: {ago(lastNails)}{by(lastNails)}</p>
        <p className="dose-state">{t('Con diabetes, las uñas de los pies se cortan rectas, sin cortar las esquinas ni la cutícula. Si están gruesas o encarnadas, mejor que las corte un podólogo.', 'With diabetes, toenails are cut straight across, without cutting the corners or the cuticle. If they are thick or ingrown, a podiatrist should cut them.')}</p>
      </div>
      <div className="quick-grid">
        {btn(t('Cabello lavado o peinado', 'Hair washed or combed'), () => void record('OTROS', ['CABELLO'], [], t('Anotado: cabello.', 'Logged: hair.')))}
        {btn(t('Uñas cortadas', 'Nails trimmed'), () => void record('OTROS', ['UNAS'], [], t('Anotado: uñas.', 'Logged: nails.')))}
      </div>
      {msgFor('OTROS')}
    </div>
  );
}
