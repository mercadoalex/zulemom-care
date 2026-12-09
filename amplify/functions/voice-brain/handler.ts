import type { AppSyncIdentityCognito, AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/voice-brain';
import type { Schema } from '../../data/resource';
import { ALARM, SYMPTOM, classify, normalize } from './classify';
import { INTENTS } from './types';
import type { Intent, VoiceAction, VoiceBrainInput, VoiceBrainOutput } from './types';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
// Acceso por IAM (allow.resource(voiceBrain) en el schema): por eso la autorización
// de miembros se comprueba a mano en assertMember().
const client = generateClient<Schema>();

type Elder = NonNullable<Awaited<ReturnType<typeof client.models.Elder.get>>['data']>;

const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

export const handler = async (
  event: AppSyncResolverEvent<VoiceBrainInput> | VoiceBrainInput,
): Promise<VoiceBrainOutput> => {
  const fromAppSync = 'arguments' in event;
  const input = fromAppSync ? event.arguments : event;

  const utterance = String(input.utterance ?? '').slice(0, 500);
  const channel = input.channel === 'alexa' ? 'alexa' : 'web';
  if (!input.elderId) throw new Error('elderId requerido');

  const { data: elder } = await client.models.Elder.get({ id: input.elderId });
  if (!elder) throw new Error('Persona no encontrada');
  if (fromAppSync) assertMember(elder, event.identity as AppSyncIdentityCognito | null);

  const intent: Intent =
    input.intentHint && INTENTS.includes(input.intentHint) ? input.intentHint : classify(utterance);
  const who = `voice:${channel}`;
  const actions: VoiceAction[] = [];
  const first = elder.name.split(' ')[0];

  const logCare = async (type: 'MEAL' | 'WATER' | 'SYMPTOM' | 'NOTE', value: string) => {
    const { data } = await client.models.CareLog.create({
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      type,
      value,
      note: utterance,
      recordedBy: who,
      familyMembers: elder.familyMembers,
      caregiverMembers: elder.caregiverMembers,
    });
    actions.push({ type: 'CARELOG_CREATED', id: data?.id, detail: `${type}:${value}` });
  };
  const alert = async (severity: 'INFO' | 'DECISION' | 'URGENT', reason: string) => {
    const { data } = await client.models.Alert.create({
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      severity,
      reason,
      resolved: false,
      familyMembers: elder.familyMembers,
      caregiverMembers: elder.caregiverMembers,
    });
    actions.push({ type: 'ALERT_CREATED', id: data?.id, detail: severity });
  };
  const pendingDoses = async (fromMs: number, toMs: number) => {
    const now = Date.now();
    const { data } = await client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt(
      { elderId: elder.id, scheduledAt: { between: [iso(now + fromMs), iso(now + toMs)] } },
      { filter: { status: { eq: 'PENDING' } } },
    );
    return data.sort((x, y) => x.scheduledAt.localeCompare(y.scheduledAt));
  };
  const medName = async (medicationId: string) =>
    (await client.models.Medication.get({ id: medicationId })).data?.name ?? 'su medicina';

  let replyText = '';

  switch (intent) {
    case 'CONFIRM_DOSE': {
      // TODO: zona horaria del Elder y ventana configurable.
      const [dose] = await pendingDoses(-3 * HOUR, 1 * HOUR);
      if (!dose) {
        replyText = `No encuentro ninguna pastilla pendiente ahora, ${first}. Si quiere, le aviso a su familia.`;
        break;
      }
      await client.models.DoseEvent.update({ id: dose.id, status: 'TAKEN', recordedBy: who, note: utterance });
      actions.push({ type: 'DOSE_RECORDED', id: dose.id, detail: 'TAKEN' });
      replyText = `Muy bien, ${first}. Ya anoté que tomó ${await medName(dose.medicationId)}.`;
      break;
    }
    case 'REFUSE_DOSE': {
      const [dose] = await pendingDoses(-3 * HOUR, 1 * HOUR);
      const name = dose ? await medName(dose.medicationId) : 'una medicina';
      if (dose) {
        await client.models.DoseEvent.update({ id: dose.id, status: 'REFUSED', recordedBy: who, note: utterance });
        actions.push({ type: 'DOSE_RECORDED', id: dose.id, detail: 'REFUSED' });
      }
      if (SYMPTOM.test(normalize(utterance))) await logCare('SYMPTOM', utterance);
      await alert('DECISION', `${elder.name} no quiso tomar ${name}.`);
      replyText = 'Está bien, no pasa nada. Le aviso a su familia para que lo sepan.';
      break;
    }
    case 'LOG_MEAL':
      await logCare('MEAL', 'yes');
      replyText = `Qué bueno, ${first}. Ya anoté que comió.`;
      break;
    case 'LOG_WATER':
      await logCare('WATER', 'yes');
      replyText = 'Muy bien. Ya anoté que tomó agua.';
      break;
    case 'REPORT_SYMPTOM': {
      const urgent = ALARM.test(normalize(utterance));
      await logCare('SYMPTOM', utterance);
      await alert(urgent ? 'URGENT' : 'DECISION', `${elder.name} dice: "${utterance}"`);
      replyText = urgent
        ? 'Ya avisé a su familia ahora mismo. Quédese tranquila y no se levante. Si se siente muy mal, llame al 911.'
        : `Lo siento, ${first}. Ya le avisé a su familia.`;
      break;
    }
    case 'CALL_FAMILY':
      await alert('URGENT', `${elder.name} pidió ayuda: "${utterance}"`);
      replyText = 'Ya avisé a su familia. Quédese tranquila, alguien va a comunicarse pronto.';
      break;
    case 'ASK_STATUS': {
      const [next] = await pendingDoses(-3 * HOUR, 12 * HOUR);
      const since = iso(Date.now() - 18 * HOUR);
      const { data: logs } = await client.models.CareLog.listCareLogByElderId(
        { elderId: elder.id },
        { filter: { createdAt: { ge: since }, type: { eq: 'MEAL' } } },
      );
      const ate = logs.length > 0 ? 'Sí, ya comió hoy.' : 'Todavía no anoto que haya comido.';
      const pill = next
        ? `Le toca ${await medName(next.medicationId)} a las ${new Date(next.scheduledAt).toISOString().slice(11, 16)} UTC.` // TODO: hora local
        : 'No tiene pastillas pendientes por ahora.';
      replyText = `${ate} ${pill}`;
      break;
    }
    default:
      // TODO(Bedrock): conversación breve y cálida generada con Nova (sin dar consejo médico).
      replyText = `Aquí estoy, ${first}. Puede decirme si ya tomó su pastilla, si comió, o si necesita ayuda.`;
  }

  return { replyText, actions, intent };
};

/** La Lambda usa IAM (acceso total a Data): hay que verificar que quien llama sea miembro del círculo. */
function assertMember(elder: Elder, identity: AppSyncIdentityCognito | null) {
  const id = identity ? `${identity.sub}::${identity.username}` : '';
  const members = [...(elder.familyMembers ?? []), ...(elder.caregiverMembers ?? [])];
  if (!id || !members.includes(id)) throw new Error('No autorizado');
}
