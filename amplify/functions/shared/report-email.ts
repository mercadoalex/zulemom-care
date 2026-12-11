/**
 * Correo del reporte diario: asunto, texto plano y HTML accesible, en español. TypeScript puro.
 * HTML: <html lang="es">, encabezados reales, listas, letra de 18 px y contraste alto (#111 sobre blanco), sin imágenes
 * ni tablas de maquetación, y el enlace con texto descriptivo. El texto plano lleva el mismo contenido.
 */
import { longDateMx, mxLocalToUtc } from './time';
import type { DayReport, DoseLine } from './report';
import { findingsText } from './hygiene';
import { duration } from './bedcare';

export type EmailContent = { subject: string; text: string; html: string };

const SEVERITY: Record<string, string> = { URGENT: 'Urgente', DECISION: 'Necesita decisión', INFO: 'Aviso' };
export const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const by = (who?: string) => (who ? `, registró ${who}` : '');
const doseLine = (d: DoseLine, extra = '') => `${d.time}: ${d.med}${extra}${d.snoozes ? ` (pospuesta ${d.snoozes} ${d.snoozes === 1 ? 'vez' : 'veces'})` : ''}`;

/** Orden por la hora que empieza cada línea ("9:05" < "10:00"). */
const timeKey = (line: string): number => {
  const m = /^(\d{1,2}):(\d{2})/.exec(line);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};

type Section = { title: string; lines: string[]; empty?: string };

function sections(r: DayReport): Section[] {
  const d = r.doses;
  const out: Section[] = [];
  out.push({
    title: 'Alertas',
    empty: 'No hubo alertas.',
    lines: r.alerts.map((a) => `${a.time}${a.earlier ? ' (de un día anterior)' : ''} · ${SEVERITY[a.severity]}: ${a.reason} — ${a.resolved ? `resuelta${a.resolvedBy ? ` por ${a.resolvedBy}` : ''}` : 'SIN RESOLVER'}`),
  });
  out.push({
    title: 'Medicinas',
    empty: 'No había medicinas programadas.',
    lines: [
      ...d.taken.map((x) => doseLine(x, ` — tomada${by(x.by)}`)),
      ...d.refused.map((x) => doseLine(x, ` — no quiso tomarla${by(x.by)}`)),
      ...d.missed.map((x) => doseLine(x, ' — no se registró la toma')),
      ...d.pending.map((x) => doseLine(x, ' — pendiente')),
    ].sort((a, b) => timeKey(a) - timeKey(b)),
  });
  if (d.snoozed.length) out[out.length - 1].lines.push(`Pospuestas con "todavía no": ${d.snoozed.length}.`);
  if (r.vitals) {
    const w = r.vitals.weight;
    out.push({
      title: 'Presión y peso',
      empty: 'No se registró la presión ni el peso.',
      lines: [
        ...(!r.vitals.bpTaken ? ['NO SE TOMÓ LA PRESIÓN HOY.'] : []),
        ...r.vitals.lines.map((x) => `${x.time}: ${x.label}${x.flag ? ` — FUERA DE RANGO: ${x.flag}` : ''}${by(x.by)}`),
        ...(w.finding ? [`Peso: ${w.finding.label}. Conviene comentarlo con su médico.`] : []),
      ],
    });
  }
  if (r.care && (r.care.lines.length || r.care.company.length)) {
    const c = r.care;
    out.push({
      title: 'Cuidados en cama',
      empty: 'No se registraron cuidados en cama.',
      lines: [
        `Cambios de postura: ${c.postureChanges}.${c.longestGapMin ? ` Mayor tiempo sin cambio: ${duration(c.longestGapMin)}${c.longestGapMin >= 180 ? ' (MÁS DE 3 HORAS)' : ''}.` : ''}`,
        ...(c.skinAlert ? [`PIEL: ${c.skin}. Conviene revisarla con su médico o enfermera.`] : []),
        ...c.lines.map((x) => `${x.time}: ${x.label}${by(x.by)}`),
      ],
    });
    out.push({ title: 'Compañía', empty: 'No se registró compañía.', lines: c.company.map((x) => `${x.time}: ${x.label}${by(x.by)}`) });
  }
  if (r.hygiene?.used) {
    const h = r.hygiene;
    out.push({
      title: 'Aseo',
      lines: [
        `Cambios de pañal: ${h.diaperChanges}. Protector de cama: ${h.protectorChanges}. Dentadura: ${h.dentures}. Pies revisados: ${h.feetChecked ? 'sí' : 'NO'}.${h.bathed ? ' Baño completo: sí.' : ''}`,
        ...(h.alertFindings.length ? [`SE NOTÓ: ${findingsText(h.alertFindings)}. Conviene comentarlo con su médico.`] : []),
        ...h.lines.map((x) => `${x.time}: ${x.label}${by(x.by)}`),
      ],
    });
  }
  if (r.body?.lines.length) {
    out.push({ title: 'Sueño, baño y señales', lines: [...(!r.body.bowels ? ['No se registró evacuación hoy.'] : []), ...r.body.lines.map((x) => `${x.time}: ${x.label}${x.flag ? ' — COMENTAR CON SU MÉDICO' : ''}${by(x.by)}`)] });
  }
  out.push({ title: 'Comidas', empty: 'No se registró ninguna comida.', lines: r.meals.map((m) => `${m.time}: ${m.moment}, ${m.rating.toLowerCase()}${m.text ? ` — ${m.text}` : ''}${by(m.by)}`) });
  const l = r.liquids;
  out.push({
    title: 'Líquidos',
    empty: 'No se registraron líquidos.',
    lines: l.total ? [`Total: ${l.total}. Glucerna: ${l.glucerna}. Otros líquidos: ${l.other}.`, ...l.lines.map((x) => `${x.time}: ${x.label}${by(x.by)}`)] : [],
  });
  out.push({ title: 'Ánimo', empty: 'No se registró el ánimo.', lines: r.moods.map((m) => `${m.time}: ${m.label}${m.text ? ` — ${m.text}` : ''}${by(m.by)}`) });
  out.push({ title: 'Dolor', empty: 'No se registró dolor.', lines: r.pains.map((p) => `${p.time}: ${p.where}${p.intensity ? `, ${p.intensity}` : ''}${p.text ? ` — ${p.text}` : ''}${by(p.by)}`) });
  const ls = r.listening;
  out.push({
    title: 'Escucha',
    empty: 'No escuchó nada hoy.',
    lines: ls.totalMin ? [`Total: ${ls.totalMin} min (voces de la familia: ${ls.familyVoiceMin} min, libros: ${ls.bookMin} min${ls.otherMin ? `, otros: ${ls.otherMin} min` : ''}).`, ...ls.items.map((i) => `${i.title} (${i.kind}): ${i.min} min`)] : [],
  });
  const c = r.calls;
  out.push({
    title: 'Llamadas',
    empty: 'No hubo llamadas.',
    lines: c.total ? [`Total: ${c.total} (contestadas: ${c.answered}, perdidas: ${c.missed}, rechazadas: ${c.declined}, de números desconocidos: ${c.unknown}).`, ...c.lines.map((x) => `${x.time}: ${x.who}, ${x.status}${x.min ? `, ${x.min} min` : ''}`)] : [],
  });
  out.push({ title: 'Tele (programada)', empty: 'Sin programas de tele programados.', lines: r.tv.map((t) => `${t.time}: ${t.description}`) });
  return out;
}

