/**
 * Correo del reporte diario: asunto, texto plano y HTML accesible, en español o en inglés (`DayReport.lang`). TypeScript puro.
 * HTML: <html lang>, encabezados reales, listas, letra de 18 px y contraste alto (#111 sobre blanco), sin imágenes
 * ni tablas de maquetación, y el enlace con texto descriptivo. El texto plano lleva el mismo contenido.
 */
import { longDateMx, mxLocalToUtc } from './time';
import type { DayReport, DoseLine } from './report';
import { findingsText } from './hygiene';
import { duration } from './bedcare';

export type EmailContent = { subject: string; text: string; html: string };

export const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Orden por la hora que empieza cada línea ("9:05" < "10:00"). */
const timeKey = (line: string): number => {
  const m = /^(\d{1,2}):(\d{2})/.exec(line);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};

type Section = { title: string; lines: string[]; empty?: string };

function sections(r: DayReport): Section[] {
  const en = r.lang === 'en';
  const x = (es: string, enText: string) => (en ? enText : es);
  const SEVERITY: Record<string, string> = { URGENT: x('Urgente', 'Urgent'), DECISION: x('Necesita decisión', 'Needs a decision'), INFO: x('Aviso', 'Notice') };
  const by = (who?: string) => (who ? x(`, registró ${who}`, `, logged by ${who}`) : '');
  const doseLine = (d: DoseLine, extra = '') => `${d.time}: ${d.med}${extra}${d.snoozes ? x(` (pospuesta ${d.snoozes} ${d.snoozes === 1 ? 'vez' : 'veces'})`, ` (postponed ${d.snoozes} ${d.snoozes === 1 ? 'time' : 'times'})`) : ''}`;
  const d = r.doses;
  const out: Section[] = [];
  out.push({
    title: x('Alertas', 'Alerts'),
    empty: x('No hubo alertas.', 'There were no alerts.'),
    lines: r.alerts.map((a) => `${a.time}${a.earlier ? x(' (de un día anterior)', ' (from an earlier day)') : ''} · ${SEVERITY[a.severity]}: ${a.reason} — ${a.resolved ? x(`resuelta${a.resolvedBy ? ` por ${a.resolvedBy}` : ''}`, `resolved${a.resolvedBy ? ` by ${a.resolvedBy}` : ''}`) : x('SIN RESOLVER', 'UNRESOLVED')}`),
  });
  out.push({
    title: x('Medicinas', 'Medications'),
    empty: x('No había medicinas programadas.', 'There were no medications scheduled.'),
    lines: [
      ...d.taken.map((v) => doseLine(v, x(` — tomada${by(v.by)}`, ` — taken${by(v.by)}`))),
      ...d.refused.map((v) => doseLine(v, x(` — no quiso tomarla${by(v.by)}`, ` — refused it${by(v.by)}`))),
      ...d.missed.map((v) => doseLine(v, x(' — no se registró la toma', ' — the dose was not logged'))),
      ...d.pending.map((v) => doseLine(v, x(' — pendiente', ' — pending'))),
    ].sort((a, b) => timeKey(a) - timeKey(b)),
  });
  if (d.snoozed.length) out[out.length - 1].lines.push(x(`Pospuestas con "todavía no": ${d.snoozed.length}.`, `Postponed with "not yet": ${d.snoozed.length}.`));
  if (r.vitals) {
    const w = r.vitals.weight;
    out.push({
      title: x('Presión y peso', 'Blood pressure and weight'),
      empty: x('No se registró la presión ni el peso.', 'Neither blood pressure nor weight was logged.'),
      lines: [
        ...(!r.vitals.bpTaken ? [x('NO SE TOMÓ LA PRESIÓN HOY.', 'BLOOD PRESSURE WAS NOT TAKEN TODAY.')] : []),
        ...r.vitals.lines.map((v) => `${v.time}: ${v.label}${v.flag ? x(` — FUERA DE RANGO: ${v.flag}`, ` — OUT OF RANGE: ${v.flag}`) : ''}${by(v.by)}`),
        ...(w.finding ? [x(`Peso: ${w.finding.label}. Conviene comentarlo con su médico.`, `Weight: ${w.finding.labelEn ?? w.finding.label}. Worth discussing with her doctor.`)] : []),
      ],
    });
  }
  if (r.care && (r.care.lines.length || r.care.company.length)) {
    const c = r.care;
    out.push({
      title: x('Cuidados en cama', 'Bed care'),
      empty: x('No se registraron cuidados en cama.', 'No bed care was logged.'),
      lines: [
        x(
          `Cambios de postura: ${c.postureChanges}.${c.longestGapMin ? ` Mayor tiempo sin cambio: ${duration(c.longestGapMin)}${c.longestGapMin >= 180 ? ' (MÁS DE 3 HORAS)' : ''}.` : ''}`,
          `Position changes: ${c.postureChanges}.${c.longestGapMin ? ` Longest time without a change: ${duration(c.longestGapMin)}${c.longestGapMin >= 180 ? ' (OVER 3 HOURS)' : ''}.` : ''}`,
        ),
        ...(c.skinAlert ? [x(`PIEL: ${c.skin}. Conviene revisarla con su médico o enfermera.`, `SKIN: ${c.skin}. Worth checking with her doctor or nurse.`)] : []),
        ...c.lines.map((v) => `${v.time}: ${v.label}${by(v.by)}`),
      ],
    });
    out.push({ title: x('Compañía', 'Company'), empty: x('No se registró compañía.', 'No company was logged.'), lines: c.company.map((v) => `${v.time}: ${v.label}${by(v.by)}`) });
  }
  if (r.hygiene?.used) {
    const h = r.hygiene;
    out.push({
      title: x('Aseo', 'Hygiene'),
      lines: [
        x(
          `Cambios de pañal: ${h.diaperChanges}. Protector de cama: ${h.protectorChanges}. Dentadura: ${h.dentures}. Pies revisados: ${h.feetChecked ? 'sí' : 'NO'}.${h.bathed ? ' Baño completo: sí.' : ''}`,
          `Diaper changes: ${h.diaperChanges}. Bed protector: ${h.protectorChanges}. Dentures: ${h.dentures}. Feet checked: ${h.feetChecked ? 'yes' : 'NO'}.${h.bathed ? ' Full bath: yes.' : ''}`,
        ),
        ...(h.alertFindings.length ? [x(`SE NOTÓ: ${findingsText(h.alertFindings)}. Conviene comentarlo con su médico.`, `NOTICED: ${findingsText(h.alertFindings, 'en')}. Worth discussing with her doctor.`)] : []),
        ...h.lines.map((v) => `${v.time}: ${v.label}${by(v.by)}`),
      ],
    });
  }
  if (r.body?.lines.length) {
    out.push({
      title: x('Sueño, baño y señales', 'Sleep, bathroom and signs'),
      lines: [...(!r.body.bowels ? [x('No se registró evacuación hoy.', 'No bowel movement was logged today.')] : []), ...r.body.lines.map((v) => `${v.time}: ${v.label}${v.flag ? x(' — COMENTAR CON SU MÉDICO', ' — DISCUSS WITH HER DOCTOR') : ''}${by(v.by)}`)],
    });
  }
  out.push({ title: x('Comidas', 'Meals'), empty: x('No se registró ninguna comida.', 'No meals were logged.'), lines: r.meals.map((m) => `${m.time}: ${m.moment}, ${m.rating.toLowerCase()}${m.text ? ` — ${m.text}` : ''}${by(m.by)}`) });
  const l = r.liquids;
  out.push({
    title: x('Líquidos', 'Fluids'),
    empty: x('No se registraron líquidos.', 'No fluids were logged.'),
    lines: l.total ? [x(`Total: ${l.total}. Glucerna: ${l.glucerna}. Otros líquidos: ${l.other}.`, `Total: ${l.total}. Glucerna: ${l.glucerna}. Other fluids: ${l.other}.`), ...l.lines.map((v) => `${v.time}: ${v.label}${by(v.by)}`)] : [],
  });
  out.push({ title: x('Ánimo', 'Mood'), empty: x('No se registró el ánimo.', 'No mood was logged.'), lines: r.moods.map((m) => `${m.time}: ${m.label}${m.text ? ` — ${m.text}` : ''}${by(m.by)}`) });
  out.push({ title: x('Dolor', 'Pain'), empty: x('No se registró dolor.', 'No pain was logged.'), lines: r.pains.map((p) => `${p.time}: ${p.where}${p.intensity ? `, ${p.intensity}` : ''}${p.text ? ` — ${p.text}` : ''}${by(p.by)}`) });
  const ls = r.listening;
  out.push({
    title: x('Escucha', 'Listening'),
    empty: x('No escuchó nada hoy.', 'She did not listen to anything today.'),
    lines: ls.totalMin
      ? [
          x(
            `Total: ${ls.totalMin} min (voces de la familia: ${ls.familyVoiceMin} min, libros: ${ls.bookMin} min${ls.otherMin ? `, otros: ${ls.otherMin} min` : ''}).`,
            `Total: ${ls.totalMin} min (family voices: ${ls.familyVoiceMin} min, books: ${ls.bookMin} min${ls.otherMin ? `, other: ${ls.otherMin} min` : ''}).`,
          ),
          ...ls.items.map((i) => `${i.title} (${i.kind}): ${i.min} min`),
        ]
      : [],
  });
  const c = r.calls;
  out.push({
    title: x('Llamadas', 'Calls'),
    empty: x('No hubo llamadas.', 'There were no calls.'),
    lines: c.total
      ? [
          x(
            `Total: ${c.total} (contestadas: ${c.answered}, perdidas: ${c.missed}, rechazadas: ${c.declined}, de números desconocidos: ${c.unknown}).`,
            `Total: ${c.total} (answered: ${c.answered}, missed: ${c.missed}, declined: ${c.declined}, from unknown numbers: ${c.unknown}).`,
          ),
          ...c.lines.map((v) => `${v.time}: ${v.who}, ${v.status}${v.min ? `, ${v.min} min` : ''}`),
        ]
      : [],
  });
  out.push({ title: x('Tele (programada)', 'TV (scheduled)'), empty: x('Sin programas de tele programados.', 'No TV shows scheduled.'), lines: r.tv.map((t) => `${t.time}: ${t.description}`) });
  return out;
}

