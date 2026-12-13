/**
 * SMS de alertas a la familia: qué alertas se envían, límite de frecuencia, horas de silencio y texto del mensaje.
 * TypeScript puro (lo usan la Lambda alert-notifier, el modo demo y las pruebas). Hora de CDMX en todo.
 */
import { elderDisplayName, type ElderNameLike } from './elder';
import { inQuietHours, type Prefs } from './notify';
import { hhmmMx } from './time';

export type Severity = 'INFO' | 'DECISION' | 'URGENT';

/** Solo URGENT y DECISION van por SMS; INFO nunca (llega en el correo diario y en la app). */
export const shouldSms = (severity?: string | null): severity is 'URGENT' | 'DECISION' => severity === 'URGENT' || severity === 'DECISION';

/** Como máximo 1 SMS por tipo de alerta y persona mayor cada 10 minutos. */
export const RATE_LIMIT_MIN = 10;

export type AlertKind = 'DOLOR' | 'AYUDA' | 'CAIDA' | 'RESPIRAR' | 'PRESION' | 'PESO' | 'POSTURA' | 'ASEO' | 'COBERTURA' | 'PIEL' | 'EVACUACION' | 'SENAL' | 'DOSIS' | 'LLAMADA' | 'OTRO';

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Tipo de alerta, deducido del texto (Alert no tiene un campo de tipo y las crean 3 Lambdas y la web).
 * Sirve para el límite de frecuencia y para la frase del SMS.
 */
export function alertKind(reason: string): AlertKind {
  const t = plain(reason);
  if (/no puedo respirar|me falta el aire|respirar/.test(t)) return 'RESPIRAR';
  if (/\bayuda\b|auxilio|socorro/.test(t)) return 'AYUDA';
  if (/me cai\b|se cayo|caida|\bcayo\b/.test(t)) return 'CAIDA';
  // Signos vitales (shared/vitals.ts): "presión arterial ..." y "pulso alto/bajo" (no confunde "opresión en el pecho").
  if (/presion arterial|\bpulso (muy )?(alto|bajo)/.test(t)) return 'PRESION';
  if (/bajo de peso|subio de peso/.test(t)) return 'PESO';
  // Cuidados en cama (shared/bedcare.ts).
  if (/sin cambio de postura/.test(t)) return 'POSTURA';
  // Plan de respaldo (shared/coverage.ts): un día sin cuidadora.
  if (/no hay quien la cuide/.test(t)) return 'COBERTURA';
  // Aseo (shared/hygiene.ts): pañal, petición de cambio y lo que se nota al asearla.
  if (/sin cambio de panal|pide que la cambien|en los pies|en la boca|orina con olor/.test(t)) return 'ASEO';
  // Baño y señales (shared/quicklog.ts logAlert).
  if (/evacuacion negra|sangre roja al evacuar/.test(t)) return 'EVACUACION';
  if (/orina con ardor|esta confundida|tiene fiebre/.test(t)) return 'SENAL';
  if (/piel enrojecida|herida o ampolla en la piel/.test(t)) return 'PIEL';
  if (/dolor|duele|duelen|opresion/.test(t)) return 'DOLOR';
  if (/pastilla|medicin|medicament|tomar|la toma de|vitamina/.test(t)) return 'DOSIS';
  if (/llamada/.test(t)) return 'LLAMADA';
  return 'OTRO';
}

/** Clave del límite: la severidad va incluida para que un SMS de decisión nunca frene uno URGENT del mismo tipo. */
export const rateKey = (severity: string, kind: AlertKind) => `${severity}:${kind}`;

/** ¿Ya se envió un SMS con esta clave dentro de la ventana? `sentAt` de los envíos exitosos de esa persona mayor. */
export function isRateLimited(sentAt: readonly string[], now: Date, windowMin = RATE_LIMIT_MIN): boolean {
  return sentAt.some((s) => {
    const age = now.getTime() - new Date(s).getTime();
    return age >= 0 && age < windowMin * 60_000;
  });
}

