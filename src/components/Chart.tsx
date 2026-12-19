import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '../lib/i18n';

export type Series = { name: string; color: string; values: (number | null | undefined)[]; /** Línea punteada (p. ej. la diastólica). */ dashed?: boolean };
export type RefLine = { value: number; label: string; color: string };

type Props = {
  title: string;
  /** Resumen en una frase: es lo que oye un lector de pantalla y lo que se ve debajo del título. */
  summary: string;
  kind: 'line' | 'bar';
  labels: string[];
  series: Series[];
  unit?: string;
  refs?: RefLine[];
  yMin?: number;
  yMax?: number;
  /** Barras apiladas (comidas bien + mal). */
  stacked?: boolean;
  /** Color por barra (p. ej. evacuación con sangre en rojo). Solo para una serie. */
  barColor?: (i: number) => string | undefined;
  /** Conteos: marcas del eje Y solo en números enteros. */
  integer?: boolean;
};

const H = 260;
const PAD = { top: 16, right: 16, bottom: 36, left: 48 };
const IH = H - PAD.top - PAD.bottom;

/** Ancho real del contenedor: el SVG se dibuja a su tamaño, así el texto no se encoge en un celular. */
function useWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Escala "bonita" del eje Y: 4 a 6 marcas en múltiplos de 1, 2, 5 o 10. */
function ticks(min: number, max: number, integer = false): number[] {
  const span = Math.max(1, max - min);
  const raw = span / 5;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const found = [1, 2, 5, 10].map((m) => m * pow).find((s) => span / s <= 6) ?? 10 * pow;
  const step = integer ? Math.max(1, Math.round(found)) : found;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

/**
 * Gráfica SVG sin dependencias. Accesible: <figure> con título, resumen, role="img" con aria-labelledby,
 * y la tabla de datos en un <details>. Nunca depende solo del color: las líneas punteadas y la leyenda con texto
 * distinguen las series.
 */
export default function Chart({ title, summary, kind, labels, series, unit = '', refs = [], yMin, yMax, stacked, barColor, integer }: Props) {
  const id = useId();
  const { t } = useT();
  const [box, W] = useWidth();
  const IW = W - PAD.left - PAD.right;
  const n = labels.length;
  const stackTotals = labels.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
  const values = [...(stacked ? stackTotals : series.flatMap((s) => s.values.filter((v): v is number => v != null))), ...refs.map((r) => r.value)];
  const hasData = series.some((s) => s.values.some((v) => v != null && (kind === 'line' || v > 0)));
  const lo = yMin ?? (kind === 'bar' ? 0 : Math.floor(Math.min(...values, Infinity) * 0.95));
  const hi = yMax ?? Math.ceil(Math.max(...values, lo + 1) * 1.05);
  const y = (v: number) => PAD.top + IH - ((v - lo) / (hi - lo || 1)) * IH;
  const slot = IW / Math.max(1, n);
  const x = (i: number) => PAD.left + slot * i + slot / 2;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(IW / 70)))); // una etiqueta cada ~70 px
  const fmt = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 10) / 10}${unit ? ` ${unit}` : ''}`);

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title" id={`${id}-t`}>{title}</span>
        <span className="chart-summary" id={`${id}-d`}>{summary}</span>
      </figcaption>
      {!hasData ? (
        <p className="empty">{t('Todavía no hay datos en este periodo.', 'There is no data in this period yet.')}</p>
      ) : (
        <div ref={box} className="chart-box">
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-labelledby={`${id}-t ${id}-d`}>
          {ticks(lo, hi, integer).map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="chart-grid" />
              <text x={PAD.left - 8} y={y(t) + 5} textAnchor="end" className="chart-axis">{t}</text>
            </g>
          ))}
          {labels.map((l, i) => ((i % every === 0 && n - 1 - i >= every) || i === n - 1 ? <text key={i} x={x(i)} y={H - 10} textAnchor="middle" className="chart-axis">{l}</text> : null))}

          {kind === 'bar' &&
            labels.map((_, i) => {
              let base = 0;
              const bw = Math.max(4, slot * (stacked || series.length === 1 ? 0.6 : 0.8 / series.length));
              return series.map((s, k) => {
                const v = s.values[i];
                if (v == null || v <= 0) return null;
                const x0 = stacked || series.length === 1 ? x(i) - bw / 2 : x(i) - (bw * series.length) / 2 + bw * k;
                const from = stacked ? base : 0;
                if (stacked) base += v;
                return <rect key={`${i}-${k}`} x={x0} width={bw} y={y(from + v)} height={Math.max(1, y(from) - y(from + v))} fill={(series.length === 1 && barColor?.(i)) || s.color} rx={2} />;
              });
            })}

          {kind === 'line' &&
            series.map((s) => {
              const pts = s.values.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`));
              // Segmentos continuos: un día sin dato corta la línea en lugar de inventar el valor.
              const segs: string[][] = [[]];
              pts.forEach((p) => (p ? segs[segs.length - 1].push(p) : segs.push([])));
              return (
                <g key={s.name}>
                  {segs.filter((g) => g.length > 1).map((g, j) => (
                    <polyline key={j} points={g.join(' ')} fill="none" stroke={s.color} strokeWidth={3} strokeDasharray={s.dashed ? '8 6' : undefined} />
                  ))}
                  {s.values.map((v, i) => (v == null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={s.color} />))}
                </g>
              );
            })}

          {refs.map((r) => (
            <g key={r.label}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(r.value)} y2={y(r.value)} stroke={r.color} strokeWidth={2} strokeDasharray="4 4" />
              <text x={W - PAD.right} y={y(r.value) - 6} textAnchor="end" className="chart-ref" fill={r.color}>{r.label}</text>
            </g>
          ))}
        </svg>
        </div>
      )}
      {series.length > 1 && (
        <ul className="chart-legend" aria-hidden="true">
          {series.map((s) => (
            <li key={s.name}>
              <svg width="28" height="12" aria-hidden="true"><line x1="0" x2="28" y1="6" y2="6" stroke={s.color} strokeWidth={kind === 'bar' ? 10 : 3} strokeDasharray={s.dashed ? '6 4' : undefined} /></svg> {s.name}
            </li>
          ))}
        </ul>
      )}
      {hasData && (
        <details className="chart-data">
          <summary>{t('Ver los datos', 'See the data')}</summary>
          <table>
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                <th scope="col">{t('Día', 'Day')}</th>
                {series.map((s) => <th key={s.name} scope="col">{s.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {labels.map((l, i) => (
                <tr key={i}>
                  <th scope="row">{l}</th>
                  {series.map((s) => <td key={s.name}>{fmt(s.values[i])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </figure>
  );
}
