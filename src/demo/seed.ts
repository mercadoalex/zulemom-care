/**
 * Demo seed data, relative to the current time in America/Mexico_City. "Reiniciar demo" re-creates it,
 * so the medication and TV times are always around "now".
 */
import { runCheckDoses } from '../../amplify/functions/check-doses/logic';
import { hhmmMx, mxLocalToUtc, mxNow } from '../../amplify/functions/shared/time';
import { birthdayText } from '../../amplify/functions/shared/news';
import type { Schema } from '../../amplify/data/resource';
import type { DataClient } from '../lib/client';
import { LIBRIVOX_DEMO } from './librivox';
import type { createMemoryModels } from './memoryModels';

type Store = ReturnType<typeof createMemoryModels>;
type ModelName = keyof DataClient['models'] & keyof Schema & string;
type SeedOf<N extends ModelName> = Omit<Schema[N]['type'], 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: string };

/** Demo personas. Their identity ("sub::username") is what the real rules and logic compare. */
export const DEMO_USERS = {
  ALEJANDRO: { sub: 'demo-alejandro', username: 'alejandro', displayName: 'Alejandro', role: 'FAMILY', relationship: 'hijo', email: 'alejandro@demo.mx', phoneE164: '+525512345678' },
  GABY: { sub: 'demo-gaby', username: 'gaby', displayName: 'Gaby', role: 'FAMILY', relationship: 'hija', email: 'gaby@demo.mx', phoneE164: '+525544332211' },
  PACO: { sub: 'demo-paco', username: 'paco', displayName: 'Paco', role: 'FAMILY', relationship: 'hijo', email: 'paco@demo.mx', phoneE164: '+525566778899' },
  ROSA: { sub: 'demo-rosa', username: 'rosa', displayName: 'Rosa', role: 'CAREGIVER', relationship: 'cuidadora', email: 'rosa@demo.mx', phoneE164: '+525599887766' },
} as const;
export type DemoUser = (typeof DEMO_USERS)[keyof typeof DEMO_USERS];
const F = [
  `${DEMO_USERS.ALEJANDRO.sub}::${DEMO_USERS.ALEJANDRO.username}`,
  `${DEMO_USERS.GABY.sub}::${DEMO_USERS.GABY.username}`,
  `${DEMO_USERS.PACO.sub}::${DEMO_USERS.PACO.username}`,
];
const C = [`${DEMO_USERS.ROSA.sub}::${DEMO_USERS.ROSA.username}`];

/** Bundled placeholder clips, keyed by the s3Key used in the seed. */
/** Illustrated placeholder photos (bundled in src/demo/photos); photos uploaded in /familia are added to them. */
export const DEMO_PHOTO_KEYS = { jardin: 'family-photos/demo/jardin.svg', playa: 'family-photos/demo/playa.svg', pastel: 'family-photos/demo/pastel.svg', navidad: 'family-photos/demo/navidad.svg' } as const;
export const DEMO_AUDIO_KEYS = { sofi1: 'demo/sofi-1.mp3', sofi2: 'demo/sofi-2.mp3', alejandro1: 'demo/alejandro-1.mp3' } as const;