/** Correo para un destinatario, en el idioma del reporte. `appUrl` puede faltar: entonces no hay enlace. */
export function renderEmail(r: DayReport, opts: { summary: string; recipientName: string; appUrl?: string }): EmailContent {
  const en = r.lang === 'en';
  const x = (es: string, enText: string) => (en ? enText : es);
  const date = longDateMx(mxLocalToUtc(r.ymd, '12:00'), r.lang);
  const subject = x(`Resumen del día de ${r.name}: ${date}`, `${r.name}'s day summary: ${date}`);
  const secs = sections(r);
  const hello = x(`Hola ${opts.recipientName},`, `Hello ${opts.recipientName},`);
  const heading = x(`Resumen del día de ${r.name}`, `${r.name}'s day summary`);
  const footer = x('Recibe este correo porque activó el reporte diario en la sección Familia. Puede desactivarlo ahí mismo.', 'You are receiving this email because you turned on the daily report in the Family section. You can turn it off there.');

  const textParts = [hello, '', `${heading} (${date}).`, '', opts.summary, ''];
  for (const s of secs) {
    textParts.push(s.title.toUpperCase(), ...(s.lines.length ? s.lines.map((v) => `- ${v}`) : [s.empty ?? '']), '');
  }
  if (opts.appUrl) textParts.push(`${x('Abrir la app', 'Open the app')}: ${opts.appUrl}`, '');
  textParts.push(footer);
  const text = textParts.join('\n');

  const css = 'font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:1.5;color:#111;background:#fff;max-width:640px;margin:0 auto;padding:16px';
  const body = secs
    .map((s) => `<h2 style="font-size:20px;margin:24px 0 8px;color:#111">${escapeHtml(s.title)}</h2>${s.lines.length ? `<ul style="padding-left:22px;margin:0">${s.lines.map((v) => `<li style="margin-bottom:6px">${escapeHtml(v)}</li>`).join('')}</ul>` : `<p style="margin:0">${escapeHtml(s.empty ?? '')}</p>`}`)
    .join('');
  const link = opts.appUrl ? `<p style="margin:24px 0"><a href="${escapeHtml(opts.appUrl)}" style="color:#0b3d91;font-weight:bold;text-decoration:underline">${x('Abrir la app para ver el detalle', 'Open the app to see the details')}</a></p>` : '';
  const html = `<!doctype html><html lang="${en ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;background:#fff"><div style="${css}"><p style="margin:0 0 8px">${escapeHtml(hello)}</p><h1 style="font-size:24px;margin:0 0 12px;color:#111">${escapeHtml(heading)}</h1><p style="margin:0 0 12px"><strong>${escapeHtml(date)}</strong></p><p style="margin:0">${escapeHtml(opts.summary)}</p>${body}${link}<p style="font-size:16px;color:#333;margin-top:24px">${footer}</p></div></body></html>`;
  return { subject, text, html };
}
