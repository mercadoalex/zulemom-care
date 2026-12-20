/**
 * Copia de los datos de la familia (Configuración › Administrador › Descargar una copia). Funciones puras, sin AWS: la
 * pantalla trae los registros, esto arma los archivos de texto (datos.json, tablas CSV que abre Excel, LEEME) y la pantalla
 * los junta con las fotos y voces en un ZIP. Se prueban en scripts/export-tests.ts.
 *
 * Qué NO se copia: claves de acceso, códigos de vinculación de la tableta o de Alexa, identidades de inicio de sesión, ni las
 * listas internas de miembros. Sí se copian los datos de salud y los teléfonos y correos del equipo: son de la familia.
 */
import { bedCareLabel, type BedCareIn } from './bedcare';
import { logLabel, type QuickLogFields } from './quicklog';
import { hhmmMx, mxNow } from './time';

export type Lang = 'es' | 'en';
type Row = Record<string, unknown>;

/** Campos internos que no se exportan nunca. */
const OMIT = new Set([
  'familyMembers', 'caregiverMembers', 'cognitoSub', 'cognitoUsername', 'actorSub', 'uploaderIdentity', 'adminIdentity', 'owner',
  'code', 'alertToken', 'reminderTokens', 'userId', 'deviceId', 'accessToken', 'sourcePrescriptionKey',
]);

/** Quita los campos internos de un registro (y los vacíos), para el datos.json. */
export function cleanRow(row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (OMIT.has(k) || v === null || v === undefined) continue;
    out[k] = v;
  }
  return out;
}

/**
 * Una celda de CSV. Comillas dobles si lleva coma, comillas o salto de línea. Si empieza con = + - @ (o tabulador), Excel la
 * tomaría por una fórmula: se le antepone un apóstrofo para que se vea como texto (lo escriben personas, no es de fiar).
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : Array.isArray(value) ? value.join(' / ') : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) && !/^\+\d[\d ]{6,18}$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Texto CSV con BOM (así Excel respeta los acentos) y saltos de línea de Windows. */
export function toCsv(headers: string[], rows: unknown[][]): string {
  return `\uFEFF${[headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** "2026-12-19 14:05" en la zona de la casa (Ciudad de México). */
export function when(iso?: unknown): string {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${mxNow(d).ymd} ${hhmmMx(d)}`;
}

const DOSE_STATUS: Record<Lang, Record<string, string>> = {
  es: { TAKEN: 'Tomada', PENDING: 'Pendiente', MISSED: 'No se registró', REFUSED: 'Rechazada' },
  en: { TAKEN: 'Taken', PENDING: 'Pending', MISSED: 'Not logged', REFUSED: 'Refused' },
};

export type ExportElder = { elder: Row; models: Record<string, Row[]> };
export type ExportInput = {
  circle?: Row | null;
  team: Row[];
  /** ChangeLog, BackupContact, NotificationPreference… del círculo. */
  circleModels: Record<string, Row[]>;
  elders: ExportElder[];
  /** Cómo quedó cada archivo (ruta dentro del ZIP) y cuántos no se pudieron bajar. */
  files?: { included: string[]; failed: string[] };
  now?: Date;
  lang?: Lang;
  /** Traduce las etiquetas de la lógica compartida al inglés (la pantalla pasa `label('en', …)`). Sin ella, salen en español. */
  translate?: (es: string) => string;
};
export type ExportFile = { name: string; text: string };

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

