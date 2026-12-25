/**
 * Piezas del estudio de voz (docs/ESTUDIO_VOZ.md): leer y escribir CSV, error de palabras (WER) y evaluación de un
 * sistema de reconocimiento contra las frases de referencia. Todo local, sin AWS ni red.
 */
import { classify, ALARM, normalize } from '../../amplify/functions/voice-brain/classify';
import type { Intent } from '../../amplify/functions/voice-brain/types';

export type Frase = { id: string; texto: string; intencion: Intent };

/** CSV simple: comas, comillas dobles ("" dentro de un campo) y saltos de línea dentro de comillas. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

export const toCsv = (rows: string[][]) => rows.map((r) => r.map((x) => (/[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(',')).join('\n') + '\n';

export function leerFrases(csv: string): Frase[] {
  const [head, ...rest] = parseCsv(csv);
  if (head?.join(',') !== 'id,texto,intencion') throw new Error('frases.csv debe empezar con id,texto,intencion');
  return rest.map(([id, texto, intencion]) => ({ id, texto, intencion: intencion as Intent }));
}

/** Transcripciones de un sistema: `id,texto`. Las filas sin texto cuentan como "no se reconoció nada". */
export function leerTranscripciones(csv: string): Map<string, string> {
  const [head, ...rest] = parseCsv(csv);
  if (head?.slice(0, 2).join(',') !== 'id,texto') throw new Error('Las transcripciones deben empezar con id,texto');
  return new Map(rest.map(([id, texto]) => [id, texto ?? '']));
}

/** Palabras comparables: minúsculas, sin acentos ni signos. */
export const palabras = (s: string): string[] => normalize(s).replace(/[^a-z0-9ñ ]/g, ' ').split(' ').filter(Boolean);

/** WER = (sustituciones + borrados + inserciones) / palabras de la referencia. Referencia vacía: 0 si la hipótesis también. */
export function wer(ref: string, hyp: string): number {
  const r = palabras(ref);
  const h = palabras(hyp);
  if (r.length === 0) return h.length === 0 ? 0 : 1;
  const d: number[][] = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]);
  for (let j = 1; j <= h.length; j++) d[0][j] = j;
  for (let i = 1; i <= r.length; i++) {
    for (let j = 1; j <= h.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
    }
  }
  return d[r.length][h.length] / r.length;
}

export type Fila = { id: string; referencia: string; transcripcion: string; wer: number; esperada: Intent; obtenida: Intent; intencionOk: boolean; alarma: boolean; alarmaDetectada: boolean };
export type Resultado = { sistema: string; filas: Fila[]; werMedio: number; frasesExactas: number; intencionesOk: number; alarmas: number; alarmasDetectadas: number; faltantes: string[] };

/** Evalúa un sistema: para cada frase de referencia, compara el texto y la intención que el cerebro entendería. */
export function evaluar(sistema: string, frases: Frase[], trans: Map<string, string>): Resultado {
  const filas: Fila[] = [];
  const faltantes: string[] = [];
  for (const f of frases) {
    if (!trans.has(f.id)) { faltantes.push(f.id); continue; }
    const t = trans.get(f.id) ?? '';
    const obtenida = classify(t);
    const alarma = ALARM.test(normalize(f.texto));
    filas.push({
      id: f.id, referencia: f.texto, transcripcion: t, wer: wer(f.texto, t), esperada: f.intencion, obtenida,
      intencionOk: obtenida === f.intencion, alarma, alarmaDetectada: alarma && ALARM.test(normalize(t)),
    });
  }
  const n = filas.length || 1;
  return {
    sistema, filas, faltantes,
    werMedio: filas.reduce((a, x) => a + x.wer, 0) / n,
    frasesExactas: filas.filter((x) => x.wer === 0).length,
    intencionesOk: filas.filter((x) => x.intencionOk).length,
    alarmas: filas.filter((x) => x.alarma).length,
    alarmasDetectadas: filas.filter((x) => x.alarmaDetectada).length,
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;

/** Tabla en Markdown con un renglón por sistema, y el detalle de lo que falló. */
export function informe(resultados: Resultado[]): string {
  const out: string[] = ['| Sistema | Frases | Error de palabras (WER) | Frases exactas | Intención correcta | Alarmas detectadas |', '|---|---|---|---|---|---|'];
  for (const r of resultados) {
    const n = r.filas.length;
    out.push(`| ${r.sistema} | ${n} | ${pct(r.werMedio)} | ${r.frasesExactas}/${n} | ${r.intencionesOk}/${n} | ${r.alarmasDetectadas}/${r.alarmas} |`);
  }
  for (const r of resultados) {
    const mal = r.filas.filter((x) => !x.intencionOk || x.wer > 0);
    out.push('', `### ${r.sistema}: lo que no salió exacto (${mal.length})`, '');
    if (r.faltantes.length) out.push(`Sin transcripción: ${r.faltantes.join(', ')}`, '');
    if (mal.length) out.push('| id | Dijo | Entendió | WER | Intención esperada → obtenida |', '|---|---|---|---|---|');
    for (const x of mal) out.push(`| ${x.id} | ${x.referencia} | ${x.transcripcion || '(nada)'} | ${pct(x.wer)} | ${x.esperada} → ${x.obtenida}${x.intencionOk ? '' : ' ✗'} |`);
  }
  return out.join('\n') + '\n';
}
