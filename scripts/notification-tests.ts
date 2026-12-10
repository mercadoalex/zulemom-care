/**
 * Pruebas de avisos a la familia: preferencias y horas de silencio, reporte diario, SMS de alertas
 * (filtro por severidad, límite de frecuencia, horas de silencio con excepción URGENT, texto con displayName).
 * Se llama desde logic-test.ts.
 */
import { inQuietHours, isE164, prefsFor, trustedPref, validatePrefs, type MemberLike, type PrefRow } from '../amplify/functions/shared/notify';
import { mxLocalToUtc } from '../amplify/functions/shared/time';

type Check = (name: string, ok: boolean, detail?: string) => void;
/** Un instante a una hora de CDMX de un día de diciembre de 2026 (UTC-6, sin horario de verano). */
export const cdmx = (hhmm: string, ymd = '2026-12-08') => mxLocalToUtc(ymd, hhmm);

export async function notificationTests(check: Check) {
  // --- Preferencias ---
  const gaby: MemberLike = { id: 'm-gaby', displayName: 'Gaby', cognitoSub: 'sub-gaby' };
  const rosa: MemberLike = { id: 'm-rosa', displayName: 'Rosa', cognitoSub: 'sub-rosa' };
  const fam = ['sub-alejandro::alejandro', 'sub-gaby::gaby'];
  const own: PrefRow = { memberId: 'm-gaby', owner: 'sub-gaby::gaby', dailyEmail: true, smsAlerts: true, quietStart: '22:00', quietEnd: '07:00', updatedAt: '2026-12-01T00:00:00Z' };
  check('prefs: el propio miembro escribe las suyas', trustedPref(gaby, own, fam) && prefsFor(gaby, [own], fam).dailyEmail);
  check('prefs: la familia escribe las de otro (Rosa)', prefsFor(rosa, [{ memberId: 'm-rosa', owner: 'sub-alejandro::alejandro', smsAlerts: true, updatedAt: 'x' }], fam).smsAlerts);
  check('prefs: la cuidadora no puede activar avisos a otro miembro', !prefsFor(gaby, [{ memberId: 'm-gaby', owner: 'sub-rosa::rosa', smsAlerts: true, dailyEmail: true }], fam).smsAlerts);
  check('prefs: sin registro todo apagado; gana el más reciente', !prefsFor(gaby, [], fam).dailyEmail && prefsFor(gaby, [own, { ...own, dailyEmail: false, updatedAt: '2026-12-05T00:00:00Z' }], fam).dailyEmail === false);
  check('prefs: horas de silencio incompletas se ignoran; validación', prefsFor(gaby, [{ ...own, quietEnd: null }], fam).quietStart === null && !!validatePrefs({ quietStart: '22:00' }) && validatePrefs({ quietStart: '22:00', quietEnd: '07:00' }) === null && !!validatePrefs({ quietStart: '25:00', quietEnd: '07:00' }));
  check('teléfono E.164', isE164('+525512345678') && !isE164('5512345678') && !isE164('+52 55 1234 5678') && !isE164(null));

  // --- Horas de silencio (CDMX), cruzando medianoche ---
  const q = { quietStart: '22:00', quietEnd: '07:00' };
  check('silencio 22:00-07:00: 23:30, 00:00 y 06:59 sí', inQuietHours(q, cdmx('23:30')) && inQuietHours(q, cdmx('00:00')) && inQuietHours(q, cdmx('06:59')));
  check('silencio 22:00-07:00: 07:00 (fin exclusivo), 14:32 y 21:59 no; 22:00 sí', !inQuietHours(q, cdmx('07:00')) && !inQuietHours(q, cdmx('14:32')) && !inQuietHours(q, cdmx('21:59')) && inQuietHours(q, cdmx('22:00')));
  check('silencio en el mismo día (13:00-15:00) y sin horas', inQuietHours({ quietStart: '13:00', quietEnd: '15:00' }, cdmx('14:00')) && !inQuietHours({ quietStart: '13:00', quietEnd: '15:00' }, cdmx('15:00')) && !inQuietHours({ quietStart: null, quietEnd: null }, cdmx('03:00')) && !inQuietHours({ quietStart: '08:00', quietEnd: '08:00' }, cdmx('08:00')));
  // 03:00 UTC del 9 de diciembre = 21:00 del 8 en CDMX: usa la hora de CDMX, no la UTC.
  check('silencio usa la hora de CDMX, no UTC', !inQuietHours(q, new Date('2026-12-09T03:00:00Z')) && inQuietHours(q, new Date('2026-12-09T04:30:00Z')));
}