export type SmsDecision = { send: true } | { send: false; reason: 'INFO' | 'SMS_OFF' | 'QUIET_HOURS' };

/** Decisión por destinatario (sin el límite de frecuencia, que es por alerta). Las URGENT ignoran las horas de silencio. */
export function smsDecision(severity: string | null | undefined, prefs: Pick<Prefs, 'smsAlerts' | 'quietStart' | 'quietEnd'>, now: Date): SmsDecision {
  if (!shouldSms(severity)) return { send: false, reason: 'INFO' };
  if (!prefs.smsAlerts) return { send: false, reason: 'SMS_OFF' };
  if (severity !== 'URGENT' && inQuietHours(prefs, now)) return { send: false, reason: 'QUIET_HOURS' };
  return { send: true };
}

const PLACES: [RegExp, string][] = [
  [/pecho|corazon/, 'pecho'],
  [/cabeza/, 'cabeza'],
  [/estomago|panza|vientre/, 'estómago'],
  [/espalda/, 'espalda'],
  [/pierna/, 'piernas'],
];

/** Frase corta del SMS, p. ej. "dolor de pecho reportado". */
export function smsPhrase(reason: string): string {
  const kind = alertKind(reason);
  const t = plain(reason);
  switch (kind) {
    case 'DOLOR': {
      const place = PLACES.find(([re]) => re.test(t))?.[1];
      return place ? `dolor de ${place} reportado` : 'dolor reportado';
    }
    case 'RESPIRAR': return 'dificultad para respirar reportada';
    case 'AYUDA': return 'pidió ayuda';
    case 'CAIDA': return 'posible caída reportada';
    case 'PRESION': {
      const level = /presion arterial (muy alta|alta|muy baja|baja)/.exec(t)?.[1];
      const value = /(\d{2,3}\/\d{2,3})/.exec(reason)?.[1];
      if (level) return `presion arterial ${level}${value ? ` ${value}` : ''}`;
      return /\bpulso (muy )?bajo/.test(t) ? 'pulso bajo' : 'pulso alto';
    }
    case 'PESO': return /bajo de peso/.test(t) ? 'bajo de peso' : 'subio de peso';
    case 'POSTURA': {
      const h = /lleva (\d+ h(?: \d+ min)?)/.exec(t)?.[1];
      return `sin cambio de postura${h ? ` hace ${h}` : ''}`;
    }
    case 'COBERTURA': return /: hoy /.test(t) ? 'hoy no hay cuidadora, pedir reemplazo' : 'mañana no hay cuidadora, pedir reemplazo';
    case 'ASEO': {
      if (/pide que la cambien/.test(t)) return 'pide que la cambien';
      const h = /lleva (\d+ h(?: \d+ min)?) sin cambio de panal/.exec(t)?.[1];
      if (/sin cambio de panal/.test(t)) return `sin cambio de pañal${h ? ` hace ${h}` : ''}`;
      if (/en los pies/.test(t)) return 'herida en los pies, revisar';
      if (/orina con olor/.test(t)) return 'orina con olor fuerte';
      return 'llagas o sangrado en la boca';
    }
    case 'PIEL': return /herida/.test(t) ? 'herida en la piel, revisar' : 'piel enrojecida, revisar';
    case 'EVACUACION': return /negra/.test(t) ? 'evacuacion negra, avisar a su medico hoy' : 'sangre roja al evacuar';
    case 'SENAL': return /fiebre/.test(t) ? 'tiene fiebre' : /confundida/.test(t) ? 'esta confundida' : 'orina con ardor';
    case 'DOSIS': return /no quiso/.test(t) ? 'no quiso tomar una medicina' : 'no ha confirmado una medicina';
    case 'LLAMADA': return 'llamada de un número desconocido';
    default: return 'necesita su atención';
  }
}

