import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { callerSub, isCaller, isListed, logDenied } from '../shared/auth';
import { circleAdmin } from '../shared/membership';
import { isE164, validatePrefs } from '../shared/notify';

export type SavePrefsArgs = { memberId: string; dailyEmail: boolean; smsAlerts: boolean; quietStart?: string | null; quietEnd?: string | null; language?: string | null };

/**
 * Guarda las preferencias de aviso de `memberId`. Quién puede:
 *  - el ADMINISTRADOR del círculo, para cualquier miembro;
 *  - el propio miembro (identity.sub = CareMember.cognitoSub), sea familia o cuidador/a.
 * Nadie más: ni la demás familia ni una cuidadora pueden activar avisos a otra persona. La Lambda accede a Data por IAM, así que esta
 * comprobación es la única barrera.
 */
export async function saveNotificationPrefs(client: DataClient, event: AppSyncResolverEvent<SavePrefsArgs>) {
  const a = event.arguments;
  const { data: member } = must(await client.models.CareMember.get({ id: a.memberId }), 'CareMember.get');
  if (!member) throw new Error('Miembro no encontrado');
  const { data: circle } = must(await client.models.CareCircle.get({ id: member.careCircleId }), 'CareCircle.get');
  const isAdmin = !!circle && isCaller(circleAdmin(circle), event.identity);
  const isSelf = !!member.cognitoSub && member.cognitoSub === callerSub(event.identity) && isListed([member.familyMembers, member.caregiverMembers], event.identity);
  if (!isAdmin && !isSelf) {
    logDenied('saveNotificationPrefs', event.identity, [member.familyMembers?.length ?? 0, member.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }

  const problem = validatePrefs(a);
  if (problem) throw new Error(problem);
  if (a.language != null && a.language !== 'es' && a.language !== 'en') throw new Error('El idioma del correo debe ser español o inglés.');
  if (a.dailyEmail && !member.email) throw new Error(`${member.displayName} no tiene correo.`);
  if (a.smsAlerts && !isE164(member.phoneE164)) throw new Error(`${member.displayName} necesita un teléfono con código de país (+525512345678).`);

  const fields = { dailyEmail: a.dailyEmail, smsAlerts: a.smsAlerts, quietStart: a.quietStart || null, quietEnd: a.quietEnd || null, ...(a.language ? { language: a.language } : {}) };
  const existing = must(await client.models.NotificationPreference.listNotificationPreferenceByMemberId({ memberId: member.id }), 'NotificationPreference').data[0];
  const res = existing
    ? await client.models.NotificationPreference.update({ id: existing.id, ...fields })
    : await client.models.NotificationPreference.create({ careCircleId: member.careCircleId, memberId: member.id, familyMembers: member.familyMembers, caregiverMembers: member.caregiverMembers, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: res.data?.id, memberId: member.id, ...fields };
}
