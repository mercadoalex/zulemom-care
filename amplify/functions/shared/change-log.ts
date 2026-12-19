import type { DataClient } from './notify-log';
import { listAll } from './notify-log';
import { callerSub } from './auth';

/**
 * Anota un cambio en el historial (ChangeLog). Nunca hace fallar el cambio que ya se guardó: si no se pudo anotar,
 * solo queda en el registro de la Lambda. El nombre de quien lo hizo sale de su registro en el equipo (por su sub).
 */
export async function recordChange(
  client: DataClient,
  args: { circle: { id: string; familyMembers?: (string | null)[] | null }; identity: unknown; kind: 'MEDICINA' | 'PERSONA' | 'EQUIPO'; text: string; textEn?: string; about?: string | null; now?: Date },
): Promise<void> {
  try {
    const sub = callerSub(args.identity);
    const members = await listAll((nextToken) => client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: args.circle.id }, { nextToken }), 'CareMember');
    const me = members.find((m) => !!sub && m.cognitoSub === sub && m.active !== false);
    const res = await client.models.ChangeLog.create({
      careCircleId: args.circle.id,
      actorName: me?.displayName?.trim() || 'Alguien de la familia',
      actorSub: sub,
      kind: args.kind,
      about: args.about ?? null,
      text: args.text,
      textEn: args.textEn ?? null,
      at: (args.now ?? new Date()).toISOString(),
      familyMembers: (args.circle.familyMembers ?? []).filter((x): x is string => !!x),
    });
    if (res.errors?.length) throw new Error(res.errors[0].message);
  } catch (e) {
    console.error('recordChange', e instanceof Error ? e.message : e);
  }
}