/**
 * Quita los acentos que no están en el alfabeto GSM-7 (á í ó ú). Un solo carácter fuera de GSM-7 pasa el SMS a
 * UCS-2 (70 caracteres por segmento en lugar de 160) y encarece el mensaje. ñ, é, ¿ y ¡ sí son GSM-7.
 */
export const gsmSafe = (s: string): string =>
  s
    .replace(/[áàâä]/g, 'a').replace(/[íìîï]/g, 'i').replace(/[óòôö]/g, 'o').replace(/[úûü]/g, 'u')
    .replace(/[ÁÀÂÄ]/g, 'A').replace(/[ÍÌÎÏ]/g, 'I').replace(/[ÓÒÔÖ]/g, 'O').replace(/[ÚÛÜ]/g, 'U')
    .replace(/[“”«»]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...')
    .replace(/\s+/g, ' ')
    .trim();

/** "Zulemom: dolor de pecho reportado 14:32. Abra la app: https://..." (hora de CDMX, una sola parte de SMS). */
export function smsText(args: { elder?: ElderNameLike | null; reason: string; createdAt: string | Date; appUrl?: string }): string {
  const name = elderDisplayName(args.elder);
  const time = hhmmMx(new Date(args.createdAt)).replace(/^0/, '');
  const tail = args.appUrl ? `Abra la app: ${args.appUrl}` : 'Abra la app.';
  const phrase = smsPhrase(args.reason);
  const build = (n: string) => gsmSafe(`${n}: ${phrase} ${time}. ${tail}`);
  let text = build(name);
  // Un nombre larguísimo no debe empujar el enlace fuera de los 160 caracteres de un solo segmento.
  if (text.length > 160) text = build(`${name.slice(0, Math.max(3, name.length - (text.length - 160)))}`);
  return text;
}

/**
 * SMS de "Necesito ayuda" con el enlace "Ya voy" (shared/help.ts). Un solo segmento de 160 caracteres: si no cabe, se
 * recorta lo que dijo, nunca el enlace.
 *   "Zulemom necesita algo: "mi pomada". 10:42. Si vas, toca: https://…/voy/<token>"
 *   "Zulemom pide ayuda URGENTE 10:42. Avisa que vas: https://…/voy/<token>"
 * `escalated`: la cuidadora no contestó y ahora se le avisa a la familia.
 */
export function helpSmsText(args: { elder?: ElderNameLike | null; need: string; reason: string; createdAt: string | Date; ackUrl?: string; escalated?: string }): string {
  const name = elderDisplayName(args.elder).slice(0, 20);
  const time = hhmmMx(new Date(args.createdAt)).replace(/^0/, '');
  const tail = args.ackUrl ? (args.need === 'ALGO' ? ` Si vas, toca: ${args.ackUrl}` : ` Avisa que vas: ${args.ackUrl}`) : ' Abra la app.';
  const pre = args.escalated ? `${args.escalated.split(' ')[0]} no contesto. ` : '';
  const said = (args.reason.match(/"([^"]*)"/)?.[1] ?? '').trim();
  const head = (q: string) =>
    args.need === 'ALGO' ? `${pre}${name} necesita algo${q ? `: "${q}"` : ''}. ${time}.` : args.need === 'MAL' ? `${pre}${name} se siente mal${q ? `: "${q}"` : ''}. ${time}.` : `${pre}${name} pide ayuda URGENTE ${time}.`;
  // Se recorta lo que dijo hasta que todo quepa (el enlace nunca se corta).
  const q0 = gsmSafe(said);
  for (let n = q0.length; n >= 0; n -= 4) {
    const q = n >= q0.length ? q0 : `${q0.slice(0, Math.max(0, n - 3)).trimEnd()}...`;
    const text = gsmSafe(`${head(n > 3 ? q : '')}${tail}`);
    if (text.length <= 160) return text;
  }
  return gsmSafe(`${head('')}${tail}`);
}