export async function seedDemo(store: Store, client: DataClient, now = new Date()) {
  const put = <N extends ModelName>(name: N, row: SeedOf<N>) => store.seed(name, row as never);
  const { minutes, ymd } = mxNow(now);
  const dayStart = mxLocalToUtc(ymd, '00:00').getTime();
  /** "HH:mm" in CDMX for a number of minutes after local midnight, kept within today. */
  const hh = (m: number) => hhmmMx(new Date(dayStart + Math.max(0, Math.min(23 * 60 + 59, m)) * 60_000));
  /** An instant earlier today (never before 00:01 CDMX, never in the future). */
  const ago = (min: number) => new Date(Math.max(dayStart + 60_000, now.getTime() - min * 60_000)).toISOString();
  const yesterday = new Date(now.getTime() - 24 * 3_600_000).toISOString();

  // Alejandro registró a Zulemom: es el administrador del círculo.
  const circle = put('CareCircle', { name: 'Familia Mercado', adminIdentity: F[0], familyMembers: F, caregiverMembers: C });
  const base = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const elder = put('Elder', {
    ...base,
    name: 'Zulemom',
    displayName: 'Zulemom',
    fullName: 'María de la Luz "Zulemom" Mercado',
    birthYear: Number(ymd.slice(0, 4)) - 86,
    healthConditions: 'Baja visión (retinopatía), hipertensión controlada, movilidad reducida.',
    allergies: 'Penicilina, sulfas.',
    pillbox: true, // usa pastillero semanal (mañana, tarde, noche)
    doctorName: 'Dra. Elena López',
    doctorPhone: '+525511112222',
    emergencyContacts: [
      { name: 'Alejandro', relationship: 'hijo', phone: '+525512345678' },
      { name: 'Gaby', relationship: 'hija', phone: '+525544332211' },
      { name: 'Paco', relationship: 'hijo', phone: '+525566778899' },
    ],
    notes: 'Baja visión. Casi siempre en cama. Le gusta que le hablen despacio.',
    phoneAllowlistOnly: false,
  });
  const nm = String(elder.displayName);
  const e = { ...base, elderId: elder.id };

  // Equipo de cuidado: los cuatro usuarios del modo demo (con su identidad de Cognito simulada).
  const memberIds: Record<string, string> = {};
  for (const u of Object.values(DEMO_USERS)) {
    memberIds[u.displayName] = put('CareMember', { ...base, displayName: u.displayName, role: u.role, relationship: u.relationship, email: u.email, phoneE164: u.phoneE164, active: true, cognitoSub: u.sub, verifiedAt: new Date().toISOString() }).id;
  }

  // Preferencias de aviso. Paco y Rosa no han activado nada.
  const pm = { familyMembers: F, caregiverMembers: C };
  put('NotificationPreference', { careCircleId: circle.id, memberId: memberIds.Alejandro, dailyEmail: true, smsAlerts: true, ...pm });
  put('NotificationPreference', { careCircleId: circle.id, memberId: memberIds.Gaby, dailyEmail: true, smsAlerts: true, quietStart: '22:00', quietEnd: '07:00', ...pm });

  // Avisos de ejemplo de ayer (simulados), para que el registro de /familia no empiece vacío.
  const yday20 = mxLocalToUtc(new Date(now.getTime() - 24 * 3_600_000).toISOString().slice(0, 10), '20:00').toISOString();
  const yMail = `Resumen del día de ${nm}`;
  for (const [who, email] of [['Alejandro', DEMO_USERS.ALEJANDRO.email], ['Gaby', DEMO_USERS.GABY.email]] as const) {
    put('NotificationLog', { ...base, elderId: elder.id, memberId: memberIds[who], memberName: who, channel: 'EMAIL', status: 'SIMULATED', kind: 'DAILY_REPORT', text: `${yMail}\n\nAyer fue un día tranquilo.`, to: `${email.slice(0, 1)}•••@demo.mx`, sentAt: yday20 });
  }

  // Historial de cambios: lo que la familia fue cambiando (se ve en /familia/historial).
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const logBase = { careCircleId: circle.id, familyMembers: F };
  put('ChangeLog', { ...logBase, actorName: 'Alejandro', kind: 'EQUIPO', text: 'cambió el horario de Rosa', textEn: 'changed the schedule of Rosa', at: hoursAgo(70) });
  put('ChangeLog', { ...logBase, actorName: 'Paco', kind: 'MEDICINA', about: nm, text: 'agregó la medicina Vitamina D (1 cápsula, 08:00)', textEn: 'added the medication Vitamina D (1 cápsula, 08:00)', at: hoursAgo(46) });
  put('ChangeLog', { ...logBase, actorName: 'Gaby', kind: 'MEDICINA', about: nm, text: 'cambió la dosis de Losartán: 100 mg → 50 mg', textEn: 'changed the dose of Losartán: 100 mg → 50 mg', at: hoursAgo(5) });

  // Medications: one TAKEN this morning, one PENDING right now (/zulemom asks about it as soon as it opens:
  // 5 minutes late is inside the ask window), one later today.
  const morning = hh(minutes >= 9 * 60 ? 8 * 60 : minutes - 90);
  const rightNow = hh(minutes - 5);
  const later = hh(minutes + 180);
  const losartan = put('Medication', { ...e, name: 'Losartán', dose: '50 mg', purpose: 'la presión', instructions: 'Con un vaso de agua, después del desayuno.', schedule: [morning], active: true, createdAt: yesterday });
  put('Medication', { ...e, name: 'Metformina', dose: '850 mg', purpose: 'el azúcar', instructions: 'Con la comida.', schedule: [rightNow], active: true, createdAt: yesterday });
  put('Medication', { ...e, name: 'Atorvastatina', dose: '20 mg', instructions: 'Antes de dormir.', schedule: [later], active: true, createdAt: yesterday });
  put('DoseEvent', { ...e, medicationId: losartan.id, scheduledAt: mxLocalToUtc(ymd, morning).toISOString(), status: 'TAKEN', recordedBy: memberIds[DEMO_USERS.ROSA.displayName], recordedAt: ago(120), note: 'Se la tomó con jugo.' });
  // A second dose recorded by Gaby (family), so the attribution shows both roles.
  const vitD = put('Medication', { ...e, name: 'Vitamina D', dose: '1 cápsula', instructions: 'Con el desayuno.', schedule: [hh(minutes - 40)], active: true, createdAt: yesterday });
  put('DoseEvent', { ...e, medicationId: vitD.id, scheduledAt: mxLocalToUtc(ymd, hh(minutes - 40)).toISOString(), status: 'TAKEN', recordedBy: memberIds[DEMO_USERS.GABY.displayName], recordedAt: ago(35) });

  // Today's care logs.
  put('CareLog', { ...e, type: 'MEAL', value: 'yes', rating: 'BIEN', mealMoment: 'DESAYUNO', text: 'avena con plátano', recordedBy: memberIds[DEMO_USERS.ROSA.displayName], recordedAt: ago(180), createdAt: ago(180) });
  put('CareLog', { ...e, type: 'LIQUID', value: 'agua', liquidType: 'AGUA', amount: 'VASO', recordedBy: memberIds[DEMO_USERS.ROSA.displayName], recordedAt: ago(90), createdAt: ago(90) });
  put('CareLog', { ...e, type: 'LIQUID', value: 'glucerna', liquidType: 'GLUCERNA', amount: 'LATA', recordedBy: memberIds[DEMO_USERS.ROSA.displayName], recordedAt: ago(75), createdAt: ago(75) });
  put('CareLog', { ...e, type: 'MOOD', value: 'contenta', moodValue: 'CONTENTA', text: 'Platicó con Rosa y se rió.', recordedBy: memberIds[DEMO_USERS.GABY.displayName], recordedAt: ago(60), createdAt: ago(60) });
  put('CareLog', { ...e, type: 'MOOD', value: 'dolor', moodValue: 'DOLOR', painLocation: 'CABEZA', painIntensity: 'POCO', recordedBy: memberIds[DEMO_USERS.ROSA.displayName], recordedAt: ago(45), createdAt: ago(45) });
  put('CareLog', { ...e, type: 'WATER', value: 'yes', note: 'Un vaso de agua.', recordedBy: memberIds[DEMO_USERS.ROSA.displayName], createdAt: ago(300) }); // registro viejo, sin campos nuevos

  // Presión de los últimos 35 días (la de HOY falta a propósito: /hoy muestra "Pendiente" u "Olvidada")
  // y peso una vez por semana, bajando poco a poco. Valores fijos para que el demo sea reproducible.
  const BP: [number, number, number][] = [
    [128, 78, 72], [132, 80, 70], [126, 76, 74], [135, 82, 76], [130, 79, 71], [124, 75, 69], [138, 84, 78],
    [152, 88, 80], [131, 80, 72], [127, 77, 70], [133, 81, 73], [129, 78, 71], [136, 83, 75], [125, 76, 70],
  ];
  const WEIGHTS = [61.2, 60.9, 60.6, 60.4, 59.9];
  for (let d = 35; d >= 1; d--) {
    const day = mxNow(new Date(now.getTime() - d * 86_400_000)).ymd;
    const [sys, dia, pulse] = BP[d % BP.length];
    const at = mxLocalToUtc(day, d % 3 === 0 ? '09:20' : '09:05').toISOString();
    const weekly = d % 7 === 1 ? WEIGHTS[Math.min(WEIGHTS.length - 1, Math.floor((35 - d) / 7))] : null;
    put('VitalReading', { ...e, measuredAt: at, systolic: sys, diastolic: dia, pulse, weightKg: weekly, position: 'ACOSTADA', arm: 'IZQUIERDO', note: sys >= 150 ? 'Estaba inquieta; a los 5 min bajó a 138/82.' : null, recordedBy: memberIds[DEMO_USERS.ROSA.displayName], recordedAt: at, createdAt: at });
  }

  // Cuidados en cama de hoy: cambios de postura cada ~2 h desde las 7:00 (el último hace 80 min: "al día"),
  // piel revisada y bien, sin movilización todavía (pendiente), y dos ratos de compañía.
  const rosaId = memberIds[DEMO_USERS.ROSA.displayName];
  const turns = ['IZQUIERDO', 'BOCA_ARRIBA', 'DERECHO', 'IZQUIERDO', 'BOCA_ARRIBA', 'DERECHO', 'IZQUIERDO'];
  const sevenAm = dayStart + 7 * 3_600_000;
  for (let k = 0; k < turns.length; k++) {
    const t = now.getTime() - (80 + k * 120) * 60_000;
    // El más reciente (hace 80 min) va siempre, a cualquier hora: si no, entre 7:00 y 8:20 el demo arranca "atrasado".
    if (k > 0 && t < sevenAm) break;
    const at = new Date(t).toISOString();
    put('BedCareEvent', { ...e, kind: 'POSTURA', position: turns[k], doneAt: at, recordedBy: rosaId, recordedAt: at });
  }
  const careAt = (min: number) => { const at = ago(min); return { doneAt: at, recordedBy: rosaId, recordedAt: at }; };
  put('BedCareEvent', { ...e, kind: 'PIEL', areas: ['TALONES', 'CADERAS', 'ESPALDA_BAJA', 'CODOS'], creamApplied: true, linensOk: true, skinFinding: 'BIEN', ...careAt(150) });
  put('BedCareEvent', { ...e, kind: 'COMPANIA', activity: 'PLATICA', minutes: 20, note: 'Le contó de cuando vivía en Guanajuato.', ...careAt(100) });
  put('BedCareEvent', { ...e, kind: 'COMPANIA', activity: 'MUSICA', minutes: 30, note: 'Cantó con Javier Solís.', ...careAt(55) });
  // Aseo de hoy: cambios de pañal cada ~3 h (el último hace 60 min: "al día"), uno con el protector de cama, la
  // dentadura en la mañana; los pies todavía no se revisan (pendiente).
  for (let k = 0; k < 5; k++) {
    const t = now.getTime() - (60 + k * 180) * 60_000;
    if (k > 0 && t < sevenAm) break;
    const at = new Date(t).toISOString();
    put('BedCareEvent', { ...e, kind: 'ASEO', areas: k === 1 ? ['PANAL', 'ASEO_INTIMO', 'PROTECTOR'] : ['PANAL', 'ASEO_INTIMO'], doneAt: at, recordedBy: rosaId, recordedAt: at });
  }
  put('BedCareEvent', { ...e, kind: 'ASEO', areas: ['DENTADURA'], ...careAt(170) });

  // Historia de 30 días (nunca hoy) para /analisis: en la última semana come y toma menos, hace 3 días evacuó
  // con esfuerzo y sangre roja, y hay cansancio, palidez y días tristes. Patrón fijo para que el demo sea reproducible.
  const at = (daysAgo: number, hhmm: string) => mxLocalToUtc(mxNow(new Date(now.getTime() - daysAgo * 86_400_000)).ymd, hhmm).toISOString();
  const log = (daysAgo: number, hhmm: string, row: Omit<SeedOf<'CareLog'>, 'careCircleId' | 'elderId' | 'familyMembers' | 'caregiverMembers'>) => {
    const t = at(daysAgo, hhmm);
    put('CareLog', { ...e, ...row, recordedBy: rosaId, recordedAt: t, createdAt: t });
  };
  for (let d = 30; d >= 1; d--) {
    const recent = d <= 9;
    // Comidas: antes casi siempre bien; en los últimos 9 días, la mitad mal o nada.
    const ratings = recent ? [['BIEN', 'MAL', 'NO_COMIO'], ['MAL', 'BIEN', 'MAL'], ['BIEN', 'NO_COMIO', 'BIEN']][d % 3] : [['MUY_BIEN', 'BIEN', 'BIEN'], ['BIEN', 'BIEN', 'MAL'], ['BIEN', 'MUY_BIEN', 'BIEN']][d % 3];
    (['DESAYUNO', 'COMIDA', 'CENA'] as const).forEach((moment, k) => log(d, ['08:30', '14:00', '19:30'][k], { type: 'MEAL', value: 'yes', rating: ratings[k], mealMoment: moment }));
    // Líquidos: ~1.5 L antes; ~0.8 L en la última semana.
    const drinks = d <= 7 ? (['VASO', 'TAZA', 'MEDIO_VASO'] as const) : (['VASO', 'VASO', 'TAZA', 'VASO', 'MEDIO_VASO', 'LATA'] as const);
    drinks.forEach((amount, k) => log(d, `${String(9 + k * 2).padStart(2, '0')}:15`, { type: 'LIQUID', value: 'agua', liquidType: amount === 'LATA' ? 'GLUCERNA' : 'AGUA', amount }));
    // Sueño de la noche anterior.
    const hours = [7, 7, 5, 7, 9, 5][d % 6];
    log(d, '07:40', { type: 'SLEEP', value: 'sleep', sleepHours: hours, sleepQuality: hours <= 5 ? 'INQUIETA' : 'BIEN' });
    // Evacuación cada 2 días; las últimas, duras; hace 3 días con esfuerzo y sangre roja.
    if (d === 3) log(d, '10:10', { type: 'BOWEL', value: '2', bowelType: 2, blood: 'ROJA', strain: true });
    else if (d >= 6 && d % 2 === 0) log(d, '10:10', { type: 'BOWEL', value: String(d <= 8 ? (d === 6 ? 1 : 2) : 4), bowelType: d <= 8 ? (d === 6 ? 1 : 2) : 4, blood: 'NO', strain: d === 6 });
    if (d === 1 || d === 3) log(d, '16:00', { type: 'URINE', value: 'oscura', urine: 'OSCURA' });
    if ([9, 5, 2].includes(d)) log(d, '12:00', { type: 'SIGN', value: 'cansancio', sign: 'CANSANCIO' });
    if (d === 4) log(d, '12:30', { type: 'SIGN', value: 'palidez', sign: 'PALIDEZ' });
    if ([2, 4, 6].includes(d)) log(d, '18:00', { type: 'MOOD', value: 'triste', moodValue: 'TRISTE' });
  }
  // Cambios de postura de los días 2 a 14 (fuera de la ventana de 24 h del aviso): cada 2 h desde las 7:30,
  // con un hueco de 4 h los días 5 y 9.
  for (let d = 14; d >= 2; d--) {
    const times = d === 5 || d === 9 ? ['07:30', '09:30', '13:30', '15:30', '17:30', '19:30', '21:30'] : ['07:30', '09:30', '11:30', '13:30', '15:30', '17:30', '19:30', '21:30'];
    times.forEach((hhmm, k) => {
      const t = at(d, hhmm);
      put('BedCareEvent', { ...e, kind: 'POSTURA', position: turns[k % 3], doneAt: t, recordedBy: rosaId, recordedAt: t });
    });
  }

  // Plan de respaldo: Rosa descansa en 2 días (la cubre Gaby) y en 5 días (nadie la cubre todavía: sale en rojo en
  // Familia). Una agencia y una suplente de ejemplo, con datos ficticios.
  const ymdIn = (n: number) => mxNow(new Date(now.getTime() + n * 86_400_000)).ymd;
  put('CareCoverage', { ...e, date: ymdIn(2), kind: 'DESCANSO', who: 'Rosa', memberId: rosaId });
  put('CareCoverage', { ...e, date: ymdIn(2), kind: 'CUBRE', who: 'Gaby', memberId: memberIds[DEMO_USERS.GABY.displayName] });
  put('CareCoverage', { ...e, date: ymdIn(5), kind: 'DESCANSO', who: 'Rosa', memberId: rosaId });
  put('BackupContact', { ...base, name: 'Agencia Cuidados del Valle (ejemplo)', kind: 'AGENCIA', phoneE164: '+525555550101', email: 'contacto@ejemplo.mx', website: 'https://ejemplo.mx/', notes: 'Avisar con 24 horas. Cobran por día.', active: true });
  put('BackupContact', { ...base, name: 'Doña Mary (ejemplo)', kind: 'PERSONA', phoneE164: '+525555550202', notes: 'Ya conoce a Zulemom. Solo fines de semana.', active: true });

  // Noticias para Zulemom: una de hoy (la escribió Gaby), un cumpleaños en 3 días y una que escribió Rosa para mañana.
  put('FamilyNews', { ...e, kind: 'NOTICIA', text: 'Hoy es el examen profesional de Fernanda. Le mandamos mucha suerte.', startDate: ymd, createdByName: DEMO_USERS.GABY.displayName });
  {
    const d = ymdIn(3);
    put('FamilyNews', { ...e, kind: 'CUMPLEANOS', text: birthdayText({ name: 'Alejandro', relationship: 'hijo', date: d }), startDate: `1973-${d.slice(5)}`, createdByName: DEMO_USERS.GABY.displayName });
  }
  put('FamilyNews', { ...e, kind: 'NOTICIA', text: 'Mañana viene el doctor a las 10 de la mañana.', startDate: ymdIn(1), createdByName: DEMO_USERS.ROSA.displayName });

  // Aseo de días anteriores: baño cada 2 días (el último, ayer), cabello hace 4 días y uñas hace 9 (las corta Gaby).
  for (const d of [1, 3, 5, 7, 9, 11, 13]) { const t = at(d, '11:00'); put('BedCareEvent', { ...e, kind: 'ASEO', areas: ['BANO', 'ROPA'], doneAt: t, recordedBy: rosaId, recordedAt: t }); }
  { const t = at(4, '11:30'); put('BedCareEvent', { ...e, kind: 'ASEO', areas: ['CABELLO'], doneAt: t, recordedBy: rosaId, recordedAt: t }); }
  { const t = at(9, '17:00'); put('BedCareEvent', { ...e, kind: 'ASEO', areas: ['UNAS'], doneAt: t, recordedBy: memberIds[DEMO_USERS.GABY.displayName], recordedAt: t }); }

  put('Alert', { ...e, severity: 'DECISION', reason: `${nm} no quiso tomar su vitamina ayer en la noche. ¿Le preguntamos al médico si se puede cambiar de horario?`, resolved: false, createdAt: ago(240) });
  put('Alert', { ...e, severity: 'INFO', reason: `A ${nm} le gustó "Como agua para chocolate". Quizá quieran sugerirle otro libro de Laura Esquivel.`, resolved: false, createdAt: ago(30) });

  // Family voices (placeholder chimes; real recordings made in /familia replace them).
  put('FamilyVoice', { ...e, title: 'Mensaje de Sofi', recordedByName: 'Sofi', relationship: 'nieta', durationSec: 3, s3Key: DEMO_AUDIO_KEYS.sofi1, message: 'Buenos días, abuelita. Te quiero mucho.', playCount: 0, createdAt: ago(20) });
  put('FamilyVoice', { ...e, title: 'Mensaje de Alejandro', recordedByName: 'Alejandro', relationship: 'hijo', durationSec: 3, s3Key: DEMO_AUDIO_KEYS.alejandro1, message: 'Mamá, el domingo vamos a verte.', playCount: 2, lastPlayedAt: ago(200), createdAt: yesterday });
  put('FamilyVoice', { ...e, title: 'Canción de Sofi', recordedByName: 'Sofi', relationship: 'nieta', durationSec: 3, s3Key: DEMO_AUDIO_KEYS.sofi2, message: 'Una canción para ti.', playCount: 1, lastPlayedAt: yesterday, createdAt: yesterday });

  // Family photos for the Zulemom-mode screensaver. Gaby, Alejandro and Paco uploaded them.
  const idOf = (u: DemoUser) => `${u.sub}::${u.username}`;
  const photo = (s3Key: string, caption: string, by: DemoUser, minutesAgo: number) =>
    put('FamilyPhoto', { ...e, s3Key, caption, uploadedByName: by.displayName, uploaderIdentity: idOf(by), width: 1500, height: 1000, createdAt: ago(minutesAgo) });
  photo(DEMO_PHOTO_KEYS.navidad, 'Navidad del año pasado: toda la familia', DEMO_USERS.GABY, 60);
  photo(DEMO_PHOTO_KEYS.pastel, 'Tus 86 años, mamá', DEMO_USERS.PACO, 600);
  photo(DEMO_PHOTO_KEYS.playa, 'Tú y papá en Acapulco', DEMO_USERS.ALEJANDRO, 1500);
  photo(DEMO_PHOTO_KEYS.jardin, 'El jardín de la casa, en primavera', DEMO_USERS.GABY, 3000);

  put('BookSuggestion', { ...e, title: 'Cien años de soledad', author: 'Gabriel García Márquez', suggestedByName: 'Alejandro', note: 'Mamá, este te va a encantar', source: 'AUDIBLE', status: 'SUGGESTED', suggestedForTime: later, alexaPhrase: 'Alexa, reproduce Cien años de soledad de Audible', ownedConfirmed: true, description: 'La historia de los Buendía, a lo largo de siete generaciones.', createdAt: ago(120) });
  put('BookSuggestion', { ...e, title: 'Como agua para chocolate', author: 'Laura Esquivel', suggestedByName: 'Sofi', note: 'Abuelita, es de recetas y de amor', source: 'AUDIBLE', status: 'LIKED', alexaPhrase: 'Alexa, lee Como agua para chocolate', createdAt: yesterday });

  const quijote = LIBRIVOX_DEMO[0];
  const progress = put('BookProgress', {
    ...e, source: 'LIBRIVOX', externalId: quijote.id, title: quijote.title, author: quijote.author,
    chapterTitles: quijote.chapters.map((c) => c.title), chapterUrls: quijote.chapters.map((c) => c.url),
    chapterIndex: 2, offsetMs: 600_000, completed: false,
  });

  put('TvRoutine', { ...e, phrase: 'Alexa, quiero ver las noticias', description: 'Prende la tele y pone el noticiero en YouTube', category: 'NEWS', scheduledTime: '07:30', daysOfWeek: [], active: true });
  // The novela starts a few minutes from now, so /zulemom announces it during a demo.
  put('TvRoutine', { ...e, phrase: 'Alexa, quiero ver mi novela', description: 'Prende la tele y abre la novela en ViX', category: 'NOVELA', scheduledTime: hh(minutes + 3), daysOfWeek: [], active: true });

  const alejandro = put('PhoneContact', { ...e, name: 'Alejandro', relationship: 'hijo', phoneE164: '+525512345678', allowlisted: true });
  const sofi = put('PhoneContact', { ...e, name: 'Sofi', relationship: 'nieta', phoneE164: '+525587654321', allowlisted: true });
  put('PhoneContact', { ...e, name: 'Dra. López', relationship: 'médica', phoneE164: '+525511112222', allowlisted: true });
  put('CallLog', { ...e, direction: 'IN', fromNumber: alejandro.phoneE164 as string, contactId: alejandro.id, status: 'ANSWERED', startedAt: ago(240), durationSec: 360 });
  put('CallLog', { ...e, direction: 'IN', fromNumber: '+525599998888', status: 'MISSED', startedAt: ago(120), durationSec: 0 });
  put('CallLog', { ...e, direction: 'IN', fromNumber: sofi.phoneE164 as string, contactId: sofi.id, status: 'ANSWERED', startedAt: ago(30), durationSec: 180 });

  put('ListeningSession', { ...e, sourceType: 'FAMILY_VOICE', itemId: 'alejandro', title: 'Mensaje de Alejandro', startedAt: ago(200), durationSec: 40 });
  put('ListeningSession', { ...e, sourceType: 'BOOK', itemId: progress.id, title: quijote.title, startedAt: ago(150), durationSec: 25 * 60 });

  // The real check-doses logic creates today's PENDING doses from the schedules (CDMX -> UTC).
  await runCheckDoses(client, now);
}
