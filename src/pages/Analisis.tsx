import { useEffect, useMemo, useState } from 'react';
import { repositionHours, type BedCareIn } from '../../amplify/functions/shared/bedcare';
import { daySeries, insights, LIQUID_GOAL_ML, SLEEP_REF_H, type Insight } from '../../amplify/functions/shared/insights';
import type { LogIn } from '../../amplify/functions/shared/report';
import { bpLevel, bpLimits, weightTrend, type VitalIn } from '../../amplify/functions/shared/vitals';
import { Link } from 'react-router-dom';
import Chart from '../components/Chart';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { elderName } from '../lib/types';
import { useElder } from '../lib/useElder';

const PERIODS = [7, 14, 30] as const;
/** Se cargan 45 días: el periodo más largo más el margen para la tendencia del peso (~30 días antes). */
const LOAD_DAYS = 45;
const C = { navy: '#1B2A4A', coral: '#D95D39', red: '#9B1C1C', green: '#2E7D32', amber: '#B88A00' };
const TONE: Record<Insight['tone'], { es: string; en: string; icon: string }> = {
  red: { es: 'Atención', en: 'Attention', icon: '⚠' },
  yellow: { es: 'Observar', en: 'Keep an eye on it', icon: '⏰' },
  green: { es: 'Bien', en: 'Good', icon: '✔' },
};
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/** Análisis de hábitos: observaciones con reglas explícitas y gráficas SVG. Orientación para la familia, no diagnóstico. */
export default function Analisis() {
  const client = getClient();
  const { t, lang } = useT();
  const { elders, elder, setElderId, loaded } = useElder();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(14);
  const [data, setData] = useState<{ logs: LogIn[]; vitals: VitalIn[]; bedcare: BedCareIn[] } | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!elder) return;
    const since = new Date(Date.now() - LOAD_DAYS * 86_400_000).toISOString();
    void Promise.all([
      client.models.CareLog.listCareLogByElderId({ elderId: elder.id }, { filter: { createdAt: { ge: since } } }),
      client.models.VitalReading.listVitalReadingByElderIdAndMeasuredAt({ elderId: elder.id, measuredAt: { ge: since } }),
      client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: { ge: since } }),
    ]).then(([l, v, b]) => {
      setData({ logs: l.data as LogIn[], vitals: v.data as VitalIn[], bedcare: b.data as BedCareIn[] });
      setNow(new Date());
    });
  }, [client, elder]);

  const limits = useMemo(() => bpLimits(elder), [elder]);
  const hours = repositionHours(elder);
  const input = useMemo(() => (data ? { ...data, limits, repositionHours: hours, days, now, lang } : null), [data, limits, hours, days, now, lang]);
  const series = useMemo(() => (input ? daySeries(input) : []), [input]);
  const found = useMemo(() => (input ? insights(input) : []), [input]);

  if (loaded && !elder) {
    return (
      <section aria-labelledby="t-an">
        <h1 id="t-an">{t('Análisis', 'Analysis')}</h1>
        <p className="empty">{t('Todavía no hay una persona registrada.', 'No person has been registered yet.')}</p>
      </section>
    );
  }

  const name = elder ? elderName(elder) : t('la persona', 'the person');
  const labels = series.map((d) => d.label);
  const done = series.filter((d) => !d.partial);
  const bpDays = done.filter((d) => d.sys !== undefined);
  const bpOff = bpDays.filter((d) => bpLevel(d.sys!, d.dia!, limits) !== 'NORMAL').length;
  const w = data ? weightTrend(data.vitals) : {};
  const liquidAvg = avg(done.filter((d) => d.liquidsMl > 0).map((d) => d.liquidsMl));
  const sleepAvg = avg(done.filter((d) => d.sleepHours !== undefined).map((d) => d.sleepHours!));
  const meals = done.reduce((n, d) => n + d.meals, 0);
  const poor = done.reduce((n, d) => n + d.mealsPoor, 0);
  const bowels = series.reduce((n, d) => n + d.bowels, 0);
  const lastBowel = [...series].reverse().find((d) => d.bowels > 0);
  const postureTarget = Math.floor(15 / hours);

  return (
    <section className="analisis" aria-labelledby="t-an">
      <h1 id="t-an">{t(`Análisis de ${name}`, `Analysis for ${name}`)}</h1>
      <p className="an-intro">
        {t('Lo que muestran los registros de la cuidadora y la familia. Es orientación para cuidar mejor y para llevar a la consulta: ', 'What the caregiver and family logs show. It is guidance to care better and to bring to appointments: ')}
        <strong>{t('no es un diagnóstico', 'it is not a diagnosis')}</strong>.{' '}
        {t('Si algo le preocupa, coméntelo con su médico.', "If something worries you, talk to her doctor.")}
      </p>
      {elders.length > 1 && (
        <label>
          {t('Persona', 'Person')}{' '}
          <select value={elder?.id ?? ''} onChange={(e) => setElderId(e.target.value)}>
            {elders.map((e) => <option key={e.id} value={e.id}>{elderName(e)}</option>)}
          </select>
        </label>
      )}
      <p>
        <Link className="ui-btn ui-btn-primary" to={`/reporte?dias=${days}`}>{t('Reporte para el médico (PDF)', 'Report for the doctor (PDF)')}</Link>
      </p>
      <div className="an-periods" role="group" aria-label={t('Periodo', 'Period')}>
        {PERIODS.map((p) => (
          <button key={p} type="button" className={`btn${days === p ? ' cfg-on' : ''}`} aria-pressed={days === p} onClick={() => setDays(p)}>
            {t(`Últimos ${p} días`, `Last ${p} days`)}
          </button>
        ))}
      </div>

      {!data ? (
        <p className="empty">{t('Cargando…', 'Loading…')}</p>
      ) : (
        <>
          <h2>{t('Lo que conviene revisar', 'What is worth checking')}</h2>
          {found.length === 0 && <p className="empty">{t('Con lo registrado en este periodo no hay nada que destacar. Mientras más se registre, más útil es el análisis.', 'Nothing stands out in what was logged in this period. The more is logged, the more useful the analysis.')}</p>}
          <ul className="an-insights">
            {found.map((i) => (
              <li key={i.id} className={`dose st-${i.tone}`}>
                <p className="st-badge"><span aria-hidden="true">{TONE[i.tone].icon}</span> {lang === 'en' ? TONE[i.tone].en : TONE[i.tone].es}</p>
                <h3 className="an-title">{i.title}</h3>
                <p className="dose-state">{i.detail}</p>
                {i.actions.length > 0 && (
                  <ul className="an-actions">
                    {i.actions.map((a) => <li key={a}>{a}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>

          <h2>{t('Gráficas', 'Charts')}</h2>
          <div className="an-charts">
            <Chart
              title={t('Presión arterial', 'Blood pressure')}
              summary={bpDays.length ? t(`${bpDays.length} días medidos; ${bpOff} fuera de los límites (${limits.highSys}/${limits.highDia}).`, `${bpDays.length} days measured; ${bpOff} outside the limits (${limits.highSys}/${limits.highDia}).`) : t('Sin mediciones en el periodo.', 'No readings in the period.')}
              kind="line" labels={labels} unit="mmHg"
              series={[{ name: t('Número de arriba (sistólica)', 'Top number (systolic)'), color: C.navy, values: series.map((d) => d.sys) }, { name: t('Número de abajo (diastólica)', 'Bottom number (diastolic)'), color: C.coral, values: series.map((d) => d.dia), dashed: true }]}
              refs={[{ value: limits.highSys, label: t(`Alta ${limits.highSys}`, `High ${limits.highSys}`), color: C.red }, { value: limits.highDia, label: t(`Alta ${limits.highDia}`, `High ${limits.highDia}`), color: C.red }]}
            />
            <Chart
              title={t('Peso', 'Weight')}
              summary={w.latest ? t(`Último: ${w.latest.kg} kg${w.deltaMonthKg !== undefined ? `; cambio en un mes: ${w.deltaMonthKg > 0 ? '+' : ''}${w.deltaMonthKg} kg` : ''}.`, `Latest: ${w.latest.kg} kg${w.deltaMonthKg !== undefined ? `; change in a month: ${w.deltaMonthKg > 0 ? '+' : ''}${w.deltaMonthKg} kg` : ''}.`) : t('Sin peso en el periodo.', 'No weight in the period.')}
              kind="line" labels={labels} unit="kg" series={[{ name: t('Peso', 'Weight'), color: C.navy, values: series.map((d) => d.weight) }]}
            />
            <Chart
              title={t('Cambios de postura por día', 'Position changes per day')}
              summary={t(`Meta de unos ${postureTarget} al día (cada ${hours} h de 7:00 a 22:00).`, `Goal of about ${postureTarget} a day (every ${hours} h from 7:00 to 22:00).`)}
              kind="bar" labels={labels} series={[{ name: t('Cambios', 'Changes'), color: C.navy, values: series.map((d) => d.postures) }]}
              refs={[{ value: postureTarget, label: t(`Meta ${postureTarget}`, `Goal ${postureTarget}`), color: C.green }]}
              barColor={(i) => (series[i].longestGapMin >= hours * 60 + 60 ? C.red : undefined)} integer
            />
            <Chart
              title={t('Cómo comió', 'How she ate')}
              summary={meals ? t(`${meals} comidas registradas; ${Math.round((poor / meals) * 100)} % mal o no comió.`, `${meals} meals logged; ${Math.round((poor / meals) * 100)} % poorly or did not eat.`) : t('Sin comidas registradas.', 'No meals logged.')}
              kind="bar" stacked integer labels={labels}
              series={[{ name: t('Bien o muy bien', 'Well or very well'), color: C.green, values: series.map((d) => d.mealsGood) }, { name: t('Mal o no comió', 'Poorly or did not eat'), color: C.red, values: series.map((d) => d.mealsPoor) }]}
            />
            <Chart
              title={t('Líquidos (aproximado)', 'Fluids (approximate)')}
              summary={Number.isFinite(liquidAvg) ? t(`Promedio: unos ${Math.round(liquidAvg / 100) * 100} ml al día. Referencia: 1.5 L, salvo indicación médica.`, `Average: about ${Math.round(liquidAvg / 100) * 100} ml a day. Reference: 1.5 L, unless her doctor says otherwise.`) : t('Sin líquidos registrados.', 'No fluids logged.')}
              kind="bar" labels={labels} unit="ml" series={[{ name: t('Líquidos', 'Fluids'), color: C.navy, values: series.map((d) => d.liquidsMl) }]}
              refs={[{ value: LIQUID_GOAL_ML, label: '1.5 L', color: C.green }]}
            />
            <Chart
              title={t('Sueño (horas de la noche anterior)', 'Sleep (hours of the previous night)')}
              summary={Number.isFinite(sleepAvg) ? t(`Promedio: ${Math.round(sleepAvg * 10) / 10} h. Referencia para mayores de 65: 7 a 8 h.`, `Average: ${Math.round(sleepAvg * 10) / 10} h. Reference for people over 65: 7 to 8 h.`) : t('Sin sueño registrado.', 'No sleep logged.')}
              kind="bar" labels={labels} unit="h" series={[{ name: t('Horas', 'Hours'), color: C.navy, values: series.map((d) => d.sleepHours) }]}
              refs={[{ value: SLEEP_REF_H, label: '7 h', color: C.green }]} yMax={10}
            />
            <Chart
              title={t('Evacuaciones por día', 'Bowel movements per day')}
              summary={bowels ? t(`${bowels} en el periodo; la última el ${lastBowel?.label}. En rojo: con sangre; en ámbar: duras.`, `${bowels} in the period; the last one on ${lastBowel?.label}. In red: with blood; in amber: hard.`) : t('Sin evacuaciones registradas.', 'No bowel movements logged.')}
              kind="bar" labels={labels} series={[{ name: t('Evacuaciones', 'Bowel movements'), color: C.navy, values: series.map((d) => d.bowels) }]}
              barColor={(i) => (series[i].blood ? C.red : series[i].hardBowels ? C.amber : undefined)} yMax={3} integer
            />
          </div>
          <p className="help">{t('Hoy se muestra en las gráficas pero no cuenta en los promedios, porque el día no ha terminado. Fuentes de cada regla: docs/ANALISIS.md en el repositorio.', "Today is shown in the charts but does not count in the averages, because the day has not ended. Sources for each rule: docs/ANALISIS.md in the repository.")}</p>
        </>
      )}
    </section>
  );
}
