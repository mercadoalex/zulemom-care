import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { BedCareIn } from '../../amplify/functions/shared/bedcare';
import { buildMedicalReport, type ReportAlert, type ReportDose, type ReportMed } from '../../amplify/functions/shared/medical-report';
import { daySeries } from '../../amplify/functions/shared/insights';
import type { LogIn } from '../../amplify/functions/shared/report';
import { mxDayBounds, mxNow } from '../../amplify/functions/shared/time';
import { bpLimits, type VitalIn } from '../../amplify/functions/shared/vitals';
import Chart from '../components/Chart';
import Icon from '../components/Icon';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { elderName } from '../lib/types';
import { useElder } from '../lib/useElder';

const PERIODS = [1, 7, 14, 30] as const;
type Period = (typeof PERIODS)[number];
/** Margen para la tendencia del peso (compara con ~30 días antes). */
const EXTRA_DAYS = 31;
const C = { navy: '#1B2A4A', coral: '#D95D39', red: '#9B1C1C', green: '#2E7D32' };

type Page<T> = { data: T[]; nextToken?: string | null };
/** Todas las páginas de una consulta (una lista de Amplify trae 100 registros por página). */
async function all<T>(q: (nextToken?: string) => Promise<Page<T>>): Promise<T[]> {
  const out: T[] = [];
  let token: string | undefined;
  do {
    const res = await q(token);
    out.push(...res.data);
    token = res.nextToken ?? undefined;
  } while (token);
  return out;
}

/**
 * Reporte para la consulta médica (/reporte?dias=14). Una página pensada para imprimir: "Descargar o imprimir" abre la
 * ventana del navegador, donde se elige "Guardar como PDF". El contenido sale de shared/medical-report.ts (en español,
 * como el correo diario). No diagnostica: resume lo registrado.
 */
