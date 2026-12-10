import type { AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/phone-bridge';
import type { Schema } from '../../data/resource';
import { assertMember } from '../shared/auth';
import { toE164Mx } from '../shared/phone';
import { must } from '../shared/data';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

type Args = {
  elderId: string;
  phone?: string;
  direction?: string;
  fromNumber?: string;
  status?: string;
  startedAt?: string;
  durationSec?: number;
};

/**
 * Dos tipos de llamador:
 *  - Tableta: usuario de Cognito (FAMILY/CAREGIVER). Se comprueba que sea miembro del círculo.
 *  - Asterisk: autorizador Lambda (resolverContext.bridge === 'true'). Un único token por despliegue.
 */
function authorize(elder: Parameters<typeof assertMember>[0], identity: unknown) {
  const id = identity as { sub?: string; resolverContext?: { bridge?: string } } | null;
  if (id?.resolverContext?.bridge === 'true') return;
  assertMember(elder, identity);
}

export const handler = async (event: AppSyncResolverEvent<Args>) => {
  const { elderId } = event.arguments;
  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  authorize(elder, event.identity);

  const lookup = async (raw?: string) => {
    const e164 = toE164Mx(raw);
    const { data } = e164
      ? await client.models.PhoneContact.listPhoneContactByElderId({ elderId }, { filter: { phoneE164: { eq: e164 } } })
      : { data: [] };
    return { e164, contact: data[0] };
  };

  if (event.info.fieldName === 'resolveCaller') {
    const { e164, contact } = await lookup(event.arguments.phone);
    const allowlistOnly = elder.phoneAllowlistOnly === true;
    // DIVERT: no suena la tableta; Asterisk la desvía al teléfono normal o al buzón.
    const policy = allowlistOnly && !contact?.allowlisted ? 'DIVERT' : contact ? 'RING_TABLET' : 'RING_TABLET_UNKNOWN';
    return {
      e164,
      known: !!contact,
      contactId: contact?.id ?? null,
      name: contact?.name ?? null,
      relationship: contact?.relationship ?? null,
      allowlisted: contact?.allowlisted ?? false,
      policy,
    };
  }

  if (event.info.fieldName === 'logCall') {
    const { status, startedAt, durationSec, direction } = event.arguments;
    if (!['ANSWERED', 'DECLINED', 'MISSED'].includes(status ?? '')) throw new Error('status inválido');
    const { e164, contact } = await lookup(event.arguments.fromNumber);
    const { data, errors } = await client.models.CallLog.create({
      careCircleId: elder.careCircleId,
      elderId,
      direction: direction === 'OUT' ? 'OUT' : 'IN',
      fromNumber: e164 || null,
      contactId: contact?.id,
      status: status as 'ANSWERED' | 'DECLINED' | 'MISSED',
      startedAt: startedAt ?? new Date().toISOString(),
      durationSec: Math.max(0, Math.round(durationSec ?? 0)),
      familyMembers: elder.familyMembers,
      caregiverMembers: elder.caregiverMembers,
    });
    if (errors?.length) throw new Error(errors[0].message);
    // Anti-fraude: un número desconocido (o con número oculto) avisa a la familia.
    if (!contact) {
      await client.models.Alert.create({
        careCircleId: elder.careCircleId,
        elderId,
        severity: 'INFO',
        reason: `Llamada de un número desconocido${e164 ? ` (${e164})` : ' (número oculto)'} a ${elder.name}. Estado: ${status}.`,
        resolved: false,
        familyMembers: elder.familyMembers,
        caregiverMembers: elder.caregiverMembers,
      });
    }
    return { id: data?.id, known: !!contact };
  }

  throw new Error(`Operación desconocida: ${event.info.fieldName}`);
};
