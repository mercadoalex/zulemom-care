import { hhmmMx } from '../../amplify/functions/shared/time';

/** Quién registró una toma o un registro: id de CareMember, o "voz" (voiceBrain / Alexa). */
export const VOICE_ID = 'voz';
/** Ventana para deshacer un registro propio. */
export const UNDO_WINDOW_MIN = 10;

/** Nombre a mostrar. Valores que no son un id conocido (datos viejos con nombre) se muestran tal cual. */
export function recorderName(recordedBy: string, members: ReadonlyMap<string, string>, elderName: string): string {
  if (recordedBy === VOICE_ID) return `${elderName} (por voz)`;
  return members.get(recordedBy) ?? recordedBy;
}

/** "Registrado por Gaby, 9:15" (hora de America/Mexico_City). Sin hora, solo el nombre. */
export function attributionLabel(recordedBy: string, atIso: string | null | undefined, members: ReadonlyMap<string, string>, elderName: string, lang: 'es' | 'en' = 'es'): string {
  const name = recorderName(recordedBy, members, elderName).replace(' (por voz)', lang === 'en' ? ' (by voice)' : ' (por voz)');
  const by = lang === 'en' ? 'Logged by' : 'Registrado por';
  if (!atIso) return `${by} ${name}`;
  const [h, m] = hhmmMx(new Date(atIso)).split(':');
  return `${by} ${name}, ${Number(h)}:${m}`;
}

/** Solo quien lo registró puede deshacerlo, y solo durante los primeros 10 minutos. */
export function canUndo(dose: { status?: string | null; recordedBy?: string | null; recordedAt?: string | null }, myMemberId: string | undefined, now: Date): boolean {
  if (!myMemberId || dose.recordedBy !== myMemberId || !dose.recordedAt) return false;
  if (dose.status !== 'TAKEN' && dose.status !== 'REFUSED') return false;
  const ageMs = now.getTime() - new Date(dose.recordedAt).getTime();
  return ageMs >= 0 && ageMs <= UNDO_WINDOW_MIN * 60_000;
}