export default function Reporte() {
  const client = getClient();
  const { t } = useT();
  const [params, setParams] = useSearchParams();
  const { elders, elder, setElderId, loaded } = useElder();
  const asked = Number(params.get('dias'));
  const days: Period = (PERIODS as readonly number[]).includes(asked) ? (asked as Period) : 14;
  const [data, setData] = useState<{ meds: ReportMed[]; doses: ReportDose[]; logs: LogIn[]; vitals: VitalIn[]; bedcare: BedCareIn[]; alerts: ReportAlert[]; at: Date; key: string } | null>(null);
  const key = `${elder?.id}:${days}`;

  useEffect(() => {
    if (!elder) return;
    let alive = true;
    const now = new Date();
    const since = new Date(mxDayBounds(mxNow(now).ymd).start.getTime() - (days - 1 + EXTRA_DAYS) * 86_400_000).toISOString();
    const opts = (nextToken?: string) => ({ limit: 500, ...(nextToken ? { nextToken } : {}) });
    void Promise.all([
      client.models.Medication.listMedicationByElderId({ elderId: elder.id }),
      all((n) => client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({ elderId: elder.id, scheduledAt: { ge: since } }, opts(n))),
      all((n) => client.models.CareLog.listCareLogByElderId({ elderId: elder.id }, { ...opts(n), filter: { createdAt: { ge: since } } })),
      all((n) => client.models.VitalReading.listVitalReadingByElderIdAndMeasuredAt({ elderId: elder.id, measuredAt: { ge: since } }, opts(n))),
      all((n) => client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: { ge: since } }, opts(n))),
      all((n) => client.models.Alert.listAlertByElderId({ elderId: elder.id }, { ...opts(n), filter: { createdAt: { ge: since } } })),
    ]).then(([m, d, l, v, b, a]) => {
      if (!alive) return;
      setData({ meds: m.data as ReportMed[], doses: d as ReportDose[], logs: l as LogIn[], vitals: v as VitalIn[], bedcare: b as BedCareIn[], alerts: a as ReportAlert[], at: now, key: `${elder.id}:${days}` });
    });
    return () => {
      alive = false;
    };
  }, [client, elder, days]);

  const ready = data && data.key === key ? data : null;
  const report = useMemo(() => (elder && ready ? buildMedicalReport({ elder, ...ready, days, now: ready.at }) : null), [elder, ready, days]);
  const series = useMemo(
    () => (elder && ready && days >= 7 ? daySeries({ logs: ready.logs, vitals: ready.vitals, bedcare: ready.bedcare, limits: bpLimits(elder), repositionHours: elder.repositionHours ?? 2, days, now: ready.at }) : []),
    [elder, ready, days],
  );

  if (loaded && !elder) return <p className="empty">{t('Todavía no hay una persona registrada.', 'No person registered yet.')}</p>;
  const limits = bpLimits(elder);
  const labels = series.map((d) => d.label);
  const periodName = (p: Period) => (p === 1 ? t('Hoy', 'Today') : t(`Últimos ${p} días`, `Last ${p} days`));

  return (
    <section className="reporte" aria-labelledby="t-rep">
      <div className="rep-tools no-print">
        <h1 id="t-rep">{t('Reporte para el médico', 'Report for the doctor')}</h1>
        <p className="cfg-intro">
          {t(
            'Un resumen de lo registrado para llevar a la consulta. Elija el periodo y oprima "Descargar o imprimir"; en la ventana que se abre, elija "Guardar como PDF". El reporte va en español.',
            'A summary of what was logged, to bring to the doctor. Pick a period and press "Download or print"; in the window that opens, choose "Save as PDF". The report is in Spanish.',
          )}
        </p>
        <div className="rep-row">
          {elders.length > 1 && (
            <label>
              {t('Persona', 'Person')}{' '}
              <select value={elder?.id ?? ''} onChange={(e) => setElderId(e.target.value)}>
                {elders.map((e) => <option key={e.id} value={e.id}>{elderName(e)}</option>)}
              </select>
            </label>
          )}
          <div className="an-periods" role="group" aria-label={t('Periodo', 'Period')}>
            {PERIODS.map((p) => (
              <button key={p} type="button" className={`btn${days === p ? ' cfg-on' : ''}`} aria-pressed={days === p} onClick={() => setParams({ dias: String(p) })}>
                {periodName(p)}
              </button>
            ))}
          </div>
          <button type="button" className="ui-btn ui-btn-primary" disabled={!report} onClick={() => window.print()}>
            <Icon name="upload" size={20} /> {t('Descargar o imprimir (PDF)', 'Download or print (PDF)')}
          </button>
        </div>
      </div>

      {!report ? (
        <p className="empty no-print">{t('Cargando…', 'Loading…')}</p>
      ) : (
        <article className="rep-doc" lang="es" aria-label="Reporte">
          <header className="rep-head">
            <img src="/logo.svg" alt="" className="rep-logo" />
            <div>
              <p className="rep-kicker">ZuleMom Care · Reporte para la consulta médica</p>
              <h2 className="rep-name">{report.name}</h2>
              <p className="rep-period">{report.period}</p>
            </div>
          </header>

          <h3>Datos de la persona</h3>
          <dl className="rep-patient">
            {report.patient.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>

          <h3>Medicinas y tomas</h3>
          {report.meds.length === 0 ? (
            <p>Sin medicinas registradas.</p>
          ) : (
            <table className="rep-table">
              <thead>
                <tr><th scope="col">Medicina</th><th scope="col">Horario</th><th scope="col">Tomadas</th><th scope="col">No quiso</th><th scope="col">Sin registro</th><th scope="col">Apego</th></tr>
              </thead>
              <tbody>
                {report.meds.map((m) => (
                  <tr key={m.name}>
                    <th scope="row">{m.name}{m.dose ? ` ${m.dose}` : ''}{m.purpose ? <span className="rep-sub">para {m.purpose}</span> : null}</th>
                    <td>{m.schedule || '—'}</td>
                    <td>{m.taken}</td>
                    <td>{m.refused}</td>
                    <td>{m.missed}</td>
                    <td>{m.adherence !== undefined ? `${m.adherence} %` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {series.length > 0 && (
            <div className="rep-charts">
              <Chart
                title="Presión arterial (mmHg)" summary={`Límites indicados: ${limits.highSys}/${limits.highDia}.`} kind="line" labels={labels} unit="mmHg"
                series={[{ name: 'Sistólica', color: C.navy, values: series.map((d) => d.sys) }, { name: 'Diastólica', color: C.coral, values: series.map((d) => d.dia), dashed: true }]}
                refs={[{ value: limits.highSys, label: `${limits.highSys}`, color: C.red }, { value: limits.highDia, label: `${limits.highDia}`, color: C.red }]}
              />
              <Chart
                title="Cómo comió" summary="Comidas por día: bien o muy bien, y mal o no comió." kind="bar" stacked integer labels={labels}
                series={[{ name: 'Bien', color: C.green, values: series.map((d) => d.mealsGood) }, { name: 'Mal o no comió', color: C.red, values: series.map((d) => d.mealsPoor) }]}
              />
            </div>
          )}

          {report.sections.map((s) => (
            <section key={s.id} className="rep-section">
              <h3>{s.title}</h3>
              <ul>{s.lines.map((l) => <li key={l}>{l}</li>)}</ul>
            </section>
          ))}

          {report.observations.length > 0 && (
            <section className="rep-section">
              <h3>Lo que conviene comentar</h3>
              <ul>
                {report.observations.map((o) => (
                  <li key={o.id}><strong>{o.title}.</strong> {o.detail}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="rep-section">
            <h3>Avisos a la familia</h3>
            {report.alerts.length === 0 ? (
              <p>Sin avisos urgentes ni de decisión en el periodo.</p>
            ) : (
              <ul className="rep-alerts">
                {report.alerts.slice(-15).map((a) => (
                  <li key={`${a.when}${a.reason}`}><span className="rep-when">{a.when}</span> <strong>{a.severity}:</strong> {a.reason}</li>
                ))}
              </ul>
            )}
            {report.alerts.length > 15 && <p className="rep-sub">Se muestran los 15 más recientes de {report.alerts.length}.</p>}
          </section>

          <section className="rep-section rep-notes">
            <h3>Preguntas e indicaciones del médico</h3>
            <div className="rep-lines" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i} />)}</div>
          </section>

          <footer className="rep-foot">
            <p>{report.disclaimer}</p>
            <p>Generado el {report.generated}.</p>
          </footer>
        </article>
      )}
    </section>
  );
}