/** Correo para un destinatario. `appUrl` puede faltar: entonces no hay enlace. */
export function renderEmail(r: DayReport, opts: { summary: string; recipientName: string; appUrl?: string }): EmailContent {
  const date = longDateMx(mxLocalToUtc(r.ymd, '12:00'));
  const subject = `Resumen del día de ${r.name}: ${date}`;
  const secs = sections(r);
  const hello = `Hola ${opts.recipientName},`;

  const textParts = [hello, '', `Resumen del día de ${r.name} (${date}).`, '', opts.summary, ''];
  for (const s of secs) {
    textParts.push(s.title.toUpperCase(), ...(s.lines.length ? s.lines.map((x) => `- ${x}`) : [s.empty ?? '']), '');
  }
  if (opts.appUrl) textParts.push(`Abrir la app: ${opts.appUrl}`, '');
  textParts.push('Recibe este correo porque activó el reporte diario en la sección Familia. Puede desactivarlo ahí mismo.');
  const text = textParts.join('\n');

  const css = 'font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:1.5;color:#111;background:#fff;max-width:640px;margin:0 auto;padding:16px';
  const body = secs
    .map((s) => `<h2 style="font-size:20px;margin:24px 0 8px;color:#111">${escapeHtml(s.title)}</h2>${s.lines.length ? `<ul style="padding-left:22px;margin:0">${s.lines.map((x) => `<li style="margin-bottom:6px">${escapeHtml(x)}</li>`).join('')}</ul>` : `<p style="margin:0">${escapeHtml(s.empty ?? '')}</p>`}`)
    .join('');
  const link = opts.appUrl ? `<p style="margin:24px 0"><a href="${escapeHtml(opts.appUrl)}" style="color:#0b3d91;font-weight:bold;text-decoration:underline">Abrir la app para ver el detalle</a></p>` : '';
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;background:#fff"><div style="${css}"><p style="margin:0 0 8px">${escapeHtml(hello)}</p><h1 style="font-size:24px;margin:0 0 12px;color:#111">Resumen del día de ${escapeHtml(r.name)}</h1><p style="margin:0 0 12px"><strong>${escapeHtml(date)}</strong></p><p style="margin:0">${escapeHtml(opts.summary)}</p>${body}${link}<p style="font-size:16px;color:#333;margin-top:24px">Recibe este correo porque activó el reporte diario en la sección Familia. Puede desactivarlo ahí mismo.</p></div></body></html>`;
  return { subject, text, html };
}
