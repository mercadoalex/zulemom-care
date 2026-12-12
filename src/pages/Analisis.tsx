import { useEffect, useMemo, useState } from 'react';
import { repositionHours, type BedCareIn } from '../../amplify/functions/shared/bedcare';
import { daySeries, insights, LIQUID_GOAL_ML, SLEEP_REF_H, type Insight } from '../../amplify/functions/shared/insights';
import type { LogIn } from '../../amplify/functions/shared/report';
import { bpLevel, bpLimits, weightTrend, type VitalIn } from '../../amplify/functions/shared/vitals';
import { Link } from 'react-router-dom';
import Chart from '../components/Chart';
import { getClient } from '../lib/client';
import { elderName } from '../lib/types';
import { useElder } from '../lib/useElder';

const PERIODS = [7, 14, 30] as const;
/** Se cargan 45 días: el periodo más largo más el margen para la tendencia del peso (~30 días antes). */
const LOAD_DAYS = 45;
const C = { navy: '#1B2A4A', coral: '#D95D39', red: '#9B1C1C', green: '#2E7D32', amber: '#B88A00' };
const TONE: Record<Insight['tone'], { badge: string; icon: string }> = {
  red: { badge: 'Atención', icon: '⚠' },
  yellow: { badge: 'Observar', icon: '⏰' },
  green: { badge: 'Bien', icon: '✔' },
};
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/** Análisis de hábitos: observaciones con reglas explícitas y gráficas SVG. Orientación para la familia, no diagnóstico. */
export default function Analisis() {
  const client = getClient();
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
  const input = useMemo(() => (data ? { ...data, limits, repositionHours: hours, days, now } : null), [data, limits, hours, days, now]);
  const series = useMemo(() => (input ? daySeries(input) : []), [input]);
  const found = useMemo(() => (input ? insights(input) : []), [input]);

  if (loaded && !elder) {
    return (
      <section aria-labelledby="t-an">
        <h1 id="t-an">Análisis</h1>
        <p className="empty">Todavía no hay una persona registrada.</p>
      </section>
    );
  }

  const name = elder ? elderName(elder) : 'la persona';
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
      <h1 id="t-an">Análisis de {name}</h1>
      <p className="an-intro">
        Lo que muestran los registros de la cuidadora y la familia. Es orientación para cuidar mejor y para llevar a la consulta: <strong>no es un diagnóstico</strong>.
        Si algo le preocupa, coméntelo con su médico.
      </p>
      {elders.length > 1 && (
        <label>
          Persona{' '}
          <select value={elder?.id ?? ''} onChange={(e) => setElderId(e.target.value)}>
            {elders.map((e) => <option key={e.id} value={e.id}>{elderName(e)}</option>)}
          </select>
        </label>
      )}
      <p>
        <Link className="ui-btn ui-btn-primary" to={`/reporte?dias=${days}`}>Reporte para el médico (PDF)</Link>
      </p>
      <div className="an-periods" role="group" aria-label="Periodo">
        {PERIODS.map((p) => (
          <button key={p} type="button" className={`btn${days === p ? ' cfg-on' : ''}`} aria-pressed={days === p} onClick={() => setDays(p)}>
            Últimos {p} días
          </button>
        ))}
      </div>

      {!data ? (
        <p className="empty">Cargando…</p>
      ) : (
        <>
          <h2>Lo que conviene revisar</h2>
          {found.length === 0 && <p className="empty">Con lo registrado en este periodo no hay nada que destacar. Mientras más se registre, más útil es el análisis.</p>}
          <ul className="an-insights">
            {found.map((i) => (
              <li key={i.id} className={`dose st-${i.tone}`}>
                <p className="st-badge"><span aria-hidden="true">{TONE[i.tone].icon}</span> {TONE[i.tone].badge}</p>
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

          <h2>Gráficas</h2>
          <div className="an-charts">
            <Chart
              title="Presión arterial"
              summary={bpDays.length ? `${bpDays.length} días medidos; ${bpOff} fuera de los límites (${limits.highSys}/${limits.highDia}).` : 'Sin mediciones en el periodo.'}
              kind="line" labels={labels} unit="mmHg"
              series={[{ name: 'Número de arriba (sistólica)', color: C.navy, values: series.map((d) => d.sys) }, { name: 'Número de abajo (diastólica)', color: C.coral, values: series.map((d) => d.dia), dashed: true }]}
              refs={[{ value: limits.highSys, label: `Alta ${limits.highSys}`, color: C.red }, { value: limits.highDia, label: `Alta ${limits.highDia}`, color: C.red }]}
            />
            <Chart
              title="Peso"
              summary={w.latest ? `Último: ${w.latest.kg} kg${w.deltaMonthKg !== undefined ? `; cambio en un mes: ${w.deltaMonthKg > 0 ? '+' : ''}${w.deltaMonthKg} kg` : ''}.` : 'Sin peso en el periodo.'}
              kind="line" labels={labels} unit="kg" series={[{ name: 'Peso', color: C.navy, values: series.map((d) => d.weight) }]}
            />
            <Chart
              title="Cambios de postura por día"
              summary={`Meta de unos ${postureTarget} al día (cada ${hours} h de 7:00 a 22:00).`}
              kind="bar" labels={labels} series={[{ name: 'Cambios', color: C.navy, values: series.map((d) => d.postures) }]}
              refs={[{ value: postureTarget, label: `Meta ${postureTarget}`, color: C.green }]}
              barColor={(i) => (series[i].longestGapMin >= hours * 60 + 60 ? C.red : undefined)} integer
            />
            <Chart
              title="Cómo comió"
              summary={meals ? `${meals} comidas registradas; ${Math.round((poor / meals) * 100)} % mal o no comió.` : 'Sin comidas registradas.'}
              kind="bar" stacked integer labels={labels}
              series={[{ name: 'Bien o muy bien', color: C.green, values: series.map((d) => d.mealsGood) }, { name: 'Mal o no comió', color: C.red, values: series.map((d) => d.mealsPoor) }]}
            />
            <Chart
              title="Líquidos (aproximado)"
              summary={Number.isFinite(liquidAvg) ? `Promedio: unos ${Math.round(liquidAvg / 100) * 100} ml al día. Referencia: 1.5 L, salvo indicación médica.` : 'Sin líquidos registrados.'}
              kind="bar" labels={labels} unit="ml" series={[{ name: 'Líquidos', color: C.navy, values: series.map((d) => d.liquidsMl) }]}
              refs={[{ value: LIQUID_GOAL_ML, label: '1.5 L', color: C.green }]}
            />
            <Chart
              title="Sueño (horas de la noche anterior)"
              summary={Number.isFinite(sleepAvg) ? `Promedio: ${Math.round(sleepAvg * 10) / 10} h. Referencia para mayores de 65: 7 a 8 h.` : 'Sin sueño registrado.'}
              kind="bar" labels={labels} unit="h" series={[{ name: 'Horas', color: C.navy, values: series.map((d) => d.sleepHours) }]}
              refs={[{ value: SLEEP_REF_H, label: '7 h', color: C.green }]} yMax={10}
            />
            <Chart
              title="Evacuaciones por día"
              summary={bowels ? `${bowels} en el periodo; la última el ${lastBowel?.label}. En rojo: con sangre; en ámbar: duras.` : 'Sin evacuaciones registradas.'}
              kind="bar" labels={labels} series={[{ name: 'Evacuaciones', color: C.navy, values: series.map((d) => d.bowels) }]}
              barColor={(i) => (series[i].blood ? C.red : series[i].hardBowels ? C.amber : undefined)} yMax={3} integer
            />
          </div>
          <p className="help">Hoy se muestra en las gráficas pero no cuenta en los promedios, porque el día no ha terminado. Fuentes de cada regla: docs/ANALISIS.md en el repositorio.</p>
        </>
      )}
    </section>
  );
}