/** Los archivos de texto de la copia. */
export function buildExportFiles(input: ExportInput): ExportFile[] {
  const lang = input.lang ?? 'es';
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  const now = input.now ?? new Date();
  const tr = input.translate ?? ((es: string) => es);
  const members = new Map<string, string>(input.team.map((m) => [str(m.id), str(m.displayName)]));
  const by = (id: unknown) => (id === 'voz' ? x('por voz', 'by voice') : members.get(str(id)) ?? str(id));
  const files: ExportFile[] = [];

  // --- datos.json: todo, agrupado por persona ---
  const json = {
    exportedAt: now.toISOString(),
    circle: input.circle ? cleanRow(input.circle) : null,
    team: input.team.map(cleanRow),
    ...Object.fromEntries(Object.entries(input.circleModels).map(([k, v]) => [k, v.map(cleanRow)])),
    elders: input.elders.map((e) => ({ elder: cleanRow(e.elder), ...Object.fromEntries(Object.entries(e.models).map(([k, v]) => [k, v.map(cleanRow)])) })),
  };
  files.push({ name: 'datos.json', text: JSON.stringify(json, null, 2) });

  // --- Tablas por persona (si hay varias, el nombre va en una columna) ---
  const mult = input.elders.length > 1;
  const who = (e: ExportElder) => str(e.elder.displayName) || str(e.elder.name);
  const personH = mult ? [x('Persona', 'Person')] : [];
  const personC = (e: ExportElder) => (mult ? [who(e)] : []);
  const all = (model: string) => input.elders.flatMap((e) => (e.models[model] ?? []).map((r) => ({ e, r })));

  files.push({
    name: x('medicinas.csv', 'medications.csv'),
    text: toCsv([...personH, x('Medicina', 'Medication'), x('Dosis', 'Dose'), x('Para qué es', 'What it is for'), x('Indicaciones', 'Instructions'), x('Horas', 'Times'), x('Activa', 'Active')],
      all('Medication').map(({ e, r }) => [...personC(e), r.name, r.dose, r.purpose, r.instructions, r.schedule, r.active === false ? x('No', 'No') : x('Sí', 'Yes')])),
  });

  const medName = new Map<string, string>(all('Medication').map(({ r }) => [str(r.id), str(r.name)]));
  files.push({
    name: x('tomas.csv', 'doses.csv'),
    text: toCsv([...personH, x('Hora programada', 'Scheduled time'), x('Medicina', 'Medication'), x('Estado', 'Status'), x('Registró', 'Logged by'), x('Cuándo se registró', 'Logged at'), x('Nota', 'Note')],
      all('DoseEvent')
        .sort((a, b) => str(a.r.scheduledAt).localeCompare(str(b.r.scheduledAt)))
        .map(({ e, r }) => [...personC(e), when(r.scheduledAt), medName.get(str(r.medicationId)) ?? '', DOSE_STATUS[lang][str(r.status)] ?? str(r.status), r.recordedBy ? by(r.recordedBy) : '', when(r.recordedAt), r.note])),
  });

  files.push({
    name: x('presion_y_peso.csv', 'blood_pressure_and_weight.csv'),
    text: toCsv([...personH, x('Fecha y hora', 'Date and time'), x('Número de arriba', 'Top number'), x('Número de abajo', 'Bottom number'), x('Pulso', 'Pulse'), x('Peso (kg)', 'Weight (kg)'), x('Registró', 'Logged by'), x('Nota', 'Note')],
      all('VitalReading')
        .sort((a, b) => str(a.r.measuredAt).localeCompare(str(b.r.measuredAt)))
        .map(({ e, r }) => [...personC(e), when(r.measuredAt), r.systolic, r.diastolic, r.pulse, r.weightKg, r.recordedBy ? by(r.recordedBy) : '', r.note])),
  });

  files.push({
    name: x('bitacora.csv', 'log.csv'),
    text: toCsv([...personH, x('Fecha y hora', 'Date and time'), x('Qué se registró', 'What was logged'), x('Registró', 'Logged by')],
      all('CareLog')
        .sort((a, b) => str(a.r.recordedAt ?? a.r.createdAt).localeCompare(str(b.r.recordedAt ?? b.r.createdAt)))
        .map(({ e, r }) => [...personC(e), when(r.recordedAt ?? r.createdAt), logLabel({ ...(r as unknown as QuickLogFields), type: (r.type ?? 'NOTE') as QuickLogFields['type'] }, lang, tr), r.recordedBy ? by(r.recordedBy) : ''])),
  });

  files.push({
    name: x('cuidados_en_cama.csv', 'bed_care.csv'),
    text: toCsv([...personH, x('Fecha y hora', 'Date and time'), x('Qué se hizo', 'What was done'), x('Registró', 'Logged by'), x('Nota', 'Note')],
      all('BedCareEvent')
        .sort((a, b) => str(a.r.doneAt).localeCompare(str(b.r.doneAt)))
        .map(({ e, r }) => [...personC(e), when(r.doneAt), bedCareLabel(r as unknown as BedCareIn), r.recordedBy ? by(r.recordedBy) : '', r.note])),
  });

  files.push({
    name: x('alertas.csv', 'alerts.csv'),
    text: toCsv([...personH, x('Fecha y hora', 'Date and time'), x('Importancia', 'Severity'), x('Qué pasó', 'What happened'), x('Resuelta', 'Resolved'), x('Resolvió', 'Resolved by')],
      all('Alert')
        .sort((a, b) => str(a.r.createdAt).localeCompare(str(b.r.createdAt)))
        .map(({ e, r }) => [...personC(e), when(r.createdAt), r.severity, r.reason, r.resolved ? x('Sí', 'Yes') : x('No', 'No'), r.resolvedBy])),
  });

  files.push({
    name: x('equipo.csv', 'team.csv'),
    text: toCsv([x('Nombre', 'Name'), x('Rol', 'Role'), x('Parentesco', 'Relationship'), x('Correo', 'Email'), x('Teléfono', 'Phone'), x('Activo', 'Active'), x('Días que viene', 'Days she comes'), x('Llega', 'Arrives'), x('Se va', 'Leaves')],
      input.team.map((m) => [m.displayName, m.role === 'CAREGIVER' ? x('Cuidadora', 'Caregiver') : x('Familia', 'Family'), m.relationship, m.email, m.phoneE164, m.active === false ? 'No' : x('Sí', 'Yes'), m.workDays, m.workFrom, m.workTo])),
  });

  const changes = input.circleModels.ChangeLog ?? [];
  files.push({
    name: x('historial_de_cambios.csv', 'change_history.csv'),
    text: toCsv([x('Fecha y hora', 'Date and time'), x('Quién', 'Who'), x('Qué cambió', 'What changed')],
      [...changes].sort((a, b) => str(a.at).localeCompare(str(b.at))).map((r) => [when(r.at), r.actorName, lang === 'en' && r.textEn ? r.textEn : r.text])),
  });

  // --- LEEME ---
  const counts = {
    med: all('Medication').length, dose: all('DoseEvent').length, vit: all('VitalReading').length, log: all('CareLog').length,
    care: all('BedCareEvent').length, alert: all('Alert').length, voices: all('FamilyVoice').length, photos: all('FamilyPhoto').length,
  };
  const failed = input.files?.failed ?? [];
  files.push({
    name: x('LEEME.txt', 'README.txt'),
    text: [
      x('Copia de los datos de ZuleMom Care', 'Copy of your ZuleMom Care data'),
      `${x('Generada el', 'Created on')} ${when(now.toISOString())} (${x('hora de la Ciudad de México', 'Mexico City time')}).`,
      '',
      x('Qué hay en esta carpeta:', 'What is in this folder:'),
      `- datos.json: ${x('todo, junto, por persona (para quien sepa leerlo o quiera guardarlo completo).', 'everything, together, by person (for anyone who can read it or wants to keep it all).')}`,
      `- ${x('Tablas .csv: se abren con Excel o Google Sheets: medicinas, tomas, presión y peso, bitácora, cuidados en cama, alertas, equipo e historial de cambios.', '.csv tables: open with Excel or Google Sheets: medications, doses, blood pressure and weight, log, bed care, alerts, team and change history.')}`,
      `- fotos/, voces/, medicinas/: ${x('las fotos y los mensajes de voz que subió la familia, y las fotos de las medicinas.', 'the photos and voice messages the family uploaded, and the medication photos.')}`,
      '',
      x('Resumen:', 'Summary:'),
      `- ${input.elders.map(who).join(', ') || '—'}`,
      `- ${counts.med} ${x('medicinas', 'medications')}, ${counts.dose} ${x('tomas', 'doses')}, ${counts.vit} ${x('mediciones de presión o peso', 'blood pressure or weight readings')}, ${counts.log} ${x('registros de la bitácora', 'log entries')}, ${counts.care} ${x('cuidados en cama', 'bed-care entries')}, ${counts.alert} ${x('alertas', 'alerts')}.`,
      `- ${counts.photos} ${x('fotos y', 'photos and')} ${counts.voices} ${x('mensajes de voz', 'voice messages')}${input.files ? `; ${input.files.included.length} ${x('archivos incluidos', 'files included')}` : ''}.`,
      ...(failed.length ? ['', `${x('No se pudieron bajar estos archivos:', 'These files could not be downloaded:')}`, ...failed.map((f) => `- ${f}`)] : []),
      '',
      x('Cuidado: este archivo tiene datos de salud y teléfonos. Guárdalo en un lugar privado y no lo mandes por chat ni correo sin protegerlo.', 'Careful: this file has health data and phone numbers. Keep it somewhere private and do not send it by chat or email without protecting it.'),
      x('No incluye contraseñas ni claves de acceso. Las copias de seguridad de AWS no se pueden descargar y caducan solas.', 'It does not include passwords or access keys. AWS backups cannot be downloaded and expire on their own.'),
      '',
    ].join('\r\n'),
  });
  return files;
}

/** Nombre de la copia: "ZuleMom-Care-copia-2026-12-19.zip". */
export const exportFileName = (now: Date = new Date(), lang: Lang = 'es', who?: string) =>
  `ZuleMom-Care-${lang === 'en' ? 'copy' : 'copia'}${who ? `-${safeName(who, new Set()).replace(/ /g, '-')}` : ''}-${mxNow(now).ymd}.zip`;

/** Nombre seguro para un archivo dentro del ZIP: sin rutas, sin caracteres raros, sin repetirse. */
export function safeName(base: string, used: Set<string>): string {
  const clean = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._ -]+/g, '_').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80) || 'archivo';
  let name = clean;
  for (let i = 2; used.has(name); i++) name = clean.replace(/(\.[A-Za-z0-9]+)?$/, `-${i}$1`);
  used.add(name);
  return name;
}
